# 地图坐标落到后端 验收记录

范围：只做后端 `/api/map-positions` 三个接口 + `map_positions` 表。
**没有改前端任何文件，没有碰 AI 相关代码。** 前端契约早就写死在
`frontend/src/data/restRepository.ts`，这次是把后端补齐。

- 改动文件：`backend/app/models.py`、`backend/app/schemas.py`、
  `backend/app/db.py`、`backend/app/routers/stories.py`、`backend/main.py`、
  新增 `backend/app/routers/map_positions.py`
- 新增验证脚本：`backend/tools/verify_map_positions.py`
- 截图：`docs/screenshots/stage-c4-map-backend.png`（6 篇怪谈，右下角「坐标存在后端」）

## 建表语句（SQLite 实际生成）

```sql
CREATE TABLE map_positions (
	story_id VARCHAR(64) NOT NULL,
	x FLOAT NOT NULL,
	y FLOAT NOT NULL,
	PRIMARY KEY (story_id),
	FOREIGN KEY(story_id) REFERENCES stories (id) ON DELETE CASCADE
)
```

`PRAGMA foreign_key_list(map_positions)` 读出：
`(0, 0, 'stories', 'story_id', 'id', 'NO ACTION', 'CASCADE', 'NONE')`

### 一个必须一起改的坑：SQLite 默认不执行外键

只写 `ondelete="CASCADE"` 不够 —— SQLite 每个连接默认 `PRAGMA foreign_keys=OFF`，
DDL 里挂着 CASCADE 也永远不会触发。所以 `backend/app/db.py` 加了 connect 钩子：

```python
if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_conn, _record) -> None:
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
```

实测：`PRAGMA foreign_keys = 1`；插入不存在的 story_id 直接
`IntegrityError: FOREIGN KEY constraint failed`。

`backend/app/routers/stories.py` 的 `delete_story` 另外显式删一次
`map_positions`，作为双保险（不依赖 PRAGMA 是否被外部客户端关掉）。

## 三个接口的 curl 实测

### GET 初始

```bash
curl -s -i http://127.0.0.1:8000/api/map-positions
```

```
HTTP/1.1 200 OK
content-type: application/json

[]
```

### PUT 整体覆盖（故意乱序写入）

```bash
curl -s -i -X PUT http://127.0.0.1:8000/api/map-positions \
  -H "Content-Type: application/json" \
  -d '{"positions":[
        {"story_id":"story_5205524c-...","x":240.5,"y":-180.25},
        {"story_id":"story_5e1984ab-...","x":120.0,"y":64.75}]}'
```

```
HTTP/1.1 200 OK

[{"story_id":"story_5205524c-...","x":240.5,"y":-180.25},
 {"story_id":"story_5e1984ab-...","x":120.0,"y":64.75}]
```

### GET 再读（升序）

```bash
curl -s http://127.0.0.1:8000/api/map-positions
```

```
[{"story_id":"story_5205524c-...","x":240.5,"y":-180.25},
 {"story_id":"story_5e1984ab-...","x":120.0,"y":64.75}]
```

### PUT 只留 1 条 —— 验证是「整体覆盖」而不是追加

```bash
curl -s -X PUT http://127.0.0.1:8000/api/map-positions \
  -H "Content-Type: application/json" \
  -d '{"positions":[{"story_id":"story_5e1984ab-...","x":7,"y":8}]}'
```

```
[{"story_id":"story_5e1984ab-...","x":7.0,"y":8.0}]
```

另一条被抹掉了 —— 覆盖语义成立。

### PUT 含不存在的 story_id

```bash
curl -s -X PUT http://127.0.0.1:8000/api/map-positions \
  -H "Content-Type: application/json" \
  -d '{"positions":[{"story_id":"story_no_such","x":1,"y":2}]}'
```

```
HTTP/1.1 200 OK
[]
```

**这里刻意不返回 404。** 前端 `isMissingRoute()` 把 `404 / not_found` 判定成
「后端没有这个路由」，一旦 PUT 回 404，前端就会静默回落到 localStorage 并把
说明改回「坐标暂存在这台浏览器」—— 那正是本次要消除的回归。所以孤儿 id 直接
丢弃，只写真实存在的行，响应体如实返回落库结果。

### DELETE 清空

```bash
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X DELETE http://127.0.0.1:8000/api/map-positions
```

```
HTTP 204
```

再 GET 返回 `[]`。

## 验收项逐条核对

| 验收项 | 结果 | 证据 |
| --- | --- | --- |
| 后端模式 `/map` 右下角说明变成「坐标存在后端」 | PASS | 页面文本实测「坐标存在数据层里（坐标存在后端）」；截图 stage-c4-map-backend.png |
| 清 localStorage 再刷新，右上角坐标指纹不变 | PASS | 连续 3 轮 localStorage.clear()+reload，指纹恒为 `7bb2ede6`，`localStorage.getItem('kaidan.mapPositions')` 恒为 null |
| 删掉一篇怪谈，map_positions 对应行消失 | PASS | DELETE story → 204；该 story 坐标行计数 0，其余行保留 |
| 演示模式（IndexedDB）行为不变 | PASS | 5174 端口 demo 构建：说明仍是「坐标存在这台浏览器的 IndexedDB 里」，写入 1 篇后已探索=1，刷新指纹 `474622b2` 稳定 |
| 不改前端、不碰 AI | PASS | `git status` 只有 backend/ 下 5 个 M 和 2 个 ?? |

## npm run build

```
> frontend@0.0.0 build
> tsc -b && vite build

vite v8.4.1 building client environment for production...
✓ 69 modules transformed.
dist/index.html                       0.53 kB │ gzip:   0.35 kB
dist/assets/GraphPage-bSyOAvy0.css   15.99 kB │ gzip:   2.70 kB
dist/assets/index-B0o2Mv9n.css       30.18 kB │ gzip:   6.46 kB
dist/assets/GraphPage-Ik5jcFdG.js   257.97 kB │ gzip:  88.44 kB
dist/assets/index-DMcQM755.js        360.20 kB │ gzip: 111.28 kB
✓ built in 325ms
```

（有一条 rolldown 的 `[MODULE_LEVEL_DIRECTIVE]` 提示，来自
`node_modules/react-compiler-runtime`，本次改动之前就存在，不是这次引入的。）

## 回归面

- `/api/health` 200
- `/api/stories` CRUD、`/api/elements`、`/api/relations`、PATCH 全部照旧
- 打开 PRAGMA 外键后重跑了整条故事/元素/关系链路，未出现新的约束错误
- `/api/graph`、`/api/map` 仍是 404 —— 这两个是原本就没实现的路由，本次不在范围内

## 复现

```bash
cd backend
./.venv/Scripts/python.exe -m uvicorn main:app --port 8000
# 另开一个终端
./.venv/Scripts/python.exe tools/verify_map_positions.py
```
