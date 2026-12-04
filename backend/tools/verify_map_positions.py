"""map-positions 三接口 + 级联删除 的本地实测脚本（不打前端、不碰 AI）。

用法：先在 8100 端口起后端，然后
  ./.venv/Scripts/python.exe tools/verify_map_positions.py
"""

import json
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"


def call(method: str, path: str, payload=None):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        BASE + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            raw = res.read().decode("utf-8")
            return res.status, (json.loads(raw) if raw.strip() else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        return e.code, (json.loads(raw) if raw.strip() else None)


def show(label: str, status: int, body) -> None:
    print(f"{label}\n  HTTP {status}\n  {json.dumps(body, ensure_ascii=False)}")


print("=" * 70)
print("0. 准备：建两篇测试怪谈")
s1_status, s1 = call("POST", "/api/stories", {"title": "测试怪谈甲", "body": "这是测试怪谈甲的正文。"})
s2_status, s2 = call("POST", "/api/stories", {"title": "测试怪谈乙", "body": "这是测试怪谈乙的正文。"})
print(f"  story甲 {s1_status} -> {s1['id']}")
print(f"  story乙 {s2_status} -> {s2['id']}")
id1, id2 = s1["id"], s2["id"]

print("=" * 70)
print("1. GET /api/map-positions （初始，应为空数组）")
show("GET /api/map-positions", *call("GET", "/api/map-positions"))

print("=" * 70)
print("2. PUT /api/map-positions （整体覆盖写入两条，故意乱序）")
payload = {
    "positions": [
        {"story_id": id2, "x": 240.5, "y": -180.25},
        {"story_id": id1, "x": 120.0, "y": 64.75},
    ]
}
show("PUT /api/map-positions", *call("PUT", "/api/map-positions", payload))

print("=" * 70)
print("3. GET /api/map-positions （应返回 2 条，按 story_id 升序）")
status, rows = call("GET", "/api/map-positions")
show("GET /api/map-positions", status, rows)
ids = [r["story_id"] for r in rows]
print(f"  升序校验: {'PASS' if ids == sorted(ids) else 'FAIL'} -> {ids}")

print("=" * 70)
print("4. PUT 再写一次（只留 1 条，验证「整体覆盖」而不是追加）")
show("PUT /api/map-positions", *call("PUT", "/api/map-positions", {"positions": [{"story_id": id1, "x": 7.0, "y": 8.0}]}))
show("GET /api/map-positions", *call("GET", "/api/map-positions"))

print("=" * 70)
print("5. PUT 含不存在的 story_id （丢弃孤儿行，200 且只回真正落库的行）")
print("   理由：前端 isMissingRoute() 把 404 当成「后端没这个路由」，会静默回退 localStorage")
show(
    "PUT /api/map-positions",
    *call(
        "PUT",
        "/api/map-positions",
        {"positions": [{"story_id": "story_不存在", "x": 1, "y": 2}, {"story_id": id1, "x": 3, "y": 4}]},
    ),
)

print("=" * 70)
print("6. 重新写入两条，然后 DELETE 一篇怪谈，验证坐标级联删除")
call("PUT", "/api/map-positions", payload)
show("PUT /api/map-positions (reset)", *call("GET", "/api/map-positions"))
status, _ = call("DELETE", f"/api/stories/{id2}")
print(f"DELETE /api/stories/{id2} -> HTTP {status}")
show("GET /api/map-positions (删乙之后)", *call("GET", "/api/map-positions"))
status, rows = call("GET", "/api/map-positions")
left = [r["story_id"] for r in rows]
print(f"  级联校验: {'PASS' if id2 not in left and id1 in left else 'FAIL'}")

print("=" * 70)
print("7. DELETE /api/map-positions （清空）")
status, body = call("DELETE", "/api/map-positions")
print(f"DELETE /api/map-positions -> HTTP {status} body={body}")
show("GET /api/map-positions (清空后)", *call("GET", "/api/map-positions"))

print("=" * 70)
print("8. 清理测试数据")
call("DELETE", f"/api/stories/{id1}")
print("  done")
