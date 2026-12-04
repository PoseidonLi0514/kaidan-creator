import { create } from 'zustand'
import { repository, isDemoMode, type DataError, type StoryFilter } from '../data'
import type { Story, StoryElement, StoryRelation, StorySourceType } from '../types/domain'

export type BackendStatus = 'unknown' | 'connected' | 'disconnected'

interface ArchiveState {
  /* 全局 */
  backendStatus: BackendStatus
  backendVersion: string | null
  setBackendStatus: (status: BackendStatus, version?: string | null) => void

  /* 档案馆列表 */
  stories: Story[]
  loading: boolean
  error: string | null
  filter: StoryFilter
  setFilter: (patch: Partial<StoryFilter>) => void
  loadStories: () => Promise<void>
  importStory: (payload: {
    title: string
    body: string
    summary: string
    tags: string[]
    sourceType: StorySourceType
    sourceName: string
  }) => Promise<Story>
  removeStory: (id: string) => Promise<void>

  /* 详情 */
  current: Story | null
  elements: StoryElement[]
  relations: StoryRelation[]
  relatedStories: Story[]
  detailLoading: boolean
  detailError: string | null
  loadStory: (id: string) => Promise<void>
  /** 静默重载：拉最新数据但不先清空当前内容，用于解析/编辑后刷新，避免页面闪断 */
  refreshStory: (id: string) => Promise<void>
  clearDetail: () => void
  addElement: (input: {
    kind: StoryElement['kind']
    name: string
    description: string
  }) => Promise<void>
  removeElement: (id: string) => Promise<void>
  addRelation: (input: {
    toStoryId: string
    type: StoryRelation['type']
    description: string
  }) => Promise<void>
  removeRelation: (id: string) => Promise<void>
}

function errorText(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as DataError).message)
  }
  return String(err)
}

export const useAppStore = create<ArchiveState>((set, get) => ({
  backendStatus: 'unknown',
  backendVersion: null,
  setBackendStatus: (backendStatus, backendVersion = null) =>
    set({ backendStatus, backendVersion }),

  stories: [],
  loading: false,
  error: null,
  filter: { query: '', sourceType: 'all' },

  setFilter: (patch) => {
    set((s) => ({ filter: { ...s.filter, ...patch } }))
    void get().loadStories()
  },

  loadStories: async () => {
    set({ loading: true, error: null })
    try {
      const stories = await repository.listStories(get().filter)
      set({ stories, loading: false })
    } catch (err) {
      set({ loading: false, error: errorText(err) })
    }
  },

  importStory: async (payload) => {
    const story = await repository.createStory({
      title: payload.title,
      body: payload.body,
      summary: payload.summary,
      tags: payload.tags,
      sourceType: payload.sourceType,
      sourceName: payload.sourceName,
    })
    await get().loadStories()
    return story
  },

  removeStory: async (id) => {
    await repository.deleteStory(id)
    set((s) => ({ stories: s.stories.filter((x) => x.id !== id) }))
  },

  current: null,
  elements: [],
  relations: [],
  relatedStories: [],
  detailLoading: false,
  detailError: null,

  loadStory: async (id) => {
    set({ detailLoading: true, detailError: null, current: null, elements: [], relations: [], relatedStories: [] })
    try {
      const story = await repository.getStory(id)
      if (!story) {
        set({ detailLoading: false, detailError: '这则怪谈不存在，可能已被删除。' })
        return
      }
      const [elements, relations] = await Promise.all([
        repository.listElements(id),
        repository.listRelations(id),
      ])
      // 关系另一端的标题，用于直接显示
      const otherIds = Array.from(
        new Set(
          relations.map((r) => (r.fromStoryId === id ? r.toStoryId : r.fromStoryId)),
        ),
      )
      const others = await Promise.all(otherIds.map((oid) => repository.getStory(oid)))
      set({
        current: story,
        elements,
        relations,
        relatedStories: others.filter((x): x is Story => x !== null),
        detailLoading: false,
      })
    } catch (err) {
      set({ detailLoading: false, detailError: errorText(err) })
    }
  },

  refreshStory: async (id) => {
    try {
      const story = await repository.getStory(id)
      if (!story) return
      const [elements, relations] = await Promise.all([
        repository.listElements(id),
        repository.listRelations(id),
      ])
      const otherIds = Array.from(
        new Set(relations.map((r) => (r.fromStoryId === id ? r.toStoryId : r.fromStoryId))),
      )
      const others = await Promise.all(otherIds.map((oid) => repository.getStory(oid)))
      set({
        current: story,
        elements,
        relations,
        relatedStories: others.filter((x): x is Story => x !== null),
      })
    } catch {
      // 静默刷新失败不影响已有内容
    }
  },

  clearDetail: () =>
    set({ current: null, elements: [], relations: [], relatedStories: [], detailError: null }),

  addElement: async (input) => {
    const story = get().current
    if (!story) return
    const el = await repository.createElement({
      storyId: story.id,
      kind: input.kind,
      name: input.name,
      description: input.description,
      origin: 'user',
    })
    set((s) => ({ elements: [...s.elements, el] }))
  },

  removeElement: async (id) => {
    await repository.deleteElement(id)
    set((s) => ({ elements: s.elements.filter((e) => e.id !== id) }))
  },

  addRelation: async (input) => {
    const story = get().current
    if (!story) return
    const rel = await repository.createRelation({
      fromStoryId: story.id,
      toStoryId: input.toStoryId,
      type: input.type,
      description: input.description,
      status: 'confirmed',
      origin: 'user',
    })
    const other = await repository.getStory(input.toStoryId)
    set((s) => ({
      relations: [...s.relations, rel],
      relatedStories: other && !s.relatedStories.some((x) => x.id === other.id)
        ? [...s.relatedStories, other]
        : s.relatedStories,
    }))
  },

  removeRelation: async (id) => {
    await repository.deleteRelation(id)
    set((s) => ({ relations: s.relations.filter((r) => r.id !== id) }))
  },
}))

/** 界面用：当前是否演示模式 */
export const dataModeLabel = repository.info.label
export const inDemoMode = isDemoMode
