# 阶段 C 第三部分 验收记录 — 探索地图与关系图谱

本次只做两页：`/map` 探索地图、`/graph` 关系图谱，外加首页两张入口卡片接线。
没有改动 AI 相关代码，没有改动后端，没有改动已有页面（档案馆、详情页、创作页、设置页）。

- 数据：后端模式（`VITE_DATA_MODE=backend`，API `http://127.0.0.1:8000`），库内 8 篇怪谈 / 7 条关系
- 环境：Node v22.22.2 / Vite 8.4.1 / React 19 / @xyflow/react 13.0.3
- 截图目录：`docs/screenshots/`

## 一、边界算法选型：Marching Squares

`frontend/src/lib/contour.ts` 用 Marching Squares，不选凸包或 Alpha Shape，理由：

1. **凸包会把凹陷填平**。怪谈之间的关系是零散、成团的，凸包连出来的是一圈围栏，看不出"哪里常去、哪里有断层"。
2. **Alpha Shape 的 alpha 半径对疏密极敏感**。节点分布不均时，同一 alpha 要么把相邻两团并成一坨，要么把一团切碎成孤立小岛；调参空间窄，且结果随点集变化剧烈，不符合"同一批数据永远同一张图"。
3. **Marching Squares 直接作用于标量场**。每个节点是一个高斯核，叠加成密度场，取等值线就是边界。凹陷、缺口、通道都是场本身长出来的，不需要额外拓扑判断；算法纯确定（无随机数、无时间依赖），复核容易。

实现要点：
- 密度场 `kernel(d², σ²) = exp(-d² / (2σ²))`，`σ = radius × 0.62`，每点影响半径 `3 × radius`
- 默认 `radius=180, cellSize=16, threshold=0.34, smoothPasses=2`；地图页实际用 `FIELD_RADIUS=165, FIELD_CELL=11, FIELD_THRESHOLD=0.33`
- 峰值归一化后 `level = threshold × min(peak, 1.6)`，避免单点时整块变黑
- 16 种角点情形查表，5/10 两个歧义情形拆成两段不闭合折线
- 线段按端点哈希拼成闭合环，只用长度 ≥ 6 的环，Chaikin 平滑两轮

## 二、确定性布局（刷新不变的根）

`frontend/src/lib/graphLayout.ts` 里两个纯函数：

- `computeDeterministicLayout(ids, edges, options)`：力导向。初值用 FNV-1a 散列函数 `hashUnit(id, salt)` 生成角度与半径，不用 `Math.random`；边先去重再按 `(lo, hi)` 排序，保证每次浮点累加顺序一致；退火系数随迭代线性下降。
- `normalizeLayout(points, targetSpan)`：等比缩放到目标跨度。**这一步是地图能看的前提** —— 力导向的绝对跨度跟节点数强相关（8 个点能摊到 2500px），而密度场半径是固定值，不归一化时每个点各自孤立在自己的小圆里，等值线只剩碎片。
- `resolveOverlaps(points, {width, height})`：矩形碰撞松弛，供图谱页用（地图页用密度场，不需要）。

坐标落盘：`repository.listMapPositions / saveMapPositions / clearMapPositions`。演示模式写 IndexedDB 的 `mapPositions` store（DB 版本 1 → 2 升级而来）；后端模式调 `/api/map-positions`，**该路由后端尚未实现**，404/405 时回退 localStorage，界面如实标注"后端还没有地图接口，坐标暂存在这台浏览器"。

## 三、截图一致性验证（硬指标）

要求：打开 `/map` 截图 → 刷新 → 再截图，两张必须一样。

| 场景 | 文件 | 字节数 | SHA-256（前 16） |
| --- | --- | --- | --- |
| 首次进入 | `final-map-1.png` | 123649 | `e5ec314ef9d526a4` |
| 刷新后 | `final-map-2.png` | 123649 | `e5ec314ef9d526a4` |

`cmp` 结果：**IDENTICAL**（逐字节相同）。
坐标指纹（页面右上角显示）两次都是 `32ac422f`。

额外场景也已验证为同字节：跳 `/archive` 再回来、跳 `/graph` 再回来、视口宽度 1280 → 1100 → 1280。

关系图谱侧的一致性（同一份节点集合 → 同一视口）：

| 场景 | viewport transform | 节点 transform 序列 |
| --- | --- | --- |
| 首次 | `matrix(0.899, 0, 0, 0.899, 109.342, 156.746)` | 一致 |
| 刷新 | 同上 | 一致 |

仓库内保留的两份存证：`docs/screenshots/stage-c3-map.png` 与 `stage-c3-map-refresh.png`（同样逐字节相同）。

## 四、为了"截图能一样"，实际修掉的六个问题

这些都是真实存在、会导致两张图不一致或画面不可用的 bug，不是预防性重构：

1. **canvas 永远 300×150**
   载入期 `if (loading) return <p>读取中…</p>` 提前返回，那一段 JSX 里没有 canvas；`useEffect(..., [])` 里 `wrapRef.current` 为 null，且依赖空数组只跑一次，数据回来后 canvas 挂上也不会重跑。改成 callback ref 后正常。

2. **滚动条出现导致容器宽度跳 24px**
   页面从"比视口短"变"比视口长"时滚动条出现，容器宽度一次变化，同一份坐标被画成两种像素尺寸。`index.css` 加 `html { overflow-y: scroll; scrollbar-gutter: stable; }`。

3. **canvas 反向撑宽父容器（宽 14px）**
   `grid-cols-[1fr_18rem]` 首个子项缺 `min-w-0`，`1fr` 轨道的 min-content 被 canvas 固定像素宽度撑住。补 `min-w-0` 与 `.kc-map-canvas { max-width: 100% }`。

4. **等值线碎成孤岛**
   力导向绝对跨度 2500px 而密度场半径固定 165，每个点各自成一个圆。加 `normalizeLayout` 把跨度收到 `spacing × 2.4 × √n` 后，边界连成两块可辨认的陆地（右上斜长条 + 左下小圆岛），有自然通道与凹陷。

5. **一次性文案让首屏与刷新后不同**
   原右栏有 `本次为 N 篇新怪谈补了位置。`，首次 `created=8` 多一行、刷新后消失。改为固定文案，`created/pruned` 只在验证文档里记录，不进画面。

6. **图谱取景停在左上角**
   `fitView` 在节点宽度尚未写入 store 时调用，会算出空包围盒并静默返回，画面停在单位矩阵。改为自己算：等 `useNodesInitialized` + 容器尺寸就绪，用布局坐标 + DOM 真实尺寸求包围盒，按"不低于可读下限、不超过 1.1、永远居中"三个规则算唯一视口。同一节点集合 → 同一视口。

## 五、交互实测（关系图谱）

| 操作 | 结果 |
| --- | --- |
| 点节点「枯井」 | `.kc-node-on` 2 个 / `.kc-node-off` 6 个；侧栏显示 枯井 / 导入 TXT / 67 字 / 2 条关系 / 打开详情 |
| 点连线 | 用 `path.getPointAtLength(len/2)` 取中点点击；侧栏显示 夜班护士的第七床 → 四楼没有第四个房间 / 共同地点 / AI 推测 / 建立者 AI / 说明文字 |
| 拖动节点 | 位移 `dx=-252, dy=-53`，只改屏幕位置，不回写数据层 |
| 滚轮缩放 | viewport `matrix(0.942593,…)` → `matrix(1.14819,…)` |
| 空白处拖动 | 可平移；点空白清空选中 |
| 缩放按钮 | `+` / `−` / 复位（复位回到上面那个固定视口） |

图例口径：虚线 = AI 推测未确认；实线 = 已确认。选中时高亮边加粗变白并显示关系类型标签。

## 六、移动端 390×844

| 页面 | scrollWidth | clientWidth | 横向溢出 |
| --- | --- | --- | --- |
| `/map` | 375 | 375 | 无 |
| `/graph` | 375 | 375 | 无 |
| `/` | 375 | 375 | 无 |

图谱在窄屏的取舍：8 张 208px 宽的卡片塞进 325px 画布，全塞进去字号会掉到 6px 等于不可读。所以设 `MIN_READABLE_ZOOM = 0.72`（节点标题 12.5px × 0.72 ≈ 9px，是手机上还能认清字的下限），宁可一屏只显示一部分、其余靠拖动，并在页面上明写"屏幕较窄，一次显示不完所有节点；保住字号不缩到看不清，其余拖动查看"。桌面端不受影响（1280 宽下缩放 0.899，8 个节点全部可见，字号 11.2px）。

## 七、构建与静态检查

```
$ npm run build
✓ 67 modules transformed.
dist/index.html                       0.53 kB │ gzip:   0.35 kB
dist/assets/GraphPage-bSyOAvy0.css   15.99 kB │ gzip:   2.70 kB
dist/assets/index-CGB4wwB1.css       27.82 kB │ gzip:   6.14 kB
dist/assets/GraphPage-CirbZzZ-.js   257.97 kB │ gzip:  88.44 kB
dist/assets/index-DVRV4XG0.js       343.95 kB │ gzip: 106.75 kB
✓ built in 346ms

$ npm run lint
Found 0 warnings and 0 errors.
Finished in 76ms on 27 files with 116 rules using 16 threads.
```

`npx tsc -b --force` 无输出（零类型错误）。
构建有一条无害提示：`[MODULE_LEVEL_DIRECTIVE]` 关于 `node_modules/react-compiler-runtime/dist/index.js:14` 的 `"use no memo"` 在打包后可能不保留，来自依赖包本身。

`GraphPage` 单独拆包（257.97 kB / gzip 88.44 kB），因为它带 @xyflow/react；档案馆等页面的首包不受影响。

## 八、截图清单

| 文件 | 说明 |
| --- | --- |
| `stage-c3-map.png` | 探索地图桌面版，1280×900 |
| `stage-c3-map-refresh.png` | 刷新后，与上一张逐字节相同 |
| `stage-c3-graph.png` | 关系图谱桌面版，8 节点 7 关系全部可见 |
| `stage-c3-home.png` | 首页三张入口卡片 |
| `stage-c3-map-mobile.png` | 探索地图 390×844 |
| `stage-c3-graph-mobile.png` | 关系图谱 390×844 |

## 九、已知限制

1. 后端没有 `/api/map-positions` 路由，后端模式下坐标存在浏览器 localStorage，界面已标注。要真正跨设备一致，需要后端补这三个接口。
2. 节点很多（比如 50 篇以上）时，密度场会连成一大片，边界只剩下外轮廓。届时需要按连接强度分级取多个等值线，本次没做。
3. 窄屏一次显示不完所有节点（见第五节取舍说明），需拖动查看。
4. 图谱的节点拖动位置不持久化，刷新回到确定性布局 —— 这是刻意的：图谱是观察视图，不是编辑器。
