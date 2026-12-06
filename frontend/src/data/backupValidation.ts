import {
  ELEMENT_KINDS,
  RELATION_TYPES,
  type ElementKind,
  type Origin,
  type RelationStatus,
  type RelationType,
  type Story,
  type StoryElement,
  type StoryRelation,
  type StorySourceType,
} from '../types/domain.ts'
import type { MapPosition } from './types.ts'

export const BACKUP_VERSION = 1
export const BACKUP_KIND = 'kaidan-creator-backup'

export interface BackupFile {
  kind: string
  version: number
  exportedAt: string
  counts: { stories: number; elements: number; relations: number; mapPositions: number }
  stories: Story[]
  elements: StoryElement[]
  relations: StoryRelation[]
  mapPositions: MapPosition[]
}

export interface BackupIssue {
  /** 定位到具体条目，例如 stories[3].sourceType */
  item: string
  problem: string
}

export interface BackupValidation {
  ok: boolean
  issues: BackupIssue[]
  file: BackupFile | null
}

function isStr(v: unknown): v is string {
  return typeof v === 'string'
}

const SOURCE_TYPES: StorySourceType[] = ['import-txt', 'import-md', 'manual', 'ai-generated']
const ORIGINS: Origin[] = ['user', 'ai', 'ai-edited']
const STATUSES: RelationStatus[] = ['confirmed', 'ai-suggested']
const KINDS = ELEMENT_KINDS as readonly ElementKind[]
const RTYPES = RELATION_TYPES as readonly RelationType[]

/** 整份校验。任何问题都进 issues，ok=false 时页面不得提供导入按钮。 */
export function validateBackup(raw: unknown): BackupValidation {
  const issues: BackupIssue[] = []
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, issues: [{ item: '(根)', problem: '不是 JSON 对象' }], file: null }
  }
  const root = raw as Record<string, unknown>

  if (root.kind !== BACKUP_KIND) {
    issues.push({ item: 'kind', problem: `应为 "${BACKUP_KIND}"，实际是 ${JSON.stringify(root.kind)}` })
  }
  if (typeof root.version !== 'number' || !Number.isInteger(root.version)) {
    issues.push({ item: 'version', problem: '版本号不是整数' })
  } else if (root.version !== BACKUP_VERSION) {
    issues.push({
      item: 'version',
      problem: `备份版本 ${root.version}，本程序支持 ${BACKUP_VERSION}。版本不一致时不导入，避免旧字段被错误解读。`,
    })
  }
  if (!isStr(root.exportedAt) || Number.isNaN(Date.parse(root.exportedAt))) {
    issues.push({ item: 'exportedAt', problem: '导出时间不是合法的 ISO 时间字符串' })
  }

  const stories = Array.isArray(root.stories) ? root.stories : null
  const elements = Array.isArray(root.elements) ? root.elements : null
  const relations = Array.isArray(root.relations) ? root.relations : null
  const positions = Array.isArray(root.mapPositions) ? root.mapPositions : null
  if (!stories || !elements || !relations || !positions) {
    const missing = [
      !stories && 'stories',
      !elements && 'elements',
      !relations && 'relations',
      !positions && 'mapPositions',
    ].filter(Boolean)
    issues.push({ item: '(结构)', problem: `缺少数组字段：${missing.join('、')}` })
    return { ok: false, issues, file: null }
  }

  const storyIds = new Set<string>()
  const seenElementIds = new Set<string>()
  const seenRelationIds = new Set<string>()

  stories.forEach((s, i) => {
    const at = `stories[${i}]`
    if (typeof s !== 'object' || s === null) {
      issues.push({ item: at, problem: '不是对象' })
      return
    }
    const o = s as Record<string, unknown>
    if (!isStr(o.id) || !o.id) issues.push({ item: `${at}.id`, problem: '缺少非空字符串 id' })
    else if (storyIds.has(o.id)) issues.push({ item: `${at}.id`, problem: `id 重复：${o.id}` })
    else storyIds.add(o.id)
    if (!isStr(o.title) || !o.title.trim()) issues.push({ item: `${at}.title`, problem: '标题为空' })
    if (!isStr(o.body) || !o.body.trim()) issues.push({ item: `${at}.body`, problem: '正文为空' })
    if (!isStr(o.summary)) issues.push({ item: `${at}.summary`, problem: 'summary 不是字符串' })
    if (!Array.isArray(o.tags) || o.tags.some((t) => !isStr(t))) {
      issues.push({ item: `${at}.tags`, problem: 'tags 不是字符串数组' })
    }
    if (!SOURCE_TYPES.includes(o.sourceType as StorySourceType)) {
      issues.push({ item: `${at}.sourceType`, problem: `未知来源类型 ${JSON.stringify(o.sourceType)}` })
    }
    if (!(o.sourceName === null || isStr(o.sourceName))) {
      issues.push({ item: `${at}.sourceName`, problem: 'sourceName 应为字符串或 null' })
    }
    if (typeof o.aiGenerated !== 'boolean') {
      issues.push({ item: `${at}.aiGenerated`, problem: 'aiGenerated 不是布尔值' })
    }
    if (!(o.aiModel === null || isStr(o.aiModel))) {
      issues.push({ item: `${at}.aiModel`, problem: 'aiModel 应为字符串或 null' })
    }
    if (o.parentStoryId !== undefined && o.parentStoryId !== null && !isStr(o.parentStoryId)) {
      issues.push({ item: `${at}.parentStoryId`, problem: 'parentStoryId 应为字符串或 null' })
    }
    if (o.generationId !== undefined && o.generationId !== null && !isStr(o.generationId)) {
      issues.push({ item: `${at}.generationId`, problem: 'generationId 应为字符串或 null' })
    }
    if (!isStr(o.createdAt) || Number.isNaN(Date.parse(o.createdAt))) {
      issues.push({ item: `${at}.createdAt`, problem: 'createdAt 不是合法时间' })
    }
    if (!isStr(o.updatedAt) || Number.isNaN(Date.parse(o.updatedAt))) {
      issues.push({ item: `${at}.updatedAt`, problem: 'updatedAt 不是合法时间' })
    }
  })

  elements.forEach((e, i) => {
    const at = `elements[${i}]`
    if (typeof e !== 'object' || e === null) {
      issues.push({ item: at, problem: '不是对象' })
      return
    }
    const o = e as Record<string, unknown>
    if (!isStr(o.id) || !o.id) issues.push({ item: `${at}.id`, problem: '缺少非空字符串 id' })
    else if (seenElementIds.has(o.id)) issues.push({ item: `${at}.id`, problem: `id 重复：${o.id}` })
    else seenElementIds.add(o.id)
    if (!isStr(o.storyId) || !storyIds.has(o.storyId)) {
      issues.push({ item: `${at}.storyId`, problem: `指向的怪谈 ${JSON.stringify(o.storyId)} 不在本文件里` })
    }
    if (!KINDS.includes(o.kind as ElementKind)) {
      issues.push({ item: `${at}.kind`, problem: `未知元素类型 ${JSON.stringify(o.kind)}` })
    }
    if (!isStr(o.name) || !o.name.trim()) issues.push({ item: `${at}.name`, problem: '元素名为空' })
    if (!isStr(o.description)) issues.push({ item: `${at}.description`, problem: 'description 不是字符串' })
    if (!ORIGINS.includes(o.origin as Origin)) {
      issues.push({ item: `${at}.origin`, problem: `未知来源 ${JSON.stringify(o.origin)}` })
    }
    if (!isStr(o.createdAt) || Number.isNaN(Date.parse(o.createdAt))) {
      issues.push({ item: `${at}.createdAt`, problem: 'createdAt 不是合法时间' })
    }
  })

  relations.forEach((r, i) => {
    const at = `relations[${i}]`
    if (typeof r !== 'object' || r === null) {
      issues.push({ item: at, problem: '不是对象' })
      return
    }
    const o = r as Record<string, unknown>
    if (!isStr(o.id) || !o.id) issues.push({ item: `${at}.id`, problem: '缺少非空字符串 id' })
    else if (seenRelationIds.has(o.id)) issues.push({ item: `${at}.id`, problem: `id 重复：${o.id}` })
    else seenRelationIds.add(o.id)
    for (const key of ['fromStoryId', 'toStoryId'] as const) {
      if (!isStr(o[key]) || !storyIds.has(o[key] as string)) {
        issues.push({ item: `${at}.${key}`, problem: `指向的怪谈 ${JSON.stringify(o[key])} 不在本文件里` })
      }
    }
    if (isStr(o.fromStoryId) && o.fromStoryId === o.toStoryId) {
      issues.push({ item: at, problem: '自关联（fromStoryId 等于 toStoryId）' })
    }
    if (!RTYPES.includes(o.type as RelationType)) {
      issues.push({ item: `${at}.type`, problem: `未知关系类型 ${JSON.stringify(o.type)}` })
    }
    if (!isStr(o.description)) issues.push({ item: `${at}.description`, problem: 'description 不是字符串' })
    if (!STATUSES.includes(o.status as RelationStatus)) {
      issues.push({ item: `${at}.status`, problem: `未知状态 ${JSON.stringify(o.status)}` })
    }
    if (!ORIGINS.includes(o.origin as Origin)) {
      issues.push({ item: `${at}.origin`, problem: `未知来源 ${JSON.stringify(o.origin)}` })
    }
    if (!isStr(o.createdAt) || Number.isNaN(Date.parse(o.createdAt))) {
      issues.push({ item: `${at}.createdAt`, problem: 'createdAt 不是合法时间' })
    }
  })

  positions.forEach((p, i) => {
    const at = `mapPositions[${i}]`
    if (typeof p !== 'object' || p === null) {
      issues.push({ item: at, problem: '不是对象' })
      return
    }
    const o = p as Record<string, unknown>
    if (!isStr(o.storyId) || !storyIds.has(o.storyId)) {
      issues.push({ item: `${at}.storyId`, problem: `指向的怪谈 ${JSON.stringify(o.storyId)} 不在本文件里` })
    }
    if (typeof o.x !== 'number' || typeof o.y !== 'number') {
      issues.push({ item: at, problem: '坐标不是数字' })
    }
  })

  const file: BackupFile = {
    kind: BACKUP_KIND,
    version: typeof root.version === 'number' ? root.version : -1,
    exportedAt: isStr(root.exportedAt) ? root.exportedAt : '',
    counts: {
      stories: stories.length,
      elements: elements.length,
      relations: relations.length,
      mapPositions: positions.length,
    },
    stories: stories as Story[],
    elements: elements as StoryElement[],
    relations: relations as StoryRelation[],
    mapPositions: positions as MapPosition[],
  }
  return { ok: issues.length === 0, issues, file }
}
