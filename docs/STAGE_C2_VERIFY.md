# 阶段 C 第二部分 · AI 解析与 AI 生成 · 验收记录

日期：2026-12-04
范围：AI 结构化解析、四种生成方式、流式输出与中途停止、模型设置页。

## 0. 关于「真实模型」

本次实现与验证使用**本地 OpenAI 协议桩**（`backend/tools/mock_openai.py`，端口 8765），
原因是这台机器上没有真实 API Key。桩实现了 `/v1/chat/completions`（含 `stream=true`），
后端把它当成真模型调用——请求走的是完整的 OpenAI SDK 路径、真实的 SSE 解析、
真实的失败重试与超时分支。

**没有用假数据冒充 AI 结果**：

- 后端没有任何硬编码的摘要/标签/正文。元素、摘要、标签、生成正文全部来自 HTTP 调用。
- 没有 Key 时，`/api/settings/ai` 返回 `configured:false`，`analyze` / `generate` /
  `test-connection` 一律 503 `ai_not_configured`，前端按钮禁用并显示「未配置密钥」。
- 界面上的所有 AI 产物都带标记（`AI 生成` / `AI 创作` / 元素 `AI` / 关系 `ai-suggested`）。

桩里唯一的「剧本」是：第一次分析请求故意返回非 JSON 自然语言，用来验证重试路径。
这是测试替身的行为，不是产品行为。

## 1. 构建

```text
> tsc -b && vite build
vite v8.4.1 building client environment for production...
✓ 44 modules transformed.
dist/index.html                   0.53 kB │ gzip:  0.35 kB
dist/assets/index-BhUsC95L.css   22.05 kB │ gzip:  4.96 kB
dist/assets/index-C0tZlPL5.js   321.03 kB │ gzip: 98.04 kB
✓ built in 418ms
```

```text
> oxlint
Found 0 warnings and 0 errors.
Finished in 74ms on 21 files with 116 rules using 16 threads.
```

产物密钥扫描：`sk-*` / `OPENAI_API_KEY=` / `test-key-123` 在 `dist/` 中 0 命中。

## 2. AI 解析

| 步骤 | 操作 | 实际结果 |
| --- | --- | --- |
| 1 | 打开 `/archive/{id}`（后端模式、已配置 key） | 页面顶部出现「AI 解析」面板，右侧显示 `模型 mock-model · 温度 0.9 · 提示词 analyze-v1` |
| 2 | 点「开始解析」 | 面板显示「解析完成：新增 3 个元素」 |
| 3 | 看元素区 | 出现 `十九楼消防通道` / `听见多余脚步声不许回头` / `数数`，每条右上角标 `AI` |
| 4 | 看正文 | 逐字未变（服务端也有 `body_mutation` 回滚护栏） |
| 5 | 再点一次「开始解析」 | 「新增 0 个元素，跳过 3 个已存在的」——不会重复堆积 |
| 6 | 删掉一个 AI 元素再解析 | 被删的那条重新出现（去重按当前实际存在集合，不是历史快照） |

失败重试：桩第一次返回自然语言，后端识别为非法 JSON，把模型原输出追加为 assistant 消息
并要求「只输出 JSON」重试，第 2 次成功。接口返回 `attempts: 2`，页面显示「调用 2 次」。

## 3. 四种生成方式

| 方式 | 前置 | 实测 |
| --- | --- | --- |
| 单篇衍生 `single` | 选 1 篇 | 227 字，`done {chars:227}` |
| 多篇融合 `fusion` | 选 2-6 篇 | 227 字；选 1 篇时按钮禁用 |
| 随机新故事 `random` | 不选素材 | 227 字 |
| 指定元素 `element` | 选 1-12 个元素 | 227 字；0 个时按钮禁用 |

参数校验（服务端）：

```text
single 空 story_ids  → 400 {"code":"bad_request","message":"单篇衍生需要指定一篇怪谈。"}
fusion 只给 1 篇     → 400 {"code":"bad_request","message":"多篇融合至少要选两篇怪谈。"}
element 空           → 400 {"code":"bad_request","message":"指定元素模式需要至少一个元素。"}
```

## 4. 流式与停止

浏览器里实测逐块增长：`1 → 1 → 1 → 144 → 227` 字。
`content-type: text/event-stream; charset=utf-8`，事件序列 `meta → delta* → done`。

中途停止：点击「停止」后客户端 `abort()`，后端 `asyncio.CancelledError` 分支把已产出部分
写进 run，状态记 `stopped`。数据库抽查：

```text
('gen_...', 'single', 'stopped', 60, None)   ← 已产出 60 字被保留
('gen_...', 'fusion', 'completed', 227, None)
```

## 5. 保存为怪谈

| 字段 | 值 |
| --- | --- |
| `ai_generated` | `true` |
| `ai_model` | `mock-model` |
| `source_type` | `ai-generated`（档案馆来源显示「AI 创作」，可单独筛选） |
| `parent_story_id` | 指回来源怪谈 |
| `generation_id` | 指回 `generation_runs.id` |
| 关系 | `derived / ai / 已确认`，说明写「由 AI 以「single」方式生成」 |

档案馆「AI 创作」筛选实测：1 则（`井底有人应声`，226 字，带 `AI 生成` 徽标）。

## 6. 密钥与降级

| 场景 | `/api/settings/ai` | 测试连接 | 解析 / 生成 | 前端 |
| --- | --- | --- | --- | --- |
| 有 Key（桩） | `configured:true`，`key_source:"环境变量 OPENAI_API_KEY"` | 200，`latency_ms:21` | 正常 | 按钮可用 |
| 无 Key | `configured:false`，`key_source:"未配置"` | 503 | 503 `ai_not_configured` | 「测试连接」「开始生成」均 `disabled`，文案指明去 `.env` 填 Key |
| 演示模式 | 不请求 | — | 客户端直接拒绝 | 「演示模式没有 AI 生成能力」；详情页 AI 面板整个不渲染 |

设置页只改非密钥字段（`base_url` / `model` / `temperature` / `max_tokens` / `timeout_seconds`），
写盘到 `backend/ai_settings.json`（已加入 `.gitignore`）。页面明确写出「这个页面读不到密钥，也写不了密钥」。

保存设置实测：温度 0.9 → 0.6，点击保存，提示「已保存。设置立即生效，不需要重启后端。」，
`ai_settings.json` 落盘确认 `temperature: 0.6`。

## 7. 演示模式回归（不能被 AI 功能带坏）

| 检查 | 结果 |
| --- | --- |
| 顶栏 | 出现「演示模式」徽标 + 「后端未连接」 |
| 档案馆 | 横幅写明「没有连接后端，因此没有 AI 解析与 AI 生成能力……系统不会伪造任何 AI 结果」 |
| 详情页 | **AI 解析面板不渲染**；元素区提示「手动录入 · 演示模式无 AI 解析」 |
| AI 创作页 | 「演示模式没有 AI 生成能力」，按钮禁用 |
| 设置页 | 整页替换为「演示模式没有后端，也就没有 AI 配置可改」 |
| 导入 + 刷新 | 粘贴导入 60 字，`location.reload` 后仍在（IndexedDB 持久化未退化） |
| 来源筛选 | 新增「AI 创作」分页存在，演示模式下筛出 0 条并给空态 |

## 8. 移动端

| 页面 | 视口 | `scrollWidth == clientWidth` |
| --- | --- | --- |
| 档案馆 | 390×844 | 390 == 390 |
| 详情页（含 AI 面板） | 390×844 | 375 == 375 |
| AI 创作页 | 390×844 | 375 == 375（修复前 683，见下） |
| 设置页 | 390×844 | 390 == 390 |

修复记录：创作页的怪谈选择卡片里，长标题把 `<li>` 撑到 660px。给 `li` 加 `min-w-0`，
标题与标题行加 `min-w-0`，`truncate` 才真正生效。

## 9. 过程中修掉的三个真问题

1. **流式只出第一块**：初版用同步生成器 + `request.is_disconnected()` 轮询判断断开，
   请求体读完后该方法误报 `True`，生成被当成「客户端断开」提前结束（只收到 12 字）。
   改为 `async def event_stream()` + `async for`，靠 `asyncio.CancelledError` 感知断开。
2. **保存设置永久挂起**：`ai_settings.save()` 持 `threading.Lock` 时调用 `load()`，
   而 `load()` 也要这把锁 → 自锁死。改用 `RLock`。
3. **AI 生成内容来源显示成「手工录入」**：新增 `ai-generated` 来源类型，前后端字面量同步，
   档案馆可单独筛选。

另修一处体验问题：解析成功后面板反馈会立刻消失——因为 `loadStory()` 先清空 `current`
导致整个详情页卸载。新增 `refreshStory()` 静默重载，不清空当前内容。

## 10. 截图

- `docs/screenshots/stage-c2-analyze.png` — 详情页 AI 解析面板 + 解析结果
- `docs/screenshots/stage-c2-create.png` — AI 创作页流式输出 + 保存
- `docs/screenshots/stage-c2-settings.png` — 模型设置页 + 连接测试
- `docs/screenshots/stage-c2-archive-mobile.png` — 移动端档案馆
- `docs/screenshots/stage-c2-analyze-mobile.png` — 移动端详情页
- `docs/screenshots/stage-c2-create-mobile.png` — 移动端创作页

## 11. 已知限制

1. 没有真实 Key，所以「接真模型」这一段没有实测。换成真 key 只需改 `.env`，代码路径完全一致。
2. 生成草稿只存在 `generation_runs`，没有「草稿箱」界面；未保存的草稿只能通过
   `GET /api/generate/{run_id}` 取。后续做数据管理页时补。
3. 元素去重按 `(kind, normalized_name)` 精确匹配，语义相近但措辞不同的仍会重复。
4. 关系目前只有用户手动建立 + 生成时自动建立的「衍生」；AI 推测关系（`ai-suggested`）
   的类型已就绪，但还没有产出它的流程（留给地图/图谱阶段）。
5. `backend/tools/mock_openai.py` 是测试桩，不参与生产部署，但它会记录请求，
   不要拿它跑真实数据。
