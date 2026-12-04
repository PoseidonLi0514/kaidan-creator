"""本地 OpenAI 兼容桩，仅供开发/验收测试使用，不属于产品代码。

它实现 /v1/chat/completions 的最小协议（含 stream=true），
用来在没有真实密钥的环境里验证解析、生成、流式、中断、错误处理。

运行：python tools/mock_openai.py 8765
然后：OPENAI_BASE_URL=http://127.0.0.1:8765/v1 OPENAI_API_KEY=test-key
"""

from __future__ import annotations

import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# 一个刻意「先给坏输出、再给好输出」的开关，用来验证解析重试
BAD_FIRST = {"count": 0}

ANALYZE_OK = {
    "summary": "深夜加班的人走消防通道上楼，听见多出一双脚步声。",
    "tags": ["都市", "楼梯", "脚步声", "禁忌"],
    "elements": [
        {
            "kind": "place",
            "name": "十九楼消防通道",
            "normalized_name": "消防通道",
            "description": "电梯凌晨停运后唯一的上下楼路径",
        },
        {
            "kind": "rule",
            "name": "听见多余脚步声不许回头",
            "normalized_name": "不许回头",
            "description": "回头的人次日被发现躺在下一层",
        },
        {
            "kind": "motif",
            "name": "数数",
            "normalized_name": "数数",
            "description": "用数台阶确认身后多了一个人",
        },
    ],
}

STORY_TEXT = """你数到第十七下的时候，听见了第十八下。

不是你的。走廊尽头的声控灯亮了一格，又灭了。你站在原地，把呼吸压到最轻，
听见身后那双鞋跟你的节奏完全一致——你停，它也停；你走，它慢半步跟上。

老周说过，走楼梯听见多出来的脚步声，千万别回头。
回头的人第二天会被发现躺在下一层，脸朝上，鞋摆得整整齐齐。

你继续往上。脚步声也跟着。一直到你推开十九楼的安全门，
门在你身后合上，走廊的灯全亮着，一个人也没有。

第二天你在楼梯口看见一双布鞋，鞋尖朝着楼上。
"""


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:  # 安静点
        sys.stderr.write("[mock] " + (fmt % args) + "\n")

    def _read_body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        # 调用方可能是 GBK 终端里的 curl，别让桩崩掉
        for enc in ("utf-8", "gbk", "latin-1"):
            try:
                return json.loads(raw.decode(enc))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
        return {}

    def _json(self, payload: dict, status: int = 200) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self) -> None:  # noqa: N802
        if not self.path.startswith("/v1/chat/completions"):
            self._json({"error": {"message": "not found"}}, 404)
            return

        body = self._read_body()
        auth = self.headers.get("Authorization") or ""
        if not auth.startswith("Bearer ") or len(auth) < 12:
            self._json({"error": {"message": "invalid api key"}}, 401)
            return

        messages = body.get("messages") or []
        system = next((m.get("content", "") for m in messages if m.get("role") == "system"), "")
        is_stream = bool(body.get("stream"))

        if "怪谈文本分析员" in system:
            self._handle_analyze(messages)
        elif is_stream:
            self._handle_stream()
        else:
            self._json(self._completion("可用"))

    def _completion(self, text: str) -> dict:
        return {
            "id": "chatcmpl-mock",
            "object": "chat.completion",
            "created": int(time.time()),
            "model": "mock-model",
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": text},
                    "finish_reason": "stop",
                }
            ],
            "usage": {"prompt_tokens": 10, "completion_tokens": 20, "total_tokens": 30},
        }

    def _handle_analyze(self, messages: list[dict]) -> None:
        """第一次故意返回坏 JSON，验证前端/后端会重试。"""
        BAD_FIRST["count"] += 1
        if BAD_FIRST["count"] == 1:
            self._json(self._completion("好的，我来分析一下这篇怪谈：它的核心是脚步声。"))
            return
        self._json(self._completion(json.dumps(ANALYZE_OK, ensure_ascii=False)))

    def _write_chunk(self, data: bytes) -> None:
        """HTTP/1.1 chunked 编码的一帧。少了它客户端无法判断流何时结束。"""
        self.wfile.write(f"{len(data):X}\r\n".encode("ascii"))
        self.wfile.write(data)
        self.wfile.write(b"\r\n")
        self.wfile.flush()

    def _handle_stream(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()

        # 按固定长度切块，模拟真实流式的节奏
        chunk_size = 12
        for i in range(0, len(STORY_TEXT), chunk_size):
            piece = STORY_TEXT[i : i + chunk_size]
            payload = {
                "id": "chatcmpl-mock",
                "object": "chat.completion.chunk",
                "created": int(time.time()),
                "model": "mock-model",
                "choices": [{"index": 0, "delta": {"content": piece}, "finish_reason": None}],
            }
            self._write_chunk(f"data: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8"))
            time.sleep(0.02)

        done = {
            "id": "chatcmpl-mock",
            "object": "chat.completion.chunk",
            "created": int(time.time()),
            "model": "mock-model",
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
        }
        self._write_chunk(f"data: {json.dumps(done, ensure_ascii=False)}\n\n".encode("utf-8"))
        self._write_chunk(b"data: [DONE]\n\n")
        self.wfile.write(b"0\r\n\r\n")
        self.wfile.flush()


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    sys.stderr.write(f"[mock] listening on http://127.0.0.1:{port}/v1\n")
    server.serve_forever()


if __name__ == "__main__":
    main()
