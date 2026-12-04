"""ORM 模型。

硬约束：Story.body 保存导入时的原文，任何解析/生成流程都不得覆盖它。
AI 产出的内容只写 StoryElement / StoryRelation，并带 origin='ai' 标记。
"""

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, UniqueConstraint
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
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # 'user' 手工录入 / 'ai' AI 解析产出。界面据此区分，不冒充。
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
