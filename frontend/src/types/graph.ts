/**
 * 图谱节点与边的数据类型。
 *
 * 单独放一个文件，是为了让节点组件和页面组件都能引用同一个类型，
 * 又不会因为互相 import 形成循环（也避免"组件文件里导出非组件"的告警）。
 */

import type { Edge, Node } from '@xyflow/react'
import type { StorySourceType } from './domain'

export interface StoryNodeData extends Record<string, unknown> {
  /** 档案编号（KC-0001 这类），与档案馆列表、探索地图一致 */
  code: string
  title: string
  sourceType: StorySourceType
  aiGenerated: boolean
  aiModel: string | null
  degree: number
  chars: number
}

export type StoryNode = Node<StoryNodeData, 'story'>

export interface RelationEdgeData extends Record<string, unknown> {
  typeLabel: string
  statusLabel: string
  description: string
  isAiSuggested: boolean
  originIsAi: boolean
}

export type RelationEdge = Edge<RelationEdgeData, 'default'>
