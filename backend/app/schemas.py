"""Pydantic 请求/响应模型。字段一律 snake_case，与前端 restRepository 的 wire 形状一致。"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SourceType = Literal["import-txt", "import-md", "manual", "ai-generated"]
ElementKind = Literal["person", "place", "object", "rule", "motif", "other"]
RelationType = Literal[
    "derived",
    "shared-person",
    "shared-place",
    "shared-object",
    "shared-rule",
    "shared-motif",
    "element-remix",
    "semantic-similar",
    "manual",
]
RelationStatus = Literal["confirmed", "ai-suggested"]
Origin = Literal["user", "ai", "ai-edited"]


class StoryIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    # 原文必填；后端不会在解析流程里改它
    body: str = Field(min_length=1)
    summary: str = ""
    tags: list[str] = Field(default_factory=list)
    source_type: SourceType = "manual"
    source_name: str | None = None
    ai_generated: bool = False
    ai_model: str | None = None
    parent_story_id: str | None = None
    generation_id: str | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("标题不能为空")
        return v


class StoryPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    body: str | None = Field(default=None, min_length=1)
    summary: str | None = None
    tags: list[str] | None = None
    source_name: str | None = None


class StoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    body: str
    summary: str
    tags: list[str]
    source_type: str
    source_name: str | None
    ai_generated: bool
    ai_model: str | None
    parent_story_id: str | None = None
    generation_id: str | None = None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_orm_story(cls, s) -> "StoryOut":
        return cls(
            id=s.id,
            title=s.title,
            body=s.body,
            summary=s.summary,
            tags=s.tag_list,
            source_type=s.source_type,
            source_name=s.source_name,
            ai_generated=s.ai_generated,
            ai_model=s.ai_model,
            parent_story_id=s.parent_story_id,
            generation_id=s.generation_id,
            created_at=s.created_at,
            updated_at=s.updated_at,
        )


class ElementIn(BaseModel):
    story_id: str
    kind: ElementKind
    name: str = Field(min_length=1, max_length=300)
    normalized_name: str = ""
    description: str = ""
    origin: Origin = "user"


class ElementPatch(BaseModel):
    kind: ElementKind | None = None
    name: str | None = Field(default=None, min_length=1, max_length=300)
    normalized_name: str | None = None
    description: str | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("元素名称不能为空")
        return cleaned


class ElementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    story_id: str
    kind: str
    name: str
    normalized_name: str
    description: str
    origin: str
    created_at: datetime


class MapPositionIn(BaseModel):
    story_id: str
    x: float
    y: float


class MapPositionPut(BaseModel):
    """PUT /api/map-positions 的整体覆盖写入负载。"""

    positions: list[MapPositionIn] = Field(default_factory=list)


class MapPositionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    story_id: str
    x: float
    y: float


class RelationIn(BaseModel):
    from_story_id: str
    to_story_id: str
    type: RelationType
    description: str = ""
    status: RelationStatus = "confirmed"
    origin: Origin = "user"


class RelationPatch(BaseModel):
    type: RelationType | None = None
    description: str | None = None
    status: RelationStatus | None = None


class RelationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    from_story_id: str
    to_story_id: str
    type: str
    description: str
    status: str
    origin: str
    created_at: datetime
