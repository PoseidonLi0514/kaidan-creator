"""AI 解析与生成路由。

设计要点：
- 解析只写元素与摘要，原文一个字节都不碰（有断言兜底）。
- 生成先落 GenerationRun，用户确认后才变成 Story —— 草稿不混进档案馆。
- 流式用 SSE；客户端断开时停止迭代，已产出的部分保留在 run 里。
"""

import asyncio
import json
import time
from collections.abc import AsyncIterator
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import ai_client, ai_prompts, ai_settings
from ..ai_schemas import (
    AiSettingsOut,
    AiSettingsPatch,
    AnalysisResultOut,
    AnalyzeRequest,
    GenerateRequest,
    GenerationRunOut,
    SaveGenerationRequest,
    TestConnectionResult,
)
from ..db import SessionLocal, get_db
from ..errors import AppError
from ..models import GenerationRun, Story, StoryElement
from ..schemas import StoryOut

router = APIRouter(tags=["ai"])


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4()}"


def _require_ai() -> None:
    if not ai_settings.is_configured():
        raise AppError(
            "ai_not_configured",
            "还没有配置模型密钥。在 backend/.env 里填 OPENAI_API_KEY 后重启后端。",
            status_code=503,
        )


# ---------- 设置 ----------


@router.get("/settings/ai", response_model=AiSettingsOut)
def get_ai_settings() -> AiSettingsOut:
    rt = ai_settings.load()
    return AiSettingsOut(
        configured=ai_settings.is_configured(),
        key_source=ai_settings.key_source(),
        base_url=rt.base_url,
        model=rt.model,
        temperature=rt.temperature,
        max_tokens=rt.max_tokens,
        timeout_seconds=rt.timeout_seconds,
        prompt_version=ai_prompts.ANALYZE_PROMPT_VERSION,
    )


@router.patch("/settings/ai", response_model=AiSettingsOut)
def patch_ai_settings(payload: AiSettingsPatch) -> AiSettingsOut:
    # 只允许改非密钥字段；密钥永远走环境变量
    ai_settings.save(payload.model_dump(exclude_unset=True))
    return get_ai_settings()


@router.post("/settings/test-connection", response_model=TestConnectionResult)
def test_connection() -> TestConnectionResult:
    _require_ai()
    return TestConnectionResult(**ai_client.test_connection())


# ---------- 解析 ----------


@router.post("/stories/{story_id}/analyze", response_model=AnalysisResultOut)
def analyze_story(
    story_id: str,
    payload: AnalyzeRequest | None = None,
    db: Session = Depends(get_db),
) -> AnalysisResultOut:
    _require_ai()
    req = payload or AnalyzeRequest()

    story = db.get(Story, story_id)
    if story is None:
        raise AppError("not_found", "怪谈不存在", status_code=404)

    # 记下原文指纹，解析结束后核对，确保没被写过
    body_before = story.body

    existing = db.scalars(
        select(StoryElement).where(StoryElement.story_id == story_id)
    ).all()
    manual_names = (
        [e.name for e in existing if e.origin == "user"] if req.include_manual_elements else []
    )
    known = {(e.kind, e.normalized_name or e.name) for e in existing}

    result, meta = ai_client.analyze_story(
        title=story.title,
        body=story.body,
        manual_elements=manual_names,
        temperature=req.temperature,
        max_tokens=req.max_tokens,
    )

    created: list[str] = []
    skipped: list[str] = []
    for el in result.elements:
        norm = el.normalized_name or el.name
        if (el.kind, norm) in known:
            skipped.append(el.name)
            continue
        known.add((el.kind, norm))
        db.add(
            StoryElement(
                id=_new_id("el"),
                story_id=story_id,
                kind=el.kind,
                name=el.name,
                normalized_name=norm,
                description=el.description,
                origin="ai",
            )
        )
        created.append(el.name)

    if result.summary:
        story.summary = result.summary
    if result.tags:
        merged = story.tag_list
        for t in result.tags:
            if t not in merged:
                merged.append(t)
        story.tags = ",".join(merged[:16])

    # 原文护栏：任何情况下都不允许被解析流程改写
    if story.body != body_before:
        db.rollback()
        raise AppError("body_mutation", "内部错误：原文被改动，已回滚。", status_code=500)

    db.commit()

    return AnalysisResultOut(
        story_id=story_id,
        model=meta["model"],
        prompt_version=meta["prompt_version"],
        temperature=meta["temperature"],
        max_tokens=meta["max_tokens"],
        attempts=meta["attempts"],
        summary=result.summary,
        tags=result.tags,
        created_elements=created,
        skipped_elements=skipped,
        body_untouched=True,
        duration_ms=meta["duration_ms"],
    )


# ---------- 生成 ----------


def _build_generation_messages(req: GenerateRequest, db: Session) -> tuple[list[dict], list[str]]:
    """把四种方式拼成对话。返回 (messages, 用到的 story ids)。"""
    rt = ai_settings.load()
    mode_hint = ai_prompts.GENERATE_MODES[req.mode]
    used_story_ids: list[str] = []
    blocks: list[str] = []

    if req.mode == "single":
        if not req.story_ids:
            raise AppError("bad_request", "单篇衍生需要指定一篇怪谈。", status_code=400)
        story = db.get(Story, req.story_ids[0])
        if story is None:
            raise AppError("not_found", "指定的怪谈不存在。", status_code=404)
        used_story_ids.append(story.id)
        blocks.append(f"【素材：{story.title}】\n{story.body}")

    elif req.mode == "fusion":
        if len(req.story_ids) < 2:
            raise AppError("bad_request", "多篇融合至少要选两篇怪谈。", status_code=400)
        for sid in req.story_ids[:6]:
            story = db.get(Story, sid)
            if story is None:
                raise AppError("not_found", f"怪谈 {sid} 不存在。", status_code=404)
            used_story_ids.append(story.id)
            blocks.append(f"【素材：{story.title}】\n{story.body}")

    elif req.mode == "random":
        # 随机模式只用氛围参考，不用具体名词：给标签和摘要即可
        refs = db.scalars(select(Story).order_by(Story.created_at.desc()).limit(8)).all()
        for story in refs:
            used_story_ids.append(story.id)
            blocks.append(f"【氛围参考：{story.title}】{story.summary or story.body[:80]}")

    elif req.mode == "element":
        if not req.element_ids:
            raise AppError("bad_request", "指定元素模式需要至少一个元素。", status_code=400)
        lines: list[str] = []
        for eid in req.element_ids[:12]:
            el = db.get(StoryElement, eid)
            if el is None:
                raise AppError("not_found", f"元素 {eid} 不存在。", status_code=404)
            lines.append(f"- {el.kind}：{el.name}（{el.description or '无说明'}）")
        blocks.append("【核心元素】\n" + "\n".join(lines))

    context = "\n\n".join(blocks) if blocks else "（无素材，自由发挥）"
    user = ai_prompts.GENERATE_USER.format(
        mode_hint=mode_hint,
        context=context,
        instruction=req.instruction.strip() or "无",
    )
    messages = [
        {"role": "system", "content": ai_prompts.GENERATE_SYSTEM},
        {"role": "user", "content": user},
    ]
    _ = rt
    return messages, used_story_ids


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/generate")
async def generate(req: GenerateRequest, db: Session = Depends(get_db)):
    _require_ai()
    rt = ai_settings.load()
    messages, used_story_ids = _build_generation_messages(req, db)

    temp = rt.temperature if req.temperature is None else req.temperature
    budget = rt.max_tokens if req.max_tokens is None else req.max_tokens

    run_id = _new_id("gen")
    # 先落一条 running 记录：断开或崩溃也能查到这次尝试
    run = GenerationRun(
        id=run_id,
        mode=req.mode,
        source_story_ids=",".join(used_story_ids),
        source_element_ids=",".join(req.element_ids),
        instruction=req.instruction,
        model=rt.model,
        prompt_version=ai_prompts.GENERATE_PROMPT_VERSION,
        temperature=temp,
        max_tokens=budget,
        status="running",
        output="",
    )
    db.add(run)
    db.commit()

    def _finish(status: str, output: str, error: str | None = None) -> None:
        """用独立 session 收尾：请求 session 可能已经随连接关闭。"""
        session = SessionLocal()
        try:
            row = session.get(GenerationRun, run_id)
            if row is None:
                return
            row.output = output
            row.status = status
            row.error = error
            row.finished_at = datetime.now(timezone.utc)
            session.commit()
        finally:
            session.close()

    async def event_stream() -> AsyncIterator[str]:
        buffer: list[str] = []
        started = time.perf_counter()
        yield _sse(
            "meta",
            {
                "runId": run_id,
                "model": rt.model,
                "promptVersion": ai_prompts.GENERATE_PROMPT_VERSION,
                "temperature": temp,
                "maxTokens": budget,
                "mode": req.mode,
            },
        )
        try:
            async for piece in ai_client.stream_generation(
                messages=messages, temperature=temp, max_tokens=budget
            ):
                buffer.append(piece)
                yield _sse("delta", {"text": piece})
        except asyncio.CancelledError:
            # 用户点了停止，或连接断了：把已产出的部分留下来
            _finish("stopped", "".join(buffer))
            raise
        except AppError as exc:
            _finish("failed", "".join(buffer), exc.message)
            yield _sse("error", {"code": exc.code, "message": exc.message})
            return
        except Exception as exc:  # noqa: BLE001
            _finish("failed", "".join(buffer), str(exc)[:300])
            yield _sse("error", {"code": "ai_error", "message": "生成过程中出错。"})
            return

        text = "".join(buffer)
        _finish("completed", text)
        yield _sse(
            "done",
            {
                "runId": run_id,
                "chars": len(text),
                "durationMs": int((time.perf_counter() - started) * 1000),
            },
        )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/generate/{run_id}", response_model=GenerationRunOut)
def get_generation(run_id: str, db: Session = Depends(get_db)) -> GenerationRunOut:
    run = db.get(GenerationRun, run_id)
    if run is None:
        raise AppError("not_found", "生成记录不存在", status_code=404)
    return GenerationRunOut.from_run(run)


@router.post("/generate/{run_id}/save", response_model=StoryOut)
def save_generation(
    run_id: str, payload: SaveGenerationRequest, db: Session = Depends(get_db)
) -> StoryOut:
    run = db.get(GenerationRun, run_id)
    if run is None:
        raise AppError("not_found", "生成记录不存在", status_code=404)
    if run.story_id:
        raise AppError("already_saved", "这次生成已经保存过了。", status_code=409)
    text = run.output.strip()
    if not text:
        raise AppError("empty_output", "生成内容为空，无法保存。", status_code=400)

    story = Story(
        id=_new_id("story"),
        title=payload.title.strip(),
        body=text,
        summary=payload.summary.strip(),
        tags=",".join(t.strip() for t in payload.tags if t.strip()),
        source_type="ai-generated",
        source_name=None,
        # 必须标记：这是 AI 创作的怪谈
        ai_generated=True,
        ai_model=run.model,
        parent_story_id=(run.source_story_ids.split(",")[0] or None) if run.source_story_ids else None,
        generation_id=run.id,
    )
    db.add(story)

    # 衍生关系：记录它从哪些怪谈来
    if run.mode in ("single", "fusion"):
        from ..models import StoryRelation

        for sid in [s for s in run.source_story_ids.split(",") if s]:
            db.add(
                StoryRelation(
                    id=_new_id("rel"),
                    from_story_id=story.id,
                    to_story_id=sid,
                    type="derived",
                    description=f"由 AI 以「{run.mode}」方式生成",
                    status="confirmed",
                    origin="ai",
                )
            )

    run.story_id = story.id
    db.commit()
    db.refresh(story)
    return StoryOut.from_orm_story(story)
