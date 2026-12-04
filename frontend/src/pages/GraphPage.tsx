/**
 * 关系图谱页。
 *
 * 硬规则：
 * - 节点位置只来自确定性布局（同 id 集合 → 同坐标），不依赖随机数
 * - 点节点看详情，点连线看关系解释
 * - 邻接高亮：选中一个节点时，与它直接相连的边与对端节点保持高亮，其余压暗
 * - 拖动节点只改屏幕位置，不回写数据层（图谱是观察视图，不是编辑器）
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  type NodeMouseHandler,
  useEdgesState,
  useNodesState,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import ModeBanner from '../components/ModeBanner'
import StoryNodeCard from '../components/StoryNodeCard'
import { isDemoMode, repository } from '../data'
import { computeDeterministicLayout, resolveOverlaps } from '../lib/graphLayout'
import {
  RELATION_STATUS_LABEL,
  RELATION_TYPE_LABEL,
  STORY_SOURCE_LABEL,
  type Story,
  type StoryRelation,
} from '../types/domain'
import type { RelationEdge, StoryNode } from '../types/graph'

const NODE_TYPES = { story: StoryNodeCard }

/*
  最小可读缩放：节点标题 12.5px × 0.72 ≈ 9px，是手机上还能认清字的下限。
  比这更小就只能看出一堆方块，失去意义。
*/
const MIN_READABLE_ZOOM = 0.72

const NODE_W = 208
/*
 * 节点高度由内容撑开（单行/双行标题、有没有 AI 行都不一样），
 * 所以这里的 NODE_H 只是给碰撞松弛用的保守估计值，不写进节点 style。
 * 写死 height 会在卡片下方留一大块空白，看起来像空盒子。
 */
const NODE_H = 84

function buildGraph(
  stories: Story[],
  relations: StoryRelation[],
): { nodes: StoryNode[]; edges: RelationEdge[] } {
  const validIds = new Set(stories.map((s) => s.id))
  // 只保留两端都还在的关系，避免删了怪谈之后留下悬空的线
  const liveRelations = relations.filter(
    (r) => validIds.has(r.fromStoryId) && validIds.has(r.toStoryId),
  )

  const degree = new Map<string, number>()
  for (const r of liveRelations) {
    degree.set(r.fromStoryId, (degree.get(r.fromStoryId) ?? 0) + 1)
    degree.set(r.toStoryId, (degree.get(r.toStoryId) ?? 0) + 1)
  }

  /*
   * 力导向只知道拉力，不知道节点是 208×92 的实心卡片，跑完最近的几个之间
   * 只隔一百多像素，画出来必然互相压住 —— 而且缩放是等比的，压住这件事
   * 不会因为 fitView 缩放而改善。所以在布局后补一轮矩形碰撞松弛，
   * 让相邻节点至少留出 208+28 / 92+22 的空隙，再交给 fitView。
   */
  const ids = stories.map((s) => s.id)
  const layout = resolveOverlaps(
    computeDeterministicLayout(
      ids,
      liveRelations.map((r) => ({ source: r.fromStoryId, target: r.toStoryId })),
      { spacing: 300 },
    ),
    { width: NODE_W, height: NODE_H },
  )

  const nodes: StoryNode[] = stories.map((s) => {
    const p = layout[s.id] ?? { x: 0, y: 0 }
    return {
      id: s.id,
      type: 'story',
      position: { x: p.x, y: p.y },
      data: {
        title: s.title,
        sourceType: s.sourceType,
        aiGenerated: s.aiGenerated,
        aiModel: s.aiModel,
        degree: degree.get(s.id) ?? 0,
        chars: s.body.length,
      },
      width: NODE_W,
      className: 'kc-graph-node',
    }
  })

  /*
   * 端点选择：按两个节点的相对位置决定连到哪条边。
   *
   * 四个 Handle 都在，如果不管相对位置，xyflow 会默认从 Bottom 出去、从 Top 进来，
   * 结果就是横排的两个卡片之间也拱起一道跨过卡片顶部的弧线，看起来像压在字上。
   * 这里按 |dx| 与 |dy| 谁大来选边：横向为主走左右，纵向为主走上下，
   * 曲线就贴着空隙走，不会盖住卡片。
   */
  const anchor = (from: string, to: string): { sourceHandle: string; targetHandle: string } => {
    const a = layout[from]
    const b = layout[to]
    if (!a || !b) return { sourceHandle: 's-right', targetHandle: 't-left' }
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx >= 0
        ? { sourceHandle: 's-right', targetHandle: 't-left' }
        : { sourceHandle: 's-left', targetHandle: 't-right' }
    }
    return dy >= 0
      ? { sourceHandle: 's-bottom', targetHandle: 't-top' }
      : { sourceHandle: 's-top', targetHandle: 't-bottom' }
  }

  const edges: RelationEdge[] = liveRelations.map((r) => ({
    id: r.id,
    source: r.fromStoryId,
    target: r.toStoryId,
    type: 'default',
    animated: false,
    ...anchor(r.fromStoryId, r.toStoryId),
    data: {
      typeLabel: RELATION_TYPE_LABEL[r.type],
      statusLabel: RELATION_STATUS_LABEL[r.status],
      description: r.description,
      isAiSuggested: r.status === 'ai-suggested',
      originIsAi: r.origin === 'ai',
    },
    style: r.status === 'ai-suggested'
      ? { stroke: '#7f1d1d', strokeDasharray: '6 4', strokeWidth: 1.4 }
      : { stroke: '#525252', strokeWidth: 1.4 },
  }))

  return { nodes, edges }
}

function GraphInner() {
  const [stories, setStories] = useState<Story[]>([])
  const [relations, setRelations] = useState<StoryRelation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selectedNode, setSelectedNode] = useState<Story | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<StoryRelation | null>(null)

  const [nodes, setNodes, onNodesChange] = useNodesState<StoryNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<RelationEdge>([])

  /* 载入数据。effect 里不做同步 setState，全部在 promise 回调里落定。 */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [s, r] = await Promise.all([
          repository.listStories({}),
          repository.listRelations(),
        ])
        if (!alive) return
        setStories(s)
        setRelations(r)
        setLoading(false)
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  /* 布局产物只在数据变化时重建，点击选中不重建 —— 否则用户拖过的位置会被打回去 */
  const baseGraph = useMemo(() => buildGraph(stories, relations), [stories, relations])

  useEffect(() => {
    setNodes(baseGraph.nodes)
    setEdges(baseGraph.edges)
  }, [baseGraph, setNodes, setEdges])

  /*
    自适应取景。三条规则：
    1. 缩放不低于 MIN_READABLE_ZOOM —— 再小字就看不清，宁可让人拖
    2. 但也不超过 1.1 —— 两个节点时别把卡片放到糊
    3. 锚点永远是画布中心 —— 只按比例缩小时左上角会成为锚点，
       手机上会出现"只剩一个角在画面里"的情况
    容器尺寸变化（窗口 resize、侧栏收起、手机横竖屏）都要重算，
    所以用 ResizeObserver 监听，而不是只在 onInit 里跑一次。
  */
  const [instance, setInstance] = useState<ReactFlowInstance<StoryNode, RelationEdge> | null>(null)
  const shellRef = useRef<HTMLDivElement | null>(null)
  const [shellSize, setShellSize] = useState({ w: 0, h: 0 })

  /*
    用 callback ref 而不是 useEffect([]) 去观察容器：
    loading 期间整块画布不在 DOM 里（提前 return 的是「读取中…」），
    effect 第一次跑时 shellRef.current 是 null，之后就再也不会观察，
    shellSize 永远停在 0，取景逻辑每次都在入口 return —— 画面就停在左上角。
    地图页也踩过同一个坑，这里用同一套写法。
  */
  const roRef = useRef<ResizeObserver | null>(null)
  const attachShell = useCallback((shell: HTMLDivElement | null) => {
    roRef.current?.disconnect()
    roRef.current = null
    shellRef.current = shell
    if (!shell) return
    const apply = () => {
      const rect = shell.getBoundingClientRect()
      const w = Math.round(rect.width)
      const h = Math.round(rect.height)
      setShellSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
    }
    const ro = new ResizeObserver(apply)
    ro.observe(shell)
    roRef.current = ro
    apply()
  }, [])

  /*
    自己算取景，不用 fitView。
    理由：fitView 依赖 React Flow 内部的节点测量状态，节点宽度还没写进 store 时
    它会算出一个空包围盒并直接返回，画面停在单位矩阵（左上角），节点跑到画外，
    而且不报错。这里改用布局坐标 + 节点在 DOM 里的真实尺寸算包围盒，
    再按"不低到看不清、不超过原尺寸、永远居中"三条规则算出唯一视口。
    同样是纯函数式的确定结果：同样的节点集合与画布尺寸 → 同样的视口。
  */
  useEffect(() => {
    if (!instance) return
    if (shellSize.w < 80 || shellSize.h < 80) return
    if (nodes.length === 0) return

    const shell = shellRef.current
    if (!shell) return
    const els = Array.from(shell.querySelectorAll<HTMLElement>('.react-flow__node'))
    if (els.length === 0) return

    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const el of els) {
      const node = instance.getNode(el.getAttribute('data-id') ?? '')
      if (!node) continue
      const w = el.offsetWidth || NODE_W
      const h = el.offsetHeight || 60
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + w)
      maxY = Math.max(maxY, node.position.y + h)
    }
    if (!Number.isFinite(minX)) return

    const bw = Math.max(maxX - minX, 1)
    const bh = Math.max(maxY - minY, 1)
    const inset = 16
    const fitScale = Math.min((shellSize.w - inset * 2) / bw, (shellSize.h - inset * 2) / bh)
    const zoom = Math.round(Math.min(Math.max(fitScale, MIN_READABLE_ZOOM), 1.1) * 1000) / 1000
    instance.setViewport({
      x: (shellSize.w - bw * zoom) / 2 - minX * zoom,
      y: (shellSize.h - bh * zoom) / 2 - minY * zoom,
      zoom,
    })
  }, [instance, shellSize, nodes.length])

  /* 邻接高亮：选中节点 → 与它相连的边和对端节点保持亮度，其余压暗 */
  const adjacency = useMemo(() => {
    if (!selectedNode) return null
    const neighbors = new Set<string>([selectedNode.id])
    const edgeIds = new Set<string>()
    for (const e of baseGraph.edges) {
      if (e.source === selectedNode.id || e.target === selectedNode.id) {
        edgeIds.add(e.id)
        neighbors.add(e.source)
        neighbors.add(e.target)
      }
    }
    return { neighbors, edgeIds }
  }, [selectedNode, baseGraph])

  const nodesView = useMemo(() => {
    if (!adjacency) return nodes
    return nodes.map((n) => ({
      ...n,
      className: adjacency.neighbors.has(n.id) ? 'kc-graph-node kc-node-on' : 'kc-graph-node kc-node-off',
    }))
  }, [nodes, adjacency])

  const edgesView = useMemo(() => {
    if (!adjacency) return edges
    return edges.map((e) => {
      const on = adjacency.edgeIds.has(e.id)
      const base = e.data?.isAiSuggested
        ? { stroke: '#7f1d1d', strokeDasharray: '6 4', strokeWidth: 1.4 }
        : { stroke: '#525252', strokeWidth: 1.4 }
      return {
        ...e,
        style: on
          ? { ...base, stroke: '#e5e5e5', strokeWidth: 2 }
          : { ...base, stroke: '#262626', strokeWidth: 1 },
        label: on ? `${e.data?.typeLabel ?? ''}` : undefined,
        labelStyle: { fill: '#d4d4d4', fontSize: 10 },
        labelBgStyle: { fill: '#0a0a0a', opacity: 0.9 },
        labelBgPadding: [4, 2] as [number, number],
      }
    })
  }, [edges, adjacency])

  const handleNodeClick: NodeMouseHandler<StoryNode> = useCallback(
    (_e, node) => {
      const found = stories.find((s) => s.id === node.id) ?? null
      setSelectedNode(found)
      setSelectedEdge(null)
    },
    [stories],
  )

  const handleEdgeClick = useCallback(
    (_e: React.MouseEvent, edge: RelationEdge) => {
      const found = relations.find((r) => r.id === edge.id) ?? null
      setSelectedEdge(found)
      setSelectedNode(null)
    },
    [relations],
  )

  const clearSelection = useCallback(() => {
    setSelectedNode(null)
    setSelectedEdge(null)
  }, [])

  if (loading) return <p className="text-sm text-neutral-500">读取中…</p>
  if (error) {
    return (
      <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-sm text-red-300">
        图谱读取失败：{error}
      </p>
    )
  }

  if (stories.length === 0) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold text-neutral-50">关系图谱</h1>
        <ModeBanner />
        <p className="border border-neutral-800 px-4 py-6 text-sm text-neutral-500">
          还没有怪谈。先去档案馆导入一两篇，再回来看它们之间的关系。
        </p>
      </section>
    )
  }

  const edgeStory = (id: string) => stories.find((s) => s.id === id) ?? null

  return (
    <section className="space-y-4">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-2xl font-semibold text-neutral-50">关系图谱</h1>
          <p className="text-xs text-neutral-500">
            {stories.length} 个节点 · {baseGraph.edges.length} 条关系 · 虚线为 AI 推测
          </p>
        </div>
        <p className="text-sm text-neutral-500">
          节点可拖动，滚轮缩放，空白处拖动画布。点节点看它，点连线看这条关系是怎么来的。
        </p>
        {/*
          诚实说明一个取舍：手机屏宽放不下 8 张 208px 的卡片。
          缩到能全看见时字只剩 6px，等于看不了；所以保住可读的字号，
          让画面一次显示一部分，其余靠拖动。这里明说，不假装"全部可见"。
        */}
        {shellSize.w > 0 && shellSize.w < 420 && (
          <p className="text-xs text-neutral-600">
            屏幕较窄，一次显示不完所有节点；保住字号不缩到看不清，其余拖动查看。
          </p>
        )}
        <ModeBanner />
      </header>

      <div className="grid gap-3 lg:grid-cols-[1fr_20rem]">
        <div ref={attachShell} className="kc-graph-shell h-[32rem] border border-neutral-800 bg-neutral-950 sm:h-[36rem]">
          <ReactFlow<StoryNode, RelationEdge>
            nodes={nodesView}
            edges={edgesView}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={clearSelection}
            onInit={setInstance}
            nodeTypes={NODE_TYPES}
            /*
              不用 fitView 属性：它只在挂载时跑一次，那时节点还没量好，
              而且缩小到极限后会把画面锚在左上角，手机上八个节点有七个在画外。
              改成由容器尺寸 + 节点就绪来驱动（见下面的 fitToScreen），
              每次都以包围盒中心为锚点，永远不会只露出一角。
            */
            minZoom={0.15}
            maxZoom={2.4}
            nodesConnectable={false}
            elementsSelectable
            proOptions={{ hideAttribution: false }}
            defaultEdgeOptions={{ type: 'default' }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#262626" />
            <Controls showInteractive={false} className="kc-graph-controls" />
            {/*
              曾经挂过 MiniMap，但它固定在右下角叠加，正好压在最后一张卡片上，
              挡住标题与字数。个位数节点的图谱不需要缩略图导航，
              去掉之后画面干净，节点也不再被遮。
            */}
          </ReactFlow>
        </div>

        <aside className="space-y-3">
          {!selectedNode && !selectedEdge && (
            <div className="border border-neutral-800 px-4 py-4 text-xs leading-relaxed text-neutral-500">
              <p className="text-neutral-300">看图建议</p>
              <ul className="mt-2 list-inside list-disc space-y-1">
                <li>节点越靠在一起，说明它们共享的元素越多</li>
                <li>虚线是 AI 推测出来的关系，还没有人确认过</li>
                <li>孤立在角落的节点，目前还没有任何关系和别人相连</li>
              </ul>
            </div>
          )}

          {selectedNode && (
            <div className="space-y-3 border border-neutral-700 px-4 py-4">
              <div className="space-y-1">
                <p className="text-[10px] tracking-wider text-neutral-500 uppercase">怪谈</p>
                <h2 className="text-base leading-snug text-neutral-100">{selectedNode.title}</h2>
              </div>
              <dl className="space-y-1 text-xs text-neutral-400">
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">来源</dt>
                  <dd>{STORY_SOURCE_LABEL[selectedNode.sourceType]}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">字数</dt>
                  <dd>{selectedNode.body.length}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">关系</dt>
                  <dd>{baseGraph.edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id).length} 条</dd>
                </div>
              </dl>
              {selectedNode.summary && (
                <p className="border-t border-neutral-900 pt-2 text-xs leading-relaxed text-neutral-400">
                  {selectedNode.summary}
                </p>
              )}
              {selectedNode.aiGenerated && (
                <p className="text-[11px] text-neutral-500">
                  AI 生成 · {selectedNode.aiModel ?? '模型未知'}
                </p>
              )}
              <Link
                to={`/archive/${selectedNode.id}`}
                className="inline-block border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500"
              >
                打开详情
              </Link>
            </div>
          )}

          {selectedEdge && (
            <div className="space-y-3 border border-neutral-700 px-4 py-4">
              <div className="space-y-1">
                <p className="text-[10px] tracking-wider text-neutral-500 uppercase">关系</p>
                <p className="text-sm text-neutral-100">
                  {edgeStory(selectedEdge.fromStoryId)?.title ?? '（已删除）'}
                  <span className="mx-2 text-neutral-600">→</span>
                  {edgeStory(selectedEdge.toStoryId)?.title ?? '（已删除）'}
                </p>
              </div>
              <dl className="space-y-1 text-xs text-neutral-400">
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">类型</dt>
                  <dd>{RELATION_TYPE_LABEL[selectedEdge.type]}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">状态</dt>
                  <dd>
                    {/* 状态本身已经是「AI 推测」，后面只补一句"还没人确认过"的说明，不重复说一遍 */}
                    {RELATION_STATUS_LABEL[selectedEdge.status]}
                    {selectedEdge.status === 'ai-suggested' && (
                      <span className="ml-1 text-neutral-600">还没人确认过</span>
                    )}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-14 shrink-0 text-neutral-600">建立</dt>
                  <dd>{selectedEdge.origin === 'ai' ? 'AI' : '手动'}</dd>
                </div>
              </dl>
              <p className="border-t border-neutral-900 pt-2 text-xs leading-relaxed text-neutral-400">
                {selectedEdge.description || '这条关系没有写解释。'}
              </p>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-neutral-600">
            图谱只读取数据，不改数据。
            {isDemoMode
              ? '演示模式下位置由本地数据现算，同一批怪谈每次进来看都一样。'
              : '位置由确定性布局算出，同一批怪谈每次进来看都一样。'}
          </p>
        </aside>
      </div>
    </section>
  )
}

export default function GraphPage() {
  return (
    <ReactFlowProvider>
      <GraphInner />
    </ReactFlowProvider>
  )
}
