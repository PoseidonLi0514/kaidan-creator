from datetime import datetime, timezone

from fastapi import APIRouter
from sqlalchemy import text

from ..config import settings
from ..db import SessionLocal

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict:
    """健康检查：同时探测数据库连通性，方便部署后一眼确认。"""
    db_ok = True
    db_error = None
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001 - 健康检查需要吞掉具体异常并回显
        db_ok = False
        db_error = str(exc)

    return {
        "status": "ok" if db_ok else "degraded",
        "service": settings.app_name,
        "version": settings.app_version,
        "database": {"ok": db_ok, "error": db_error},
        "time": datetime.now(timezone.utc).isoformat(),
    }
