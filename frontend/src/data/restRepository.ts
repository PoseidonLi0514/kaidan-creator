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
  return out
}

/* ---------- 请求封装 ---------- */

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(apiUrl(path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    })
  } catch (err) {
    throw new DataError(
      `连不上后端（${API_BASE || '同源'}）：${(err as Error).message}`,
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
      await request<unknown>('/api/health')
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

  async listElements(storyId: string): Promise<StoryElement[]> {
    const rows = await request<WireElement[]>(
      `/api/stories/${encodeURIComponent(storyId)}/elements`,
    )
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

  async deleteRelation(id: string): Promise<void> {
    await request<void>(`/api/relations/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }
}

export const restRepository = new RestStoryRepository()
