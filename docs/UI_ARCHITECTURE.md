# UI 架构

改界面前先读这份。它记录的是已经验收、不要推翻的东西。

## 一、组成

| 层 | 实现 | 位置 |
| --- | --- | --- |
| 组件 | React95 v10（`@react95/core` 10.4.11） | `src/components/retro/` 包一层 |
| 主题与壳样式 | 手写 CSS，无 layer | `src/styles/retro.css` |
| 工具类 | Tailwind 4，`@theme` 定义 token | `src/index.css` |
| 图谱 | `@xyflow/react` 13 | `src/pages/GraphPage.tsx` |
| 地图 | Canvas 2D + Marching Squares | `src/pages/MapPage.tsx`、`src/lib/contour.ts` |

没有 `tailwind.config.js`，Tailwind 4 的配置写在 CSS 里。

## 二、样式层顺序（改错会整站变样）

`src/main.tsx` 的引入顺序固定：

```ts
import './styles/layers.css'              // 只声明 @layer theme, base, react95, components, utilities
import './index.css'                      // Tailwind，preflight 在 base
import '@react95/core/themes/win95.css'   // React95 主题变量
import './styles/retro.css'               // token 与 --r95-color-* 覆盖，无 layer
import App from './App.tsx'               // 必须最后
```

三条规则：

1. `layers.css` 必须排第一。浏览器按第一次出现的顺序定 layer 优先级，晚声明无效。
2. `import App` 必须排最后。React95 的组件样式是各组件自己 import 的 CSS，早加载会把 `react95` 层挤到 `base` 之前，Tailwind preflight 的 `button { background: transparent }` 会压掉按钮和输入框样式。
3. `retro.css` 不写 `@layer`，靠「无 layer 压过所有 layer」覆盖 React95 与 Tailwind。给 React95 组件加间距用外层容器，不要加 `!important`。

## 三、色彩

```css
--bg-main: #111311;    --bg-panel: #20241f;   --bg-window: #292c27;
--text-main: #d4d1c4;  --text-muted: #92948b;
--line: #55584f;       --line-light: #85867d;
--unknown: #e8e5d9;    --explored: #090a09;
--accent-red: #813b36; --accent-green: #80917b;
```

`--text-muted` 压在 `--bg-window` 上的对比度是 4.6:1，刚好过线。再调浅会失去层次，再调深就不合规，不要随手改。

凹凸边框用 `--line-light` 做上/左亮边、`--explored` 做下/右暗边，`--r95-shadow-out` / `--r95-shadow-in` / `--r95-shadow-input` 三个变量统一定义。

## 四、组件

`src/components/retro/`：

| 组件 | 用途 |
| --- | --- |
| `SiteHeader` | 站名、收录统计、系统时间、移动端抽屉按钮 |
| `SideNavigation` | 目录导航，当前项高亮，移动端抽屉 |
| `StatusBar` | 底部状态行：栏目、路径、后端状态、模式 |
| `RetroWindow` | 带标题栏的容器 |
| `TitleBarControls` | 自绘的最小化/最大化/关闭 |
| `RetroButton` | 主/次/危险三种 |
| `RetroInput` | 单行输入与文本域 |

**不要用 `TitleBar.Close` / `Minimize` / `Maximize`**：它们渲染包内固定颜色的 SVG data URI，在暗色标题栏上是黑块。

**禁用 `TaskBar`、`Tree`、`Alert`、`Video`**：这四个组件内部 import `@react95/icons`，会把 shell32 系列系统图标打进产物。React95 的 LICENSE 首行写明 Windows 图像不在 MIT 覆盖内。

`@react95/icons` 会作为 `core` 的依赖被装进 `node_modules`，但代码里不要引用它。图标自绘单色 SVG。

## 五、编号

`src/lib/useStoryCodes.ts` 提供全量编号，首页、档案馆、地图节点、图谱节点共用。规则：按 `createdAt` 升序，同刻用 `id` 兜底，格式 `KC-0001`。

编号必须基于**全量列表**。用筛选后的列表算，在档案馆搜过之后回首页编号会和地图对不上。

## 六、动效

只做入场、状态切换、加载三类，单次不超过 2 秒，结束停在终态。

地图的生长动画 1.4 秒，`prefers-reduced-motion: reduce` 下直接终态。验收截图必须在 reduce 下拍，否则会拍到中间帧。

## 七、确定性

同一份数据、同一视口，刷新前后截图必须逐字节一致。地图坐标与指纹都不能被 UI 改动影响。

`MapPage.tsx` 里的 `ensurePositions`、`fingerprint`，以及 `src/lib/contour.ts`、`src/lib/graphLayout.ts` 都属于算法层，改 UI 不要碰。

## 八、没做的

- `URBAN LEGENDS`、`FOLKLORE`、`GENERATED STORIES`、`ENTITY DATABASE` 四个栏目没有对应页面，导航里是纯文本标「未开放」，不要为空栏目建页面。
- 融合怪谈落在来源节点之间：未实现。要改 `graphLayout.ts` 和坐标生成，会推翻确定性验收，单独立项。
- 地图在手机上的节点标签较挤，尚未做标签聚合。

## 九、验收命令

```bash
cd frontend && npm run build && npm ci --dry-run
node tools/ui-accept/check.mjs --base http://127.0.0.1:5173/kaidan-creator \
  --routes /,/archive,/create,/map,/graph,/data,/settings
```

脚本会输出每条路由的 console 错误、两种宽度截图、`/map` 刷新前后 SHA256 对比，任一路由白屏或报错退出码非 0。

本机 npm 全局设了 `legacy-peer-deps=true`，装带 peer 的包不会把 peer 写进 lockfile，CI 上 `npm ci` 会报 `Missing from lock file`。动过依赖必须跑一次 `npm ci --dry-run`。
