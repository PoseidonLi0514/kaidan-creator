"""探索地图坐标路由。

契约（前端 frontend/src/data/restRepository.ts 已写死，不得改名）：
  GET    /api/map-positions -> [{story_id, x, y}]，按 story_id 升序
  PUT    /api/map-positions body {"positions": [...]} -> 整体覆盖写入
  DELETE /api/map-positions -> 清空

关于 PUT 里出现不存在的 story_id：直接返回 404 会让前端 isMissingRoute() 把
它当成「后端没有这个路由」，静默回落到 localStorage 并把说明改回
「坐标暂存在这台浏览器」—— 那是可见的回归。所以这里改为丢弃这些行、
只写存在的，响应体如实返回真正落库的行。
"""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import MapPosition, Story
from ..schemas import MapPositionIn, MapPositionOut, MapPositionPut

router = APIRouter(tags=["map"])


def _list_sorted(db: Session) -> list[MapPositionOut]:
    stmt = select(MapPosition).order_by(MapPosition.story_id.asc())
    return [MapPositionOut.model_validate(row) for row in db.scalars(stmt).all()]


@router.get("/map-positions", response_model=list[MapPositionOut])
def list_map_positions(db: Session = Depends(get_db)) -> list[MapPositionOut]:
    return _list_sorted(db)


@router.put("/map-positions", response_model=list[MapPositionOut])
def save_map_positions(payload: MapPositionPut, db: Session = Depends(get_db)) -> list[MapPositionOut]:
    # 整体覆盖：先清表再写，不做增量合并。同一 story_id 重复出现时保留最后一次。
    dedup: dict[str, MapPositionIn] = {}
    for p in payload.positions:
        dedup[p.story_id] = p

    # 只写真实存在的怪谈：并发删除留下的孤儿 id 直接丢弃，避免 FK 报错打断整次写入
    existing: set[str] = set()
    if dedup:
        existing = set(db.scalars(select(Story.id).where(Story.id.in_(dedup.keys()))).all())

    db.query(MapPosition).delete(synchronize_session=False)
    for story_id, p in dedup.items():
        if story_id in existing:
            db.add(MapPosition(story_id=story_id, x=p.x, y=p.y))
    db.commit()
    return _list_sorted(db)


@router.delete("/map-positions", status_code=status.HTTP_204_NO_CONTENT)
def clear_map_positions(db: Session = Depends(get_db)) -> Response:
    db.query(MapPosition).delete(synchronize_session=False)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
