#!/usr/bin/env python
"""分级等值线验收数据种子：8 篇（楔形验收）/ 55 篇（分级验收）。

用法: python seed_grade_test.py <数量> <标题前缀> <id列表输出文件>
簇内链式相连 + 两处跨簇桥接，让密度场出现疏密差。
"""
import json
import sys
import urllib.request

BASE = "http://127.0.0.1:8000"


def post(path, payload):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        body = resp.read().decode("utf-8")
        return json.loads(body) if body else None


def main():
    n = int(sys.argv[1])
    prefix = sys.argv[2]
    out = sys.argv[3]
    ids = []
    for i in range(1, n + 1):
        title = prefix + format(i, "03d")
        story = post("/api/stories", {"title": title, "body": "分级等值线验收数据 " + title})
        ids.append(story["id"])
    m = len(ids) - 1
    for k in range(m):
        post("/api/relations", {"from_story_id": ids[k], "to_story_id": ids[k + 1], "type": "manual"})
    for b in (n // 3, 2 * n // 3):
        if b + 4 < len(ids):
            post("/api/relations", {"from_story_id": ids[b], "to_story_id": ids[b + 4], "type": "manual"})
    with open(out, "w", encoding="utf-8") as f:
        f.write("\n".join(ids) + "\n")
    print("seeded", n, "stories")


if __name__ == "__main__":
    main()
