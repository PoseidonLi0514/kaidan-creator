/**
 * 数据导出 / 导入（备份）。
 *
 * 约束：只走 StoryRepository 现有方法，不改存储结构，也不碰后端。
 * 由此带来两个如实的限制，写在这里，界面也会说明：
 * 1. repository 的 createStory 自己生成 id 和时间戳，所以「覆盖」采用的是
 *    删除旧记录再重建，story 的 id 会变；导出文件里指向它的元素、关系、
 *    地图坐标会一起重映射到新 id。
 * 2. 元素 / 关系重建后 createdAt 按导入时刻记，不再保留导出时的值。
 *
 * 导出文件自描述：kind + version + exportedAt。导入先整份校验，
 * 任何一条格式问题都会阻止导入 —— 宁可不导，也不导一半。
 */

import { repository } from './index'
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
} from '../types/domain'
import type { MapPosition } from './types'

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

export type ConflictPolicy = 'overwrite' | 'skip'

export interface ImportReport {
  storiesCreated: number
  storiesOverwritten: number
  storiesSkipped: number
  elementsCreated: number
  elementsOverwritten: number
  elementsSkipped: number
  relationsCreated: number
  relationsOverwritten: number
  relationsSkipped: number
  positionsRestored: number
  notes: string[]
}

/* ---------- 导出 ---------- */

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

export function backupFilename(now: Date): string {
  return `kaidan-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.json`
}

/** 把整份数据从 repository 读出来，拼成自描述的备份对象。 */
export async function buildBackup(): Promise<BackupFile> {
  const stories = await repository.listStories({})
  const mapPositions = await repository.listMapPositions()
  const relations = await repository.listRelations()
  const elements: StoryElement[] = []
  for (const s of stories) {
    elements.push(...(await repository.listElements(s.id)))
  }
  return {
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    counts: {
      stories: stories.length,
      elements: elements.length,
      relations: relations.length,
      mapPositions: mapPositions.length,
    },
    stories,
    elements,
    relations,
    mapPositions,
  }
}

/** 触发浏览器下载。返回文件名给界面显示。 */
export function downloadBackup(data: BackupFile): string {
  const name = backupFilename(new Date())
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
  return name
}

/* ---------- 校验 ---------- */

function isStr(v: unknown): v is string {
  return typeof v === 'string'
}

const SOURCE_TYPES: StorySourceType[] = ['import-txt', 'import-md', 'manual', 'ai-generated']
const ORIGINS: Origin[] = ['user', 'ai']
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

/* ---------- 导入 ---------- */

/**
 * 按 「覆盖 / 跳过」 两种冲突策略执行导入。
 * 覆盖 = 删除旧记录再按导出内容重建（见文件头注释：story id 会变，引用跟着重映射）。
 * 跳过 = 保留本机已有记录，文件里那条不导入，指向它的引用一并跳过。
 */
export async function applyBackup(file: BackupFile, policy: ConflictPolicy): Promise<ImportReport> {
  const report: ImportReport = {
    storiesCreated: 0,
    storiesOverwritten: 0,
    storiesSkipped: 0,
    elementsCreated: 0,
    elementsOverwritten: 0,
    elementsSkipped: 0,
    relationsCreated: 0,
    relationsOverwritten: 0,
    relationsSkipped: 0,
    positionsRestored: 0,
    notes: [],
  }

  const existing = await repository.listStories({})
  const existingIds = new Set(existing.map((s) => s.id))

  /* 怪谈：文件里的 id → 本机 id 的重映射表 */
  const idMap = new Map<string, string>()
  /** 这次真正写入的怪谈（新建或重建），它们的地图坐标才需要恢复 */
  const freshIds = new Set<string>()
  /** 按 skip 策略保留本机记录的原文件 story id：指向它们的元素一并跳过 */
  const skippedStoryOldIds = new Set<string>()

  for (const s of file.stories) {
    const conflict = existingIds.has(s.id)
    if (conflict && policy === 'skip') {
      idMap.set(s.id, s.id)
      skippedStoryOldIds.add(s.id)
      report.storiesSkipped += 1
      continue
    }
    if (conflict) await repository.deleteStory(s.id)
    const created = await repository.createStory({
      title: s.title,
      body: s.body,
      summary: s.summary,
      tags: s.tags,
      sourceType: s.sourceType,
      sourceName: s.sourceName,
      aiGenerated: s.aiGenerated,
      aiModel: s.aiModel,
      parentStoryId: s.parentStoryId ? (idMap.get(s.parentStoryId) ?? s.parentStoryId) : null,
      generationId: s.generationId ?? null,
    })
    idMap.set(s.id, created.id)
    freshIds.add(created.id)
    if (conflict) report.storiesOverwritten += 1
    else report.storiesCreated += 1
  }
  if (report.storiesOverwritten > 0) {
    report.notes.push(
      `有 ${report.storiesOverwritten} 篇怪谈按「覆盖」重建，id 变了；指向它们的元素、关系、地图坐标已重映射到新 id。`,
    )
  }

  /* 元素 */
  const existingElements = new Set<string>()
  for (const localId of idMap.values()) {
    for (const e of await repository.listElements(localId)) existingElements.add(e.id)
  }
  for (const e of file.elements) {
    if (skippedStoryOldIds.has(e.storyId)) {
      report.elementsSkipped += 1
      continue
    }
    const storyId = idMap.get(e.storyId)
    if (!storyId) {
      report.elementsSkipped += 1
      continue
    }
    const conflict = existingElements.has(e.id)
    if (conflict && policy === 'skip') {
      report.elementsSkipped += 1
      continue
    }
    if (conflict) await repository.deleteElement(e.id)
    await repository.createElement({
      storyId,
      kind: e.kind,
      name: e.name,
      description: e.description,
      origin: e.origin,
    })
    if (conflict) report.elementsOverwritten += 1
    else report.elementsCreated += 1
  }

  /* 关系：同时按 id 和唯一键 (from, to, type) 判重，防止后端 409 duplicate_relation */
  const existingRelationList = await repository.listRelations()
  const existingRelations = new Set(existingRelationList.map((r) => r.id))
  const existingRelationKeys = new Map<string, string>(
    existingRelationList.map((r) => [`${r.fromStoryId}|${r.toStoryId}|${r.type}`, r.id]),
  )
  for (const r of file.relations) {
    const from = idMap.get(r.fromStoryId)
    const to = idMap.get(r.toStoryId)
    if (!from || !to) {
      report.relationsSkipped += 1
      continue
    }
    if (from === to) {
      report.relationsSkipped += 1
      report.notes.push(`跳过一条重映射后变成自关联的关系（${r.id}）。`)
      continue
    }
    const relKey = `${from}|${to}|${r.type}`
    const dupIdByKey = existingRelationKeys.get(relKey)
    const conflictById = existingRelations.has(r.id)
    if ((conflictById || dupIdByKey) && policy === 'skip') {
      report.relationsSkipped += 1
      continue
    }
    if (conflictById) await repository.deleteRelation(r.id)
    if (dupIdByKey && dupIdByKey !== r.id) await repository.deleteRelation(dupIdByKey)
    const createdRel = await repository.createRelation({
      fromStoryId: from,
      toStoryId: to,
      type: r.type,
      description: r.description,
      status: r.status,
      origin: r.origin,
    })
    existingRelations.add(createdRel.id)
    existingRelationKeys.set(relKey, createdRel.id)
    if (conflictById || dupIdByKey) report.relationsOverwritten += 1
    else report.relationsCreated += 1
  }

  /* 地图坐标：只恢复「这次真的导进来的怪谈」的坐标，并与已有坐标合并后写回（兼容后端 PUT 整体覆盖语义） */
  const positions = file.mapPositions
    .map((p) => {
      const mapped = idMap.get(p.storyId)
      if (!mapped || !freshIds.has(mapped)) return null
      return { storyId: mapped, x: p.x, y: p.y }
    })
    .filter((p): p is MapPosition => p !== null)
  if (positions.length > 0) {
    const existingPositions = await repository.listMapPositions()
    const merged = new Map(existingPositions.map((p) => [p.storyId, p]))
    for (const p of positions) merged.set(p.storyId, p)
    await repository.saveMapPositions(Array.from(merged.values()))
    report.positionsRestored = positions.length
  }

  return report
}
