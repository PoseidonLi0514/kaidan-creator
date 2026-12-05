# Kaidan Creator · 怪谈创世神

导入、解析、组合怪谈，用 AI 生成新的怪谈，并在黑白探索地图上观察它们之间的关系。

灵感来自《里世界郊游》第十卷小樱的「怪谈创世神」。

## 线上地址

<https://nanamitouko0219.github.io/kaidan-creator/>

由 `.github/workflows/deploy.yml` 在 push 到 `main` 时构建并发布到 GitHub Pages。线上是纯静态站，数据模式为 `demo`，怪谈存在浏览器 IndexedDB 里；要连后端得单独部署 API，再把 `VITE_DATA_MODE` 改成 `backend`、`VITE_API_BASE` 指向后端地址。

## 界面

基于 React95 v10 的暗色档案站：顶部站名栏、左侧目录、内容区窗口化、底部状态栏，地图是视觉主体。移动端目录改抽屉，详情改全屏面板。

样式层顺序、组件边界、编号规则、动效与确定性要求都写在 [docs/UI_ARCHITECTURE.md](docs/UI_ARCHITECTURE.md)。改界面之前先读那份，顺序弄错整站按钮和输入框会失去底色与边框。

## 当前阶段

**阶段 C、F、G、H 与界面改造已完成**（C1 主体 / C2 AI 解析与生成 / C3 探索地图与关系图谱 / 数据管理页 / F 地图分级与后端坐标 / G 部署上线 / H 后端部署准备 / UI 六批改造），
地图坐标落后端、密度场分级、接口鉴权、五页窗口化、生成终端与移动端都已实测。

- [x] 统一数据访问接口：`Story` / `StoryElement` / `StoryRelation`，两实现按 `VITE_DATA_MODE` 切换
- [x] 怪谈档案馆：列表、搜索、按来源筛选（含「AI 创作」）、导入 TXT 与 Markdown
- [x] 怪谈详情页：原文、元素、来源、关系
- [x] **AI 结构化解析**：JSON 校验 + 失败重试（记录 `attempts`）、保留原始名与标准化名、
      保存模型/提示词版本/温度/max_tokens/耗时、重复解析幂等、元素可手动修正
- [x] **AI 生成四种方式**：单篇衍生 / 多篇融合 / 随机新故事 / 指定元素
- [x] **流式输出 + 中途停止**（SSE，停止后已产出部分保留在 `generation_runs`）
- [x] AI 生成内容全程标记（`ai_generated` / `origin='ai'` / 关系 `derived`）
- [x] 模型设置页（改 base_url / model / 温度 / max_tokens，**读不到也写不了密钥**）
- [x] 无 Key 时明确降级：503 `ai_not_configured`，前端按钮禁用，不伪造结果
- [x] **探索地图**：确定性布局 + Marching Squares 有机边界，坐标存进数据层，刷新逐字节一致
- [x] **地图坐标落后端**：`/api/map-positions`（GET / PUT / DELETE）+ `map_positions` 表，SQLite 外键级联，
      清掉浏览器 localStorage 坐标仍不变（验收见 `docs/STAGE_C4_MAP_BACKEND_VERIFY.md`）
- [x] **密度场分级取多等值线**：已探索内部按 `0.33 / 0.55 / 0.78` 三档上色（灰黑 / 深黑 / 纯黑），
      外轮廓与旧版同形；线段统一定向 + 头尾双索引拼接修掉楔形缺口（验收见 `docs/STAGE_C5_MAP_GRADED_VERIFY.md`）
- [x] **关系图谱**：力导向布局 + 矩形碰撞松弛，可拖动/缩放，点节点看详情、点连线看关系解释
- [x] **数据管理页**：导出 JSON（带版本号与导出时间）/ 导入（先整份校验，冲突选覆盖或跳过）/ 清空（二次确认 + 恢复提示）
- [x] **阶段 G 部署**：GitHub Actions 构建 + Pages 发布，线上 <https://nanamitouko0219.github.io/kaidan-creator/>
- [ ] 阶段 F：真实使用中打磨（更多怪谈量级下的边界表现、移动端取景）

阶段编号说明：原规划的 D（解析）与 E（生成）已在阶段 C 第二部分完成，验收记录见 `docs/STAGE_C2_VERIFY.md`，不需要重做。实际进度用 C1 / C2 / C3 编号。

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
│   │   ├── lib/graphLayout.ts     # 确定性力导向 + 归一化 + 矩形碰撞松弛
│   │   ├── lib/contour.ts         # Marching Squares 等值线
│   │   ├── data/backup.ts         # 备份导出 / 校验 / 导入
│   │   ├── data/aiClient.ts       # SSE 手解 + AI 接口封装
│   │   ├── types/graph.ts         # StoryNode / RelationEdge 类型
│   │   ├── components/            # ModeBanner、ImportPanel、AiPanel、StoryNodeCard
│   │   ├── pages/                 # Home / Archive / StoryDetail / Create / Settings / Map / Graph / Data
│   │   └── store/useAppStore.ts
│   └── vite.config.ts
├── backend/             # FastAPI + SQLAlchemy + SQLite
│   ├── app/
│   │   ├── models.py              # stories / story_elements / story_relations / generation_runs
│   │   ├── schemas.py             # 数据库出入参
│   │   ├── ai_schemas.py          # 模型必须返回的结构（Pydantic 校验）
│   │   ├── ai_prompts.py          # 提示词 + 版本号 + 重试上限
│   │   ├── ai_client.py           # OpenAI 调用、SSE 流、错误归一化
│   │   ├── ai_settings.py         # 非密钥运行时设置（JSON，已 gitignore）
│   │   └── routers/               # health / stories / ai
│   ├── tools/mock_openai.py       # 本地 OpenAI 协议桩（仅测试用）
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

## AI 相关接口（阶段 C 第二部分）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/settings/ai` | 当前模型设置 + `configured` + `key_source`（**不含密钥**） |
| PATCH | `/api/settings/ai` | 改 base_url / model / 温度 / max_tokens / 超时 |
| POST | `/api/settings/test-connection` | 发一次最小请求验证连通性 |
| POST | `/api/stories/{id}/analyze` | 结构化解析：摘要 + 标签 + 元素（原文不可变） |
| POST | `/api/generate` | 四种模式生成，`text/event-stream` 流式返回 |
| GET | `/api/generate/{run_id}` | 取某次生成的状态与已产出内容 |
| POST | `/api/generate/{run_id}/save` | 把草稿保存为怪谈（标 `ai_generated`） |

### 接真模型

密钥只从 `backend/.env` 的 `OPENAI_API_KEY` 读，前端任何地方都不碰它：

```bash
cd backend
cp .env.example .env
# 编辑 .env：
#   OPENAI_API_KEY=你的密钥
#   OPENAI_BASE_URL=https://api.openai.com/v1   （换兼容服务就改这里）
#   OPENAI_MODEL=gpt-4o-mini
.venv/Scripts/python.exe -m uvicorn main:app --reload --port 8000
```

没配 Key 时后端不会崩，只是 AI 接口统一返回 `503 ai_not_configured`，界面显示「未配置密钥」。

### 没有 Key 怎么验证

```bash
cd backend
.venv/Scripts/python.exe tools/mock_openai.py 8765      # 终端 A：本地协议桩
# 终端 B：把它当模型用
OPENAI_API_KEY=test-key .venv/Scripts/python.exe -m uvicorn main:app --port 8001
```

桩会故意让第一次解析返回非 JSON，用来验证后端识别坏输出并重试的路径。

## 验收记录

- 阶段 C 第一部分：[docs/STAGE_C_VERIFY.md](docs/STAGE_C_VERIFY.md)
- 阶段 C 第二部分：[docs/STAGE_C2_VERIFY.md](docs/STAGE_C2_VERIFY.md)
- 阶段 C 第三部分：[docs/STAGE_C3_VERIFY.md](docs/STAGE_C3_VERIFY.md)
- 数据管理页：[docs/STAGE_DATA_VERIFY.md](docs/STAGE_DATA_VERIFY.md)
- 地图坐标落后端：[docs/STAGE_C4_MAP_BACKEND_VERIFY.md](docs/STAGE_C4_MAP_BACKEND_VERIFY.md)
- 地图密度分级：[docs/STAGE_C5_MAP_GRADED_VERIFY.md](docs/STAGE_C5_MAP_GRADED_VERIFY.md)

## 约定

1. 原始怪谈文本单独字段保存，AI 解析结果**不得**覆盖原文。
2. AI 生成内容必须明确标记为 AI 创作（`aiGenerated` / `origin='ai'` / 关系 `status='ai-suggested'`）。
3. API Key 只由后端从环境变量读取；不进前端、不进 localStorage、不进仓库、不进日志。
4. GitHub Pages 只托管静态文件，前端必须有独立演示模式并明确标注。
5. 后端不可用时，AI 功能显示「未连接」，不伪造结果。
6. AI 生成先落 `generation_runs` 草稿，用户点「保存为怪谈」才进档案馆。

## 部署

推送 `main` 后 `.github/workflows/deploy.yml` 自动构建前端并发布到 GitHub Pages。

线上地址：<https://nanamitouko0219.github.io/kaidan-creator/>

仓库 Settings → Pages → Source 选 **GitHub Actions**，只需设一次。`base` 在 `frontend/vite.config.ts` 里是 `/kaidan-creator/`，与仓库名一致；换仓库名要同步改这里，否则资源 404。

工作流里的 action 目前被强制跑在 Node 24 上（GitHub 已弃用 Node 20 运行时），日志会出 deprecation 警告，不影响构建。把 `checkout` / `setup-node` / `configure-pages` / `upload-pages-artifact` / `deploy-pages` 升到最新大版本就能消掉。

仓库由 OAuth 登录的 token 推送时，需要 `workflow` scope 才能改 `.github/workflows/` 下的文件，否则会被拒。用 `gh auth refresh -h github.com -s workflow` 补。

### 后端部署

前端 Pages 只托管静态文件，真正的 API 要单独部署。完整方案见 **[docs/DEPLOY_BACKEND.md](docs/DEPLOY_BACKEND.md)**：

- **Docker + Compose**（推荐）：`backend/Dockerfile` + `backend/docker-compose.yml`，数据落 `kaidan-data` 卷
- **systemd + nginx**：没有 Docker 时的替代方案，反代配置在 [docs/deploy/nginx-kaidan-api.conf](docs/deploy/nginx-kaidan-api.conf)
- 环境变量模板：`backend/.env.example`（本地 `cp .env.example .env` 就能跑）
- 数据库备份/恢复：`python backend/tools/backup_db.py`（在线快照，不用停服务；**别直接 `cp kaidan.db`**）
- 上线自检清单、CORS 怎么配、密钥怎么给、线上前端怎么切后端模式 —— 都在那份文档里
