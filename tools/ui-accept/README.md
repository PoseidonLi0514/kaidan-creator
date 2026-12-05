# tools/ui-accept

用系统 Edge 的 CDP 端口把前端路由跑一遍，收集 console 错误、截图、并检查 `/map` 刷新前后是否逐字节一致。

**不依赖任何 npm 包**：只用 Node 内置模块（`node:child_process` / `node:crypto` / `node:fs` / 全局 `WebSocket` 与 `fetch`，需 Node 22+）。
浏览器用系统已装的 Microsoft Edge，不自带、不下载。

## 一条命令

```bash
node tools/ui-accept/check.mjs --base http://localhost:5173/kaidan-creator/ --routes /,/archive,/map,/graph,/data,/settings
```

跑完在 `tmp/ui-accept/`（已被 `.gitignore` 忽略）得到：

```text
tmp/ui-accept/
├── 1280x900/   index.png archive.png map.png graph.png data.png settings.png
│               map__refresh-before.png  map__refresh-after.png
├── 390x844/    同上
└── report.json 完整机器可读结果
```

## 输出

终端打印三张表：每条「路由 × 视口」的页面标题、console 错误条数、截图路径；console 错误明细；`/map` 刷新一致性（SHA256 前/后对比）。

`report.json` 关键字段：

| 字段 | 含义 |
| --- | --- |
| `results[]` | 每条「路由 × 视口」：`title` / `whiteScreen` / `screenshot` / `sha256` / `bytes` / `consoleErrors[]` / `networkFailures[]` |
| `refreshChecks[]` | `/map` 每视口的 `beforeSha` / `afterSha` / `identical` |
| `verdict.whiteScreens` | 白屏的「路由 @ 视口」清单，期望空数组 |
| `verdict.consoleErrorRoutes` | 有 console error 的「路由 @ 视口」清单，期望空数组 |
| `verdict.mapRefreshIdentical` | `true` / `false`；没用 `--routes` 选中 `/map` 时为 `null` |
| `fatal` | 致命错误说明（浏览器起不来、导航失败等），正常为 `null` |

## 退出码

| 码 | 含义 |
| --- | --- |
| `0` | 全过：无白屏、无 console error、`/map` 刷新一致（若跑了） |
| `1` | 有白屏 / 有 console error / 致命错误 |
| `2` | 参数错误（用法见 `--help`） |

网络请求失败（404、`ERR_ABORTED` 等）**只记录、不计入退出码**——开发态的资源缺失噪声太大，判定权交给 console error 与白屏这两条硬信号。

## 判定口径

- **白屏**：`#root` 没有子元素，或渲染出来的可见文字长度为 0（`innerText.trim()` 为空）。
- **console error**：`Runtime.consoleAPICalled` 里 `type === 'error'`、`Runtime.exceptionThrown` 未捕获异常、`Log.entryAdded` 里 `level === 'error'` 三类合并计数。
- **`/map` 刷新一致**：同一视口下「首次导航后截图」与「`Page.reload` 后截图」的 PNG 字节 SHA256 相等。地图布局是散列决定的、不用 `Math.random`，所以应当逐字节相同。

## 浏览器

默认**自己拉起**一个 headless Edge，用独立 `--user-data-dir`（在输出目录下的 `.browser-profile`），不碰你日常的浏览器配置，跑完 `taskkill /T /F` 关掉。

若本机已有带 CDP 端口的浏览器，会**直接复用**（`report.json` 里 `reusedBrowser: true`），不会杀它：

```bash
node tools/ui-accept/check.mjs --base <地址> --routes /,/map --cdp-port 9222
```

Edge 探测失败时用环境变量指定：

```bash
EDGE_PATH="/c/Program Files/Microsoft/Edge/Application/msedge.exe" node tools/ui-accept/check.mjs ...
```

## 参数

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--base` | 必填 | 站点根地址，例如 `http://localhost:5173/kaidan-creator/` |
| `--routes` | 必填 | 逗号分隔的路由，例如 `/,/archive,/map` |
| `--out` | `tmp/ui-accept` | 截图与 report.json 输出目录 |
| `--cdp-port` | `9222` | CDP 端口；该端口已有浏览器时直接复用 |
| `--timeout` | `30000` | 单次页面操作超时（毫秒） |
| `--headed` | 关 | 显示浏览器窗口（默认 headless） |
| `--keep-open` | 关 | 跑完不关闭自启动的浏览器（调试用） |
| `--help` | — | 用法 |

## 跑之前先起服务

前端是 HashRouter，路由形如 `<base>/#/map`，脚本会自动拼。dev server 用 Vite：

```bash
cd frontend && npm run dev
```

**注意**：Vite 只监听 IPv6，`http://127.0.0.1:5173` 会连不上，`--base` 要用 `http://localhost:5173/kaidan-creator/`。

## Git Bash 参数坑

Git Bash（MSYS2）会把看起来像路径的 `/x` 改写成 `D:/.../Git/x`，于是 `--routes /,/archive,/map` 到 Node 里变成 `D:/.../Git/,/archive,/map`，第一条路由就错了。

脚本已内置兜底：先 `cygpath -u` 反解，再按 `EXEPATH` 上两级推出的 MSYS 根剥离，两条都不成立才原样使用。实测 `/map` 与 `/,/archive,/map` 都能正确解析，按上面的命令原样跑即可。

## 已验证的失败路径

| 场景 | 结果 |
| --- | --- |
| 页面有 console.error、不白屏 | 退出码 1，`whiteScreens: []`，`consoleErrorRoutes` 命中 |
| 页面白屏、无 console.error | 退出码 1，`whiteScreens` 命中，`consoleErrorRoutes: []` |
| 服务端口没人监听 | 退出码 1，`fatal` 写明 `net::ERR_CONNECTION_REFUSED` |
| 未知参数 | 退出码 2 |

## 本机最近一次全量结果

```text
路由 × 视口：12 个组合
白屏：0
含 console error：0
/map 刷新一致：2/2
结论：通过（退出码 0）
```

`/map` 刷新前后 SHA256：

| 视口 | SHA256 |
| --- | --- |
| 1280x900 | `698db2a5e1abc9f14216dcb37e5aa3931013dfbc2b2767fcd277d99df58e0ddc` |
| 390x844 | `078d84a69081a73230858c7ef10700d694fe50ea48e6bd78e59a9c575ea40657` |
