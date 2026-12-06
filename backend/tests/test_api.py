"""Backend API integration tests using stdlib unittest + asyncio ASGI calls."""

import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TMP_DIR.name) / 'test_kaidan.db'}"
os.environ["DATABASE_PATH"] = str(Path(_TMP_DIR.name) / "test_kaidan.db")
os.environ["AI_SETTINGS_PATH"] = str(Path(_TMP_DIR.name) / "ai_settings.json")
os.environ["API_TOKEN"] = ""
os.environ["OPENAI_API_KEY"] = ""

from app.auth import ApiTokenMiddleware  # noqa: E402
from app.db import Base, engine  # noqa: E402
from main import app  # noqa: E402


async def _asgi_request(
    asgi_app,
    method: str,
    path: str,
    body: dict | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], object]:
    raw_body = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else b""
    req_headers: list[tuple[bytes, bytes]] = []
    if body is not None:
        req_headers.append((b"content-type", b"application/json"))
        req_headers.append((b"content-length", str(len(raw_body)).encode("ascii")))
    for k, v in (headers or {}).items():
        req_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))

    path_only, _, query_string = path.partition("?")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path_only,
        "raw_path": path_only.encode("ascii"),
        "query_string": query_string.encode("ascii"),
        "headers": req_headers,
        "client": ("127.0.0.1", 12345),
        "server": ("127.0.0.1", 8000),
    }

    sent_once = False

    async def receive():
        nonlocal sent_once
        if not sent_once:
            sent_once = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        return {"type": "http.disconnect"}

    status_code = 500
    resp_headers: dict[str, str] = {}
    chunks: list[bytes] = []

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
            for k, v in message.get("headers", []):
                resp_headers[k.decode("latin-1").lower()] = v.decode("latin-1")
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await asgi_app(scope, receive, send)
    raw_resp = b"".join(chunks).decode("utf-8")
    parsed: object = None
    if raw_resp.strip():
        try:
            parsed = json.loads(raw_resp)
        except json.JSONDecodeError:
            parsed = raw_resp
    return status_code, resp_headers, parsed


def call(method: str, path: str, body: dict | None = None, headers: dict[str, str] | None = None):
    return asyncio.run(_asgi_request(app, method, path, body=body, headers=headers))


class BackendApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        Base.metadata.create_all(bind=engine)

    @classmethod
    def tearDownClass(cls) -> None:
        engine.dispose()
        _TMP_DIR.cleanup()

    def setUp(self) -> None:
        status, _, stories = call("GET", "/api/stories")
        self.assertEqual(status, 200)
        for s in stories:
            call("DELETE", f"/api/stories/{s['id']}")
        call("DELETE", "/api/map-positions")

    def test_health_ok(self) -> None:
        status, _, data = call("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(data["status"], "ok")
        self.assertTrue(data["database"]["ok"])

    def test_story_crud_search_escape_and_cascade(self) -> None:
        s1_code, _, s1 = call(
            "POST",
            "/api/stories",
            {
                "title": "100%怪谈_甲",
                "body": "正文里包含百分号 100% 和下划线。",
                "tags": ["都市传说"],
                "source_type": "manual",
                "parent_story_id": "story_parent_0",
                "generation_id": "gen_0",
            },
        )
        self.assertEqual(s1_code, 201)
        self.assertEqual(s1["parent_story_id"], "story_parent_0")
        self.assertEqual(s1["generation_id"], "gen_0")

        s2_code, _, s2 = call(
            "POST",
            "/api/stories",
            {"title": "普通怪谈乙", "body": "不包含特殊符号的正文。"},
        )
        self.assertEqual(s2_code, 201)

        # LIKE 通配符转义：搜 "%" 只命中真正包含 "%" 的那篇
        q_code, _, matched = call("GET", "/api/stories?query=%25")
        self.assertEqual(q_code, 200)
        self.assertEqual([s["id"] for s in matched], [s1["id"]])

        # 元素 + 批量查询 + 编辑（ai -> ai-edited）
        e_code, _, el = call(
            "POST",
            "/api/elements",
            {"story_id": s1["id"], "kind": "place", "name": "无人站", "origin": "ai"},
        )
        self.assertEqual(e_code, 201)
        self.assertEqual(el["normalized_name"], "无人站")
        self.assertEqual(el["origin"], "ai")

        all_els_code, _, all_els = call("GET", "/api/elements")
        self.assertEqual(all_els_code, 200)
        self.assertEqual([e["id"] for e in all_els], [el["id"]])

        ep_code, _, el_patched = call(
            "PATCH",
            f"/api/elements/{el['id']}",
            {"name": "旧无人站", "description": "午夜停靠"},
        )
        self.assertEqual(ep_code, 200)
        self.assertEqual(el_patched["name"], "旧无人站")
        self.assertEqual(el_patched["origin"], "ai-edited")

        # 分页参数
        p_code, _, paged = call("GET", "/api/stories?limit=1&offset=1")
        self.assertEqual(p_code, 200)
        self.assertEqual(len(paged), 1)

        r_self, _, _ = call(
            "POST",
            "/api/relations",
            {"from_story_id": s1["id"], "to_story_id": s1["id"], "type": "manual"},
        )
        self.assertEqual(r_self, 400)

        r_code, _, rel = call(
            "POST",
            "/api/relations",
            {
                "from_story_id": s1["id"],
                "to_story_id": s2["id"],
                "type": "derived",
                "status": "ai-suggested",
                "origin": "ai",
            },
        )
        self.assertEqual(r_code, 201)
        self.assertEqual(rel["status"], "ai-suggested")

        rp_code, _, rel_patched = call(
            "PATCH",
            f"/api/relations/{rel['id']}",
            {"status": "confirmed", "description": "人工核实衍生"},
        )
        self.assertEqual(rp_code, 200)
        self.assertEqual(rel_patched["status"], "confirmed")
        self.assertEqual(rel_patched["description"], "人工核实衍生")

        r_dup, _, _ = call(
            "POST",
            "/api/relations",
            {"from_story_id": s1["id"], "to_story_id": s2["id"], "type": "derived"},
        )
        self.assertEqual(r_dup, 409)

        m_code, _, m_rows = call(
            "PUT",
            "/api/map-positions",
            {
                "positions": [
                    {"story_id": s2["id"], "x": 20.0, "y": 30.0},
                    {"story_id": s1["id"], "x": 10.0, "y": 5.0},
                    {"story_id": "story_missing", "x": 99.0, "y": 99.0},
                ]
            },
        )
        self.assertEqual(m_code, 200)
        self.assertEqual([r["story_id"] for r in m_rows], sorted([s1["id"], s2["id"]]))

        # 删除 s1，验证关系和坐标级联清理
        d_code, _, _ = call("DELETE", f"/api/stories/{s1['id']}")
        self.assertEqual(d_code, 204)

        _, _, rels_left = call("GET", "/api/relations")
        self.assertEqual(rels_left, [])
        _, _, pos_left = call("GET", "/api/map-positions")
        self.assertEqual([r["story_id"] for r in pos_left], [s2["id"]])

    def test_ai_settings_validation_and_atomic_save(self) -> None:
        bad_url, _, _ = call("PATCH", "/api/settings/ai", {"base_url": "ftp://invalid"})
        self.assertEqual(bad_url, 422)

        bad_tokens, _, _ = call("PATCH", "/api/settings/ai", {"max_tokens": 128})
        self.assertEqual(bad_tokens, 422)

        ok_code, _, updated = call(
            "PATCH",
            "/api/settings/ai",
            {
                "base_url": "https://api.example.com/v1",
                "model": "gpt-4o-mini",
                "max_tokens": 256,
                "timeout_seconds": 600,
            },
        )
        self.assertEqual(ok_code, 200)
        self.assertEqual(updated["max_tokens"], 256)
        self.assertEqual(updated["timeout_seconds"], 600)

        saved_file = Path(os.environ["AI_SETTINGS_PATH"])
        self.assertTrue(saved_file.exists())
        self.assertEqual(json.loads(saved_file.read_text(encoding="utf-8"))["max_tokens"], 256)

    def test_api_token_middleware(self) -> None:
        protected = ApiTokenMiddleware(app, token="secret-test-token-1234")
        s_health, _, _ = asyncio.run(_asgi_request(protected, "GET", "/api/health"))
        self.assertEqual(s_health, 200)

        s_unauth, _, err = asyncio.run(_asgi_request(protected, "GET", "/api/stories"))
        self.assertEqual(s_unauth, 401)
        self.assertEqual(err["code"], "unauthorized")

        s_bad, _, _ = asyncio.run(
            _asgi_request(protected, "GET", "/api/stories", headers={"Authorization": "Bearer wrong"})
        )
        self.assertEqual(s_bad, 401)

        s_ok, _, _ = asyncio.run(
            _asgi_request(
                protected,
                "GET",
                "/api/stories",
                headers={"Authorization": "Bearer secret-test-token-1234"},
            )
        )
        self.assertEqual(s_ok, 200)


if __name__ == "__main__":
    unittest.main()
