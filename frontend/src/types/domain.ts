/**
 * 领域模型。页面与数据层共用同一套类型，切换实现（IndexedDB / REST）不改页面代码。
 *
 * 硬约束：Story.body 永远保存导入时的原始文本，AI 解析结果只写 elements / relations，
 * 任何流程都不得覆盖 body。
 */

/** 怪谈的来源方式 */
export type StorySourceType = 'import-txt' | 'import-md' | 'manual' | 'ai-generated'

/** 元素类型：人物 / 地点 / 物品 / 规则 / 母题 / 其他 */
export type ElementKind = 'person' | 'place' | 'object' | 'rule' | 'motif' | 'other'

/** 关系类型（与前端规范保持一致） */
export type RelationType =
  | 'derived'
  | 'shared-person'
  | 'shared-place'
  | 'shared-object'
  | 'shared-rule'
  | 'shared-motif'
  | 'element-remix'
  | 'semantic-similar'
  | 'manual'

/** 关系状态：AI 推测未确认 / 用户已确认 */
export type RelationStatus = 'confirmed' | 'ai-suggested'

/** 数据出处：用户手工录入、AI 产出或 AI 产出后经人工修改。用于在界面上如实标注。 */
export type Origin = 'user' | 'ai' | 'ai-edited'

export interface Story {
  id: string
  title: string
  /** 原文。导入后不再被改写。 */
  body: string
  summary: string
  tags: string[]
  sourceType: StorySourceType
  /** 原始文件名，粘贴导入时为 null */
  sourceName: string | null
  /** 是否为 AI 生成（阶段 E 才会产生 true 的记录） */
  aiGenerated: boolean
  aiModel: string | null
  parentStoryId?: string | null
  generationId?: string | null
  createdAt: string
  updatedAt: string
}

export interface StoryElement {
  id: string
  storyId: string
  kind: ElementKind
  name: string
  description: string
  origin: Origin
  createdAt: string
}

export interface StoryRelation {
  id: string
  fromStoryId: string
  toStoryId: string
  type: RelationType
  description: string
  status: RelationStatus
  origin: Origin
  createdAt: string
}

export const STORY_SOURCE_LABEL: Record<StorySourceType, string> = {
  'import-txt': '导入 TXT',
  'import-md': '导入 Markdown',
  manual: '手工录入',
  'ai-generated': 'AI 创作',
}

/** 档案馆筛选项：all + 各种来源 */
export const SOURCE_OPTIONS: (StorySourceType | 'all')[] = [
  'all',
  'import-txt',
  'import-md',
  'manual',
  'ai-generated',
]

export const SOURCE_TAB_LABEL: Record<StorySourceType | 'all', string> = {
  all: '全部',
  'import-txt': 'TXT',
  'import-md': 'Markdown',
  manual: '手工录入',
  'ai-generated': 'AI 创作',
}

export const ELEMENT_KIND_LABEL: Record<ElementKind, string> = {
  person: '人物',
  place: '地点',
  object: '物品',
  rule: '规则',
  motif: '母题',
  other: '其他',
}

export const RELATION_TYPE_LABEL: Record<RelationType, string> = {
  derived: '衍生',
  'shared-person': '共同人物',
  'shared-place': '共同地点',
  'shared-object': '共同物品',
  'shared-rule': '共同规则',
  'shared-motif': '共同母题',
  'element-remix': '元素重组',
  'semantic-similar': '语义相似',
  manual: '手动关联',
}

export const RELATION_STATUS_LABEL: Record<RelationStatus, string> = {
  confirmed: '已确认',
  'ai-suggested': 'AI 推测',
}

export const ELEMENT_KINDS: ElementKind[] = ['person', 'place', 'object', 'rule', 'motif', 'other']

export const RELATION_TYPES: RelationType[] = [
  'derived',
  'shared-person',
  'shared-place',
  'shared-object',
  'shared-rule',
  'shared-motif',
  'element-remix',
  'semantic-similar',
  'manual',
]
