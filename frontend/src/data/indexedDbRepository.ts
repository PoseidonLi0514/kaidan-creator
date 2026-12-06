/**
 * IndexedDB 演示实现。
 *
 * 设计要点：
 * - 一个库 kaidan-creator，三个 store：stories / elements / relations
 * - 全部读写走事务，Promise 包装，失败统一抛 DataError
 * - 索引：stories.createdAt（列表排序）、elements.storyId、relations.fromStoryId
 * - 刷新后数据仍在，这就是演示模式的持久化承诺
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
import type { Story, StoryElement, StoryRelation } from '../types/domain'
import { DEMO_MODE_LABEL } from './config'

const DB_NAME = 'kaidan-creator'
const DB_VERSION = 2
const STORE_STORIES = 'stories'
const STORE_ELEMENTS = 'elements'
const STORE_RELATIONS = 'relations'
const STORE_MAP = 'mapPositions'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new DataError('当前浏览器不支持 IndexedDB，无法使用演示模式', 'no_indexeddb'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_STORIES)) {
        const s = db.createObjectStore(STORE_STORIES, { keyPath: 'id' })
        s.createIndex('createdAt', 'createdAt')
      }
      if (!db.objectStoreNames.contains(STORE_ELEMENTS)) {
        const e = db.createObjectStore(STORE_ELEMENTS, { keyPath: 'id' })
        e.createIndex('storyId', 'storyId')
      }
      if (!db.objectStoreNames.contains(STORE_RELATIONS)) {
        const r = db.createObjectStore(STORE_RELATIONS, { keyPath: 'id' })
        r.createIndex('fromStoryId', 'fromStoryId')
        r.createIndex('toStoryId', 'toStoryId')
      }
      if (!db.objectStoreNames.contains(STORE_MAP)) {
        // keyPath 用 storyId：一篇怪谈在地图上只有一个坐标
        db.createObjectStore(STORE_MAP, { keyPath: 'storyId' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () =>
      reject(new DataError(`打开本地数据库失败：${req.error?.message ?? '未知错误'}`, 'db_open_failed'))
  })
  return dbPromise
}

function tx<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  run: (t: IDBTransaction) => IDBRequest<T> | Promise<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let t: IDBTransaction
        try {
          t = db.transaction(stores, mode)
        } catch (err) {
          reject(new DataError(`本地数据库事务失败：${(err as Error).message}`, 'db_tx_failed'))
          return
        }
        let result: T
        let settled = false
        t.oncomplete = () => {
          if (!settled) {
            settled = true
            resolve(result)
          }
        }
        t.onerror = () => {
          if (!settled) {
            settled = true
            reject(new DataError(`本地数据库操作失败：${t.error?.message ?? '未知错误'}`, 'db_tx_error'))
          }
        }
        t.onabort = () => {
          if (!settled) {
            settled = true
            reject(new DataError('本地数据库操作被中断', 'db_tx_abort'))
          }
        }
        try {
          const out = run(t)
          if (out instanceof Promise) {
            out.then((v) => {
              result = v
            }).catch((err: unknown) => {
              settled = true
              reject(err instanceof DataError ? err : new DataError(String(err), 'db_op_failed'))
            })
          } else {
            // 用 addEventListener 而不是 onsuccess 赋值：run 里可能已经挂了回调，
            // 赋值会把它覆盖掉，级联删除就会静默失效。
            out.addEventListener('success', () => {
              result = out.result
            })
          }
        } catch (err) {
          settled = true
          reject(err instanceof DataError ? err : new DataError(String(err), 'db_op_failed'))
        }
      }),
  )
}

function newId(prefix: string): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') return `${prefix}_${c.randomUUID()}`
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function nowIso(): string {
  return new Date().toISOString()
}

function matchesFilter(story: Story, filter: StoryFilter): boolean {
  if (filter.sourceType && filter.sourceType !== 'all' && story.sourceType !== filter.sourceType) {
    return false
  }
  const q = filter.query?.trim().toLowerCase()
  if (!q) return true
  return (
    story.title.toLowerCase().includes(q) ||
    story.body.toLowerCase().includes(q) ||
    story.summary.toLowerCase().includes(q) ||
    story.tags.some((t) => t.toLowerCase().includes(q))
  )
}

class IndexedDbStoryRepository implements StoryRepository {
  readonly info: DataSourceInfo = {
    mode: 'demo',
    label: DEMO_MODE_LABEL,
    apiBase: '',
  }

  async ping(): Promise<boolean> {
    await openDb()
    return true
  }

  async listStories(filter: StoryFilter = {}): Promise<Story[]> {
    const all = await tx<Story[]>(STORE_STORIES, 'readonly', (t) =>
      t.objectStore(STORE_STORIES).getAll(),
    )
    return all
      .filter((s) => matchesFilter(s, filter))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }

  async getStory(id: string): Promise<Story | null> {
    const v = await tx<Story | undefined>(STORE_STORIES, 'readonly', (t) =>
      t.objectStore(STORE_STORIES).get(id),
    )
    return v ?? null
  }

  async createStory(input: CreateStoryInput): Promise<Story> {
    const title = input.title.trim()
    const body = input.body
    if (!title) throw new DataError('标题不能为空', 'invalid_title')
    if (!body.trim()) throw new DataError('正文不能为空', 'invalid_body')

    const ts = nowIso()
    const story: Story = {
      id: newId('story'),
      title,
      body,
      summary: input.summary?.trim() ?? '',
      tags: input.tags?.map((t) => t.trim()).filter(Boolean) ?? [],
      sourceType: input.sourceType,
      sourceName: input.sourceName ?? null,
      aiGenerated: input.aiGenerated ?? false,
      aiModel: input.aiModel ?? null,
      parentStoryId: input.parentStoryId ?? null,
      generationId: input.generationId ?? null,
      createdAt: ts,
      updatedAt: ts,
    }
    await tx(STORE_STORIES, 'readwrite', (t) => t.objectStore(STORE_STORIES).add(story))
    return story
  }

  async updateStory(id: string, patch: Partial<CreateStoryInput>): Promise<Story> {
    const existing = await this.getStory(id)
    if (!existing) throw new DataError('怪谈不存在', 'not_found', 404)

    // 注意：patch 里即使带 body，也允许改（用户手工编辑原文），
    // 但 AI 流程不得调用这里覆盖原文——这是调用方责任，注释在此约束。
    const next: Story = {
      ...existing,
      title: patch.title?.trim() ?? existing.title,
      body: patch.body ?? existing.body,
      summary: patch.summary?.trim() ?? existing.summary,
      tags: patch.tags?.map((t) => t.trim()).filter(Boolean) ?? existing.tags,
      sourceName: patch.sourceName ?? existing.sourceName,
      updatedAt: nowIso(),
    }
    if (!next.title) throw new DataError('标题不能为空', 'invalid_title')
    await tx(STORE_STORIES, 'readwrite', (t) => t.objectStore(STORE_STORIES).put(next))
    return next
  }

  async deleteStory(id: string): Promise<void> {
    await tx(
      [STORE_STORIES, STORE_ELEMENTS, STORE_RELATIONS, STORE_MAP],
      'readwrite',
      (t) => {
        t.objectStore(STORE_STORIES).delete(id)
        // 删除怪谈时同步清理其地图坐标，避免残留孤儿记录
        t.objectStore(STORE_MAP).delete(id)
        const els = t.objectStore(STORE_ELEMENTS)
        const req = els.index('storyId').getAllKeys(id)
        req.onsuccess = () => {
          for (const k of req.result) els.delete(k)
        }
        const rels = t.objectStore(STORE_RELATIONS)
        for (const idx of ['fromStoryId', 'toStoryId']) {
          const r = rels.index(idx).getAllKeys(id)
          r.onsuccess = () => {
            for (const k of r.result) rels.delete(k)
          }
        }
        return req
      },
    )
  }

  async listElements(storyId?: string): Promise<StoryElement[]> {
    const list = await tx<StoryElement[]>(STORE_ELEMENTS, 'readonly', (t) => {
      const store = t.objectStore(STORE_ELEMENTS)
      return storyId ? store.index('storyId').getAll(storyId) : store.getAll()
    })
    return list.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
  }

  async createElement(input: CreateElementInput): Promise<StoryElement> {
    const name = input.name.trim()
    if (!name) throw new DataError('元素名称不能为空', 'invalid_name')
    const el: StoryElement = {
      id: newId('el'),
      storyId: input.storyId,
      kind: input.kind,
      name,
      description: input.description?.trim() ?? '',
      origin: input.origin ?? 'user',
      createdAt: nowIso(),
    }
    await tx(STORE_ELEMENTS, 'readwrite', (t) => t.objectStore(STORE_ELEMENTS).add(el))
    return el
  }

  async updateElement(
    id: string,
    patch: Partial<Pick<CreateElementInput, 'kind' | 'name' | 'description'>>,
  ): Promise<StoryElement> {
    const existing = await tx<StoryElement | undefined>(STORE_ELEMENTS, 'readonly', (t) =>
      t.objectStore(STORE_ELEMENTS).get(id),
    )
    if (!existing) throw new DataError('元素不存在', 'not_found', 404)
    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name
    if (!nextName) throw new DataError('元素名称不能为空', 'invalid_name')
    const next: StoryElement = {
      ...existing,
      kind: patch.kind ?? existing.kind,
      name: nextName,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      origin: existing.origin === 'ai' ? 'ai-edited' : existing.origin,
    }
    await tx(STORE_ELEMENTS, 'readwrite', (t) => t.objectStore(STORE_ELEMENTS).put(next))
    return next
  }

  async deleteElement(id: string): Promise<void> {
    await tx(STORE_ELEMENTS, 'readwrite', (t) => t.objectStore(STORE_ELEMENTS).delete(id))
  }

  async listRelations(storyId?: string): Promise<StoryRelation[]> {
    const all = await tx<StoryRelation[]>(STORE_RELATIONS, 'readonly', (t) =>
      t.objectStore(STORE_RELATIONS).getAll(),
    )
    const list = storyId
      ? all.filter((r) => r.fromStoryId === storyId || r.toStoryId === storyId)
      : all
    return list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }

  async createRelation(input: CreateRelationInput): Promise<StoryRelation> {
    if (input.fromStoryId === input.toStoryId) {
      throw new DataError('不能把怪谈关联到它自己', 'self_relation')
    }
    const rel: StoryRelation = {
      id: newId('rel'),
      fromStoryId: input.fromStoryId,
      toStoryId: input.toStoryId,
      type: input.type,
      description: input.description?.trim() ?? '',
      status: input.status ?? 'confirmed',
      origin: input.origin ?? 'user',
      createdAt: nowIso(),
    }
    await tx(STORE_RELATIONS, 'readwrite', (t) => t.objectStore(STORE_RELATIONS).add(rel))
    return rel
  }

  async updateRelation(
    id: string,
    patch: Partial<Pick<CreateRelationInput, 'type' | 'description' | 'status'>>,
  ): Promise<StoryRelation> {
    const existing = await tx<StoryRelation | undefined>(STORE_RELATIONS, 'readonly', (t) =>
      t.objectStore(STORE_RELATIONS).get(id),
    )
    if (!existing) throw new DataError('关系不存在', 'not_found', 404)
    const next: StoryRelation = {
      ...existing,
      type: patch.type ?? existing.type,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      status: patch.status ?? existing.status,
    }
    await tx(STORE_RELATIONS, 'readwrite', (t) => t.objectStore(STORE_RELATIONS).put(next))
    return next
  }

  async deleteRelation(id: string): Promise<void> {
    await tx(STORE_RELATIONS, 'readwrite', (t) => t.objectStore(STORE_RELATIONS).delete(id))
  }

  async listMapPositions(): Promise<MapPosition[]> {
    const all = await tx<MapPosition[]>(STORE_MAP, 'readonly', (t) =>
      t.objectStore(STORE_MAP).getAll(),
    )
    // 排序保证同一批数据每次返回同序，渲染与校验都不受 IndexedDB 内部顺序影响
    return all.sort((a, b) => (a.storyId < b.storyId ? -1 : 1))
  }

  async saveMapPositions(positions: MapPosition[]): Promise<void> {
    if (positions.length === 0) return
    await tx(STORE_MAP, 'readwrite', (t) =>
      new Promise<void>((resolve, reject) => {
        const store = t.objectStore(STORE_MAP)
        for (const p of positions) store.put(p)
        store.count().onsuccess = () => resolve()
        store.count().onerror = () => reject(new DataError('写入地图坐标失败', 'db_map_write'))
      }),
    )
  }

  async clearMapPositions(): Promise<void> {
    await tx(STORE_MAP, 'readwrite', (t) => t.objectStore(STORE_MAP).clear())
  }

  mapStorageNote(): string {
    return '坐标存在这台浏览器的 IndexedDB 里'
  }
}

export const demoRepository = new IndexedDbStoryRepository()
