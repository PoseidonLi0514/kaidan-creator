"""ORM 模型。

硬约束：Story.body 保存导入时的原文，任何解析/生成流程都不得覆盖它。
AI 产出的内容只写 StoryElement / StoryRelation，并带 origin='ai' 标记。
"""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Story(Base):
    __tablename__ = "stories"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    # 原文：入库后不再被任何流程改写
    body: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # 逗号分隔，读出来转 list
    tags: Mapped[str] = mapped_column(Text, default="", nullable=False)
    source_type: Mapped[str] = mapped_column(String(32), default="manual", nullable=False)
    source_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    ai_generated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    ai_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # AI 生成时记录父级怪谈与生成批次，用于追溯来源
    parent_story_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    generation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    elements: Mapped[list["StoryElement"]] = relationship(
        back_populates="story", cascade="all, delete-orphan", lazy="selectin"
    )

    @property
    def tag_list(self) -> list[str]:
        return [t for t in (self.tags or "").split(",") if t]


class StoryElement(Base):
    __tablename__ = "story_elements"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    story_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("stories.id", ondelete="CASCADE"), index=True, nullable=False
    )
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    # 标准化名称：跨怪谈合并同一元素时用，原始 name 始终保留
    normalized_name: Mapped[str] = mapped_column(String(300), default="", nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # 'user' 手工录入 / 'ai' AI 解析产出 / 'ai-edited' AI 产出后经人工修改
    origin: Mapped[str] = mapped_column(String(16), default="user", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    story: Mapped[Story] = relationship(back_populates="elements")


class StoryRelation(Base):
    __tablename__ = "story_relations"
    __table_args__ = (UniqueConstraint("from_story_id", "to_story_id", "type", name="uq_relation"),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    from_story_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("stories.id", ondelete="CASCADE"), index=True, nullable=False
    )
    to_story_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("stories.id", ondelete="CASCADE"), index=True, nullable=False
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # 'confirmed' 用户确认 / 'ai-suggested' AI 推测未确认
    status: Mapped[str] = mapped_column(String(16), default="confirmed", nullable=False)
    origin: Mapped[str] = mapped_column(String(16), default="user", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class MapPosition(Base):
    """探索地图坐标：每篇怪谈在世界画布上的固定位置。

    story_id 既是主键也是外键（stories.id, ondelete=CASCADE）——
    怪谈被删除时坐标行随之消失；x/y 是虚拟世界坐标，不是屏幕像素。
    """

    __tablename__ = "map_positions"

    story_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("stories.id", ondelete="CASCADE"), primary_key=True
    )
    x: Mapped[float] = mapped_column(Float, nullable=False)
    y: Mapped[float] = mapped_column(Float, nullable=False)


class GenerationRun(Base):
    """一次 AI 生成的完整记录：模型、提示词版本、参数、来源、产出。

    生成文本先落在这里，用户点「保存为怪谈」才转成 Story —— 避免 AI 草稿
    未经确认就混进档案馆。
    """

    __tablename__ = "generation_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    mode: Mapped[str] = mapped_column(String(32), nullable=False)
    # 逗号分隔的 story id
    source_story_ids: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # 逗号分隔的 element id（指定元素模式）
    source_element_ids: Mapped[str] = mapped_column(Text, default="", nullable=False)
    instruction: Mapped[str] = mapped_column(Text, default="", nullable=False)

    model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    temperature: Mapped[float] = mapped_column(Float, default=0.9, nullable=False)
    max_tokens: Mapped[int] = mapped_column(Integer, default=2000, nullable=False)

    status: Mapped[str] = mapped_column(String(16), default="running", nullable=False)
    output: Mapped[str] = mapped_column(Text, default="", nullable=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    # 保存为怪谈后回填
    story_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
