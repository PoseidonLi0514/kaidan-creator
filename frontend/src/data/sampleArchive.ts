/**
 * 示例档案：七则网络怪谈，按 2ch 帖的原始形态存档。
 *
 * 来源与处理：
 * - 猿夢、裏Ｓ区 出自洒落怖（2000 / 2007），其余五则出自 5ch オカルト板 与実況串。
 * - 帖子里的硬换行是站点为显示宽度插的，这里按空行分段、段内接回去，不丢字不改字。
 * - 楼层号、匿名名、日期保留原样，正文是日文原文。中文摘要放在 summary 字段。
 * - 不是搬运整串：只取讲故事的楼层。裏Ｓ区 原帖 24 段，这里只收前两段并注明。
 * - 全部带 SAMPLE_TAG，来源写成示例，不冒充真实收藏。
 *
 * 这些是他人作品。自用可以，公开分发前请自己确认转载许可。
 */

import type { ElementKind, RelationType } from '../types/domain'

/** 载入示例时统一打的标签，也是「是否已载入过」的判断依据。 */
export const SAMPLE_TAG = '示例'
export const SAMPLE_SOURCE_NAME = '2ch オカルト板 / 洒落怖（示例）'

export interface SampleElement {
  kind: ElementKind
  name: string
  description: string
}

export interface SampleStory {
  key: string
  title: string
  summary: string
  body: string
  elements: SampleElement[]
}

/**
 * 正文按需加载。
 *
 * 七则日文原文打包后约 30 KB，静态 import 会算进主包，
 * 让每个访客都为「可能永远不会点」的示例付流量。
 * 动态 import 之后它单独成块，只有点了按钮才下载。
 */
export async function loadSampleStories(): Promise<SampleStory[]> {
  const mod = await import('./sampleThreads.json')
  return (mod.default ?? mod) as SampleStory[]
}

export interface SampleRelation {
  from: string
  to: string
  type: RelationType
  description: string
}

export const SAMPLE_RELATIONS: SampleRelation[] = [
  { from: 'sarume', to: 'dentetsu', type: 'shared-motif', description: '都是电车，都是停不下来的那一类。' },
  { from: 'sarume', to: 'kyoutou', type: 'shared-rule', description: '广播或路牌先告诉你接下来会发生什么。' },
  { from: 'kunekune', to: 'yamanokai', type: 'shared-motif', description: '在远处看见的东西，动作都不像人。' },
  { from: 'yamanokai', to: 'popopo', type: 'shared-place', description: '都发生在乡下，离最近的便利店很远。' },
  { from: 'kyoutou', to: 'uras', type: 'shared-place', description: '都是一个外人不该久留的村子。' },
  { from: 'uras', to: 'kunekune', type: 'shared-rule', description: '看见了也不能说，说了就会轮到别人。' },
  { from: 'popopo', to: 'sarume', type: 'shared-motif', description: '声音先到，人才出现。' },
  { from: 'dentetsu', to: 'yamanokai', type: 'shared-motif', description: '车停下来之后，事情才开始。' },
]
