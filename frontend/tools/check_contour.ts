/**
 * 等值线闭合性诊断：对比"新算法（统一定向 + 头尾双索引）"与
 * "旧算法复刻（互补情形同向 + 只按段起点接尾巴）"的断链数量。
 *
 * 断链 = 一条路径的首末点相隔超过一个格子，画到 canvas 上只能靠
 * closePath() 用直线弦封口 → 黑区里出现楔形缺口。
 *
 * 用法: node tools/check_contour.ts <positions.json>
 */
import { readFileSync } from 'node:fs'
import { contourField } from '../src/lib/contour.ts'

const FIELD_RADIUS = 165
const FIELD_CELL = 11
const FIELD_THRESHOLDS = [0.33, 0.55, 0.78]

interface Pos { story_id: string; x: number; y: number }

const pts: Pos[] = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const points = pts.map((p) => ({ x: p.x, y: p.y, radius: FIELD_RADIUS }))

const res = contourField(points, {
  radius: FIELD_RADIUS,
  cellSize: FIELD_CELL,
  thresholds: FIELD_THRESHOLDS,
  smoothPasses: 2,
})

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

console.log('=== 新算法 contourField ===')
console.log('节点数:', points.length)
let newOpen = 0
res.levels.forEach((lv, i) => {
  let open = 0
  let worst = 0
  for (const path of lv.paths) {
    const g = gap(path[0], path[path.length - 1])
    if (g > FIELD_CELL * 1.5) { open += 1; worst = Math.max(worst, g) }
  }
  newOpen += open
  console.log(
    '档位', i, 't=' + lv.threshold,
    '路径', lv.paths.length,
    '点数', lv.paths.reduce((s, p) => s + p.length, 0),
    '未闭合', open,
    open ? '最大缺口 ' + worst.toFixed(1) : '',
  )
})

/* ---------- 旧算法复刻（用于对比取证，不参与渲染） ---------- */
function kernel(d2: number, sigma2: number) { return Math.exp(-d2 / (2 * sigma2)) }

function buildGrid(points: Array<{ x: number; y: number }>, radius: number, cell: number) {
  const sigma2 = radius * 0.62 * (radius * 0.62)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x - radius); maxX = Math.max(maxX, p.x + radius)
    minY = Math.min(minY, p.y - radius); maxY = Math.max(maxY, p.y + radius)
  }
  const pad = radius * 0.9
  minX -= pad; minY -= pad; maxX += pad; maxY += pad
  const cols = Math.max(2, Math.ceil((maxX - minX) / cell) + 1)
  const rows = Math.max(2, Math.ceil((maxY - minY) / cell) + 1)
  const field = new Float64Array(cols * rows)
  for (const p of points) {
    const reach = radius * 3
    const i0 = Math.max(0, Math.floor((p.x - reach - minX) / cell))
    const i1 = Math.min(cols - 1, Math.ceil((p.x + reach - minX) / cell))
    const j0 = Math.max(0, Math.floor((p.y - reach - minY) / cell))
    const j1 = Math.min(rows - 1, Math.ceil((p.y + reach - minY) / cell))
    for (let j = j0; j <= j1; j += 1) {
      const wy = minY + j * cell - p.y
      for (let i = i0; i <= i1; i += 1) {
        const wx = minX + i * cell - p.x
        const v = kernel(wx * wx + wy * wy, sigma2)
        if (v > 1e-4) field[j * cols + i] += v
      }
    }
  }
  return { field, cols, rows, minX, minY, cell }
}

/** 旧查表：互补情形同方向（1=[left,top] 与 14=[top,left] 方向相反？旧版把 14 也写成 [top,left]，
 *  但 2/13、3/12、4/11、6/9、7/8 被并成同向），这里复刻"全部按左下起笔"的旧行为。 */
function oldExtract(grid: ReturnType<typeof buildGrid>, level: number) {
  const { field, cols, rows, minX, minY, cell } = grid
  const segs: Array<[{ x: number; y: number }, { x: number; y: number }]> = []
  const at = (i: number, j: number) => field[j * cols + i]
  const lerp = (a: number, b: number) => {
    const d = b - a
    if (Math.abs(d) < 1e-9) return 0.5
    const t = (level - a) / d
    return t < 0 ? 0 : t > 1 ? 1 : t
  }
  for (let j = 0; j < rows - 1; j += 1) {
    for (let i = 0; i < cols - 1; i += 1) {
      const v0 = at(i, j), v1 = at(i + 1, j), v2 = at(i + 1, j + 1), v3 = at(i, j + 1)
      let code = 0
      if (v0 >= level) code |= 1
      if (v1 >= level) code |= 2
      if (v2 >= level) code |= 4
      if (v3 >= level) code |= 8
      if (code === 0 || code === 15) continue
      const x0 = minX + i * cell, y0 = minY + j * cell
      const top = { x: x0 + cell * lerp(v0, v1), y: y0 }
      const right = { x: x0 + cell, y: y0 + cell * lerp(v1, v2) }
      const bottom = { x: x0 + cell * lerp(v3, v2), y: y0 + cell }
      const left = { x: x0, y: y0 + cell * lerp(v0, v3) }
      // 旧版：每种情形都从"较左/较上"的点出发，不区分内外侧
      switch (code) {
        case 1: segs.push([left, top]); break
        case 2: segs.push([top, right]); break
        case 3: segs.push([left, right]); break
        case 4: segs.push([right, bottom]); break
        case 5: segs.push([left, top]); segs.push([right, bottom]); break
        case 6: segs.push([top, bottom]); break
        case 7: segs.push([left, bottom]); break
        case 8: segs.push([left, bottom]); break      // ← 旧版与 7 同向（应为 [bottom,left]）
        case 9: segs.push([bottom, top]); break
        case 10: segs.push([top, right]); segs.push([bottom, left]); break
        case 11: segs.push([bottom, right]); break
        case 12: segs.push([right, left]); break
        case 13: segs.push([top, right]); break        // ← 旧版与 2 同向（应为 [right,top]）
        case 14: segs.push([top, left]); break
      }
    }
  }
  return segs
}

/** 旧拼接：只按"段的起点"建索引，接不上就断链。 */
function oldStitch(segs: Array<[{ x: number; y: number }, { x: number; y: number }]>, cell: number) {
  const key = (p: { x: number; y: number }) =>
    String(Math.round(p.x / (cell * 0.5))) + '|' + String(Math.round(p.y / (cell * 0.5)))
  const byStart = new Map<string, number[]>()
  segs.forEach((s, i) => {
    const k = key(s[0])
    const l = byStart.get(k)
    if (l) l.push(i); else byStart.set(k, [i])
  })
  const used = new Uint8Array(segs.length)
  const paths: Array<Array<{ x: number; y: number }>> = []
  for (let i = 0; i < segs.length; i += 1) {
    if (used[i]) continue
    used[i] = 1
    const path = [segs[i][0], segs[i][1]]
    for (let g = 0; g <= segs.length; g += 1) {
      const k = key(path[path.length - 1])
      const list = byStart.get(k)
      let next = -1
      if (list) for (const c of list) if (!used[c]) { next = c; break }
      if (next < 0) break
      used[next] = 1
      path.push(segs[next][1])
    }
    paths.push(path)
  }
  return paths.filter((p) => p.length >= 2)
}

const grid = buildGrid(points, FIELD_RADIUS, FIELD_CELL)
let peak = 0
for (let i = 0; i < grid.field.length; i += 1) if (grid.field[i] > peak) peak = grid.field[i]
const cap = Math.min(peak, 1.6)

console.log('')
console.log('=== 旧算法复刻（互补情形同向 + 单索引拼接） ===')
let oldOpen = 0
for (const t of FIELD_THRESHOLDS) {
  const raw = oldStitch(oldExtract(grid, t * cap), FIELD_CELL)
  let open = 0
  let worst = 0
  for (const p of raw) {
    const g = gap(p[0], p[p.length - 1])
    if (g > FIELD_CELL * 1.5) { open += 1; worst = Math.max(worst, g) }
  }
  oldOpen += open
  console.log('档位 t=' + t, '路径', raw.length, '未闭合', open, open ? '最大缺口 ' + worst.toFixed(1) : '')
}

console.log('')
console.log('汇总: 新算法未闭合路径 =', newOpen, ' / 旧算法未闭合路径 =', oldOpen)
