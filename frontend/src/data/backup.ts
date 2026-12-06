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
  BACKUP_KIND,
  BACKUP_VERSION,
  validateBackup,
  type BackupFile,
  type BackupIssue,
  type BackupValidation,
} from './backupValidation'
import type { MapPosition } from './types'

export {
  BACKUP_KIND,
  BACKUP_VERSION,
  validateBackup,
  type BackupFile,
  type BackupIssue,
  type BackupValidation,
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
  const [stories, mapPositions, relations, elements] = await Promise.all([
    repository.listStories({}),
    repository.listMapPositions(),
    repository.listRelations(),
    repository.listElements(),
  ])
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
  const existingElements = new Set((await repository.listElements()).map((e) => e.id))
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
