import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ImportPanel from '../components/ImportPanel'
import ModeBanner from '../components/ModeBanner'
import { useAppStore } from '../store/useAppStore'
import { SOURCE_OPTIONS, SOURCE_TAB_LABEL, STORY_SOURCE_LABEL } from '../types/domain'

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function ArchivePage() {
  const navigate = useNavigate()
  const stories = useAppStore((s) => s.stories)
  const loading = useAppStore((s) => s.loading)
  const error = useAppStore((s) => s.error)
  const filter = useAppStore((s) => s.filter)
  const setFilter = useAppStore((s) => s.setFilter)
  const loadStories = useAppStore((s) => s.loadStories)
  const removeStory = useAppStore((s) => s.removeStory)

  useEffect(() => {
    void loadStories()
  }, [loadStories])

  return (
    <section className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold text-neutral-50">怪谈档案馆</h1>
        <p className="text-sm text-neutral-500">
          这里存放你导入的原始怪谈。原文逐字保留，摘要与标签只是索引，不替代正文。
        </p>
        <ModeBanner />
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <input
          value={filter.query ?? ''}
          onChange={(e) => setFilter({ query: e.target.value })}
          placeholder="搜索标题、正文、标签"
          className="min-w-56 flex-1 border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-600"
        />
        <div className="flex flex-wrap gap-1">
          {SOURCE_OPTIONS.map((opt) => {
            const active = (filter.sourceType ?? 'all') === opt
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setFilter({ sourceType: opt })}
                className={
                  active
                    ? 'border border-neutral-500 bg-neutral-800 px-3 py-1.5 text-xs text-neutral-100'
                    : 'border border-neutral-800 px-3 py-1.5 text-xs text-neutral-400 hover:border-neutral-600'
                }
              >
                {SOURCE_TAB_LABEL[opt]}
              </button>
            )
          })}
        </div>
        <ImportPanel onImported={(id) => navigate(`/archive/${id}`)} />
      </div>

      {error && (
        <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-xs text-red-300">
          {error}
        </p>
      )}

      {loading && stories.length === 0 && (
        <p className="text-sm text-neutral-500">读取中…</p>
      )}

      {!loading && stories.length === 0 && !error && (
        <div className="border border-neutral-800 px-6 py-12 text-center">
          <p className="text-sm text-neutral-400">档案还是空的。</p>
          <p className="mt-2 text-xs text-neutral-600">
            点「导入怪谈」放一篇 .txt 或 .md 进来，刷新页面后它仍然在。
          </p>
        </div>
      )}

      <ul className="divide-y divide-neutral-800 border-y border-neutral-800">
        {stories.map((s) => (
          <li key={s.id} className="group">
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2 px-1 py-4">
              <Link
                to={`/archive/${s.id}`}
                className="min-w-0 flex-1 text-base text-neutral-100 underline-offset-4 hover:underline"
              >
                {s.title}
                {s.aiGenerated && (
                  <span className="ml-2 border border-violet-800/70 px-1.5 py-0.5 align-middle text-[10px] tracking-wider text-violet-300">
                    AI 生成
                  </span>
                )}
              </Link>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                <span className="border border-neutral-800 px-1.5 py-0.5">
                  {STORY_SOURCE_LABEL[s.sourceType]}
                </span>
                <span>{s.body.length} 字</span>
                <span>{formatDate(s.createdAt)}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`删除《${s.title}》？原文与相关元素、关系会一并删除。`)) {
                      void removeStory(s.id)
                    }
                  }}
                  className="text-neutral-600 opacity-0 transition group-hover:opacity-100 hover:text-red-400"
                >
                  删除
                </button>
              </div>
              {s.summary && (
                <p className="w-full text-xs leading-relaxed text-neutral-500">{s.summary}</p>
              )}
              {s.tags.length > 0 && (
                <div className="flex w-full flex-wrap gap-1">
                  {s.tags.map((t) => (
                    <span key={t} className="text-[11px] text-neutral-600">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {stories.length > 0 && (
        <p className="text-xs text-neutral-600">
          共 {stories.length} 则（当前筛选条件下）。
        </p>
      )}
    </section>
  )
}
