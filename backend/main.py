"""Kaidan Creator 后端入口。

启动：uvicorn main:app --reload --port 8000
监听地址/端口/日志级别读 HOST / PORT / LOG_LEVEL，缺省仍是 127.0.0.1:8000。
"""

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.auth import ApiTokenMiddleware
from app.config import settings
from app.errors import (
    AppError,
    app_error_handler,
    http_error_handler,
    unhandled_error_handler,
    validation_error_handler,
)
from app.db import Base, SessionLocal, engine
from app.models import GenerationRun, utcnow
from app.routers import ai, health, map_positions, stories

@asynccontextmanager
async def lifespan(_app: FastAPI):
    """阶段 C：直接建表。阶段 D 引入迁移后再换成 Alembic。"""
    Base.metadata.create_all(bind=engine)
    # 清理上次异常退出遗留的 running 生成记录
    with SessionLocal() as db:
        db.query(GenerationRun).filter(GenerationRun.status == "running").update(
            {
                GenerationRun.status: "stopped",
                GenerationRun.error: "服务重启，生成已中断",
                GenerationRun.finished_at: utcnow(),
            },
            synchronize_session=False,
        )
        db.commit()
    logging.getLogger("uvicorn.error").info(
        "kaidan backend ready | db=%s | cors=%s | ai_key=%s | api_auth=%s",
        settings.sqlite_file,
        ",".join(settings.cors_origin_list) or "(none)",
        "configured" if settings.openai_api_key.strip() else "not-configured",
        # 只报开关状态，绝不报 token 本身
        "enabled" if settings.api_token.strip() else "disabled",
    )
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

# 鉴权先加、CORS 后加：Starlette 的 add_middleware 是插到列表最前面，后加的在更外层。
# 这样 CORS 在最外层，401 响应也会带上 access-control-allow-origin，
# 浏览器能读到状态码，而不是把 401 报成跨域错误。
# OPTIONS 预检由最外层 CORS 直接应答，不会进鉴权。
app.add_middleware(ApiTokenMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(StarletteHTTPException, http_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(Exception, unhandled_error_handler)


app.include_router(health.router, prefix="/api")
app.include_router(stories.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
app.include_router(map_positions.router, prefix="/api")


def _argv_value(flag: str) -> str | None:
    """取 --flag value 或 --flag=value 的值；没给返回 None。"""
    argv = os.sys.argv[1:]
    for i, arg in enumerate(argv):
        if arg == flag and i + 1 < len(argv):
            return argv[i + 1]
        if arg.startswith(f"{flag}="):
            return arg.split("=", 1)[1]
    return None


def _uvicorn_overrides() -> dict:
    """命令行显式给的参数优先，没给就吃环境变量。

    uvicorn.run() 不会自己去读 sys.argv，所以命令行值必须在这里手动取出来传进去；
    否则 python main.py --port 8124 会被静默忽略，仍然监听 PORT。
    """
    overrides: dict = {}
    host = _argv_value("--host")
    port = _argv_value("--port")
    log_level = _argv_value("--log-level")
    overrides["host"] = host if host is not None else settings.host
    overrides["port"] = int(port) if port is not None else settings.port
    overrides["log_level"] = (
        log_level.lower() if log_level is not None else settings.log_level_upper.lower()
    )
    return overrides


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", reload=settings.debug, **_uvicorn_overrides())
