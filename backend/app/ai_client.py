"""OpenAI 兼容客户端封装。

要点：
- 未配置密钥时抛 AppError('ai_not_configured')，接口层直接 503，绝不伪造结果。
- 解析结果用 Pydantic 校验，失败按 MAX_ANALYZE_RETRIES 重试，次数回传给前端。
- 生成走流式，逐块吐出，调用方可随时断开。
"""

import json
import re
import time
from collections.abc import AsyncIterator

from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI, OpenAI
from pydantic import ValidationError

from . import ai_prompts, ai_settings
from .ai_schemas import AnalysisPayload
from .errors import AppError


def _client() -> OpenAI:
    key = ai_settings.api_key()
    if not key:
        raise AppError(
            "ai_not_configured",
            "还没有配置模型密钥。在 backend/.env 里填 OPENAI_API_KEY 后重启后端。",
            status_code=503,
        )
    rt = ai_settings.load()
    return OpenAI(api_key=key, base_url=rt.base_url, timeout=rt.timeout_seconds, max_retries=0)


def _wrap_call_error(exc: Exception) -> AppError:
    """把 SDK 异常翻成人话，不泄露密钥与堆栈。"""
    if isinstance(exc, APITimeoutError):
        return AppError("ai_timeout", "模型接口超时，检查网络或调大超时时间。", status_code=504)
    if isinstance(exc, APIConnectionError):
        return AppError(
            "ai_unreachable", "连不上模型接口，检查 Base URL 与网络。", status_code=502
        )
    if isinstance(exc, APIStatusError):
        code = getattr(exc, "status_code", 0) or 0
        if code in (401, 403):
            return AppError("ai_auth_failed", "模型接口拒绝了密钥（401/403）。", status_code=502)
        if code == 429:
            return AppError("ai_rate_limited", "模型接口限流（429），稍后再试。", status_code=502)
        return AppError("ai_api_error", f"模型接口返回 {code}。", status_code=502)
    return AppError("ai_error", "调用模型时出错。", status_code=502)


_JSON_BLOCK = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL)


def _extract_json(text: str) -> str:
    """模型偶尔会套代码块或加前后话，这里尽量把 JSON 挖出来。"""
    text = text.strip()
    m = _JSON_BLOCK.search(text)
    if m:
        text = m.group(1).strip()
    if text.startswith("{"):
        return text
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        return text[start : end + 1]
    return text


def analyze_story(
    *,
    title: str,
    body: str,
    manual_elements: list[str],
    temperature: float | None,
    max_tokens: int | None,
) -> tuple[AnalysisPayload, dict]:
    """返回 (校验通过的载荷, 调用元信息)。校验失败自动重试。"""
    rt = ai_settings.load()
    client = _client()
    temp = rt.temperature if temperature is None else temperature
    budget = rt.max_tokens if max_tokens is None else max_tokens

    extra = ""
    if manual_elements:
        extra = (
            "作者已经手工标注了这些元素，请沿用它们的命名，不要重复造同义的新元素："
            + "、".join(manual_elements)
        )

    messages = [
        {"role": "system", "content": ai_prompts.ANALYZE_SYSTEM},
        {
            "role": "user",
            "content": ai_prompts.ANALYZE_USER.format(title=title, body=body, extra=extra),
        },
    ]

    attempts = 0
    last_error = ""
    started = time.perf_counter()

    for attempt in range(ai_prompts.MAX_ANALYZE_RETRIES + 1):
        attempts = attempt + 1
        try:
            resp = client.chat.completions.create(
                model=rt.model,
                messages=messages,
                temperature=temp,
                max_tokens=budget,
            )
        except Exception as exc:  # noqa: BLE001 - 统一翻译成 AppError
            raise _wrap_call_error(exc) from exc

        raw = (resp.choices[0].message.content or "").strip()
        if not raw:
            last_error = "模型返回了空内容"
        else:
            try:
                payload = AnalysisPayload.model_validate_json(_extract_json(raw))
            except (ValidationError, json.JSONDecodeError) as exc:
                last_error = f"返回的 JSON 不合规：{exc}"[:300]
            else:
                return payload, {
                    "model": rt.model,
                    "prompt_version": ai_prompts.ANALYZE_PROMPT_VERSION,
                    "temperature": temp,
                    "max_tokens": budget,
                    "attempts": attempts,
                    "duration_ms": int((time.perf_counter() - started) * 1000),
                }

        if attempt < ai_prompts.MAX_ANALYZE_RETRIES:
            messages = messages + [
                {"role": "assistant", "content": raw or "(空)"},
                {
                    "role": "user",
                    "content": f"上面的输出无法解析：{last_error}\n请只输出符合要求的 JSON 对象，不要任何其他文字。",
                },
            ]

    raise AppError(
        "ai_bad_output",
        f"模型连续 {attempts} 次没有返回可用的结构化结果。",
        status_code=502,
        detail=last_error,
    )


def _async_client() -> AsyncOpenAI:
    key = ai_settings.api_key()
    if not key:
        raise AppError(
            "ai_not_configured",
            "还没有配置模型密钥。在 backend/.env 里填 OPENAI_API_KEY 后重启后端。",
            status_code=503,
        )
    rt = ai_settings.load()
    return AsyncOpenAI(api_key=key, base_url=rt.base_url, timeout=rt.timeout_seconds, max_retries=0)


async def stream_generation(
    *,
    messages: list[dict],
    temperature: float,
    max_tokens: int,
) -> AsyncIterator[str]:
    """逐块产出文本。

    用异步生成器：客户端断开时任务被取消，CancelledError 会在这里抛出，
    调用方据此保存已产出的部分。不要用同步生成器 + is_disconnected() 轮询，
    那条路在 uvicorn 下会把「请求体已读完」误判成「客户端已断开」。
    """
    rt = ai_settings.load()
    client = _async_client()
    try:
        stream = await client.chat.completions.create(
            model=rt.model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            stream=True,
        )
        async for chunk in stream:
            if not chunk.choices:
                continue
            piece = chunk.choices[0].delta.content
            if piece:
                yield piece
    except Exception as exc:  # noqa: BLE001 - 取消不是异常路径，走上面的 finally
        raise _wrap_call_error(exc) from exc
    finally:
        await client.close()


def test_connection() -> dict:
    rt = ai_settings.load()
    client = _client()
    started = time.perf_counter()
    try:
        resp = client.chat.completions.create(
            model=rt.model,
            messages=[{"role": "user", "content": "回复两个字：可用"}],
            temperature=0,
            max_tokens=16,
        )
    except Exception as exc:  # noqa: BLE001
        err = _wrap_call_error(exc)
        return {
            "ok": False,
            "model": rt.model,
            "base_url": rt.base_url,
            "latency_ms": int((time.perf_counter() - started) * 1000),
            "message": err.message,
        }
    text = (resp.choices[0].message.content or "").strip()
    return {
        "ok": True,
        "model": rt.model,
        "base_url": rt.base_url,
        "latency_ms": int((time.perf_counter() - started) * 1000),
        "message": f"连接正常，模型回复：{text[:40]}",
    }
