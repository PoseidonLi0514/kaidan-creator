/**
 * 图谱里的一个怪谈节点。
 *
 * 为什么不用 xyflow 自带的 default 节点：默认节点只能显示一行文字，
 * 而这里需要同时表达四件事——编号、标题、来源、体量、AI 标记。
 * 用一个自定义节点把这些一次画完，比在页面上叠 tooltip 更直接。
 *
 * 编号（KC-0001）与档案馆列表、探索地图上的节点编号同一套，
 * 看图时能直接对回档案。
 */

import { Handle, Position, type NodeProps } from '@xyflow/react'
import { STORY_SOURCE_LABEL } from '../types/domain'
import type { StoryNode } from '../types/graph'

export default function StoryNodeCard({ data, selected }: NodeProps<StoryNode>) {
  const { code, title, sourceType, aiGenerated, aiModel, degree, chars } = data

  return (
    <div className={`kc-story-node${selected ? ' kc-story-node-selected' : ''}`}>
      {/*
        八条边都留连接点（四条 source + 四条 target）。
        连线时按两个节点的相对位置挑一对，曲线才会贴着空隙走，
        而不是不管方向一律从下方绕上来压在卡片上。
        id 命名约定：s-* 是出边、t-* 是入边，后缀是所在方位。
      */}
      <Handle id="t-top" type="target" position={Position.Top} className="kc-story-handle" />
      <Handle id="t-right" type="target" position={Position.Right} className="kc-story-handle" />
      <Handle id="t-bottom" type="target" position={Position.Bottom} className="kc-story-handle" />
      <Handle id="t-left" type="target" position={Position.Left} className="kc-story-handle" />

      {code && <p className="kc-story-node-code">{code}</p>}

      <p className="kc-story-node-title" title={title}>
        {title}
      </p>

      <div className="kc-story-node-meta">
        <span>{STORY_SOURCE_LABEL[sourceType]}</span>
        <span className="kc-story-node-dot">·</span>
        <span>{chars} 字</span>
        {degree > 0 && (
          <>
            <span className="kc-story-node-dot">·</span>
            <span>{degree} 连</span>
          </>
        )}
      </div>

      {aiGenerated && (
        <p className="kc-story-node-ai" title={aiModel ? `AI 生成 · ${aiModel}` : 'AI 生成'}>
          AI 生成
        </p>
      )}
      {degree === 0 && <p className="kc-story-node-idle">还没有连线</p>}

      <Handle id="s-top" type="source" position={Position.Top} className="kc-story-handle" />
      <Handle id="s-right" type="source" position={Position.Right} className="kc-story-handle" />
      <Handle id="s-bottom" type="source" position={Position.Bottom} className="kc-story-handle" />
      <Handle id="s-left" type="source" position={Position.Left} className="kc-story-handle" />
    </div>
  )
}
