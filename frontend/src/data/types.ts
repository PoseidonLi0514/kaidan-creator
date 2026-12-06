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

/**
 * 探索地图上的固定坐标。存进数据层，保证刷新后位置不变。
 * 坐标单位是一张虚拟画布上的世界坐标（不是屏幕像素），由确定性布局算出。
 */
export interface MapPosition {
  storyId: string
  x: number
  y: number
}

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
  parentStoryId?: string | null
  generationId?: string | null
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

  /** 不传 storyId 时返回全部元素 */
  listElements(storyId?: string): Promise<StoryElement[]>
  createElement(input: CreateElementInput): Promise<StoryElement>
  updateElement(
    id: string,
    patch: Partial<Pick<CreateElementInput, 'kind' | 'name' | 'description'>>,
  ): Promise<StoryElement>
  deleteElement(id: string): Promise<void>

  /** 不传 storyId 时返回全部关系（图谱用） */
  listRelations(storyId?: string): Promise<StoryRelation[]>
  createRelation(input: CreateRelationInput): Promise<StoryRelation>
  updateRelation(
    id: string,
    patch: Partial<Pick<CreateRelationInput, 'type' | 'description' | 'status'>>,
  ): Promise<StoryRelation>
  deleteRelation(id: string): Promise<void>

  /**
   * 探索地图坐标。写入后即持久化，刷新必须拿到同一组值。
   * 这是"截两张图必须一样"的硬前提：坐标不能每次渲染现算再随手丢掉。
   */
  listMapPositions(): Promise<MapPosition[]>
  /** 批量写入。已存在的 storyId 覆盖为传入值。 */
  saveMapPositions(positions: MapPosition[]): Promise<void>
  /** 清空全部坐标，下次进入地图会重新布局。 */
  clearMapPositions(): Promise<void>
  /**
   * 坐标实际存在哪里，用于界面如实标注。
   * 后端没有地图路由时会退回浏览器本地，这个值会跟着变，页面必须照实显示。
   */
  mapStorageNote(): string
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
