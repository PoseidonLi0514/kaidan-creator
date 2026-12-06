/**
 * REST 后端实现。接口地址来自 VITE_API_BASE，留空则同源。
 *
 * 契约（阶段 D 的后端必须实现这套路由）：
 *   GET    /api/stories?query=&source_type=
 *   POST   /api/stories
 *   GET    /api/stories/{id}
 *   PATCH  /api/stories/{id}
 *   DELETE /api/stories/{id}
 *   GET    /api/stories/{id}/elements
 *   POST   /api/elements
 *   DELETE /api/elements/{id}
 *   GET    /api/relations?story_id=
 *   POST   /api/relations
 *   DELETE /api/relations/{id}
 *
 * 字段一律 snake_case；前端在这里做一层 camelCase 映射，页面看不到差异。
 */

import type {
  CreateElementInput,
  CreateRelationInput,
  CreateStoryInput,
  DataSourceInfo,
  MapPosition,
  StoryFilter,
  StoryRepository,
} from './types'
import { DataError } from './types'
import type {
  ElementKind,
  Origin,
  RelationStatus,
  RelationType,
  Story,
  StoryElement,
  StoryRelation,
  StorySourceType,
} from '../types/domain'
import { API_BASE, BACKEND_MODE_LABEL, apiUrl } from './config'
import { AUTH_ERROR_CODE, AUTH_REQUIRED_MESSAGE, authHeader } from './apiToken'

/* ---------- wire 类型（后端 JSON 形状） ---------- */

interface WireStory {
  id: string
  title: string
  body: string
  summary: string
  tags: string[]
  source_type: StorySourceType
  source_name: string | null
  ai_generated: boolean
  ai_model: string | null
  parent_story_id?: string | null
  generation_id?: string | null
  created_at: string
  updated_at: string
}

interface WireElement {
  id: string
  story_id: string
  kind: ElementKind
  name: string
  description: string
  origin: Origin
  created_at: string
}

interface WireRelation {
  id: string
  from_story_id: string
  to_story_id: string
  type: RelationType
  description: string
  status: RelationStatus
  origin: Origin
  created_at: string
}

/* ---------- 映射 ---------- */

const toStory = (w: WireStory): Story => ({
  id: w.id,
  title: w.title,
  body: w.body,
  summary: w.summary ?? '',
  tags: w.tags ?? [],
  sourceType: w.source_type,
  sourceName: w.source_name,
  aiGenerated: w.ai_generated,
  aiModel: w.ai_model,
  parentStoryId: w.parent_story_id ?? null,
  generationId: w.generation_id ?? null,
  createdAt: w.created_at,
  updatedAt: w.updated_at,
})

const toElement = (w: WireElement): StoryElement => ({
  id: w.id,
  storyId: w.story_id,
  kind: w.kind,
  name: w.name,
  description: w.description ?? '',
  origin: w.origin,
  createdAt: w.created_at,
})

const toRelation = (w: WireRelation): StoryRelation => ({
  id: w.id,
  fromStoryId: w.from_story_id,
  toStoryId: w.to_story_id,
  type: w.type,
  description: w.description ?? '',
  status: w.status,
  origin: w.origin,
  createdAt: w.created_at,
})

const storyToWire = (i: Partial<CreateStoryInput>) => {
  const out: Record<string, unknown> = {}
  if (i.title !== undefined) out.title = i.title
  if (i.body !== undefined) out.body = i.body
  if (i.summary !== undefined) out.summary = i.summary
  if (i.tags !== undefined) out.tags = i.tags
  if (i.sourceType !== undefined) out.source_type = i.sourceType
  if (i.sourceName !== undefined) out.source_name = i.sourceName
  if (i.aiGenerated !== undefined) out.ai_generated = i.aiGenerated
  if (i.aiModel !== undefined) out.ai_model = i.aiModel
  if (i.parentStoryId !== undefined) out.parent_story_id = i.parentStoryId
  if (i.generationId !== undefined) out.generation_id = i.generationId
  return out
}

/* ---------- 请求封装 ---------- */

async function request<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 30_000,
): Promise<T> {
  const signal =
    init.signal ??
    (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined)
  let res: Response
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      signal,
      // GET 默认会走浏览器 HTTP 缓存：后端改完数据后首次打开页面仍读到旧列表。
      // 放在 ...init 之后，保证调用方无法无意中把缓存策略改回去。
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
        // 令牌为空时展开成空对象，请求和以前一模一样（后端没开鉴权时就是这个状态）。
        ...authHeader(),
      },
    })
  } catch (err) {
    const e = err as Error
    if (e.name === 'TimeoutError' || e.name === 'AbortError') {
      throw new DataError(`请求后端超时（${API_BASE || '同源'}）`, 'timeout')
    }
    throw new DataError(
      `连不上后端（${API_BASE || '同源'}）：${e.message}`,
      'network_error',
    )
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = text
    }
  }

  if (!res.ok) {
    /*
     * 401 单独归类：它不是「网络坏了」，也不是后端业务报错，而是这台标签页还没填令牌。
     * 文案统一换成能照着做的一句话，并把 code 固定在 unauthorized 上，
     * 页面据此渲染「去设置页」的入口（见 components/TokenRequired.tsx）。
     */
    if (res.status === 401) {
      throw new DataError(AUTH_REQUIRED_MESSAGE, AUTH_ERROR_CODE, 401)
    }
    const body = payload as { code?: string; message?: string } | null
    throw new DataError(
      body?.message ?? `后端返回 ${res.status}`,
      body?.code ?? 'http_error',
      res.status,
    )
  }
  return payload as T
}

class RestStoryRepository implements StoryRepository {
  readonly info: DataSourceInfo = {
    mode: 'backend',
    label: BACKEND_MODE_LABEL,
    apiBase: API_BASE || '(同源)',
  }

  async ping(): Promise<boolean> {
    try {
      await request<unknown>('/api/health', {}, 8_000)
      return true
    } catch {
      return false
    }
  }

  async listStories(filter: StoryFilter = {}): Promise<Story[]> {
    const params = new URLSearchParams()
    if (filter.query?.trim()) params.set('query', filter.query.trim())
    if (filter.sourceType && filter.sourceType !== 'all') {
      params.set('source_type', filter.sourceType)
    }
    const qs = params.toString()
    const rows = await request<WireStory[]>(`/api/stories${qs ? `?${qs}` : ''}`)
    return rows.map(toStory)
  }

  async getStory(id: string): Promise<Story | null> {
    try {
      return toStory(await request<WireStory>(`/api/stories/${encodeURIComponent(id)}`))
    } catch (err) {
      if (err instanceof DataError && err.status === 404) return null
      throw err
    }
  }

  async createStory(input: CreateStoryInput): Promise<Story> {
    return toStory(
      await request<WireStory>('/api/stories', {
        method: 'POST',
        body: JSON.stringify(storyToWire(input)),
      }),
    )
  }

  async updateStory(id: string, patch: Partial<CreateStoryInput>): Promise<Story> {
    return toStory(
      await request<WireStory>(`/api/stories/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(storyToWire(patch)),
      }),
    )
  }

  async deleteStory(id: string): Promise<void> {
    await request<void>(`/api/stories/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async listElements(storyId?: string): Promise<StoryElement[]> {
    const path = storyId
      ? `/api/stories/${encodeURIComponent(storyId)}/elements`
      : '/api/elements'
    const rows = await request<WireElement[]>(path)
    return rows.map(toElement)
  }

  async createElement(input: CreateElementInput): Promise<StoryElement> {
    return toElement(
      await request<WireElement>('/api/elements', {
        method: 'POST',
        body: JSON.stringify({
          story_id: input.storyId,
          kind: input.kind,
          name: input.name,
          description: input.description ?? '',
          origin: input.origin ?? 'user',
        }),
      }),
    )
  }

  async updateElement(
    id: string,
    patch: Partial<Pick<CreateElementInput, 'kind' | 'name' | 'description'>>,
  ): Promise<StoryElement> {
    const wire: Record<string, unknown> = {}
    if (patch.kind !== undefined) wire.kind = patch.kind
    if (patch.name !== undefined) wire.name = patch.name
    if (patch.description !== undefined) wire.description = patch.description
    return toElement(
      await request<WireElement>(`/api/elements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(wire),
      }),
    )
  }

  async deleteElement(id: string): Promise<void> {
    await request<void>(`/api/elements/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async listRelations(storyId?: string): Promise<StoryRelation[]> {
    const qs = storyId ? `?story_id=${encodeURIComponent(storyId)}` : ''
    const rows = await request<WireRelation[]>(`/api/relations${qs}`)
    return rows.map(toRelation)
  }

  async createRelation(input: CreateRelationInput): Promise<StoryRelation> {
    return toRelation(
      await request<WireRelation>('/api/relations', {
        method: 'POST',
        body: JSON.stringify({
          from_story_id: input.fromStoryId,
          to_story_id: input.toStoryId,
          type: input.type,
          description: input.description ?? '',
          status: input.status ?? 'confirmed',
          origin: input.origin ?? 'user',
        }),
      }),
    )
  }

  async updateRelation(
    id: string,
    patch: Partial<Pick<CreateRelationInput, 'type' | 'description' | 'status'>>,
  ): Promise<StoryRelation> {
    const wire: Record<string, unknown> = {}
    if (patch.type !== undefined) wire.type = patch.type
    if (patch.description !== undefined) wire.description = patch.description
    if (patch.status !== undefined) wire.status = patch.status
    return toRelation(
      await request<WireRelation>(`/api/relations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(wire),
      }),
    )
  }

  async deleteRelation(id: string): Promise<void> {
    await request<void>(`/api/relations/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  /*
   * 地图坐标。
   *
   * 契约：GET/PUT/DELETE /api/map-positions。后端还没实现这三个路由（本轮不动后端），
   * 所以这里在拿到 404 时退回浏览器本地存储 —— 但会把实际存储位置报给界面，
   * 由页面如实显示"坐标暂存在这台浏览器"，不假装已经存到后端。
   * 无论存在哪里，刷新拿到的都是同一组坐标，截图一致性不受影响。
   */
  async listMapPositions(): Promise<MapPosition[]> {
    try {
      const rows = await request<Array<{ story_id: string; x: number; y: number }>>(
        '/api/map-positions',
      )
      const remote = rows.map((r) => ({ storyId: r.story_id, x: r.x, y: r.y }))
      mapPositionStore.setSource('backend')
      return remote.sort((a, b) => (a.storyId < b.storyId ? -1 : 1))
    } catch (err) {
      if (!isMissingRoute(err)) throw err
      mapPositionStore.setSource('local')
      return mapPositionStore.list()
    }
  }

  async saveMapPositions(positions: MapPosition[]): Promise<void> {
    if (positions.length === 0) return
    try {
      await request<void>('/api/map-positions', {
        method: 'PUT',
        body: JSON.stringify({
          positions: positions.map((p) => ({ story_id: p.storyId, x: p.x, y: p.y })),
        }),
      })
      mapPositionStore.setSource('backend')
    } catch (err) {
      if (!isMissingRoute(err)) throw err
      mapPositionStore.setSource('local')
      mapPositionStore.save(positions)
    }
  }

  async clearMapPositions(): Promise<void> {
    try {
      await request<void>('/api/map-positions', { method: 'DELETE' })
      mapPositionStore.setSource('backend')
    } catch (err) {
      if (!isMissingRoute(err)) throw err
      mapPositionStore.setSource('local')
      mapPositionStore.clear()
    }
  }

  mapStorageNote(): string {
    if (mapPositionStore.source === 'backend') return '坐标存在后端'
    return '后端还没有地图接口，坐标暂存在这台浏览器'
  }
}

/* ---------- 地图坐标的本地兜底 ---------- */

const MAP_STORE_KEY = 'kaidan.mapPositions'

type MapStoreSource = 'backend' | 'local'

/**
 * 后端没有地图坐标路由时的本地兜底。只存坐标，不含任何怪谈内容。
 * 同样做排序输出，保证读取顺序稳定。
 */
const mapPositionStore = {
  source: 'backend' as MapStoreSource,
  setSource(s: MapStoreSource) {
    this.source = s
  },
  list(): MapPosition[] {
    try {
      const raw = globalThis.localStorage?.getItem(MAP_STORE_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as MapPosition[]
      if (!Array.isArray(parsed)) return []
      return parsed
        .filter((p) => typeof p?.storyId === 'string' && Number.isFinite(p.x) && Number.isFinite(p.y))
        .sort((a, b) => (a.storyId < b.storyId ? -1 : 1))
    } catch {
      return []
    }
  },
  save(positions: MapPosition[]) {
    const merged = new Map(this.list().map((p) => [p.storyId, p]))
    for (const p of positions) merged.set(p.storyId, p)
    const out = Array.from(merged.values()).sort((a, b) => (a.storyId < b.storyId ? -1 : 1))
    globalThis.localStorage?.setItem(MAP_STORE_KEY, JSON.stringify(out))
  },
  clear() {
    globalThis.localStorage?.removeItem(MAP_STORE_KEY)
  },
}

/** 后端没这条路由时 DataError.code 会是 not_found 或 http 404。 */
function isMissingRoute(err: unknown): boolean {
  if (!(err instanceof DataError)) return false
  return err.code === 'not_found' || err.code === 'http' || err.status === 404 || err.status === 405
}

export const restRepository = new RestStoryRepository()
