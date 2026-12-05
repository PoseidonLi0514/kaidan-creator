# 第三方许可证清单

查询日期：2026-12-05。数据来源：registry.npmjs.org（`npm view --registry=https://registry.npmjs.org`）与各仓库 LICENSE 原文。

## 一、本批（M0）实际引入的依赖

**无。** M0 只写文档，未修改 `frontend/package.json`，未新增任何运行时或开发依赖，未改动 `src/`。

当前 `frontend/package.json` 依赖（未改动，仅记录现状）：

| 包 | 版本范围 | 许可证 |
| --- | --- | --- |
| react | ^19.3.1 | MIT |
| react-dom | ^19.3.1 | MIT |
| react-router-dom | ^7.18.7 | MIT |
| zustand | ^5.1.0 | MIT |
| @xyflow/react | ^13.0.3 | MIT |
| @tailwindcss/vite（dev） | ^4.3.5 | MIT |
| tailwindcss（dev） | ^4.3.5 | MIT |
| vite（dev） | ^8.4.0 | MIT |
| @vitejs/plugin-react（dev） | ^6.3.0 | MIT |
| typescript（dev） | ~7.0.2 | Apache-2.0 |
| oxlint（dev） | ^1.94.0 | MIT |
| @types/node、@types/react、@types/react-dom（dev） | ^26.6.6 / ^19.3.0 / ^19.3.0 | MIT |

> 上表许可证取自各包 npm `license` 字段（registry.npmjs.org，2026-12-05 逐包查询核实）；LICENSE 原文未逐个读取，如需法务级核对请逐包读取。

## 二、已引入（M1 安装，版本按 `frontend/package-lock.json` 记录）

M1 已用 npm（registry.npmjs.org）安装下列两个包，`frontend/package.json` 的 `dependencies` 现为 `@react95/core: ^10.4.11`、`@react95/icons: ^2.16.0`。实际解析版本取自 lockfile。

| 包 | lockfile 解析版本 | 许可证 | 版权声明 | 仓库 |
| --- | --- | --- | --- | --- |
| @react95/core | 10.4.11 | MIT | Copyright (c) 2018 React95 | https://github.com/React95/React95 |
| @react95/icons | 2.16.0 | MIT（**仅代码**，图像例外见第三节） | Copyright (c) 2018 React95 | https://github.com/React95/React95 |

### lockfile 中的实际解析版本与许可证（2026-12-05 读取）

| 包 | lockfile 路径 | 解析版本 | 许可证 |
| --- | --- | --- | --- |
| @react95/core | `node_modules/@react95/core` | 10.4.11 | MIT |
| @react95/icons | `node_modules/@react95/icons` | 2.16.0 | MIT |
| @neodrag/react | `node_modules/@neodrag/react` | 2.3.1 | MIT |
| @vanilla-extract/dynamic | `node_modules/@vanilla-extract/dynamic` | 2.1.5 | MIT |
| @vanilla-extract/recipes | `node_modules/@vanilla-extract/recipes` | 0.5.7 | MIT |
| @vanilla-extract/private | `node_modules/@vanilla-extract/private` | 1.0.9 | MIT |
| rainbow-sprinkles | `node_modules/rainbow-sprinkles` | 0.17.3 | MIT |
| classnames | `node_modules/classnames` | 2.5.1 | MIT |
| usehooks-ts | `node_modules/usehooks-ts` | 3.1.1 | MIT |
| nanoid | `node_modules/nanoid` | 3.3.20 | MIT |

上表许可证取自 lockfile 的 `license` 字段；各包 LICENSE 原文未逐个读取。

### 关于 `@react95/icons` 的使用情况

M1 已安装该包（它是 `@react95/core` 的直接依赖），但**原型页没有使用其中任何图标**：本批禁用的 TaskBar / Tree / Alert / Video 正是 `@react95/core` 里唯一 `import "@react95/icons"` 的四个模块，避开它们后产物里不含任何 `.ico` 派生内容（已对 `dist/assets/*` 检索 `shell32` / `wmsui32` / `progman` / `comdlg32`，无命中）。标题栏控制按钮改用 `TitleBar.Option` + 文本字形。

## 三、图像与商标例外（重要）

React95 仓库 LICENSE 首行原文：

> Windows and all associated images are the property of the Microsoft Corp and are not covered by this license.

因此：

1. MIT 只覆盖 React95 的代码，**不覆盖** Windows 及相关图像。
2. `@react95/icons` 包内的 `shell32_*`、`wmsui32_*`、`progman_*`、`comdlg32_*` 等 `.ico` 属上述排除范围的可能性无法排除，**不得按 MIT 再分发**。
3. 本项目硬约束：不使用微软商标、Logo、系统壁纸、开始菜单图标。图标应改用自绘单色 SVG。
4. 上述第 2、3 点与模版「图标只用 `@react95/icons`」冲突，已在 `docs/UI_ARCHITECTURE_RESEARCH.md` 结论中列为 M1 前待确认项。

## 四、已调研但**不引入**的项目

| 项目 | 版本 | 许可证 | 版权声明 | 备注 |
| --- | --- | --- | --- | --- |
| 98.css | 0.1.21 | MIT | Copyright 2020 Jordan Scales | 纯 CSS，无 JS；不与 React95 同时引入 |
| XP.css | 0.2.6 | MIT | Copyright 2020 Adam Hammad, Jordan Scales | 98.css 扩展；`themes/XP/icon/` 下 32 个 SVG 素材来源未核实 |
| @ditherweb/ui | 0.1.0 | MIT | README 写「MIT © 2026 Ditherweb Contributors」；LICENSE 原文未核实 | 仅设计参考，不复制代码 |
| retroweb（`JayatheerthManjunath/retroweb`） | 无发布版本（GitHub Releases 为空，npm 无此包） | 仓库**无 LICENSE 文件**；`pages/license.html` 声明代码为 MIT、像素画与文字内容为 CC BY 4.0 | 页面署名为 `Copyright (c) 2026 Pixel`（与仓库所有者 `JayatheerthManjunath` 不一致） | 纯静态 HTML/CSS/JS，非组件库；仅设计参考，不复制代码 |

## 五、若引入 React95，需保留的声明

MIT 要求在分发时保留版权声明与许可声明。建议在仓库保留本文件，并在站点页脚或「关于」处保留一行：

```
React95 — Copyright (c) 2018 React95 — MIT License
https://github.com/React95/React95/blob/master/LICENSE
```

（是否在站点页面展示由 M1 决定；仓库内保留本文件为最低要求。）

## 六、待办

1. M1 安装后按 `frontend/package-lock.json` 回写实际解析版本与完整传递依赖许可证。
2. 读 `@ditherweb/ui` 仓库 LICENSE 原文（若将来考虑引入）。
3. 读 XP.css `themes/XP/icon/` 素材来源说明（若将来考虑引入）。
4. retroweb 已按 `https://github.com/JayatheerthManjunath/retroweb` 补齐；若将来要复制其代码，需先向权利人确认许可（仓库无 LICENSE 文件，声明仅在 `pages/license.html`，版权人署名为 Pixel）。
