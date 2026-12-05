"""接口鉴权中间件：只认 Authorization: Bearer <API_TOKEN>。

设计约束（对应验收清单）：
1. API_TOKEN 为空 → 全部放行，行为与加鉴权之前完全一致；
2. 非空 → /api 与 /api/* 全部校验，唯独 /api/health 例外（探活不能被挡，
   否则容器健康检查直接判死）；
3. OPTIONS 预检无条件放行：浏览器预检请求不带 Authorization，拦了等于
   前端跨域全废；
4. 失败返回 401 + JSON（与 errors.py 同一套 {code, message, detail}），
   不返回 HTML、不做重定向；
5. 用 secrets.compare_digest 做定长比较，日志只记「缺头 / 头不对」，
   绝不打印 token 原文，也不回显请求里的值。

为什么是纯 ASGI 中间件而不是 BaseHTTPMiddleware：
后者会给每个响应套一层任务组，/api/generate 这种 SSE 长连接在客户端断开时
容易多出无关异常；纯 ASGI 直接透传，最省事也最不容易回归。
"""

import json
import logging
import secrets

from starlette.types import ASGIApp, Receive, Scope, Send

from .config import settings

logger = logging.getLogger("uvicorn.error")

# 免鉴权路径（比对前会去掉尾部斜杠）
_EXEMPT_PATHS = {"/api/health"}


def _is_api_path(path: str) -> bool:
    """/api 与 /api/xxx 才算 API；/apixxx 这类前缀巧合不算。"""
    return path == "/api" or path.startswith("/api/")


class ApiTokenMiddleware:
    """API_TOKEN 非空时校验 Bearer 头；为空时直接透传。"""

    def __init__(self, app: ASGIApp, token: str | None = None) -> None:
        self.app = app
        raw = settings.api_token if token is None else token
        self.token = (raw or "").strip()
        self._token_bytes = self.token.encode("utf-8")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not self.token:
            await self.app(scope, receive, send)
            return

        path: str = scope.get("path", "")
        method: str = scope.get("method", "")

        if method == "OPTIONS":
            # 预检不带 Authorization，必须放行；真正的请求还会再校验一次
            await self.app(scope, receive, send)
            return

        if not _is_api_path(path) or path.rstrip("/") in _EXEMPT_PATHS:
            await self.app(scope, receive, send)
            return

        provided = self._authorization_values(scope)
        if self._matches(provided):
            await self.app(scope, receive, send)
            return

        # 只记「为什么拒」，不记 token、不记请求头的值
        logger.warning(
            "auth rejected | method=%s | path=%s | reason=%s",
            method,
            path,
            "missing_header" if not provided else "invalid_credential",
        )
        await self._reject(send)

    @staticmethod
    def _authorization_values(scope: Scope) -> list[str]:
        values: list[str] = []
        for key, value in scope.get("headers") or []:
            if key.lower() == b"authorization":
                values.append(value.decode("latin-1").strip())
        return values

    def _matches(self, provided: list[str]) -> bool:
        """scheme 不区分大小写；令牌本体用 compare_digest 定长比较。"""
        for value in provided:
            scheme, _, credential = value.partition(" ")
            if scheme.lower() != "bearer":
                continue
            if secrets.compare_digest(credential.strip().encode("utf-8"), self._token_bytes):
                return True
        return False

    @staticmethod
    async def _reject(send: Send) -> None:
        body = json.dumps(
            {
                "code": "unauthorized",
                "message": "缺少或无效的访问令牌。",
                "detail": None,
            },
            ensure_ascii=False,
        ).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 401,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"content-length", str(len(body)).encode("ascii")),
                    (b"www-authenticate", b'Bearer realm="api"'),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})
