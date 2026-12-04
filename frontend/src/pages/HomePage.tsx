import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import ModeBanner from '../components/ModeBanner'
import { useAppStore } from '../store/useAppStore'
import { isDemoMode } from '../data'

export default function HomePage() {
  const stories = useAppStore((s) => s.stories)
  const loadStories = useAppStore((s) => s.loadStories)

  useEffect(() => {
    void loadStories()
  }, [loadStories])

  const count = stories.length

  return (
    <section className="space-y-10">
      <div className="space-y-5">
        <h1 className="text-3xl font-semibold text-neutral-50">怪谈创世神</h1>
        <p className="max-w-2xl leading-relaxed text-neutral-400">
          导入、解析、组合怪谈，用 AI 生成新的怪谈，并在黑白探索地图上观察它们之间的关系。
        </p>
        <ModeBanner />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          to="/archive"
          className="group border border-neutral-800 px-5 py-4 transition hover:border-neutral-600"
        >
          <p className="text-xs tracking-wider text-neutral-500 uppercase">档案馆</p>
          <p className="mt-2 text-2xl text-neutral-100">{count}</p>
          <p className="mt-1 text-[11px] text-neutral-600">则怪谈已入库</p>
        </Link>
        <Link
          to="/map"
          className="group border border-neutral-800 px-5 py-4 transition hover:border-neutral-600"
        >
          <p className="text-xs tracking-wider text-neutral-500 uppercase">探索地图</p>
          <p className="mt-2 text-2xl text-neutral-100">{count}</p>
          <p className="mt-1 text-[11px] text-neutral-600">个坐标已铺在黑白地图上</p>
        </Link>
        <Link
          to="/graph"
          className="group border border-neutral-800 px-5 py-4 transition hover:border-neutral-600"
        >
          <p className="text-xs tracking-wider text-neutral-500 uppercase">关系图谱</p>
          <p className="mt-2 text-2xl text-neutral-100">{count}</p>
          <p className="mt-1 text-[11px] text-neutral-600">个节点可连成故事网</p>
        </Link>
      </div>

      <div className="space-y-3 border-t border-neutral-900 pt-6 text-sm leading-relaxed text-neutral-500">
        <p className="text-neutral-300">当前进度</p>
        <ul className="list-inside list-disc space-y-1 text-xs">
          <li>统一数据访问接口 + 两个实现（IndexedDB 演示 / REST 后端），按 VITE_DATA_MODE 切换</li>
          <li>档案馆：列表、搜索、按来源筛选、导入 TXT 与 Markdown</li>
          <li>详情页：原文、元素、来源、关系</li>
          <li>探索地图：确定性布局 + Marching Squares 有机边界，坐标存进数据层，刷新不变</li>
          <li>关系图谱：力导向布局，可拖动缩放，点节点看详情、点连线看关系</li>
          <li className={isDemoMode ? 'text-amber-400/80' : ''}>
            {isDemoMode
              ? '演示模式：没有 AI 解析与生成，元素和关系需手动填写'
              : '后端模式：AI 解析与生成接在 /api/stories/{id}/analyze 与 /api/generate'}
          </li>
        </ul>
      </div>
    </section>
  )
}
