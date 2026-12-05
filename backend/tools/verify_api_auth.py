"""接口鉴权实测脚本（不碰前端、不碰 AI）。

用法：
  # A. 未设 API_TOKEN
  ./.venv/Scripts/python.exe main.py --port 8121
  ./.venv/Scripts/python.exe tools/verify_api_auth.py --mode off --base http://127.0.0.1:8121

  # B. 设了 API_TOKEN
  API_TOKEN=<token> ./.venv/Scripts/python.exe main.py --port 8122
  ./.venv/Scripts/python.exe tools/verify_api_auth.py --mode on --base http://127.0.0.1:8122 --token <token>

--mode off：只验「不设令牌时行为不变」；--mode on：验 401/200 + 预检。
脚本只用标准库，失败会以退出码 1 结束，方便进 CI。
"""

import argparse
import json
import sys
import urllib.error
import urllib.request

ORIGIN = "http://localhost:5173"


def call(method: str, url: str, headers: dict | None = None):
    req = urllib.request.Request(url, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            raw = res.read().decode("utf-8")
            return res.status, dict(res.headers), raw
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8")


def body_of(raw: str):
    try:
        return json.loads(raw)
    except Exception:  # noqa: BLE001
        return raw[:120]


results: list[tuple[bool, str]] = []


def check(ok: bool, label: str, detail: str) -> None:
    results.append((ok, label))
    print(f"  [{'PASS' if ok else 'FAIL'}] {label} -> {detail}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["off", "on"], required=True)
    ap.add_argument("--base", default="http://127.0.0.1:8000")
    ap.add_argument("--token", default="")
    args = ap.parse_args()
    base = args.base.rstrip("/")

    if args.mode == "off":
        print("=" * 70)
        print("A. 未设 API_TOKEN：所有接口应与加鉴权前一致")
        s, h, raw = call("GET", base + "/api/health")
        check(s == 200, "GET /api/health", f"HTTP {s} {body_of(raw) if s != 200 else ''}")
        s, h, raw = call("GET", base + "/api/stories")
        check(s == 200, "GET /api/stories（无头）", f"HTTP {s} {type(body_of(raw)).__name__}")
        s, h, raw = call("GET", base + "/api/map-positions")
        check(s == 200, "GET /api/map-positions（无头）", f"HTTP {s}")
        s, h, raw = call("GET", base + "/api/settings/ai")
        check(s == 200, "GET /api/settings/ai（无头）", f"HTTP {s}")
    else:
        print("=" * 70)
        print("B. 设了 API_TOKEN")
        good = {"Authorization": f"Bearer {args.token}"}

        s, h, raw = call("GET", base + "/api/stories")
        body = body_of(raw)
        check(
            s == 401 and isinstance(body, dict) and body.get("code") == "unauthorized",
            "无头 GET /api/stories -> 401 JSON",
            f"HTTP {s} {body}",
        )
        check(
            h.get("content-type", "").startswith("application/json"),
            "401 是 JSON 不是 HTML/重定向",
            f"content-type={h.get('content-type')}",
        )

        s, h, raw = call("GET", base + "/api/stories", {"Authorization": "Bearer wrong-token"})
        check(s == 401, "错头 -> 401", f"HTTP {s} {body_of(raw)}")

        s, h, raw = call("GET", base + "/api/stories", {"Authorization": f"Basic {args.token}"})
        check(s == 401, "错 scheme（Basic）-> 401", f"HTTP {s}")

        s, h, raw = call("GET", base + "/api/stories", good)
        check(s == 200, "对头 -> 200", f"HTTP {s} items={len(body_of(raw)) if isinstance(body_of(raw), list) else '?'}")

        s, h, raw = call("POST", base + "/api/stories", {"Authorization": "Bearer wrong-token"})
        check(s == 401, "写接口错头 -> 401", f"HTTP {s}")

        s, h, raw = call("GET", base + "/api/health")
        check(s == 200, "/api/health 无头也放行", f"HTTP {s}")

        s, h, raw = call(
            "OPTIONS",
            base + "/api/stories",
            {
                "Origin": ORIGIN,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        allow_origin = h.get("access-control-allow-origin")
        check(
            s == 200 and allow_origin == ORIGIN,
            "OPTIONS 预检 200 + allow-origin",
            f"HTTP {s} allow-origin={allow_origin} allow-headers={h.get('access-control-allow-headers')}",
        )

        # 裸 OPTIONS（不带预检头）在改动前就是 405，那是路由层的行为，与鉴权无关；
        # 这里验的是浏览器真正发出的预检。
        s, h, raw = call(
            "OPTIONS",
            base + "/api/health",
            {
                "Origin": ORIGIN,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        check(
            s == 200 and h.get("access-control-allow-origin") == ORIGIN,
            "OPTIONS 预检 /api/health 200 + allow-origin",
            f"HTTP {s} allow-origin={h.get('access-control-allow-origin')}",
        )

    failed = [label for ok, label in results if not ok]
    print("=" * 70)
    print(f"结果：{len(results) - len(failed)}/{len(results)} 通过")
    if failed:
        for label in failed:
            print(f"  FAILED: {label}")
        return 1
    print("全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
