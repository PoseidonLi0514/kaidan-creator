/**
 * 探索地图的有机边界：Marching Squares。
 *
 * 为什么不用 Alpha Shape / 凸包：
 * - 凸包会把所有点包成一个凸多边形，凹进去的走廊被直接填平，看起来像"围栏"而不是"被踩出来的路"
 * - Alpha Shape 需要一个 alpha 半径，对疏密不均的点很敏感，参数一错就碎成几块或并成一坨
 * - Marching Squares 在标量场上取等值线，天然能长出凹陷和缺口，且完全确定——
 *   标量场只由节点坐标与散列决定，没有随机数，同一批点永远得到同一条路径
 *
 * 实现要点：
 * 1. 把节点坐标映射到密度场（每个节点是场上的一个高斯核）
 * 2. 在网格上对每个 2×2 单元按 16 种情形查表，得到一条或多条线段
 * 3. 用线性插值把线段端点切到等值面上，边界因此是平滑的曲线而非锯齿
 * 4. 最后做一次 Chaikin 平滑，让轮廓更接近"手绘边界"
 *
 * 全部纯函数，同一输入必然同一输出（供"截图 → 刷新 → 截图"一致性校验）。
 */

export interface FieldPoint {
  x: number
  y: number
  /** 影响半径，默认同全局 radius */
  radius?: number
}

export interface ContourOptions {
  /** 高斯核影响半径（世界坐标） */
  radius?: number
  /** 场采样格距，越小越精细、越慢 */
  cellSize?: number
  /** 等值面阈值，0~1，越大边界越贴合节点 */
  threshold?: number
  /** 平滑迭代次数，0 表示不平滑 */
  smoothPasses?: number
}

export interface ContourResult {
  /** 每个连通区域一条闭合路径，坐标已落在世界坐标上 */
  paths: Array<Array<{ x: number; y: number }>>
  /** 采样网格的包围盒，调试用 */
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

const DEFAULT_OPTIONS: Required<ContourOptions> = {
  radius: 180,
  cellSize: 16,
  threshold: 0.34,
  smoothPasses: 2,
}

/** 两点间的场强度：高斯核，超出 3σ 视为 0，避免全图重算 */
function kernel(d2: number, sigma2: number): number {
  return Math.exp(-d2 / (2 * sigma2))
}

/**
 * 在给定包围盒内采样密度场并抽取等值线。
 */
export function marchingSquares(points: FieldPoint[], options: ContourOptions = {}): ContourResult {
  const opt = { ...DEFAULT_OPTIONS, ...options }
  const radius = Math.max(opt.radius, 8)
  const cell = Math.max(opt.cellSize, 2)
  const sigma2 = (radius * 0.62) * (radius * 0.62)

  const emptyBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  if (points.length === 0) return { paths: [], bounds: emptyBounds }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    const r = p.radius ?? radius
    if (p.x - r < minX) minX = p.x - r
    if (p.y - r < minY) minY = p.y - r
    if (p.x + r > maxX) maxX = p.x + r
    if (p.y + r > maxY) maxY = p.y + r
  }

  // 向外留一圈，让边界自然收口而不是被采样框切断
  const pad = radius * 0.9
  minX -= pad
  minY -= pad
  maxX += pad
  maxY += pad

  const cols = Math.max(2, Math.ceil((maxX - minX) / cell) + 1)
  const rows = Math.max(2, Math.ceil((maxY - minY) / cell) + 1)

  // 采样
  const field = new Float64Array(cols * rows)
  for (const p of points) {
    const r = p.radius ?? radius
    const s2 = r === radius ? sigma2 : (r * 0.62) * (r * 0.62)
    const reach = r * 3
    const i0 = Math.max(0, Math.floor((p.x - reach - minX) / cell))
    const i1 = Math.min(cols - 1, Math.ceil((p.x + reach - minX) / cell))
    const j0 = Math.max(0, Math.floor((p.y - reach - minY) / cell))
    const j1 = Math.min(rows - 1, Math.ceil((p.y + reach - minY) / cell))
    for (let j = j0; j <= j1; j += 1) {
      const wy = minY + j * cell - p.y
      const rowBase = j * cols
      for (let i = i0; i <= i1; i += 1) {
        const wx = minX + i * cell - p.x
        const v = kernel(wx * wx + wy * wy, s2)
        if (v > 1e-4) field[rowBase + i] += v
      }
    }
  }

  // 场归一化：节点密集处的峰值会被拉回 1，阈值因此与节点数量无关
  let peak = 0
  for (let i = 0; i < field.length; i += 1) if (field[i] > peak) peak = field[i]
  if (peak <= 1e-6) return { paths: [], bounds: { minX, minY, maxX, maxY } }
  const level = opt.threshold * Math.min(peak, 1.6)

  // Marching Squares：逐单元取线段
  type Seg = [{ x: number; y: number }, { x: number; y: number }]
  const segs: Seg[] = []
  const at = (i: number, j: number) => field[j * cols + i]
  const lerp = (a: number, b: number): number => {
    const d = b - a
    if (Math.abs(d) < 1e-9) return 0.5
    return (level - a) / d
  }

  for (let j = 0; j < rows - 1; j += 1) {
    for (let i = 0; i < cols - 1; i += 1) {
      const v0 = at(i, j)
      const v1 = at(i + 1, j)
      const v2 = at(i + 1, j + 1)
      const v3 = at(i, j + 1)
      let code = 0
      if (v0 >= level) code |= 1
      if (v1 >= level) code |= 2
      if (v2 >= level) code |= 4
      if (v3 >= level) code |= 8
      if (code === 0 || code === 15) continue

      const x0 = minX + i * cell
      const y0 = minY + j * cell
      const top = { x: x0 + cell * lerp(v0, v1), y: y0 }
      const right = { x: x0 + cell, y: y0 + cell * lerp(v1, v2) }
      const bottom = { x: x0 + cell * lerp(v3, v2), y: y0 + cell }
      const left = { x: x0, y: y0 + cell * lerp(v0, v3) }

      switch (code) {
        case 1:
        case 14:
          segs.push([left, top])
          break
        case 2:
        case 13:
          segs.push([top, right])
          break
        case 3:
        case 12:
          segs.push([left, right])
          break
        case 4:
        case 11:
          segs.push([right, bottom])
          break
        case 6:
        case 9:
          segs.push([top, bottom])
          break
        case 7:
        case 8:
          segs.push([left, bottom])
          break
        case 5:
          segs.push([left, top])
          segs.push([right, bottom])
          break
        case 10:
          segs.push([top, right])
          segs.push([left, bottom])
          break
        default:
          break
      }
    }
  }

  return { paths: stitch(segs, opt.smoothPasses, cell), bounds: { minX, minY, maxX, maxY } }
}

/** 把散乱线段接成闭合路径。端点按格距容差匹配，顺序确定（按插入顺序遍历）。 */
function stitch(
  segs: Array<[{ x: number; y: number }, { x: number; y: number }]>,
  smoothPasses: number,
  cell: number,
): Array<Array<{ x: number; y: number }>> {
  const key = (p: { x: number; y: number }) =>
    `${Math.round(p.x / (cell * 0.5))}|${Math.round(p.y / (cell * 0.5))}`

  const byStart = new Map<string, number[]>()
  segs.forEach((s, idx) => {
    const k = key(s[0])
    const list = byStart.get(k)
    if (list) list.push(idx)
    else byStart.set(k, [idx])
  })

  const used = new Uint8Array(segs.length)
  const paths: Array<Array<{ x: number; y: number }>> = []

  for (let i = 0; i < segs.length; i += 1) {
    if (used[i]) continue
    const path: Array<{ x: number; y: number }> = [segs[i][0], segs[i][1]]
    used[i] = 1
    // 顺着末端不断找同一位置的下一段
    for (let guard = 0; guard < segs.length; guard += 1) {
      const tail = path[path.length - 1]
      const candidates = byStart.get(key(tail))
      if (!candidates) break
      let next = -1
      for (const c of candidates) {
        if (!used[c]) {
          next = c
          break
        }
      }
      if (next < 0) break
      used[next] = 1
      const seg = segs[next]
      if (key(seg[1]) === key(path[0])) {
        break // 闭合
      }
      path.push(seg[1])
    }
    if (path.length >= 4) paths.push(smoothPasses > 0 ? chaikin(path, smoothPasses) : path)
  }

  // 丢弃过小的碎片（噪声），按点数排序保证稳定输出顺序
  const filtered = paths.filter((p) => p.length >= 6)
  filtered.sort((a, b) => b.length - a.length)
  return filtered
}

/** Chaikin 角切平滑。闭合路径保持闭合，端点固定不动的版本会丢掉拐角，所以这里首尾相连处理。 */
function chaikin(
  path: Array<{ x: number; y: number }>,
  passes: number,
): Array<{ x: number; y: number }> {
  let current = path
  for (let p = 0; p < passes; p += 1) {
    const next: Array<{ x: number; y: number }> = []
    const n = current.length
    for (let i = 0; i < n; i += 1) {
      const a = current[i]
      const b = current[(i + 1) % n]
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    current = next
  }
  return current
}
