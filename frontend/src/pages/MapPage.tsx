/**
 * 探索地图。
 *
 * 三条硬约束，代码结构全部为它们服务：
 *
 * 1. 刷新后画面必须一模一样（截图 → 刷新 → 再截图，两张要能重叠）。
 *    做法：坐标不是渲染时现算的，而是算一次就写进数据层；
 *    再次进入地图先用存下来的坐标，只有出现新怪谈时才补算新点，
 *    老点一个都不许动。页面右上角显示坐标指纹，刷新前后指纹相同才算过关。
 *
 * 2. 边界是有机的，不能是规则形状。
 *    用 Marching Squares 在密度场上取等值线（选型理由见 lib/contour.ts 文件头）。
 *
 * 3. 黑色是已探索，白色是未探索。
 *    白底上用黑色填充等值线围出来的区域，就是"被踩出来的那一片"；
 *    区域之外保持纸白，表示还没走到。
 *    已探索内部按密度分档上色：越黑越是常去的核心，最浅一档也是
 *    深灰黑，和纸白一眼可分——分级只发生在已探索内部，语义不变。
 *
 * 视图（缩放/平移）本身不落盘：它是画面状态，不是数据。
 * 复位视图永远回到同一个适配值，所以两张截图仍然重合。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import ModeBanner from '../components/ModeBanner'
import TokenRequired from '../components/TokenRequired'
import RetroButton from '../components/retro/RetroButton'
import RetroWindow from '../components/retro/RetroWindow'
import { isUnauthorizedError, repository, type MapPosition } from '../data'
import { useTheme, type ThemeMode } from '../features/theme/ThemeContext'
import { contourField, type ContourFieldResult } from '../lib/contour'
import { computeDeterministicLayout, hashUnit, normalizeLayout } from '../lib/graphLayout'
import { storyCodes } from '../lib/storyCode'
import type { Story, StoryRelation } from '../types/domain'
import { STORY_SOURCE_LABEL } from '../types/domain'

/* ---------- 常量：改这里会影响画面，但不会破坏确定性 ---------- */

const LAYOUT_SPACING = 190
const FIELD_RADIUS = 165
const FIELD_CELL = 11
/*
 * 密度场分级：三档等值线，从外到内逐档加深。
 * 阈值在"场归一化"空间里（档位 × min(peak, 1.6) = 实际等值面），
 * 最外档 0.33 就是旧版唯一的 FIELD_THRESHOLD，所以外轮廓（已探索/未探索
 * 的分界）与旧版完全同形；往里 0.55 / 0.78 两档只在更密的核心出现。
 */
const FIELD_THRESHOLDS = [0.33, 0.55, 0.78]
const NODE_RADIUS = 7
const MIN_NODE_DIST = 96

/* 标签字体：与全站 IBM Plex Mono 等宽栈一致 */
const LABEL_FONT = "11px 'IBM Plex Mono', ui-monospace, Consolas, 'Microsoft YaHei', monospace"

const NARROW_WIDTH = 640
const NARROW_LABEL_FALLBACK = 3

interface MapPalette {
  paper: string
  grain: string
  bandFills: [string, string, string]
  outerStroke: string
  relationLine: string
  ink: string
  inkText: string
  paperText: string
  selectRing: string
  haloDark: string
  haloLight: string
  aiRingDark: string
  aiRingLight: string
  labelBgDark: string
  labelBgLight: string
}

const MAP_PALETTES: Record<ThemeMode, MapPalette> = {
  day: {
    paper: '#ffffff',
    grain: 'rgba(17,19,24,0.045)',
    bandFills: ['#dde4ee', '#7f9fc2', '#26568c'],
    outerStroke: 'rgba(38,86,140,0.45)',
    relationLine: 'rgba(255,255,255,0.48)',
    ink: '#111318',
    inkText: '#ffffff',
    paperText: '#111318',
    selectRing: '#26568c',
    haloDark: 'rgba(255,255,255,0.18)',
    haloLight: 'rgba(17,19,24,0.08)',
    aiRingDark: 'rgba(255,255,255,0.68)',
    aiRingLight: 'rgba(38,86,140,0.5)',
    labelBgDark: 'rgba(17,19,24,0.86)',
    labelBgLight: 'rgba(246,247,249,0.94)',
  },
  night: {
    paper: '#0f1219',
    grain: 'rgba(243,245,248,0.04)',
    bandFills: ['#1a2234', '#283c63', '#4979be'],
    outerStroke: 'rgba(110,168,254,0.42)',
    relationLine: 'rgba(243,245,248,0.28)',
    ink: '#f3f5f8',
    inkText: '#f3f5f8',
    paperText: '#f3f5f8',
    selectRing: '#6ea8fe',
    haloDark: 'rgba(110,168,254,0.22)',
    haloLight: 'rgba(243,245,248,0.12)',
    aiRingDark: 'rgba(110,168,254,0.72)',
    aiRingLight: 'rgba(158,167,184,0.55)',
    labelBgDark: 'rgba(15,18,25,0.88)',
    labelBgLight: 'rgba(22,27,38,0.92)',
  },
}

/** 节点半径：关系越多点越大。绘制与命中测试共用，保证点得到的就是画出来的那个 */
function nodeRadius(degree: number): number {
  return NODE_RADIUS + Math.min(degree, 6) * 0.9
}

/* ---------- 坐标：持久化 + 增量补齐 ---------- */

interface EnsureResult {
  positions: MapPosition[]
  created: number
  pruned: number
}

/* 冲突判定与避让步长，两处放置逻辑共用，保证"步长与现有避让一致" */
const MIN_DIST_SQ = MIN_NODE_DIST * MIN_NODE_DIST
const ESCAPE_ATTEMPTS = 64

/** 第 attempt 次外推走多远：起推一个 MIN_NODE_DIST，每次再 +45% */
function escapeStep(attempt: number): number {
  return MIN_NODE_DIST * (1 + attempt * 0.45)
}

/** 找出离 (x,y) 最近、且已经近到算撞上的那个点；都不撞返回 null */
function nearestCollision(
  x: number,
  y: number,
  points: readonly MapPosition[],
): MapPosition | null {
  let best: MapPosition | null = null
  let bestDist = MIN_DIST_SQ
  for (const p of points) {
    const dx = p.x - x
    const dy = p.y - y
    const dist = dx * dx + dy * dy
    if (dist < bestDist) {
      bestDist = dist
      best = p
    }
  }
  return best
}

/**
 * 保证每个怪谈都有坐标，且已存在的坐标绝不被改写。
 *
 * 落点按优先级分三种：
 *
 * 1. 有来源（story_relations 里 type='derived'、toStoryId 是本篇，且来源都已有坐标）
 *    - 两个及以上来源：落在来源坐标的重心。衍生出来的怪谈本来就该出现在
 *      它的父辈之间 —— 力导向只知道全局斥力，跟血缘毫无关系，所以以前
 *      融合出来的节点会飘到不相干的地方。
 *    - 只有一个来源：落在来源外侧，方向由 id 的散列定（同一篇永远同一方向）。
 *    - 这类节点允许贴近自己的来源：那是它的位置依据，不是"撞车"。
 *      避让只对别的节点生效，否则两篇来源相距 MIN_NODE_DIST 时，
 *      重心离两边各半个 MIN_NODE_DIST，永远会被判成冲突，永远落不进中间。
 * 2. 没有来源（手工录入、随机生成）：用力导向布局给出的位置补位。
 * 3. 位置上已经有别的东西：沿固定方向一圈圈外推，步长逐次 +45%，最多 64 轮。
 *
 * 全程无随机数、不读时钟，同一批数据永远算出同一张图。
 * 来源坐标缺失（来源被删、或来源自己也还没落定）时退回情况 2，不抛错。
 */
async function ensurePositions(
  stories: Story[],
  relations: StoryRelation[],
): Promise<EnsureResult> {
  const ids = stories.map((s) => s.id).sort()
  const validIds = new Set(ids)
  const stored = await repository.listMapPositions()
  const kept = stored.filter((p) => validIds.has(p.storyId))
  const pruned = stored.length - kept.length

  const known = new Set(kept.map((p) => p.storyId))
  const missing = ids.filter((id) => !known.has(id))

  if (missing.length === 0) {
    // 只有删掉旧怪谈时才需要单独写回 kept；若同时有新增点，留在末尾统一写一次即可
    if (pruned > 0) {
      await repository.clearMapPositions()
      if (kept.length > 0) await repository.saveMapPositions(kept)
    }
    return { positions: kept, created: 0, pruned }
  }

  /*
   * 力导向的绝对尺度跟节点数强相关，必须归一化到密度场能覆盖的跨度，
   * 否则节点各自孤立在半径之外，等值线只会切出一堆碎片。
   */
  const span = LAYOUT_SPACING * 2.4 * Math.sqrt(Math.max(ids.length, 1))
  const layout = normalizeLayout(
    computeDeterministicLayout(
      ids,
      relations.map((r) => ({ source: r.fromStoryId, target: r.toStoryId })),
      { spacing: LAYOUT_SPACING },
    ),
    span,
  )

  /*
   * 来源索引：后端保存生成结果时写的是 from_story_id = 新衍生怪谈, to_story_id = 原素材；
   * 若一方已有坐标而另一方在待补位里，则以已落位那方作为来源（兼顾正向/反向手工录入），
   * 均未落位时按后端约定以 toStoryId 为来源。只看 derived，避免把普通相关边当血缘。
   */
  const keptIds = new Set(kept.map((p) => p.storyId))
  const sourcesById = new Map<string, string[]>()
  for (const r of relations) {
    if (r.type !== 'derived') continue
    if (!validIds.has(r.fromStoryId) || !validIds.has(r.toStoryId)) continue
    let derivedId = r.fromStoryId
    let sourceId = r.toStoryId
    if (keptIds.has(r.fromStoryId) && !keptIds.has(r.toStoryId)) {
      derivedId = r.toStoryId
      sourceId = r.fromStoryId
    }
    const list = sourcesById.get(derivedId)
    if (!list) sourcesById.set(derivedId, [sourceId])
    else if (!list.includes(sourceId)) list.push(sourceId)
  }
  // 排序让重心与遍历顺序无关
  for (const list of sourcesById.values()) list.sort()

  const accepted = [...kept]
  const placed = new Map(kept.map((p) => [p.storyId, p] as const))
  let created = 0

  /** 查一个已存在的怪谈的坐标：落定的优先，没落定就退回布局结果 */
  const locate = (id: string): MapPosition | null => {
    const hit = placed.get(id)
    if (hit) return hit
    const point = layout[id]
    if (!point) return null
    return { storyId: id, x: point.x, y: point.y }
  }

  for (const id of missing) {
    const sourceIds = sourcesById.get(id) ?? []
    const sourcePoints: MapPosition[] = []
    for (const sid of sourceIds) {
      const p = locate(sid)
      if (p) sourcePoints.push(p)
    }
    // 来源坐标不齐（被删、或还没落定）就当没有来源，走布局兜底
    const useSources = sourceIds.length > 0 && sourcePoints.length === sourceIds.length

    let x: number
    let y: number

    if (useSources && sourcePoints.length >= 2) {
      /* 多篇融合：重心。先说清一件事再算：重心允许贴近来源，只避让别人。 */
      let sumX = 0
      let sumY = 0
      for (const p of sourcePoints) {
        sumX += p.x
        sumY += p.y
      }
      const centerX = sumX / sourcePoints.length
      const centerY = sumY / sourcePoints.length

      const sourceSet = new Set(sourceIds)
      const others = accepted.filter((p) => !sourceSet.has(p.storyId))

      x = centerX
      y = centerY
      const blocker = nearestCollision(centerX, centerY, others)
      if (blocker) {
        /* 方向取"冲突点 → 重心"：从占着位置的那一侧往外走，重心始终在远离它的方向 */
        let ux = centerX - blocker.x
        let uy = centerY - blocker.y
        const len = Math.hypot(ux, uy)
        if (len < 1e-6) {
          // 重心正好压在冲突点上，方向无从谈起，用散列角度兜底（仍然无随机）
          const angle = hashUnit(id, 7) * Math.PI * 2
          ux = Math.cos(angle)
          uy = Math.sin(angle)
        } else {
          ux /= len
          uy /= len
        }
        for (let attempt = 0; attempt < ESCAPE_ATTEMPTS; attempt += 1) {
          const step = escapeStep(attempt)
          x = centerX + ux * step
          y = centerY + uy * step
          if (!nearestCollision(x, y, others)) break
        }
      }
    } else if (useSources) {
      /* 单篇衍生：落在来源外侧，方向由 id 散列定，距离从 MIN_NODE_DIST 起推 */
      const source = sourcePoints[0]
      const angle = hashUnit(id, 7) * Math.PI * 2
      x = source.x
      y = source.y
      for (let attempt = 0; attempt < ESCAPE_ATTEMPTS; attempt += 1) {
        const step = escapeStep(attempt)
        x = source.x + Math.cos(angle) * step
        y = source.y + Math.sin(angle) * step
        if (!nearestCollision(x, y, accepted)) break
      }
    } else {
      /* 手工录入 / 随机生成：沿用布局结果，撞车就沿散列角度外推 */
      const base = layout[id] ?? { x: 0, y: 0 }
      x = base.x
      y = base.y
      for (let attempt = 0; attempt < ESCAPE_ATTEMPTS; attempt += 1) {
        if (!nearestCollision(x, y, accepted)) break
        const angle = hashUnit(id, 7) * Math.PI * 2 + attempt * 1.9
        const step = escapeStep(attempt)
        x = base.x + Math.cos(angle) * step
        y = base.y + Math.sin(angle) * step
      }
    }

    const node: MapPosition = {
      storyId: id,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    }
    accepted.push(node)
    placed.set(id, node)
    created += 1
  }

  if (pruned > 0) await repository.clearMapPositions()
  await repository.saveMapPositions(accepted)
  return { positions: accepted, created, pruned }
}

/** 坐标指纹。刷新前后不变 = 布局确定性成立。展示给用户，不靠嘴说。 */
function fingerprint(positions: MapPosition[]): string {
  const text = positions
    .map((p) => `${p.storyId}:${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .sort()
    .join('|')
  let h = 2166136261 >>> 0
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/* ---------- 视图 ---------- */

interface View {
  scale: number
  tx: number
  ty: number
}

interface Size {
  w: number
  h: number
}

interface WorldBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function worldBounds(positions: MapPosition[]): WorldBounds | null {
  if (positions.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of positions) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  const pad = FIELD_RADIUS * 1.5
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
}

/**
 * 适配视图。只由包围盒与画布尺寸决定 —— 没有随机、没有时间，
 * 所以"复位视图"永远回到同一个值，截图能重合。
 */
function fitViewOf(bounds: WorldBounds | null, size: Size): View {
  if (!bounds || size.w <= 0 || size.h <= 0) return { scale: 1, tx: 0, ty: 0 }
  const bw = Math.max(bounds.maxX - bounds.minX, 1)
  const bh = Math.max(bounds.maxY - bounds.minY, 1)
  const scale = Math.min(size.w / bw, size.h / bh) * 0.92
  return {
    scale,
    tx: size.w / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
    ty: size.h / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
  }
}

/* ---------- 绘制 ---------- */

function drawMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stories: Story[],
  relations: StoryRelation[],
  positions: MapPosition[],
  contour: ContourFieldResult,
  view: View,
  codes: Map<string, string>,
  selectedId: string | null,
  palette: MapPalette,
): void {
  const posById = new Map(positions.map((p) => [p.storyId, p]))
  const storyById = new Map(stories.map((s) => [s.id, s]))
  const toScreen = (x: number, y: number) => ({
    x: x * view.scale + view.tx,
    y: y * view.scale + view.ty,
  })

  /* 1. 未探索：纸面底 */
  ctx.fillStyle = palette.paper
  ctx.fillRect(0, 0, width, height)

  /* 2. 纸面纹理：位置全部由散列决定，不用 Math.random */
  ctx.fillStyle = palette.grain
  const step = 26
  for (let gy = 0; gy * step < height + step; gy += 1) {
    for (let gx = 0; gx * step < width + step; gx += 1) {
      const h = hashUnit(`${gx}:${gy}`, 13)
      if (h < 0.62) continue
      const jx = (hashUnit(`${gx}:${gy}`, 17) - 0.5) * 9
      const jy = (hashUnit(`${gx}:${gy}`, 19) - 0.5) * 9
      ctx.fillRect(gx * step + jx, gy * step + jy, 1.2, 1.2)
    }
  }

  /*
   * 3. 已探索：等值线内部按密度分级上色（轮廓数据由外层 useMemo 按 positions 缓存）。
   */
  const outerPaths = contour.levels[0]?.paths ?? []

  contour.levels.forEach((level, li) => {
    if (level.paths.length === 0) return
    ctx.save()
    ctx.beginPath()
    for (const path of level.paths) {
      if (path.length === 0) continue
      const first = toScreen(path[0].x, path[0].y)
      ctx.moveTo(first.x, first.y)
      for (let i = 1; i < path.length; i += 1) {
        const pt = toScreen(path[i].x, path[i].y)
        ctx.lineTo(pt.x, pt.y)
      }
      ctx.closePath()
    }
    ctx.fillStyle = palette.bandFills[li] ?? palette.ink
    ctx.fill('evenodd')

    // 只有最外圈描边（已探索/未探索的分界线），档间靠颜色差本身分层
    if (li === 0) {
      ctx.lineWidth = 1.5
      ctx.strokeStyle = palette.outerStroke
      ctx.stroke()
    }
    ctx.restore()
  })

  /* 4. 关系线 */
  const relationEdges = relations.filter(
    (r) => posById.has(r.fromStoryId) && posById.has(r.toStoryId),
  )
  ctx.save()
  ctx.strokeStyle = palette.relationLine
  ctx.lineWidth = 1
  for (const r of relationEdges) {
    const a = posById.get(r.fromStoryId)
    const b = posById.get(r.toStoryId)
    if (!a || !b) continue
    const pa = toScreen(a.x, a.y)
    const pb = toScreen(b.x, b.y)
    ctx.beginPath()
    ctx.moveTo(pa.x, pa.y)
    ctx.lineTo(pb.x, pb.y)
    ctx.setLineDash(r.status === 'ai-suggested' ? [5, 4] : [])
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.restore()

  /* 5. 节点：先判断它落在黑区还是白区，决定用黑点还是白点 */
  const degree = new Map<string, number>()
  for (const r of relationEdges) {
    degree.set(r.fromStoryId, (degree.get(r.fromStoryId) ?? 0) + 1)
    degree.set(r.toStoryId, (degree.get(r.toStoryId) ?? 0) + 1)
  }

  const inside = (x: number, y: number): boolean => {
    // 奇偶检测：点是否落在最外档等值线（已探索整体）围成的区域内
    const target = toScreen(x, y)
    let crossing = 0
    for (const path of outerPaths) {
      for (let i = 0; i < path.length; i += 1) {
        const a = toScreen(path[i].x, path[i].y)
        const next = path[(i + 1) % path.length]
        const b = toScreen(next.x, next.y)
        if ((a.y > target.y) !== (b.y > target.y)) {
          const t = (target.y - a.y) / (b.y - a.y)
          if (a.x + t * (b.x - a.x) > target.x) crossing += 1
        }
      }
    }
    return crossing % 2 === 1
  }

  /*
   * 标签避让。
   *
   * 8 个点挤在一起时，直接按坐标画标签必然互相压字，图就废了。
   * 这里先用 measureText 把每个标签的尺寸算出来，再按固定顺序（度数高优先、
   * 同度数按 storyId 升序）逐个挑位置：候选顺序固定，第一个不撞的位置就用它，
   * 四个方向都撞就这个标签不画。
   *
   * 全程没有随机数、没有时间、没有"上一次画到哪"的残留状态，
   * 所以同一批坐标每次得到的标签布局完全相同。
   */
  ctx.font = LABEL_FONT
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'

  /*
   * 窄屏下哪些节点配得上标签。
   *
   * 有选中节点：它自己 + 与它相邻的节点（"它在哪儿、跟谁连着"两件事都能读出来）。
   * 没有选中：按度数取前 NARROW_LABEL_FALLBACK 个，度数相同按 storyId 升序，
   * 和下面的避让顺序同一套比较，保证结果确定。
   * 宽屏直接返回 null，表示"全都画"，走原路径。
   */
  const labelBudget: Set<string> | null = (() => {
    if (width >= NARROW_WIDTH) return null
    if (selectedId) {
      const near = new Set<string>([selectedId])
      for (const r of relationEdges) {
        if (r.fromStoryId === selectedId) near.add(r.toStoryId)
        if (r.toStoryId === selectedId) near.add(r.fromStoryId)
      }
      return near
    }
    const top = [...positions]
      .map((p) => ({ id: p.storyId, deg: degree.get(p.storyId) ?? 0 }))
      .sort((a, b) => (a.deg !== b.deg ? b.deg - a.deg : a.id < b.id ? -1 : 1))
      .slice(0, NARROW_LABEL_FALLBACK)
    return new Set(top.map((t) => t.id))
  })()

  interface Placed {
    p: MapPosition
    story: Story
    pt: { x: number; y: number }
    r: number
    dark: boolean
    label: string
    box: { x: number; y: number; w: number; h: number } | null
    /** 窄屏预算内的节点才画标签，其余只留圆点 */
    wantsLabel: boolean
  }

  const placed: Placed[] = []
  for (const p of positions) {
    const story = storyById.get(p.storyId)
    if (!story) continue
    const pt = toScreen(p.x, p.y)
    const deg = degree.get(p.storyId) ?? 0
    placed.push({
      p,
      story,
      pt,
      r: nodeRadius(deg),
      dark: inside(p.x, p.y),
      // 节点标签用档案编号（KC-0001 这类），标题由点击后的详情面板给出
      label: codes.get(story.id) ?? story.title.slice(0, 8),
      box: null,
      wantsLabel: labelBudget === null || labelBudget.has(p.storyId),
    })
  }

  /*
   * 度数高的先占位置，避免"关系多的点反而没名字"。
   * 窄屏多一档前置条件：预算内的（选中节点与邻接节点）先占，
   * 否则它们可能被预算外的点挤掉——而预算外的点本来就不画标签，
   * 占位纯属浪费。宽屏预算为 null，这一档不生效，顺序与旧版完全一致。
   */
  placed.sort((a, b) => {
    if (a.wantsLabel !== b.wantsLabel) return a.wantsLabel ? -1 : 1
    const da = degree.get(a.p.storyId) ?? 0
    const db = degree.get(b.p.storyId) ?? 0
    if (da !== db) return db - da
    return a.p.storyId < b.p.storyId ? -1 : 1
  })

  const kept: Placed[] = []
  const taken: Array<{ x: number; y: number; w: number; h: number }> = []
  const PAD_X = 4
  const BOX_H = 15
  const GAP = 6

  const hitsNode = (b: { x: number; y: number; w: number; h: number }): boolean =>
    placed.some((o) => {
      const cx = Math.max(b.x, Math.min(o.pt.x, b.x + b.w))
      const cy = Math.max(b.y, Math.min(o.pt.y, b.y + b.h))
      const dx = o.pt.x - cx
      const dy = o.pt.y - cy
      return dx * dx + dy * dy < (o.r + 3) * (o.r + 3)
    })

  for (const item of placed) {
    // 窄屏预算外的节点：不量文字、不占位，只留圆点
    if (!item.wantsLabel) continue
    const tw = ctx.measureText(item.label).width
    const boxW = tw + PAD_X * 2
    const { x, y, r } = { x: item.pt.x, y: item.pt.y, r: item.r }
    // 候选位置顺序固定：下、上、右下、右上、左、右
    const candidates = [
      { x: x - boxW / 2, y: y + r + GAP },
      { x: x - boxW / 2, y: y - r - GAP - BOX_H },
      { x: x + r + GAP, y: y - BOX_H / 2 },
      { x: x - r - GAP - boxW, y: y - BOX_H / 2 },
      { x: x - boxW / 2, y: y + r + GAP + BOX_H + 2 },
      { x: x - boxW / 2, y: y - r - GAP - BOX_H * 2 - 2 },
    ]
    let chosen: { x: number; y: number; w: number; h: number } | null = null
    for (const c of candidates) {
      const box = { x: c.x, y: c.y, w: boxW, h: BOX_H }
      if (box.x < 2 || box.y < 2 || box.x + box.w > width - 2 || box.y + box.h > height - 2) continue
      if (hitsNode(box)) continue
      const clash = taken.some(
        (t) =>
          box.x < t.x + t.w + 2 &&
          t.x < box.x + box.w + 2 &&
          box.y < t.y + t.h + 2 &&
          t.y < box.y + box.h + 2,
      )
      if (clash) continue
      chosen = box
      break
    }
    if (!chosen) continue
    item.box = chosen
    taken.push(chosen)
    kept.push(item)
  }

  for (const item of placed) {
    const { pt, r, dark, story } = item

    // 选中节点的圈：默认不画，画面与刷新前一致
    if (selectedId && story.id === selectedId) {
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r + 7, 0, Math.PI * 2)
      ctx.strokeStyle = palette.selectRing
      ctx.lineWidth = 1.6
      ctx.stroke()
    }

    // 外圈光晕，让点从底色上浮起来
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, r + 3.5, 0, Math.PI * 2)
    ctx.fillStyle = dark ? palette.haloDark : palette.haloLight
    ctx.fill()

    ctx.beginPath()
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
    ctx.fillStyle = dark ? palette.inkText : palette.ink
    ctx.fill()
    ctx.lineWidth = 1.4
    ctx.strokeStyle = dark ? palette.bandFills[2] : palette.paper
    ctx.stroke()

    // AI 生成的怪谈加一个空心环，和手写的区分开
    if (story.aiGenerated) {
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, r + 4, 0, Math.PI * 2)
      ctx.strokeStyle = dark ? palette.aiRingDark : palette.aiRingLight
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }

  // 标签最后画，压在点上面，保证读得清
  ctx.font = LABEL_FONT
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  for (const item of kept) {
    const box = item.box
    if (!box) continue
    ctx.fillStyle = item.dark ? palette.labelBgDark : palette.labelBgLight
    ctx.fillRect(box.x, box.y, box.w, box.h)
    ctx.fillStyle = item.dark ? palette.inkText : palette.paperText
    ctx.fillText(item.label, box.x + PAD_X, box.y + box.h / 2 + 0.5)
  }
}

/* ---------- 命中测试 ---------- */

/**
 * 找出离点击位置最近的节点。
 *
 * 屏幕坐标换算与 drawMap 里的 toScreen 一致，
 * 命中半径取节点半径加一点余量（下限 14px），小点也好点。
 */
function pickStory(
  relations: StoryRelation[],
  positions: MapPosition[],
  view: View,
  sx: number,
  sy: number,
): string | null {
  const degree = new Map<string, number>()
  for (const r of relations) {
    degree.set(r.fromStoryId, (degree.get(r.fromStoryId) ?? 0) + 1)
    degree.set(r.toStoryId, (degree.get(r.toStoryId) ?? 0) + 1)
  }
  let best: string | null = null
  let bestDist = Infinity
  for (const p of positions) {
    const deg = degree.get(p.storyId) ?? 0
    const r = nodeRadius(deg)
    const px = p.x * view.scale + view.tx
    const py = p.y * view.scale + view.ty
    const d = Math.hypot(px - sx, py - sy)
    if (d <= Math.max(r + 6, 14) && d < bestDist) {
      bestDist = d
      best = p.storyId
    }
  }
  return best
}

/* ---------- 页面 ---------- */

interface PanState {
  /** 布局指纹：包围盒变了就作废，回到适配视图 */
  key: string
  view: View
}

export default function MapPage() {
  const { theme } = useTheme()
  const palette = MAP_PALETTES[theme]
  const [stories, setStories] = useState<Story[]>([])
  const [relations, setRelations] = useState<StoryRelation[]>([])
  const [positions, setPositions] = useState<MapPosition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /* 这次失败是不是「没令牌」。错令牌和网络错误要分开说，用户才知道下一步做什么。 */
  const [needsToken, setNeedsToken] = useState(false)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  const [pan, setPan] = useState<PanState | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /*
   * 生长动画的开关。
   *
   * 动画播完就把 class 摘掉：残留的 transform: scale(1) 会让浏览器把这块
   * 留在独立合成层上，画面看着一样，截图却不是逐字节相同
   * （"reduce 下的终态"与"动画播完的终态"必须能对上）。
   */
  const [growing, setGrowing] = useState(true)

  /** 档案编号：与首页同一套（KC-0001 这类） */
  const codes = useMemo(() => storyCodes(stories), [stories])

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const roRef = useRef<ResizeObserver | null>(null)
  const dragRef = useRef<{ x: number; y: number; base: View; moved: boolean } | null>(null)
  /* 当前按在画布上的手指（指针 id → 位置），两指即进入捏合 */
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  /* 捏合手势的起始状态 */
  const pinch = useRef<{
    dist: number
    scale: number
    worldX: number
    worldY: number
    mid: { x: number; y: number }
  } | null>(null)

  /* 载入 + 补齐坐标。effect 里不写同步 setState，全部在 promise 回调里落定。 */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [s, r] = await Promise.all([
          repository.listStories({}),
          repository.listRelations(),
        ])
        const res = await ensurePositions(s, r)
        if (!alive) return
        setStories(s)
        setRelations(r)
        setPositions(res.positions)
        setLoading(false)
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setNeedsToken(isUnauthorizedError(err))
        setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  /*
   * 画布尺寸跟随容器。
   *
   * 用 callback ref 而不是 useRef + useEffect：载入期间页面提前 return 了占位内容，
   * 那段 JSX 里没有 canvas。如果在 effect 里取 wrapRef 会拿到 null，
   * 而 effect 的依赖是空数组、只跑一次，等数据回来 canvas 挂上去时也不会重跑，
   * 结果就是 canvas 永远停在 HTML 默认的 300×150。
   * callback ref 在真实节点挂上去/卸载时各触发一次，天然跟着 DOM 走。
   *
   * 尺寸必须用 clientWidth/clientHeight，不能用 getBoundingClientRect()：
   * 生长动画给容器加了 transform，而 getBoundingClientRect() 量的是
   * 变换之后的大小。动画期间量到的是缩小 6% 的尺寸，
   * 画布就会按这个尺寸画 —— 于是「播过动画的终态」比「reduce 下的终态」小一圈，
   * 同一份坐标画出两张不一样的图。clientWidth 是布局尺寸，不受 transform 影响。
   */
  const attachWrap = useCallback((wrap: HTMLDivElement | null) => {
    roRef.current?.disconnect()
    roRef.current = null
    if (!wrap) return

    const apply = () => {
      const canvas = wrap.querySelector('canvas')
      if (!canvas) return
      const w = Math.max(240, wrap.clientWidth)
      const h = Math.max(240, wrap.clientHeight)
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.floor(w * dpr)) canvas.width = Math.floor(w * dpr)
      if (canvas.height !== Math.floor(h * dpr)) canvas.height = Math.floor(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      const ctx = canvas.getContext('2d')
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }

    const ro = new ResizeObserver(apply)
    ro.observe(wrap)
    roRef.current = ro
    apply()
  }, [])

  const contour = useMemo(
    () =>
      contourField(
        positions.map((p) => ({ x: p.x, y: p.y, radius: FIELD_RADIUS })),
        {
          radius: FIELD_RADIUS,
          cellSize: FIELD_CELL,
          thresholds: FIELD_THRESHOLDS,
          smoothPasses: 2,
        },
      ),
    [positions],
  )

  const bounds = useMemo(() => worldBounds(positions), [positions])
  const fit = useMemo(() => fitViewOf(bounds, size), [bounds, size])

  /* 平移缩放只在包围盒没变时有效；包围盒一变就自动回到适配视图 */
  const layoutKey = bounds
    ? `${bounds.minX.toFixed(1)},${bounds.minY.toFixed(1)},${bounds.maxX.toFixed(1)},${bounds.maxY.toFixed(1)}`
    : ''
  const view = pan && pan.key === layoutKey ? pan.view : fit

  /* 绘制。画到 canvas 是写外部系统，不涉及 setState。 */
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx || size.w === 0 || size.h === 0) return
    drawMap(ctx, size.w, size.h, stories, relations, positions, contour, view, codes, selectedId, palette)
  }, [stories, relations, positions, contour, view, size, codes, selectedId, palette])

  const updateView = useCallback(
    (next: View) => {
      setPan({ key: layoutKey, view: next })
    },
    [layoutKey],
  )

  /*
    拖动平移 + 双指缩放。

    两根手指同时按在画布上时进入捏合手势：以两指中点为锚，
    按两指间距的变化比缩放画布，中点下的那一点始终不动。
    一根手指时是平移；抬手后如果没移动过，算点击（选节点）。
  */
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      // 进入捏合：记下起始间距、起始视图、两指中点
      dragRef.current = null
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const rect = e.currentTarget.getBoundingClientRect()
      const mx = mid.x - rect.left
      const my = mid.y - rect.top
      pinch.current = {
        dist,
        scale: view.scale,
        // 中点下的世界坐标：缩放时它要留在原地
        worldX: (mx - view.tx) / view.scale,
        worldY: (my - view.ty) / view.scale,
        mid: { x: mx, y: my },
      }
      return
    }
    dragRef.current = { x: e.clientX, y: e.clientY, base: view, moved: false }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tracked = pointers.current.get(e.pointerId)
    if (tracked) {
      tracked.x = e.clientX
      tracked.y = e.clientY
    }

    // 双指：捏合缩放
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch.current.dist > 0 && dist > 0) {
        const rect = e.currentTarget.getBoundingClientRect()
        const mid = {
          x: (a.x + b.x) / 2 - rect.left,
          y: (a.y + b.y) / 2 - rect.top,
        }
        const scale = Math.min(Math.max(pinch.current.scale * (dist / pinch.current.dist), 0.08), 6)
        updateView({
          scale,
          tx: mid.x - pinch.current.worldX * scale,
          ty: mid.y - pinch.current.worldY * scale,
        })
      }
      return
    }

    const d = dragRef.current
    if (!d) return
    // 超过 3px 才算拖动；没超过的算点击（选节点）
    if (Math.abs(e.clientX - d.x) > 3 || Math.abs(e.clientY - d.y) > 3) d.moved = true
    updateView({
      scale: d.base.scale,
      tx: d.base.tx + (e.clientX - d.x),
      ty: d.base.ty + (e.clientY - d.y),
    })
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current
    dragRef.current = null
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    // 没拖动过 = 点击：命中节点就选中它，点空白就取消选中
    if (d && !d.moved) {
      const rect = e.currentTarget.getBoundingClientRect()
      const hit = pickStory(
        relations,
        positions,
        view,
        e.clientX - rect.left,
        e.clientY - rect.top,
      )
      setSelectedId(hit)
    }
  }

  const resetView = () => setPan(null)
  const zoom = (factor: number) => {
    const cx = size.w / 2
    const cy = size.h / 2
    const scale = Math.min(Math.max(view.scale * factor, 0.08), 6)
    const k = scale / view.scale
    updateView({ scale, tx: cx - (cx - view.tx) * k, ty: cy - (cy - view.ty) * k })
  }

  /* 滚轮缩放：以指针位置为锚点 */
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
    const scale = Math.min(Math.max(view.scale * factor, 0.08), 6)
    const k = scale / view.scale
    updateView({ scale, tx: mx - (mx - view.tx) * k, ty: my - (my - view.ty) * k })
  }

  /* 重新布局：这是用户点击触发的，允许同步 setState */
  const rebuild = () => {
    setLoading(true)
    setPan(null)
    void (async () => {
      try {
        await repository.clearMapPositions()
        const [s, r] = await Promise.all([
          repository.listStories({}),
          repository.listRelations(),
        ])
        const res = await ensurePositions(s, r)
        setStories(s)
        setRelations(r)
        setPositions(res.positions)
        setError(null)
        setNeedsToken(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        setNeedsToken(isUnauthorizedError(err))
      } finally {
        setLoading(false)
      }
    })()
  }

  const fp = fingerprint(positions)
  const aiCount = stories.filter((s) => s.aiGenerated).length
  const isolated = stories.filter(
    (s) => !relations.some((r) => r.fromStoryId === s.id || r.toStoryId === s.id),
  ).length
  const selected = selectedId ? (stories.find((s) => s.id === selectedId) ?? null) : null

  if (loading) return <p className="kc-empty">读取中…</p>
  if (error) {
    return (
      <div className="kc-index">
        {needsToken ? (
          <TokenRequired where="探索地图" />
        ) : (
          <p className="kc-panel">地图读取失败：{error}</p>
        )}
      </div>
    )
  }

  return (
    <div className="kc-index">
      <RetroWindow title="探索地图 / EXPLORATION">
        <div className="kc-map-layout">
          {/*
            地图这一列必须 min-w-0。
            否则 1fr 轨道的 min-content 会被 canvas 的固定像素宽度撑住，
            画布量出来 700 之后就再也收不回去 —— 表现为首次进页面比其他情况宽 14px，
            同一份坐标画出两种尺寸的图，截图就不可能重合。
          */}
          <div className="kc-map-main">
            <div
              ref={attachWrap}
              className={['kc-map-viewport', growing ? 'kc-map-grow' : ''].filter(Boolean).join(' ')}
              onAnimationEnd={() => setGrowing(false)}
            >
              <canvas
                ref={canvasRef}
                className="kc-map-canvas cursor-grab active:cursor-grabbing"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={onWheel}
              />
            </div>

            <div className="kc-map-toolbar">
              <RetroButton onClick={resetView}>复位视图</RetroButton>
              <RetroButton onClick={() => zoom(1.25)} aria-label="放大">
                ＋
              </RetroButton>
              <RetroButton onClick={() => zoom(1 / 1.25)} aria-label="缩小">
                －
              </RetroButton>
              <RetroButton onClick={rebuild}>重新布局</RetroButton>
              <span className="kc-map-hint">拖动平移 · 滚轮缩放 · 点击节点看详情</span>
            </div>

            <div className="kc-map-meta">
              <span>
                坐标指纹 <b>{fp}</b>
              </span>
              <span>
                坐标 <b>{positions.length}</b>
              </span>
              <span>
                缩放 <b>{view.scale.toFixed(2)}×</b>
              </span>
              <span>刷新前后应当完全一致</span>
            </div>
          </div>

          <aside className="kc-map-side">
            <div className="kc-panel">
              <p className="kc-panel-h">选中节点 / SELECTED</p>
              {selected ? (
                <>
                  <p className="kc-node-code">{codes.get(selected.id)}</p>
                  <p className="kc-node-title">{selected.title}</p>
                  <dl className="kc-node-meta">
                    <div>
                      <dt>来源</dt>
                      <dd>{STORY_SOURCE_LABEL[selected.sourceType]}</dd>
                    </div>
                    <div>
                      <dt>字数</dt>
                      <dd>{selected.body.length}</dd>
                    </div>
                    <div>
                      <dt>关系</dt>
                      <dd>
                        {
                          relations.filter(
                            (r) => r.fromStoryId === selected.id || r.toStoryId === selected.id,
                          ).length
                        } 条
                      </dd>
                    </div>
                  </dl>
                  <Link to={`/archive/${selected.id}`} className="kc-link">
                    打开档案 →
                  </Link>
                </>
              ) : (
                <p className="kc-map-note">点地图上的节点，这里显示它的编号与摘要。</p>
              )}
            </div>

            <div className="kc-index-stats">
              <div className="kc-stat">
                <p className="kc-stat-label">已探索 / EXPLORED</p>
                <p className="kc-stat-value">{stories.length}</p>
                <p className="kc-stat-note">则怪谈已落坐标</p>
              </div>
              <div className="kc-stat">
                <p className="kc-stat-label">关系 / RELATIONS</p>
                <p className="kc-stat-value">{relations.length}</p>
                <p className="kc-stat-note">条连线</p>
              </div>
              <div className="kc-stat">
                <p className="kc-stat-label">AI 创作 / AI</p>
                <p className="kc-stat-value">{aiCount}</p>
                <p className="kc-stat-note">篇带空心环</p>
              </div>
              <div className="kc-stat">
                <p className="kc-stat-label">未连线 / ISOLATED</p>
                <p className="kc-stat-value">{isolated}</p>
                <p className="kc-stat-note">篇没有连边</p>
              </div>
            </div>

            <div className="kc-panel">
              <p className="kc-panel-h">图例 / LEGEND</p>
              <div className="kc-legend-row">
                <span className="kc-legend-swatch" style={{ backgroundColor: palette.bandFills[2] }} />
                核心区 = 已探索（反复走过）
              </div>
              <div className="kc-legend-row">
                <span className="kc-legend-swatch" style={{ backgroundColor: palette.bandFills[1] }} />
                高频区 = 已探索（常去）
              </div>
              <div className="kc-legend-row">
                <span className="kc-legend-swatch" style={{ backgroundColor: palette.bandFills[0] }} />
                边缘区 = 已探索（偶尔经过）
              </div>
              <div className="kc-legend-row">
                <span
                  className="kc-legend-swatch kc-legend-paper"
                  style={{ backgroundColor: palette.paper }}
                />
                纸面底 = 未探索
              </div>
              <div className="kc-legend-row">
                <span className="kc-legend-dot" />
                一个怪谈，越大关系越多
              </div>
              <div className="kc-legend-row">
                <span className="kc-legend-dot kc-legend-dot-ai" />
                加空心环的是 AI 创作
              </div>
              <div className="kc-legend-row">
                <span className="kc-legend-code">KC-0001</span>
                节点编号，与首页档案索引一致
              </div>
            </div>

            {/*
              这里刻意不放"本次为 N 篇补了位置"这类一次性提示：
              它只在首次进入时出现，会让"刷新前后截图一致"变成不成立。
              首次补位的数量改在验证文档里记录，不进画面。
            */}
            <div className="kc-panel">
              <p className="kc-panel-h">坐标说明 / NOTES</p>
              <p className="kc-map-note">
                坐标存在数据层里（{repository.mapStorageNote()}）。地图只读取怪谈，不改它们。
                同一批怪谈，坐标算一次就固定下来，之后每次进来都是同一张图。
              </p>
              <Link to="/graph" className="kc-link">
                看关系图谱 →
              </Link>
            </div>
          </aside>
        </div>
      </RetroWindow>

      <ModeBanner />
    </div>
  )
}
