/**
 * 确定性布局。
 *
 * 为什么必须是确定性的：探索地图要求「刷新后画面完全一致」。任何 Math.random()
 * 或依赖当前时间的初值都会让两次渲染的坐标不同，截图就对不上。
 *
 * 这里的做法：
 * - 初值由 id 的 FNV-1a 散列决定（同一串字符永远得到同一个角度和半径）
 * - 之后跑固定轮数的力导向松弛（斥力 + 弹簧 + 向心），轮数固定、浮点运算顺序固定
 * - 边先排序去重，保证累加顺序一致（浮点加法不满足结合律）
 * - 结果统一平移归零并保留 1 位小数，避免"几乎相同"的坐标抖动
 *
 * 同一批 id + 同一批边 → 永远得到同一组坐标。
 */

export interface LayoutEdgeInput {
  source: string
  target: string
}

export interface LayoutPoint {
  x: number
  y: number
}

export interface LayoutOptions {
  /** 理想边长，同时决定斥力强度 */
  spacing?: number
  /** 松弛轮数，固定值保证确定性 */
  iterations?: number
  /** 向心引力，防止孤立节点飘走 */
  gravity?: number
}

/** FNV-1a 散列 → [0,1)。同一输入永远同一输出，不依赖运行时随机数。 */
export function hashUnit(text: string, salt = 0): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  let s = Math.imul(salt + 1, 2246822519) >>> 0
  h = (h ^ s) >>> 0
  h = Math.imul(h ^ (h >>> 15), 2654435761) >>> 0
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function round1(v: number): number {
  return Math.round(v * 10) / 10
}

/**
 * 计算布局。返回 id → 坐标。坐标已平移到左上角为 (0,0)。
 */
export function computeDeterministicLayout(
  ids: string[],
  edges: LayoutEdgeInput[],
  options: LayoutOptions = {},
): Record<string, LayoutPoint> {
  const spacing = options.spacing ?? 170
  const iterations = options.iterations ?? 420
  const gravity = options.gravity ?? 0.035

  const unique = Array.from(new Set(ids)).sort()
  const n = unique.length
  const result: Record<string, LayoutPoint> = {}
  if (n === 0) return result
  if (n === 1) {
    result[unique[0]] = { x: 0, y: 0 }
    return result
  }

  const indexOf = new Map<string, number>()
  const px = new Float64Array(n)
  const py = new Float64Array(n)
  const dx = new Float64Array(n)
  const dy = new Float64Array(n)

  unique.forEach((id, i) => {
    indexOf.set(id, i)
    const angle = (2 * Math.PI * i) / n + hashUnit(id, 3) * 0.45
    const radius = spacing * 0.62 * Math.sqrt(n) * (0.55 + 0.45 * hashUnit(id, 11))
    px[i] = Math.cos(angle) * radius
    py[i] = Math.sin(angle) * radius
  })

  // 边排序 + 去重：保证弹簧力的累加顺序在任何输入排列下都一致
  const linkKeys = new Set<string>()
  const links: Array<[number, number]> = []
  for (const e of edges) {
    const a = indexOf.get(e.source)
    const b = indexOf.get(e.target)
    if (a === undefined || b === undefined || a === b) continue
    const lo = Math.min(a, b)
    const hi = Math.max(a, b)
    const key = `${lo}-${hi}`
    if (linkKeys.has(key)) continue
    linkKeys.add(key)
    links.push([lo, hi])
  }
  links.sort((l, r) => (l[0] - r[0]) || (l[1] - r[1]))

  const k = spacing
  for (let step = 0; step < iterations; step += 1) {
    dx.fill(0)
    dy.fill(0)

    // 斥力：所有节点两两相斥，避免重叠
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let ox = px[i] - px[j]
        let oy = py[i] - py[j]
        let d2 = ox * ox + oy * oy
        if (d2 < 0.01) {
          // 完全重合时用散列给一个固定方向，而不是随机数
          const ang = hashUnit(`${unique[i]}|${unique[j]}`, 5) * Math.PI * 2
          ox = Math.cos(ang) * 0.1
          oy = Math.sin(ang) * 0.1
          d2 = 0.01
        }
        const d = Math.sqrt(d2)
        const force = (k * k) / d
        const ux = ox / d
        const uy = oy / d
        dx[i] += ux * force
        dy[i] += uy * force
        dx[j] -= ux * force
        dy[j] -= uy * force
      }
    }

    // 弹簧：有关系的两篇互相拉近，形成可读的簇
    for (const [a, b] of links) {
      const ox = px[a] - px[b]
      const oy = py[a] - py[b]
      const d = Math.max(Math.sqrt(ox * ox + oy * oy), 0.01)
      const force = (d * d) / k
      const ux = ox / d
      const uy = oy / d
      dx[a] -= ux * force
      dy[a] -= uy * force
      dx[b] += ux * force
      dy[b] += uy * force
    }

    // 向心：孤立节点不会无限漂远
    for (let i = 0; i < n; i += 1) {
      dx[i] -= px[i] * gravity
      dy[i] -= py[i] * gravity
    }

    // 退火：步长逐轮收缩，末段只剩微调
    const cooling = 0.09 * (1 - step / iterations) + 0.006
    const maxStep = spacing * 0.5
    for (let i = 0; i < n; i += 1) {
      let sx = dx[i] * cooling
      let sy = dy[i] * cooling
      const mag = Math.sqrt(sx * sx + sy * sy)
      if (mag > maxStep) {
        sx = (sx / mag) * maxStep
        sy = (sy / mag) * maxStep
      }
      px[i] += sx
      py[i] += sy
    }
  }

  let minX = Infinity
  let minY = Infinity
  for (let i = 0; i < n; i += 1) {
    if (px[i] < minX) minX = px[i]
    if (py[i] < minY) minY = py[i]
  }
  unique.forEach((id, i) => {
    result[id] = { x: round1(px[i] - minX), y: round1(py[i] - minY) }
  })
  return result
}

/**
 * 把布局结果整体缩放到指定跨度内。
 *
 * 为什么需要：力导向跑出来的绝对尺度跟节点数强相关（8 个点能摊到 2500px 宽），
 * 而地图的密度场半径是固定的。尺度不归一，每个点都孤立在自己的小圆里，
 * 算出来的"已探索区域"就是一堆互不相连的碎片，看不出是被走出来的地方。
 *
 * 归一化之后：节点间距落在密度场半径的同一量级，彼此有关系的点自然连成片，
 * 没关系的点各自成岛。这一步是纯几何变换，不引入随机，确定性不受影响。
 */
export function normalizeLayout(
  points: Record<string, LayoutPoint>,
  targetSpan: number,
): Record<string, LayoutPoint> {
  const ids = Object.keys(points)
  if (ids.length === 0) return points
  if (ids.length === 1) {
    const mid = targetSpan / 2
    return { [ids[0]]: { x: round1(mid), y: round1(mid) } }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const id of ids) {
    const p = points[id]
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }

  const w = Math.max(maxX - minX, 0.001)
  const h = Math.max(maxY - minY, 0.001)
  // 等比缩放：长边贴合 targetSpan，短边按原比例留白，形状不变形
  const scale = targetSpan / Math.max(w, h)
  const out: Record<string, LayoutPoint> = {}
  for (const id of ids) {
    const p = points[id]
    out[id] = {
      x: round1((p.x - minX) * scale),
      y: round1((p.y - minY) * scale),
    }
  }
  return out
}

/**
 * 矩形碰撞松弛。
 *
 * 力导向只知道"拉力/斥力"，不知道节点是实心方块。8 个点跑完，最近的几个
 * 之间只隔 100 多像素，而节点本身宽 208 —— 画出来就是一片互相压住的卡片，
 * 再怎么缩放都是糊的（缩放是等比的，重叠关系不会变）。
 *
 * 这里在布局之后做固定轮数的 AABB 推开：
 * - 每轮按 id 顺序成对处理，位移量只由当前坐标决定
 * - 固定迭代次数，没有随机、没有时间
 * - 结果与输入顺序无关（内部先按 id 排序）
 *
 * 推完之后相邻节点之间至少留出 gapX / gapY，fitView 就能给出一个既完整又可读的缩放。
 */
export interface RectOptions {
  /** 节点宽度 */
  width: number
  /** 节点高度 */
  height: number
  /** 水平最少留白 */
  gapX?: number
  /** 垂直最少留白 */
  gapY?: number
  /** 迭代轮数 */
  iterations?: number
}

export function resolveOverlaps(
  points: Record<string, LayoutPoint>,
  options: RectOptions,
): Record<string, LayoutPoint> {
  const gapX = options.gapX ?? 28
  const gapY = options.gapY ?? 22
  const iterations = options.iterations ?? 260
  const halfW = options.width / 2
  const halfH = options.height / 2
  const minDX = options.width + gapX
  const minDY = options.height + gapY

  const ids = Object.keys(points).sort()
  const n = ids.length
  const out: Record<string, LayoutPoint> = {}
  if (n === 0) return out

  const cx = new Float64Array(n)
  const cy = new Float64Array(n)
  ids.forEach((id, i) => {
    cx[i] = points[id].x + halfW
    cy[i] = points[id].y + halfH
  })

  /*
   * 光有推开，8 张卡片会被压成一条 4000 多像素的长链，
   * fitView 只好缩到 0.15，字还是看不清。
   * 所以每一轮推完之后再往质心收一点点（前 2/3 轮收、后 1/3 轮只推不收），
   * 让"够不重叠"和"别摊太开"互相制衡，最终落在一个能看清的尺寸上。
   */
  const gravitySteps = Math.floor(iterations * 0.66)
  const gravity = 0.035

  for (let step = 0; step < iterations; step += 1) {
    let moved = false
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const ox = cx[j] - cx[i]
        const oy = cy[j] - cy[i]
        const overlapX = minDX - Math.abs(ox)
        const overlapY = minDY - Math.abs(oy)
        if (overlapX <= 0 || overlapY <= 0) continue

        moved = true
        // 沿"更容易推开的那一轴"分开：位移小、形状破坏少
        if (overlapX / minDX <= overlapY / minDY) {
          const dir = ox >= 0 ? 1 : -1
          const push = (overlapX / 2) * 0.55 + 0.35
          cx[i] -= dir * push
          cx[j] += dir * push
        } else {
          const dir = oy >= 0 ? 1 : -1
          const push = (overlapY / 2) * 0.55 + 0.35
          cy[i] -= dir * push
          cy[j] += dir * push
        }
      }
    }
    if (step < gravitySteps) {
      let mx = 0
      let my = 0
      for (let i = 0; i < n; i += 1) {
        mx += cx[i]
        my += cy[i]
      }
      mx /= n
      my /= n
      for (let i = 0; i < n; i += 1) {
        cx[i] -= (cx[i] - mx) * gravity
        cy[i] -= (cy[i] - my) * gravity
      }
    }
    if (!moved && step >= gravitySteps) break
  }

  let minX = Infinity
  let minY = Infinity
  for (let i = 0; i < n; i += 1) {
    if (cx[i] < minX) minX = cx[i]
    if (cy[i] < minY) minY = cy[i]
  }
  ids.forEach((id, i) => {
    out[id] = { x: round1(cx[i] - minX - halfW), y: round1(cy[i] - minY - halfH) }
  })
  return out
}
