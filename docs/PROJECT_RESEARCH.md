# Kaidan Creator 阶段 A 调研报告：候选开源项目

> 调研日期：2026-12-04。方法：GitHub API 元数据 + README 全文 + 浅克隆实际安装/构建/测试验证。
> 验证环境：Windows 11 / Git Bash / Node v22.22.2 / npm 10.9.7 / Python 3.11.6。

## 结论（TL;DR）

**不采用任何候选项目作为底座，选择自建（React + TS + Vite + Tailwind + Zustand + React Flow 前端 / FastAPI 后端）。**

四个候选各有可借鉴的设计，但没有一个满足 Kaidan Creator 的核心组合需求（黑白探索地图 + 怪谈档案馆 + AI 生成谱系 + GitHub Pages 静态部署 + 前后端分离）。其中 knowledge-graph-app 与目标最接近且实测可运行，但**未声明开源许可证（默认版权保留，法律上不可复用代码）**，只能作为设计参考。

## 逐项调研

### 1. StoryWriter — github.com/gdoct/ai-storywriter

| 项 | 结论 |
| --- | --- |
| 技术栈 | React 19 + TS + Vite（手写 Canvas 画布）；FastAPI + LangGraph + LangChain；OpenAI 兼容端点；JSON 文件存储（无数据库） |
| 许可证 | MIT（可复用） |
| 维护状态 | 2025-06 创建，最后 push 2026-07-03，1 star，未归档，个人项目活跃度低 |
| 能否运行 | **前端实测通过**：npm install → tsc --noEmit → vite build 全部成功（173 包，dist 224KB gzip 69KB）。后端要求 Python ≥3.12（本机 3.11.6），需 uv sync 安装，未实测启动 |
| 能力匹配 | 无限画布 ✅（手写 Canvas，未用 React Flow）；AI 生成 ✅（SSE 流式）；故事节点 ✅；知识图谱 ❌（节点连线是画板，非语义关系网络） |
| 适配评估 | Canvas 手写方案无 React Flow 生态（拖拽/缩放/小地图/自动布局要自己补）；LangGraph 依赖重；JSON 文件存储与 SQLite 目标不符。**借鉴点**：SSE 流式生成管线、场景编译（board→scenario→LLM payload）分层 |

### 2. Personal Brain — github.com/alvinekelund/personal-brain

| 项 | 结论 |
| --- | --- |
| 技术栈 | Python（≥3.10）CLI；Gemini 实体抽取；SQLite（~/.personal-brain/brain.db）；Pyvis 可视化；内置 MCP server |
| 许可证 | MIT |
| 维护状态 | 2026-06 创建，最后 push 2026-11-30，3 stars，有 CI，活跃开发中 |
| 能否运行 | 未实测安装。纯 CLI 工具（brain add/query/show），requires-python >=3.10 本机满足，但它是命令行工作流，不是可部署 Web 应用 |
| 能力匹配 | 知识图谱 ✅（实体+语义边+层级）；AI 解析 ✅（Gemini 实体抽取，含拒绝无意义实体名等成熟工程细节）；故事节点 ❌；AI 故事生成 ❌；无限画布 ❌ |
| 适配评估 | 定位是「AI 代理的记忆层」，CLI + Ebbinghaus 遗忘曲线与怪谈地图的「探索扩张」意象有趣但机制完全不同。**借鉴点**：实体抽取提示工程（类型化节点 + 语义边 + 实体消歧合并）、SQLite schema 设计 |

### 3. MindPlexa — github.com/jayasth/MindPlexa

| 项 | 结论 |
| --- | --- |
| 技术栈 | Next.js 14 App Router + React Flow + Zustand（4 store 分域）+ Supabase（DB+Auth+RLS）+ Stripe + Tailwind + Framer Motion |
| 许可证 | MIT |
| 维护状态 | 2024-03 创建，最后 push 2026-03-08，2 stars；作者自述「9 个月做出来、零营收、开源出来」，欠维护（Next 14 过时，测试空壳 jest 配置无 specs） |
| 能否运行 | **未能运行**：需要 Supabase 项目 + schema.sql + OpenAI/Anthropic key + Stripe 账号四项外部服务，本地最小化跑不起来（未实测） |
| 能力匹配 | 无限画布 ✅（React Flow 生态）；AI 生成 ✅（AI 生成结构化节点图）；知识图谱 ⚠️（节点图非语义网络）；故事节点 ❌ |
| 适配评估 | 技术选型（React Flow + Zustand 分 store）与本技能规定完全一致，但整个应用是 SaaS 架构（Supabase+Stripe），与 GitHub Pages 静态部署目标冲突。**借鉴点**：Zustand 按域拆分 store 避免大画布重渲染的性能实践 |

### 4. Knowledge Graph App — github.com/DevYangJC/knowledge-graph-app

| 项 | 结论 |
| --- | --- |
| 技术栈 | React 19 + TS + Vite 8 + Zustand 5 + Tailwind 4 + Zod 4；Express 5 + better-sqlite3（WAL）；Vitest；oxlint；中文项目 |
| 许可证 | **无 LICENSE 文件，package.json 标记 private: true，README 明言「未声明开源许可证，如需使用请联系作者」** |
| 维护状态 | 2026-08 创建，最后 push 2026-11-12，3 stars，活跃 |
| 能否运行 | **实测全部通过**：npm install → vitest 14/14 测试通过（842ms）→ vite build 成功（单文件 318KB gzip 96KB）；npm run start:all 一键启动前后端（前端 3000 / Express 3001，自动 seed 示例画板） |
| 能力匹配 | 知识图谱 ✅（六种语义关系、自动布局、拖拽连线、多画板）；故事节点 ❌；AI 生成 ❌；无限画布 ⚠️（画布非自由画板） |
| 适配评估 | 工程质量最高、与本项目的图谱模块最接近（递归子树布局+力导向松弛、自适应贝塞尔曲率布线、500ms 防抖自动保存）。**但无许可证 = 默认版权保留，按本项目硬性约束不得复制其代码**。布局/布线算法思路与性能优化模式（rAF 合并拖拽、React.memo 细粒度订阅）作为公开设计思想参考 |

## 对比总表

| 能力 | StoryWriter | Personal Brain | MindPlexa | KG App | Kaidan 需求 |
| --- | :-: | :-: | :-: | :-: | :-: |
| 前端 Web 应用 | ✅ | ❌ CLI | ✅ | ✅ | 必需 |
| 无限画布/图谱 | 手写 | Pyvis | React Flow | 自研 SVG | 必需 |
| AI 结构化解析 | ❌ | ✅ | ❌ | ❌ | 必需 |
| AI 流式生成 | ✅ | ❌ | ✅ | ❌ | 必需 |
| 生成谱系（父级/来源） | ❌ | ❌ | ❌ | ❌ | 必需 |
| 静态部署可行（Pages） | ⚠️ 后端分离可 | ❌ | ❌ Supabase | ⚠️ 需 Express | 必需 |
| 许可证可复用 | MIT | MIT | MIT | **不可** | 必需 |
| 实测可运行 | 前端✅ | 未测 | ❌ | ✅✅ | — |

## 决策：自建底座

理由：

1. **无许可证风险**：唯一实测全绿、能力最接近的 KG App 恰恰不可复用代码。
2. **核心组合是空白**：没有任何候选同时具备「AI 解析入库 + 生成谱系 + 黑白探索地图 + Pages 静态演示模式」。探索地图（有机边界扩张、黑白探索机制）在所有候选中均无对应物，必须原创（Canvas/SVG + Marching Squares 或 Alpha Shape + Perlin Noise 扰动）。
3. **架构主动权**：自建保证前后端职责清晰、前端无后端可独立运行（IndexedDB 演示模式）、GitHub Pages 子路径构建从第一天就正确。
4. **MIT 项目提供成熟借鉴**（思路层面，不抄代码）：
   - MindPlexa：Zustand 分域 store（node/edge/canvas/UI）的性能结构。
   - StoryWriter：SSE 流式生成 + 场景编译分层。
   - Personal Brain：实体抽取的类型化 schema + 实体消歧合并策略。
   - KG App：布局算法、防抖自动保存、细粒度订阅性能模式。

自建技术栈（与 kaidan-creator 技能规定一致）：React + TypeScript + Vite + Tailwind CSS + Zustand + React Flow + Canvas/SVG；后端 FastAPI + Pydantic + SQLAlchemy + SQLite + OpenAI SDK。

## 验证记录（可复现）

- 浅克隆：git clone --depth 1（四仓全部成功，工作目录 .research-tmp/，调研完成后已删除）
- KG App：npm install → 14/14 vitest 通过 → vite build 成功（单文件产物 318KB）
- StoryWriter：frontend/ npm install + tsc + vite build 成功；backend requires Python ≥3.12（本机 3.11.6，未实测后端）
- MindPlexa：依赖 Supabase/OpenAI/Anthropic/Stripe 四项外部服务，未运行
- Personal Brain：CLI 项目，Python ≥3.10 满足，未实测安装

## 尚未实现 / 后续

- 本阶段只做调研，未做任何 Kaidan Creator 代码开发（阶段 B 起开始）。
- Personal Brain 与 StoryWriter 后端未实际启动验证（时间预算内非必要）。
