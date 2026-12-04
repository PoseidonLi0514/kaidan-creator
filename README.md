# Kaidan Creator · 怪谈创世神

导入、解析、组合怪谈，用 AI 生成新的怪谈，并在黑白探索地图上观察它们之间的关系。

灵感来自《里世界郊游》第十卷小樱的「怪谈创世神」。

## 当前阶段

**阶段 B — 项目初始化**（前端可构建、后端可启动、健康检查通过）

- [x] 目录结构
- [x] Vite + React + TypeScript + Tailwind CSS v4 + Zustand + React Flow
- [x] `base: '/kaidan-creator/'`、HashRouter 占位路由
- [x] FastAPI 最小服务 + `/api/health`
- [x] `.gitignore` / `.env.example`
- [ ] 阶段 C：探索地图、档案馆、详情页、关系图谱、IndexedDB

## 目录

```text
kaidan-creator/
├── frontend/            # React + TS + Vite（静态站，可独立打开）
│   ├── src/pages/
│   └── vite.config.ts
├── backend/             # FastAPI + SQLAlchemy + SQLite
│   ├── app/
│   ├── main.py
│   └── requirements.txt
├── docs/                # 调研与设计文档
├── scripts/             # Windows 一键启动
├── .github/workflows/   # GitHub Pages 部署
└── .gitignore
```

## 本地运行

### 前端

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173/kaidan-creator/
npm run build    # 产物在 frontend/dist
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

## 约定

1. 原始怪谈文本单独字段保存，AI 解析结果**不得**覆盖原文。
2. AI 生成内容必须明确标记为 AI 创作。
3. API Key 只由后端从环境变量读取；不进前端、不进 localStorage、不进仓库、不进日志。
4. GitHub Pages 只托管静态文件，前端必须有独立演示模式并明确标注。
5. 后端不可用时，AI 功能显示「未连接」，不伪造结果。

## 部署

见 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)，推送 `main` 后自动构建前端并发布到 GitHub Pages。
线上地址预计为：`https://<username>.github.io/kaidan-creator/`
