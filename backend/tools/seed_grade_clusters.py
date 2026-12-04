#!/usr/bin/env python
"""分级验收数据（簇状）：让密度场出现真实的疏密差，用来检验 /map 分级上色。

用法: python seed_grade_clusters.py <总篇数> <簇数> <标题前缀>
每簇内部两两密连（密度高 → 出现更黑的档），簇间只留 1 条桥（密度低 → 只有最外档）。
"""
import json
import sys
import urllib.request

BASE = "http://127.0.0.1:8000"


def req(path, method="GET", payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data else {}
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    with urllib.request.urlopen(r) as resp:
        b = resp.read().decode("utf-8")
        return json.loads(b) if b else None


def main():
    total = int(sys.argv[1])
    clusters = int(sys.argv[2])
    prefix = sys.argv[3] if len(sys.argv) > 3 else "分级验收"

    for s in req("/api/stories"):
        req("/api/stories/" + s["id"], "DELETE")
    print("cleaned")

    ids = []
    for i in range(1, total + 1):
        title = prefix + format(i, "03d")
        story = req("/api/stories", "POST", {"title": title, "body": "分级等值线验收数据 " + title})
        ids.append(story["id"])

    # 分簇：簇内链式 + 跨一环，制造密集核心
    size = max(2, total // clusters)
    groups = [ids[i:i + size] for i in range(0, len(ids), size)]
    for g in groups:
        for k in range(len(g) - 1):
            req("/api/relations", "POST",
                {"from_story_id": g[k], "to_story_id": g[k + 1], "type": "manual"})
        # 跨一环：让簇内出现交叉，密度核心更实
        for k in range(len(g) - 2):
            req("/api/relations", "POST",
                {"from_story_id": g[k], "to_story_id": g[k + 2], "type": "manual"})
    # 簇间单桥
    for i in range(len(groups) - 1):
        req("/api/relations", "POST",
            {"from_story_id": groups[i][-1], "to_story_id": groups[i + 1][0], "type": "manual"})

    print("stories", len(req("/api/stories")), "relations", len(req("/api/relations")))


if __name__ == "__main__":
    main()
