# UI 架构调研（M0）

查询日期：2026-12-05。数据来源：registry.npmjs.org（`npm view --registry=https://registry.npmjs.org`）、GitHub commits atom feed、GitHub raw 文件、GitHub REST API、各项目文档站。

字段口径：查不到就写「未核实」，不推断。

> 说明：执行模版写「调研四个项目」，但列出五个名称（React95、98.css、XP.css、ditherweb-ui、retroweb）。本文件按五个名称全部记录。

---

## 1. React95（`@react95/core` + `@react95/icons`）

| 字段 | 内容 |
| --- | --- |
| 仓库地址 | https://github.com/React95/React95 |
| 技术栈 | React 组件库（monorepo），TypeScript。样式用 vanilla-extract（`@vanilla-extract/recipes`、`@vanilla-extract/dynamic`）+ `rainbow-sprinkles`。产物同时提供 ESM（`esm/*.mjs`）与 CJS（`cjs/*.cjs`）和 `types/*.d.ts`。peer 依赖 `react >= 18`、`react-dom >= 18`。10.4.11 的依赖表中没有 styled-components。 |
| 最新版本 | `@react95/core` **10.4.11**（npm `time.modified` 2026-12-04T12:32:18Z）；`@react95/icons` **2.16.0**（2026-12-04T12:40:28Z）。查询日期 2026-12-05，来源 registry.npmjs.org。 |
| 维护状态 | 活跃。最近提交 2026-12-04T12:28:47Z（`chore(release): publish`，发布 core 10.4.11 / icons 2.16.0）。 |
| 许可证 | MIT，Copyright (c) 2018 React95。**但 LICENSE 首行写明**：「Windows and all associated images are the property of the Microsoft Corp and are not covered by this license.」 |
| 可否修改再分发 | 代码部分：**是**（MIT）。图像部分：**否 / 未核实** —— LICENSE 明确把 Windows 及相关图像排除在许可之外；`@react95/icons` 包内含 `shell32_*`、`wmsui32_*`、`progman_*`、`comdlg32_*` 等 `.ico` 文件（其 README 图列可见），这些是否属「associated images」未经权利人确认，因此不能按 MIT 再分发。本项目硬约束本就不使用微软图标，结论是不使用 `@react95/icons` 的图像。 |
| 与本项目兼容性 | React 19：满足（peer `>= 18`）。Vite 8：包未声明 Vite 版本限制，提供 ESM/CJS 双产物，**未实测**。Tailwind 4：React95 样式来自 vanilla-extract 编译产物，与 Tailwind 4 分层工具类的优先级关系**未核实**（模版第 4 节已提示该风险）。 |
| 可复用组件 | 10.4.11 的 `exports` 子路径（实测）：`Frame`、`TitleBar`、`Button`、`Input`、`TextArea`、`Checkbox`、`RadioButton`、`Dropdown`、`List`、`ListItem`、`ListDivider`、`Tree`、`Tabs`、`Tab`、`Alert`、`Modal`、`ProgressBar`、`Range`、`Tooltip`、`Avatar`、`Cursor`、`TaskBar`、`Video`、`Fieldset`、`GlobalStyle`、`contract`，以及 `./themes/*.css`、`./themes/tokens/*`。 |
| 主要限制 | ① `core` 直接依赖 `@react95/icons`（`^2.16.0`），装 core 即会装 icons。② icons 包体积大：npm `dist.unpackedSize` 28,424,355 B（约 28.4 MB），必须按子路径导入以免打进产物。③ 默认主题是 Win95 灰，需整体覆盖为本项目暗色 token。④ 网上 v4/v5 教程（styled-components、旧 ThemeProvider）不适用于 v10。⑤ LICENSE 的图像例外与「不使用微软商标/图标」硬约束叠加，图标方案需另行确认。 |

---

## 2. 98.css

| 字段 | 内容 |
| --- | --- |
| 仓库地址 | https://github.com/jdan/98.css |
| 技术栈 | 纯 CSS，**不含任何 JavaScript**；依赖语义 HTML + class 名。npm 包 `98.css`，仓库内 `style.css` 为源，`npm run build` 产出 `dist/`。 |
| 最新版本 | **0.1.21**（npm `time.modified` 2025-04-28T21:59:45Z）。查询日期 2026-12-05。 |
| 维护状态 | 低频维护。最近提交 2025-09-07T13:40:26Z（文档徽章高度调整，非功能改动）；上一次功能合并在 2024-11-30。 |
| 许可证 | MIT，Copyright 2020 Jordan Scales（LICENSE 原文已读）。 |
| 可否修改再分发 | **是**（MIT，保留版权与许可声明）。其样式是否内嵌微软位图素材：**未核实**（LICENSE 未作排除声明，本次未逐文件审查 `style.css` 内图像来源）。 |
| 与本项目兼容性 | React 19 / Vite 8：无冲突（无 JS、无构建期要求）。Tailwind 4：其全局样式与 Tailwind preflight 的覆盖关系**未核实**，需实测。包体积 `dist.unpackedSize` 405,208 B。 |
| 可复用组件 | 文档站实测清单：`button`（含 `default`、disabled、focus 态）、checkbox、radio（option button）、`fieldset`+`legend`（GroupBox）、`input[type=text]` / `textarea`（配合 `field-row`、`field-row-stacked`）、`input[type=range]`（`has-box-indicator`、`is-vertical`）、`select`（Dropdown）、`window` + `title-bar` / `title-bar-text` / `title-bar-controls`（minimize / maximize / restore / close / help，可用 `aria-label` 或同名 class；`inactive` 态）、`window-body`、`status-bar` + `status-bar-field`、`tree-view`（`details`/`summary` 展开）、tabs（`menu[role=tablist]` + `li[role=tab]` + `aria-selected`）、`table` + `sunken-panel` + `interactive` / `highlighted`、`progress-indicator`（+ `segmented`）、`field-border` / `field-border-disabled` / `status-field-border`。 |
| 主要限制 | ① 交互需自己写 JS：tab 选中态、table 行选中都要手动改 `aria-selected` / class。② 样式绑定语义 HTML 结构，不能直接套任意 `div`。③ 默认 Win98 亮灰配色，与本项目暗色 token 需整体覆盖。④ 与 XP.css 共用同一套 class 体系（XP.css 是它的扩展），二者不可同时引入；按模版硬要求也不得与 React95 同时引入。 |

---

## 3. XP.css

| 字段 | 内容 |
| --- | --- |
| 仓库地址 | https://github.com/botoxparty/XP.css |
| 技术栈 | 98.css 的扩展（fork 起家）。源码为 SCSS（`gui/` + `themes/`），构建产出 `dist/XP.css` 与 `dist/98.css`。**不含 JavaScript**。 |
| 最新版本 | **0.2.6**（npm `time.modified` 2022-10-25T16:05:26Z）。查询日期 2026-12-05。 |
| 维护状态 | 低频维护。仓库最近提交 2025-03-08T16:01:01Z（合并 dependabot 与「标题栏应为 28px」修复）；npm 最后发布停在 2022-10-25。 |
| 许可证 | MIT，Copyright 2020 Adam Hammad, Jordan Scales（LICENSE 原文已读）。 |
| 可否修改再分发 | **是**（MIT）。但仓库 `themes/XP/icon/` 下有 32 个 SVG 资源（`close`/`maximize`/`minimize`/`restore`/`help`/`dropdown`/`scroll-*`/`checkmark`/`radio-dot`/`indicator-*`，实测文件清单），这些图像的来源与权利**未核实**。 |
| 与本项目兼容性 | React 19 / Vite 8：无冲突（纯 CSS）。Tailwind 4 共存**未核实**。包体积 `dist.unpackedSize` 1,115,632 B。 |
| 可复用组件 | 文档站实测清单：Button、Checkbox、OptionButton、Tabs（`menu[role=tablist]` + `button[role=tab]` + `article[role=tabpanel]`）、GroupBox、TextBox / `textarea`、Slider、Dropdown、Window（`title-bar` + `title-bar-controls` + `window-body`）、Status Bar（`status-bar` + `status-bar-field`）、TreeView、ProgressBar（`<progress>`）。 |
| 主要限制 | ① 与 98.css 同一套 class 体系，二者不可同时引入；与 React95 亦互斥。② XP 主题带 SVG/位图素材，来源未核实。③ 组件覆盖少于 98.css（其文档站无 TableView、无 field-border 章节，为实测结果）。④ npm 发布停在 2022 年。 |

---

## 4. ditherweb-ui（`@ditherweb/ui`）

| 字段 | 内容 |
| --- | --- |
| 仓库地址 | https://github.com/mrinshad/ditherweb-ui （npm `repository.directory` = `packages/ui`） |
| 技术栈 | React 19.3 + TypeScript + Tailwind CSS 4（其官网仓库）。库产物为 ESM + `.d.ts`；运行时依赖 `clsx ^2.1.1`、`tailwind-merge ^3.7.0`；peer `react >= 18`、`react-dom >= 18`；`engines.node >= 20.9.0`；样式通过 `@ditherweb/ui/styles`（含 `tokens.css`、`primitives.css`）引入。 |
| 最新版本 | **0.1.0**，发布时间 2026-10-09T21:17:52Z（registry.npmjs.org）。查询日期 2026-12-05。**注意**：本机 npm 使用的镜像 registry.npmmirror.com 只同步到占位版 `0.0.0-stage`（描述为「Temporary package placeholder for staged publishing」，335 B），与官方 registry 不一致；核验与安装必须显式指定官方 registry。 |
| 维护状态 | 新项目、单人维护。首次发布 2026-10-09，npm 维护者仅 `mrinshad`。仓库最近提交时间**未核实**（本次未取到该仓库提交记录）。 |
| 许可证 | MIT（npm `license` 字段；README 写「MIT © 2026 Ditherweb Contributors」）。仓库 LICENSE 文件原文**未核实**。 |
| 可否修改再分发 | **是**（按 MIT），但 LICENSE 原文与版权署名未逐字核实，落地前需读 LICENSE 文件。 |
| 与本项目兼容性 | React 19：README 声明消费者套件覆盖 React 18 / React 19。Vite：官方声明支持 5+ / 6+，**Vite 8 不在声明内，未核实**。Tailwind 4：兼容（其 token 走 `@theme inline`）。要求 `moduleResolution: "bundler"`。 |
| 可复用组件 | README 实测（自称 96/97 个 primitive）：`Window` / `WindowTitleBar` / `WindowTitle` / `WindowControls`、`Taskbar`（含 `TaskbarStart`/`TaskbarTasks`/`TaskbarClock`）、`Menu`（`MenuBar`/`SubMenu`）、`Terminal`（`TerminalPrompt`/`TerminalCommand`/`TerminalOutput`/`TerminalCursor`）、`Button`、`Input`、`Panel`、`GroupBox`、`Well`、`Dialog`、`AlertDialog`、`Drawer`、`Sheet`、`Tabs`、`Tree`、`Table` / `DataTable`、`Progress`、`Spinner`、`Skeleton`、`Marquee`、`Blink`、`VisitorCounter`、`Guestbook`、`WebRing`、`Dither`、`Halftone`、`Scanline`、`CRT`、`Typewriter`、`BlinkCursor` 等。 |
| 主要限制 | ① 版本 0.1.0，发布不足两个月，单人维护。② 本项目硬约束「只装 `@react95/core` 与 `@react95/icons`，不同时引入 98.css 或 XP.css」且「不新增运行时依赖」，ditherweb-ui 未在允许清单内 → **本项目仅作设计参考**。③ 模版规则：未确认许可证前不得复制代码；许可证字段已核为 MIT，但按项目约束仍不引入、不复制。 |

---

## 5. retroweb

| 字段 | 内容 |
| --- | --- |
| 仓库地址 | https://github.com/JayatheerthManjunath/retroweb |
| 技术栈 | 静态站点：**纯 HTML5 + CSS3 + vanilla JavaScript**，README 明示「zero frameworks, zero build step」。样式为 `css/base.css`（共享结构与组件样式）+ `css/themes/` 下 6 个主题文件（crt、win98、space、cyberpunk、forest、ocean），交互全部在单文件 `js/main.js`（无依赖）。另有可选的 `server/` 管理后台：Node.js CommonJS + Express 4，依赖 `bcryptjs`、`better-sqlite3`、`connect-sqlite3`、`dotenv`、`ejs`、`express-rate-limit`、`express-session`、`helmet`、`multer`（`server/package.json` 实测）。`_build/` 是开发期 Python 页面生成脚本，README 说明删除后站点照常工作。 |
| 最新版本 | **无发布版本**。GitHub Releases 为空（`api.github.com/repos/.../releases` 返回 `[]`，2026-12-05）；仓库根目录无 `package.json`、npm 上无 `retroweb` 包。`server/package.json` 的 `"version": "1.0.0"` 是该后台自身的版本号，不是发布版本。 |
| 维护状态 | 基本停更。仓库创建于 2026-07-02T12:49:02Z，共 3 次提交，最后一次 2026-07-02T13:01:18Z（`Merge remote initial commit (keep our README)`）；`pushed_at` 2026-07-02T13:01:23Z；0 star、未归档。 |
| 许可证 | **仓库无 LICENSE 文件**（GitHub API `license` 字段为 `null`，文件树中根目录无 LICENSE）。许可证声明只存在于站点页面 `pages/license.html`：原文写「All original code (HTML/CSS/JS) on this site is released under the MIT License」，并给出 `MIT License / Copyright (c) 2026 Pixel` 的正文片段；同时写「Pixel art and written content are © Pixel, available under CC BY 4.0」。注意：页面署名的版权人是 **Pixel**，与仓库所有者 `JayatheerthManjunath` 不是同一署名。 |
| 可否修改再分发 | **代码：是（依 `pages/license.html` 的 MIT 声明）**；像素画与文字内容：按页面声明为 CC BY 4.0（需署名）。但仓库级 LICENSE 文件缺失、声明仅存在于 HTML 页面、版权人与仓库所有者不一致，因此**建议在复制任何代码前向权利人确认**。本项目按模版规则只做设计参考，不复制代码。 |
| 与本项目兼容性 | 无冲突：纯静态 HTML/CSS/JS，不依赖 React、Vite 或 Tailwind，因此与 React 19 / Vite 8 / Tailwind 4 不存在运行时或构建期冲突。但它不是可安装的组件库，要用只能手写移植其 CSS 变量与 class 结构。 |
| 可复用组件 | README 自述「Fake Windows 98 windows & terminal boxes as reusable UI components」。从 `pages/license.html` 与 README 可见的 class 结构：`panel`、`widget`、`terminal-box`、`button-wall` / `btn88`（88×31 按钮墙）、`stat-table`、`under-construction-badge`、`breadcrumbs`、`back-to-top`、`skip-link`、`top-banner`（marquee）、`site-header` / `main-nav` / `nav-toggle`、`layout-2col`、`site-footer`；6 套主题通过 CSS 自定义属性（`--bg`、`--fg`、`--accent`、`--font-mono` 等）切换。 |
| 主要限制 | ① 仓库无 LICENSE 文件，许可声明只在页面里，且版权人署名与仓库所有者不一致。② 仅 3 次提交、2026-07-02 之后无更新、单人、0 star。③ 访客计数与留言板是 `localStorage` 的浏览器内演示，不是真实后端。④ 图片多为占位符（README 要求替换 `[screenshot]` 之类占位）。⑤ 无 npm 包、无 release 版本，无法按版本锁定。⑥ 按模版规则：未确认许可证前不得复制代码 —— 本项目仅作设计参考。 |

---

## 结论与待确认项

1. **图标方案与硬约束冲突（需在 M1 前确认）**：模版第 4 节要求「图标只用 `@react95/icons`」，但 React95 的 LICENSE 明确把 Windows 及相关图像排除在 MIT 之外，而 `@react95/icons` 装的就是 `shell32_*` 等系统 `.ico`。同时模版第 3 条又要求「不使用微软商标、Logo、系统壁纸、开始菜单图标」。三条同时成立时，图标只能改用自绘单色 SVG（模版第 2 节允许「单色 SVG」）。本项需用户拍板。
2. **`@react95/core` 会连带安装 `@react95/icons`**（core 的直接依赖），即使不使用其图像也会进入 `node_modules`；产物体积影响需在 M1 记录。
3. **98.css / XP.css / ditherweb-ui 均不引入**，仅作设计与实现参考；XP.css 的 SVG 素材来源未核实，ditherweb-ui 的 LICENSE 原文未核实。
4. **retroweb**（`JayatheerthManjunath/retroweb`）已按地址补齐：纯静态 HTML/CSS/JS、无发布版本、仓库无 LICENSE 文件（许可声明仅在 `pages/license.html`，版权人署名为 Pixel）。仅作设计参考，不复制代码。
5. 所有「未实测 / 未核实」项均未在本批做任何代码验证（本批只写文档，未改 `src/`）。
