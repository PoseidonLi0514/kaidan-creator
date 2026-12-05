/**
 * 把示例档案写进当前数据层。
 *
 * demo 模式写 IndexedDB，backend 模式写 REST，走的是同一个 repository 接口，
 * 所以这里不区分模式，也不需要页面知道当前是哪一种。
 *
 * 幂等：只要库里已经有带 SAMPLE_TAG 的怪谈，就认为载入过，返回 0。
 * 这样按钮被点两次不会写两份，也不会覆盖用户自己后来改过的内容。
 */

import { SAMPLE_RELATIONS, SAMPLE_SOURCE_NAME, SAMPLE_TAG, loadSampleStories } from './sampleArchive'
import type { StoryRepository } from './types'

export const SAMPLE_ALREADY_LOADED = 0

/**
 * @returns 实际新建的怪谈数量；0 表示之前已经载入过。
 */
export async function loadSampleArchive(repo: StoryRepository): Promise<number> {
  const existing = await repo.listStories()
  if (existing.some((story) => story.tags.includes(SAMPLE_TAG))) {
    return SAMPLE_ALREADY_LOADED
  }

  const stories = await loadSampleStories()

  // 先建怪谈，记下 key → 真实 id 的映射，关系要按这个映射连
  const idByKey = new Map<string, string>()

  for (const sample of stories) {
    const story = await repo.createStory({
      title: sample.title,
      body: sample.body,
      summary: sample.summary,
      tags: [SAMPLE_TAG, '论坛体'],
      sourceType: 'manual',
      sourceName: SAMPLE_SOURCE_NAME,
    })
    idByKey.set(sample.key, story.id)

    for (const element of sample.elements) {
      await repo.createElement({
        storyId: story.id,
        kind: element.kind,
        name: element.name,
        description: element.description,
        origin: 'user',
      })
    }
  }

  for (const relation of SAMPLE_RELATIONS) {
    const fromStoryId = idByKey.get(relation.from)
    const toStoryId = idByKey.get(relation.to)
    if (!fromStoryId || !toStoryId) continue
    await repo.createRelation({
      fromStoryId,
      toStoryId,
      type: relation.type,
      description: relation.description,
      status: 'confirmed',
      origin: 'user',
    })
  }

  return stories.length
}
