"""怪谈 / 元素 / 关系 的 REST 路由。

接口形状与前端 frontend/src/data/restRepository.ts 的 wire 类型一一对应。
"""

from uuid import uuid4

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import AppError
from ..models import MapPosition, Story, StoryElement, StoryRelation
from ..schemas import (
    ElementIn,
    ElementOut,
    ElementPatch,
    RelationIn,
    RelationOut,
    RelationPatch,
    StoryIn,
    StoryOut,
    StoryPatch,
)

router = APIRouter(tags=["stories"])


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4()}"


def _get_story_or_404(db: Session, story_id: str) -> Story:
    story = db.get(Story, story_id)
    if story is None:
        raise AppError("not_found", "怪谈不存在", status_code=404)
    return story


@router.get("/stories", response_model=list[StoryOut])
def list_stories(
    query: str | None = Query(default=None, description="标题/正文/摘要/标签 模糊匹配"),
    source_type: str | None = Query(default=None),
    limit: int | None = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[StoryOut]:
    stmt = select(Story)
    if source_type:
        stmt = stmt.where(Story.source_type == source_type)
    if query and query.strip():
        raw = query.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        like = f"%{raw}%"
        stmt = stmt.where(
            or_(
                Story.title.ilike(like, escape="\\"),
                Story.body.ilike(like, escape="\\"),
                Story.summary.ilike(like, escape="\\"),
                Story.tags.ilike(like, escape="\\"),
            )
        )
    stmt = stmt.order_by(Story.created_at.desc())
    if offset:
        stmt = stmt.offset(offset)
    if limit is not None:
        stmt = stmt.limit(limit)
    return [StoryOut.from_orm_story(s) for s in db.scalars(stmt).all()]


@router.post("/stories", response_model=StoryOut, status_code=status.HTTP_201_CREATED)
def create_story(payload: StoryIn, db: Session = Depends(get_db)) -> StoryOut:
    story = Story(
        id=_new_id("story"),
        title=payload.title,
        body=payload.body,
        summary=payload.summary,
        tags=",".join(t.strip() for t in payload.tags if t.strip()),
        source_type=payload.source_type,
        source_name=payload.source_name,
        ai_generated=payload.ai_generated,
        ai_model=payload.ai_model,
        parent_story_id=payload.parent_story_id,
        generation_id=payload.generation_id,
    )
    db.add(story)
    db.commit()
    db.refresh(story)
    return StoryOut.from_orm_story(story)


@router.get("/stories/{story_id}", response_model=StoryOut)
def get_story(story_id: str, db: Session = Depends(get_db)) -> StoryOut:
    return StoryOut.from_orm_story(_get_story_or_404(db, story_id))


@router.patch("/stories/{story_id}", response_model=StoryOut)
def update_story(story_id: str, payload: StoryPatch, db: Session = Depends(get_db)) -> StoryOut:
    story = _get_story_or_404(db, story_id)
    data = payload.model_dump(exclude_unset=True)
    if "tags" in data and data["tags"] is not None:
        data["tags"] = ",".join(t.strip() for t in data["tags"] if t.strip())
    if "title" in data and data["title"] is not None:
        data["title"] = data["title"].strip()
    for k, v in data.items():
        setattr(story, k, v)
    db.commit()
    db.refresh(story)
    return StoryOut.from_orm_story(story)


@router.delete("/stories/{story_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_story(story_id: str, db: Session = Depends(get_db)) -> Response:
    story = _get_story_or_404(db, story_id)
    # 元素随 cascade 删除；关系两端都要手工清理（没有 ORM 关系）
    db.query(StoryRelation).filter(
        or_(StoryRelation.from_story_id == story_id, StoryRelation.to_story_id == story_id)
    ).delete(synchronize_session=False)
    # 地图坐标也随怪谈删除（FK 是 CASCADE，这里显式清理作为双保险）
    db.query(MapPosition).filter(MapPosition.story_id == story_id).delete(synchronize_session=False)
    db.delete(story)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- 元素 ----------


@router.get("/elements", response_model=list[ElementOut])
def list_all_elements(
    story_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[ElementOut]:
    stmt = select(StoryElement)
    if story_id:
        stmt = stmt.where(StoryElement.story_id == story_id)
    stmt = stmt.order_by(StoryElement.created_at.asc())
    return [ElementOut.model_validate(e) for e in db.scalars(stmt).all()]


@router.get("/stories/{story_id}/elements", response_model=list[ElementOut])
def list_elements(story_id: str, db: Session = Depends(get_db)) -> list[ElementOut]:
    _get_story_or_404(db, story_id)
    stmt = (
        select(StoryElement)
        .where(StoryElement.story_id == story_id)
        .order_by(StoryElement.created_at.asc())
    )
    return [ElementOut.model_validate(e) for e in db.scalars(stmt).all()]


@router.post("/elements", response_model=ElementOut, status_code=status.HTTP_201_CREATED)
def create_element(payload: ElementIn, db: Session = Depends(get_db)) -> ElementOut:
    _get_story_or_404(db, payload.story_id)
    el = StoryElement(
        id=_new_id("el"),
        story_id=payload.story_id,
        kind=payload.kind,
        name=payload.name.strip(),
        normalized_name=payload.normalized_name.strip() or payload.name.strip(),
        description=payload.description,
        origin=payload.origin,
    )
    db.add(el)
    db.commit()
    db.refresh(el)
    return ElementOut.model_validate(el)


@router.patch("/elements/{element_id}", response_model=ElementOut)
def update_element(
    element_id: str, payload: ElementPatch, db: Session = Depends(get_db)
) -> ElementOut:
    el = db.get(StoryElement, element_id)
    if el is None:
        raise AppError("not_found", "元素不存在", status_code=404)
    data = payload.model_dump(exclude_unset=True)
    if "normalized_name" in data and data["normalized_name"] is not None:
        data["normalized_name"] = data["normalized_name"].strip()
    for k, v in data.items():
        setattr(el, k, v)
    if el.origin == "ai" and data:
        el.origin = "ai-edited"
    db.commit()
    db.refresh(el)
    return ElementOut.model_validate(el)


@router.delete("/elements/{element_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_element(element_id: str, db: Session = Depends(get_db)) -> Response:
    el = db.get(StoryElement, element_id)
    if el is None:
        raise AppError("not_found", "元素不存在", status_code=404)
    db.delete(el)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- 关系 ----------


@router.get("/relations", response_model=list[RelationOut])
def list_relations(
    story_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[RelationOut]:
    stmt = select(StoryRelation)
    if story_id:
        stmt = stmt.where(
            or_(StoryRelation.from_story_id == story_id, StoryRelation.to_story_id == story_id)
        )
    stmt = stmt.order_by(StoryRelation.created_at.desc())
    return [RelationOut.model_validate(r) for r in db.scalars(stmt).all()]


@router.post("/relations", response_model=RelationOut, status_code=status.HTTP_201_CREATED)
def create_relation(payload: RelationIn, db: Session = Depends(get_db)) -> RelationOut:
    if payload.from_story_id == payload.to_story_id:
        raise AppError("self_relation", "不能把怪谈关联到它自己", status_code=400)
    _get_story_or_404(db, payload.from_story_id)
    _get_story_or_404(db, payload.to_story_id)

    exists = db.scalar(
        select(StoryRelation).where(
            StoryRelation.from_story_id == payload.from_story_id,
            StoryRelation.to_story_id == payload.to_story_id,
            StoryRelation.type == payload.type,
        )
    )
    if exists is not None:
        raise AppError("duplicate_relation", "这条关系已经存在", status_code=409)

    rel = StoryRelation(
        id=_new_id("rel"),
        from_story_id=payload.from_story_id,
        to_story_id=payload.to_story_id,
        type=payload.type,
        description=payload.description,
        status=payload.status,
        origin=payload.origin,
    )
    db.add(rel)
    db.commit()
    db.refresh(rel)
    return RelationOut.model_validate(rel)


@router.patch("/relations/{relation_id}", response_model=RelationOut)
def update_relation(
    relation_id: str, payload: RelationPatch, db: Session = Depends(get_db)
) -> RelationOut:
    rel = db.get(StoryRelation, relation_id)
    if rel is None:
        raise AppError("not_found", "关系不存在", status_code=404)
    data = payload.model_dump(exclude_unset=True)
    if "type" in data and data["type"] is not None and data["type"] != rel.type:
        exists = db.scalar(
            select(StoryRelation).where(
                StoryRelation.from_story_id == rel.from_story_id,
                StoryRelation.to_story_id == rel.to_story_id,
                StoryRelation.type == data["type"],
                StoryRelation.id != relation_id,
            )
        )
        if exists is not None:
            raise AppError("duplicate_relation", "这条关系已经存在", status_code=409)
    for k, v in data.items():
        setattr(rel, k, v)
    db.commit()
    db.refresh(rel)
    return RelationOut.model_validate(rel)


@router.delete("/relations/{relation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_relation(relation_id: str, db: Session = Depends(get_db)) -> Response:
    rel = db.get(StoryRelation, relation_id)
    if rel is None:
        raise AppError("not_found", "关系不存在", status_code=404)
    db.delete(rel)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
