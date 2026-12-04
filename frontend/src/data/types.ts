/**
 * 数据层契约。页面只依赖这个接口，不直接碰 IndexedDB 或 fetch。
 *
 * 两个实现：
 *   - demo：IndexedDB 本地存储（GitHub Pages 静态托管可用）
 *   - backend：REST 调用（地址来自 VITE_API_BASE）
 *
 * 切换只改 .env 里的 VITE_DATA_MODE，页面代码不动。
 */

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

/** 数据模式。演示模式必须在界面上明确标注。 */
export type DataMode = 'demo' | 'backend'

export interface CreateStoryInput {
  title: string
  /** 原文。写入后不再被任何流程改写。 */
  body: string
  summary?: string
  tags?: string[]
  sourceType: StorySourceType
  sourceName?: string | null
  aiGenerated?: boolean
  aiModel?: string | null
}

export interface StoryFilter {
  /** 标题 / 正文 / 标签 的模糊匹配 */
  query?: string
  sourceType?: StorySourceType | 'all'
}

export interface CreateElementInput {
  storyId: string
  kind: ElementKind
  name: string
  description?: string
  origin?: Origin
}

export interface CreateRelationInput {
  fromStoryId: string
  toStoryId: string
  type: RelationType
  description?: string
  status?: RelationStatus
  origin?: Origin
}

export interface DataSourceInfo {
  mode: DataMode
  /** 给界面直接显示的一句话说明 */
  label: string
  /** backend 模式下实际的接口根地址 */
  apiBase: string
}

export interface StoryRepository {
  readonly info: DataSourceInfo

  /** 连通性探测。演示模式恒为 true。 */
  ping(): Promise<boolean>

  listStories(filter?: StoryFilter): Promise<Story[]>
  getStory(id: string): Promise<Story | null>
  createStory(input: CreateStoryInput): Promise<Story>
  updateStory(id: string, patch: Partial<CreateStoryInput>): Promise<Story>
  deleteStory(id: string): Promise<void>

  listElements(storyId: string): Promise<StoryElement[]>
  createElement(input: CreateElementInput): Promise<StoryElement>
  deleteElement(id: string): Promise<void>

  /** 不传 storyId 时返回全部关系（图谱用） */
  listRelations(storyId?: string): Promise<StoryRelation[]>
  createRelation(input: CreateRelationInput): Promise<StoryRelation>
  deleteRelation(id: string): Promise<void>
}

/** 数据层统一抛这个错误，页面据此显示人话提示。 */
export class DataError extends Error {
  readonly code: string
  readonly status: number | null

  constructor(message: string, code = 'data_error', status: number | null = null) {
    super(message)
    this.name = 'DataError'
    this.code = code
    this.status = status
  }
}
