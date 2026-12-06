"""AI 相关的请求/响应模型。

解析结果用 Pydantic 严格校验：模型返回的 JSON 不合规就重试，重试次数记录在响应里。
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .schemas import ElementKind, RelationType

GenerateMode = Literal["single", "fusion", "random", "element"]


class ExtractedElement(BaseModel):
    kind: ElementKind
    name: str = Field(min_length=1, max_length=300)
    normalized_name: str = ""
    description: str = ""

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("元素名称不能为空")
        return v

    @field_validator("normalized_name")
    @classmethod
    def default_normalized(cls, v: str) -> str:
        return (v or "").strip()


class ExtractedRelation(BaseModel):
    """AI 在单篇解析时给出的元素级线索，跨怪谈关系由 /api/graph 阶段处理。"""

    from_name: str = ""
    to_name: str = ""
    type: RelationType = "manual"
    description: str = ""


class AnalysisPayload(BaseModel):
    """模型必须返回的形状。"""

    summary: str = ""
    tags: list[str] = Field(default_factory=list)
    elements: list[ExtractedElement] = Field(default_factory=list)

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for t in v:
            t = str(t).strip().lstrip("#").strip()
            if t and t not in out:
                out.append(t)
        return out[:12]


class AnalyzeRequest(BaseModel):
    # 是否把已存在的手工元素一起发给模型参考
    include_manual_elements: bool = True
    # 覆盖本次调用的温度
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_tokens: int | None = Field(default=None, ge=256, le=8192)


class AnalysisResultOut(BaseModel):
    story_id: str
    model: str
    prompt_version: str
    temperature: float
    max_tokens: int
    attempts: int
    summary: str
    tags: list[str]
    created_elements: list[str]
    skipped_elements: list[str]
    # 原文是否被改动：恒为 false，字段存在的意义是让前端能显示这句话
    body_untouched: bool = True
    duration_ms: int


class GenerateRequest(BaseModel):
    mode: GenerateMode
    story_ids: list[str] = Field(default_factory=list)
    element_ids: list[str] = Field(default_factory=list)
    instruction: str = ""
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_tokens: int | None = Field(default=None, ge=256, le=8192)


class GenerationRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    mode: str
    source_story_ids: list[str]
    source_element_ids: list[str]
    instruction: str
    model: str
    prompt_version: str
    temperature: float
    max_tokens: int
    status: str
    output: str
    error: str | None
    story_id: str | None
    created_at: datetime
    finished_at: datetime | None

    @classmethod
    def from_run(cls, r) -> "GenerationRunOut":
        return cls(
            id=r.id,
            mode=r.mode,
            source_story_ids=[s for s in (r.source_story_ids or "").split(",") if s],
            source_element_ids=[s for s in (r.source_element_ids or "").split(",") if s],
            instruction=r.instruction,
            model=r.model,
            prompt_version=r.prompt_version,
            temperature=r.temperature,
            max_tokens=r.max_tokens,
            status=r.status,
            output=r.output,
            error=r.error,
            story_id=r.story_id,
            created_at=r.created_at,
            finished_at=r.finished_at,
        )


class SaveGenerationRequest(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    summary: str = ""
    tags: list[str] = Field(default_factory=list)


class AiSettingsOut(BaseModel):
    """前端能看到的全部 AI 配置。密钥永远不在这里。"""

    configured: bool
    key_source: str
    base_url: str
    model: str
    temperature: float
    max_tokens: int
    timeout_seconds: int
    prompt_version: str


class AiSettingsPatch(BaseModel):
    base_url: str | None = None
    model: str | None = Field(default=None, min_length=1, max_length=120)
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_tokens: int | None = Field(default=None, ge=256, le=8192)
    timeout_seconds: int | None = Field(default=None, ge=5, le=600)

    @field_validator("base_url")
    @classmethod
    def validate_base_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("接口地址必须以 http:// 或 https:// 开头")
        return cleaned


class TestConnectionResult(BaseModel):
    ok: bool
    model: str
    base_url: str
    latency_ms: int
    message: str
