import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AiPanel from '../components/AiPanel'
import ModeBanner from '../components/ModeBanner'
import { useAppStore } from '../store/useAppStore'
import {
  ELEMENT_KINDS,
  ELEMENT_KIND_LABEL,
  RELATION_STATUS_LABEL,
  RELATION_TYPES,
  RELATION_TYPE_LABEL,
  STORY_SOURCE_LABEL,
  type ElementKind,
  type RelationType,
} from '../types/domain'
import { isDemoMode } from '../data'

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function StoryDetailPage() {
  const { id = '' } = useParams()
  const current = useAppStore((s) => s.current)
  const elements = useAppStore((s) => s.elements)
  const relations = useAppStore((s) => s.relations)
  const relatedStories = useAppStore((s) => s.relatedStories)
  const loading = useAppStore((s) => s.detailLoading)
  const error = useAppStore((s) => s.detailError)
  const loadStory = useAppStore((s) => s.loadStory)
  const clearDetail = useAppStore((s) => s.clearDetail)
  const addElement = useAppStore((s) => s.addElement)
  const removeElement = useAppStore((s) => s.removeElement)
  const addRelation = useAppStore((s) => s.addRelation)
  const removeRelation = useAppStore((s) => s.removeRelation)
  const stories = useAppStore((s) => s.stories)
  const loadStories = useAppStore((s) => s.loadStories)

  const [elKind, setElKind] = useState<ElementKind>('person')
  const [elName, setElName] = useState('')
  const [elDesc, setElDesc] = useState('')
  const [relTarget, setRelTarget] = useState('')
  const [relType, setRelType] = useState<RelationType>('derived')
  const [relDesc, setRelDesc] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    void loadStory(id)
    return () => clearDetail()
  }, [id, loadStory, clearDetail])

  useEffect(() => {
    if (stories.length === 0) void loadStories()
  }, [stories.length, loadStories])

  const storyById = new Map(stories.map((s) => [s.id, s]))

  if (loading) return <p className="text-sm text-neutral-500">读取中…</p>
  if (error) {
    return (
      <section className="space-y-4">
        <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-sm text-red-300">{error}</p>
        <Link to="/archive" className="text-sm text-neutral-400 underline underline-offset-4">
          返回档案馆
        </Link>
      </section>
    )
  }
  if (!current) return null

  const candidates = stories.filter((s) => s.id !== current.id)

  async function submitElement() {
    setFormError(null)
    if (!elName.trim()) {
      setFormError('元素名称不能为空。')
      return
    }
    try {
      await addElement({ kind: elKind, name: elName, description: elDesc })
      setElName('')
      setElDesc('')
    } catch (err) {
      setFormError((err as Error).message)
    }
  }

  async function submitRelation() {
    setFormError(null)
    if (!relTarget) {
      setFormError('请选择要关联的怪谈。')
      return
    }
    try {
      await addRelation({ toStoryId: relTarget, type: relType, description: relDesc })
      setRelTarget('')
      setRelDesc('')
    } catch (err) {
      setFormError((err as Error).message)
    }
  }

  return (
    <section className="space-y-10">
      <nav className="text-xs text-neutral-500">
        <Link to="/archive" className="hover:text-neutral-300">
          档案馆
        </Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-400">{current.title}</span>
      </nav>

      <header className="space-y-4">
        <h1 className="text-2xl leading-snug font-semibold text-neutral-50">
          {current.title}
          {current.aiGenerated && (
            <span className="ml-3 border border-violet-800/70 px-2 py-0.5 align-middle text-[10px] tracking-wider text-violet-300">
              AI 生成{current.aiModel ? ` · ${current.aiModel}` : ''}
            </span>
          )}
        </h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-neutral-500">
          <div className="flex gap-1.5">
            <dt>来源</dt>
            <dd className="text-neutral-300">{STORY_SOURCE_LABEL[current.sourceType]}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>原始文件</dt>
            <dd className="text-neutral-300">{current.sourceName ?? '—'}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>导入时间</dt>
            <dd className="text-neutral-300">{formatDate(current.createdAt)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>字数</dt>
            <dd className="text-neutral-300">{current.body.length}</dd>
          </div>
        </dl>
        {current.summary && (
          <p className="max-w-3xl border-l border-neutral-800 pl-4 text-sm leading-relaxed text-neutral-400">
            {current.summary}
          </p>
        )}
        {current.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {current.tags.map((t) => (
              <span key={t} className="border border-neutral-800 px-2 py-0.5 text-[11px] text-neutral-400">
                {t}
              </span>
            ))}
          </div>
        )}
      </header>

      {!isDemoMode && <AiPanel story={current} />}

      {/* 正文：原文，逐字呈现 */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between border-b border-neutral-800 pb-2">
          <h2 className="text-sm tracking-wide text-neutral-300">正文</h2>
          <span className="text-[11px] text-neutral-600">原文保存，未被改写</span>
        </div>
        <article className="max-w-3xl text-[15px] leading-8 whitespace-pre-wrap text-neutral-300">
          {current.body}
        </article>
      </section>

      {/* 元素 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 pb-2">
          <h2 className="text-sm tracking-wide text-neutral-300">元素</h2>
          <span className="text-[11px] text-neutral-600">
            {isDemoMode ? '手动录入 · 演示模式无 AI 解析' : '可手动录入或由 AI 解析写入'}
          </span>
        </div>

        {elements.length === 0 ? (
          <p className="text-xs text-neutral-600">
            还没有元素。下面可以手动登记人物、地点、物品或规则。
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {elements.map((el) => (
              <li key={el.id} className="border border-neutral-800 px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-400">
                        {ELEMENT_KIND_LABEL[el.kind]}
                      </span>
                      <span className="text-sm text-neutral-100">{el.name}</span>
                    </div>
                    {el.description && (
                      <p className="mt-1 text-xs leading-relaxed text-neutral-500">{el.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={
                        el.origin === 'ai'
                          ? 'text-[10px] text-violet-400'
                          : 'text-[10px] text-neutral-600'
                      }
                    >
                      {el.origin === 'ai' ? 'AI' : '手动'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void removeElement(el.id)}
                      className="text-[10px] text-neutral-600 hover:text-red-400"
                    >
                      移除
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2 border border-neutral-800 p-3 sm:grid-cols-[8rem_1fr_auto]">
          <select
            value={elKind}
            onChange={(e) => setElKind(e.target.value as ElementKind)}
            className="border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 outline-none"
          >
            {ELEMENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {ELEMENT_KIND_LABEL[k]}
              </option>
            ))}
          </select>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={elName}
              onChange={(e) => setElName(e.target.value)}
              placeholder="元素名称"
              className="min-w-32 flex-1 border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-neutral-600"
            />
            <input
              value={elDesc}
              onChange={(e) => setElDesc(e.target.value)}
              placeholder="说明（可选）"
              className="min-w-32 flex-1 border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-neutral-600"
            />
          </div>
          <button
            type="button"
            onClick={() => void submitElement()}
            className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500"
          >
            添加
          </button>
        </div>
      </section>

      {/* 关系 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 pb-2">
          <h2 className="text-sm tracking-wide text-neutral-300">关系</h2>
          <span className="text-[11px] text-neutral-600">已确认与 AI 推测分开标注</span>
        </div>

        {relations.length === 0 ? (
          <p className="text-xs text-neutral-600">还没有建立关系。</p>
        ) : (
          <ul className="space-y-2">
            {relations.map((r) => {
              const isOut = r.fromStoryId === current.id
              const otherId = isOut ? r.toStoryId : r.fromStoryId
              const other = storyById.get(otherId)
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 border border-neutral-800 px-3 py-2">
                  <span className="border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-400">
                    {RELATION_TYPE_LABEL[r.type]}
                  </span>
                  <span className="text-xs text-neutral-600">{isOut ? '→' : '←'}</span>
                  <Link
                    to={`/archive/${otherId}`}
                    className="text-sm text-neutral-200 underline-offset-4 hover:underline"
                  >
                    {other?.title ?? otherId}
                  </Link>
                  <span
                    className={
                      r.status === 'ai-suggested'
                        ? 'border border-violet-800/70 px-1.5 py-0.5 text-[10px] text-violet-300'
                        : 'border border-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-500'
                    }
                  >
                    {RELATION_STATUS_LABEL[r.status]}
                  </span>
                  {r.description && (
                    <span className="text-[11px] text-neutral-500">{r.description}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void removeRelation(r.id)}
                    className="ml-auto text-[10px] text-neutral-600 hover:text-red-400"
                  >
                    移除
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {candidates.length === 0 ? (
          <p className="text-xs text-neutral-600">档案馆里还没有其它怪谈可以关联。</p>
        ) : (
          <div className="grid gap-2 border border-neutral-800 p-3 sm:grid-cols-[10rem_1fr_auto]">
            <select
              value={relType}
              onChange={(e) => setRelType(e.target.value as RelationType)}
              className="border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 outline-none"
            >
              {RELATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {RELATION_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={relTarget}
                onChange={(e) => setRelTarget(e.target.value)}
                className="min-w-32 flex-1 border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 outline-none"
              >
                <option value="">选择关联怪谈…</option>
                {candidates.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <input
                value={relDesc}
                onChange={(e) => setRelDesc(e.target.value)}
                placeholder="关系说明（可选）"
                className="min-w-32 flex-1 border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </div>
            <button
              type="button"
              onClick={() => void submitRelation()}
              className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500"
            >
              建立关系
            </button>
          </div>
        )}

        {formError && <p className="text-xs text-red-400">{formError}</p>}
      </section>

      <ModeBanner compact />

      <p className="text-[11px] text-neutral-700">
        关联到 {relatedStories.length} 则其它怪谈。原文 id：<code>{current.id}</code>
      </p>
    </section>
  )
}
