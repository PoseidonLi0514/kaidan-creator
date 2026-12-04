# Kaidan Creator · 怪谈创世神

导入、解析、组合怪谈，用 AI 生成新的怪谈，并在黑白探索地图上观察它们之间的关系。

灵感来自《里世界郊游》第十卷小樱的「怪谈创世神」。

## 当前阶段

**阶段 C 第一部分 — 数据层 + 档案馆 + 详情页**（已完成并实测）

- [x] 统一数据访问接口：`Story` / `StoryElement` / `StoryRelation`
- [x] 两个实现：IndexedDB 演示、REST 后端，按 `VITE_DATA_MODE` 切换，页面代码不变
- [x] `frontend/.env.example`（`VITE_DATA_MODE`、`VITE_API_BASE`）
- [x] 怪谈档案馆：列表、搜索、按来源筛选、导入 TXT 与 Markdown
- [x] 怪谈详情页：原文、元素、来源、关系
- [x] 演示模式界面明确标注，不伪造 AI 结果
- [x] 后端 CRUD 接口（`/api/stories`、`/api/elements`、`/api/relations`）
- [ ] 阶段 C 剩余：探索地图、关系图谱、AI 创作页、模型设置、数据管理
- [ ] 阶段 D：AI 结构化解析
- [ ] 阶段 E：四种生成方式
- [ ] 阶段 F：真实数据驱动的黑白地图与有机边界

## 目录

```text
kaidan-creator/
├── frontend/            # React + TS + Vite（静态站，可独立打开）
│   ├── src/
│   │   ├── types/domain.ts        # 领域模型与中文标签
│   │   ├── data/                  # 数据层：契约 + 两个实现
│   │   │   ├── types.ts           # StoryRepository 接口
│   │   │   ├── indexedDbRepository.ts
│   │   │   ├── restRepository.ts
│   │   │   └── config.ts          # VITE_DATA_MODE / VITE_API_BASE
│   │   ├── lib/importParsers.ts   # TXT / Markdown 解析
│   │   ├── components/            # ModeBanner、ImportPanel
│   │   ├── pages/                 # Home / Archive / StoryDetail
│   │   └── store/useAppStore.ts
│   └── vite.config.ts
├── backend/             # FastAPI + SQLAlchemy + SQLite
│   ├── app/
│   │   ├── models.py              # stories / story_elements / story_relations
│   │   ├── schemas.py
│   │   └── routers/stories.py
│   ├── main.py
│   └── requirements.txt
├── docs/
│   ├── PROJECT_RESEARCH.md
│   ├── samples/                   # 验收用的示例怪谈
│   └── screenshots/
├── scripts/             # Windows 一键启动
├── .github/workflows/   # GitHub Pages 部署
└── .gitignore
```

## 数据层怎么切换

前端只依赖 `src/data/types.ts` 里的 `StoryRepository` 接口。切实现只改环境变量：

```bash
# frontend/.env.local
VITE_DATA_MODE=demo      # IndexedDB，本地演示，GitHub Pages 可用
VITE_API_BASE=           # 留空 = 同源（开发期由 Vite proxy 转发 /api）

# 或
VITE_DATA_MODE=backend
VITE_API_BASE=http://127.0.0.1:8000
```

页面代码、Store、组件都不需要改。演示模式在顶部导航、档案馆、详情页三处都有标注。

## 本地运行

### 前端

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173/kaidan-creator/
npm run build    # 产物在 frontend/dist
npm run lint
```

### 后端

```bash
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
cp .env.example .env         # 填 OPENAI_API_KEY（可选，阶段 D 才用）
.venv/Scripts/python.exe -m uvicorn main:app --reload --port 8000
```

健康检查：<http://127.0.0.1:8000/api/health>
接口文档：<http://127.0.0.1:8000/api/docs>

### 一键启动（Windows）

```bat
scripts\dev.bat
```

## 接口清单（阶段 C）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查（含数据库） |
| GET | `/api/stories?query=&source_type=` | 列表 + 搜索 + 来源筛选 |
| POST | `/api/stories` | 新建（原文入库） |
| GET | `/api/stories/{id}` | 单条 |
| PATCH | `/api/stories/{id}` | 局部更新 |
| DELETE | `/api/stories/{id}` | 删除（连带元素与关系） |
| GET | `/api/stories/{id}/elements` | 元素列表 |
| POST | `/api/elements` | 新建元素 |
| DELETE | `/api/elements/{id}` | 删除元素 |
| GET | `/api/relations?story_id=` | 关系列表 |
| POST | `/api/relations` | 新建关系 |
| DELETE | `/api/relations/{id}` | 删除关系 |

错误格式统一为 `{code, message, detail}`。

## 验收记录（阶段 C 第一部分）

见 [docs/STAGE_C_VERIFY.md](docs/STAGE_C_VERIFY.md)：构建输出、浏览器实测步骤、截图。

## 约定

1. 原始怪谈文本单独字段保存，AI 解析结果**不得**覆盖原文。
2. AI 生成内容必须明确标记为 AI 创作（`aiGenerated` / `origin='ai'` / 关系 `status='ai-suggested'`）。
3. API Key 只由后端从环境变量读取；不进前端、不进 localStorage、不进仓库、不进日志。
4. GitHub Pages 只托管静态文件，前端必须有独立演示模式并明确标注。
5. 后端不可用时，AI 功能显示「未连接」，不伪造结果。

## 部署

见 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送 `main` 后自动构建前端并发布到 GitHub Pages。
线上地址预计为：`https://<username>.github.io/kaidan-creator/`
