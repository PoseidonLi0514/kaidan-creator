# 阶段 C 第一部分 · 验收记录

日期：2026-12-04
范围：统一数据访问接口、`frontend/.env.example`、怪谈档案馆、怪谈详情页、演示模式标注。

## 1. 构建输出

```text
$ cd frontend && npm run build

> frontend@0.0.0 build
> tsc -b && vite build

vite v8.4.1 building client environment for production...
transforming...
✓ 40 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.53 kB │ gzip:  0.35 kB
dist/assets/index-B7uu8QFR.css   19.23 kB │ gzip:  4.51 kB
dist/assets/index-CddHBzEQ.js   296.28 kB │ gzip: 92.39 kB

✓ built in 342ms
```

TypeScript 无错误；`npm run lint` → `Found 0 warnings and 0 errors`。

产物密钥扫描（`grep -riE "sk-[a-zA-Z0-9]{20,}|OPENAI_API_KEY|Bearer [A-Za-z0-9]{20,}" dist/`）无命中。

## 2. 演示模式实测（IndexedDB）

服务：`npx vite preview --port 4173` → `http://localhost:4173/kaidan-creator/`
浏览器：本机 Chrome（真实浏览器，非 jsdom）

| 步骤 | 操作 | 结果 |
| --- | --- | --- |
| 1 | 打开 `#/archive` | 显示演示模式横幅、后端未连接、档案为空 |
| 2 | 导入 `docs/samples/枯井.txt` | 预览：标题 `枯井`，来源「导入 TXT · 枯井.txt」，原文 67 字 |
| 3 | 确认导入 | 跳转详情页，正文逐字呈现，含首行标题 |
| 4 | 导入 `docs/samples/夜深了.md` | 标题取 frontmatter `title`，标签解析出 都市/走廊/脚步声，原文 262 字（含 frontmatter 之后的正文，未剥离 H1） |
| 5 | 详情页添加元素 | 地点「十九楼消防通道」、规则「听见多余脚步声不许回头」，均标记「手动」 |
| 6 | 建立关系 | 夜深了 → 枯井，类型「语义相似」，状态「已确认」 |
| 7 | **硬刷新页面** | 元素 2 条、关系 1 条、正文全部仍在 → IndexedDB 持久化成立 |
| 8 | 搜索「布鞋」 | 命中 1 则；搜「不存在的词xyz」显示空态 |
| 9 | 按来源筛选 TXT / Markdown / 全部 | 1 / 1 / 2 则，互不串 |
| 10 | 删除「枯井」 | 列表降为 1 则；回到「夜深了」详情，关系已消失、元素保留（级联只删该怪谈自身及其关系） |
| 11 | 手机宽度 390×844 | 列表页与详情页 `scrollWidth == clientWidth`，无横向溢出 |

## 3. 后端模式实测（REST）

服务：后端 `uvicorn main:app --port 8000`，前端 `vite --port 5173` 并设
`VITE_DATA_MODE=backend VITE_API_BASE=http://127.0.0.1:8000`。

| 步骤 | 结果 |
| --- | --- |
| 打开 `#/archive` | 顶部显示「后端已连接」「后端模式 · 接口 http://127.0.0.1:8000」 |
| 导入 Markdown | 走 `POST /api/stories`，返回 201，跳转详情 |
| 添加元素 | `POST /api/elements` 成功 |
| 建立关系 | `POST /api/relations` 成功 |
| 刷新页面 | `GET /api/stories/{id}` + elements + relations 全部恢复 |

后端接口抽查：

```text
$ curl -s http://127.0.0.1:8000/api/stories
story_7ba0f9eb import-txt 67 枯井
story_69702203 import-md 262 夜深了，别回头

$ curl -s "http://127.0.0.1:8000/api/stories?source_type=import-txt"   → 1 txt rows
$ curl -s "http://127.0.0.1:8000/api/stories?query=布鞋"                → 1 rows
$ curl -s http://127.0.0.1:8000/api/stories/nope
{"code":"not_found","message":"怪谈不存在","detail":null}
$ curl -s -X POST http://127.0.0.1:8000/api/relations -d '{"from_story_id":"a","to_story_id":"a","type":"manual"}'
{"code":"self_relation","message":"不能把怪谈关联到它自己","detail":null}
```

## 4. 截图

- `docs/screenshots/stage-c-archive.png` — 档案馆（桌面 1280px）
- `docs/screenshots/stage-c-detail.png` — 详情页（桌面，含正文/元素/关系）
- `docs/screenshots/stage-c-archive-mobile.png` — 档案馆（390px）
- `docs/screenshots/stage-c-detail-mobile.png` — 详情页（390px）

## 5. 已知限制

- 后端表结构由 `Base.metadata.create_all` 直接建，阶段 D 换 Alembic 迁移。
- 生产构建（`vite preview`）跨源访问后端时，浏览器会拦 CORS/fetch；
  开发期用 Vite proxy 正常。部署到 Pages 时后端需配 CORS 或反向代理，属阶段 G/H 处理。
- 探索地图、关系图谱、AI 创作、模型设置、数据管理页尚未实现。
