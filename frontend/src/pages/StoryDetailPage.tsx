import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import AiPanel from '../components/AiPanel'
import ModeBanner from '../components/ModeBanner'
import TokenRequired from '../components/TokenRequired'
import RetroButton from '../components/retro/RetroButton'
import RetroInput from '../components/retro/RetroInput'
import RetroWindow from '../components/retro/RetroWindow'
import { isDemoMode } from '../data'
import { formatDateTime } from '../lib/date'
import { useStoryCodes } from '../lib/useStoryCodes'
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

/**
 * 可折叠分区。
 *
 * 三块（原文 / 元素 / 关系）共用这一个组件，行为一致：
 * 点标题行切换展开折叠，aria-expanded 同步给读屏软件。
 * data-fold / data-fold-body 留着给验收脚本定位。
 */
function FoldSection({
  id,
  title,
  hint,
  defaultOpen = false,
  children,
}: {
  id: string
  title: string
  hint?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section style={{ marginTop: 10 }}>
      <button
        type="button"
        className="kc-fold"
        data-fold={id}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="kc-fold-glyph">{open ? '▾' : '▸'}</span>
        <span>{title}</span>
        {hint && <span className="kc-fold-hint">{hint}</span>}
      </button>
      {open && (
        <div className="kc-fold-body" data-fold-body={id}>
          {children}
        </div>
      )}
    </section>
  )
}

export default function StoryDetailPage() {
  const { id = '' } = useParams()
  const current = useAppStore((s) => s.current)
  const elements = useAppStore((s) => s.elements)
  const relations = useAppStore((s) => s.relations)
  const relatedStories = useAppStore((s) => s.relatedStories)
  const loading = useAppStore((s) => s.detailLoading)
  const error = useAppStore((s) => s.detailError)
  const errorNeedsToken = useAppStore((s) => s.detailNeedsToken)
  const loadStory = useAppStore((s) => s.loadStory)
  const clearDetail = useAppStore((s) => s.clearDetail)
  const addElement = useAppStore((s) => s.addElement)
  const updateElement = useAppStore((s) => s.updateElement)
  const removeElement = useAppStore((s) => s.removeElement)
  const addRelation = useAppStore((s) => s.addRelation)
  const updateRelation = useAppStore((s) => s.updateRelation)
  const removeRelation = useAppStore((s) => s.removeRelation)
  const stories = useAppStore((s) => s.stories)
  const loadStories = useAppStore((s) => s.loadStories)

  const [elKind, setElKind] = useState<ElementKind>('person')
  const [elName, setElName] = useState('')
  const [elDesc, setElDesc] = useState('')
  const [editingElId, setEditingElId] = useState<string | null>(null)
  const [editElKind, setEditElKind] = useState<ElementKind>('person')
  const [editElName, setEditElName] = useState('')
  const [editElDesc, setEditElDesc] = useState('')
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

  /* 档案编号：与档案馆列表、探索地图同一套口径 */
  const codes = useStoryCodes(stories)

  const storyById = new Map(stories.map((s) => [s.id, s]))

  if (loading) return <p className="kc-empty">读取中…</p>
  if (error) {
    return (
      <div className="kc-index">
        <RetroWindow title="档案详情 / RECORD">
          {errorNeedsToken ? (
            <TokenRequired where="这则档案" />
          ) : (
            <p className="kc-panel">读取失败：{error}</p>
          )}
          <Link to="/archive" className="kc-link">
            返回档案馆 →
          </Link>
        </RetroWindow>
      </div>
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

  async function submitElementEdit(elId: string) {
    setFormError(null)
    if (!editElName.trim()) {
      setFormError('元素名称不能为空。')
      return
    }
    try {
      await updateElement(elId, {
        kind: editElKind,
        name: editElName,
        description: editElDesc,
      })
      setEditingElId(null)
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
    <div className="kc-index">
      <RetroWindow
        title={`${codes.get(current.id) ?? current.id} · ${current.title}`}
        className="kc-fullscreen"
      >
        <nav className="kc-stat-note">
          <Link to="/archive" className="kc-link">
            ← 返回档案馆
          </Link>
        </nav>

        {/* 档案头信息 */}
        <div className="kc-dir" style={{ marginTop: 6 }}>
          <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0 4px' }}>
            <span className="kc-dir-no">{codes.get(current.id)}</span>
            <span className="kc-dir-title">
              {current.title}
              {current.aiGenerated && (
                <span className="kc-tag kc-tag-accent" style={{ marginLeft: 6 }}>
                  AI 生成{current.aiModel ? ` · ${current.aiModel}` : ''}
                </span>
              )}
            </span>
            <span className="kc-dir-src">{STORY_SOURCE_LABEL[current.sourceType]}</span>
            <span className="kc-dir-size">{current.body.length} 字</span>
            <span className="kc-dir-time">{formatDateTime(current.createdAt)}</span>
            <span className="kc-dir-status">{current.sourceName ?? '—'}</span>
          </div>
        </div>

        {current.summary && (
          <p className="kc-map-note" style={{ marginTop: 6 }}>
            {current.summary}
          </p>
        )}

        {current.tags.length > 0 && (
          <div className="kc-toolbar" style={{ marginTop: 6 }}>
            {current.tags.map((t) => (
              <span key={t} className="kc-tag">
                #{t}
              </span>
            ))}
          </div>
        )}

        {!isDemoMode && <AiPanel story={current} />}

        {/* 原文：默认展开 */}
        <FoldSection
          id="body"
          title="原文 / BODY"
          hint="原文保存，未被改写"
          defaultOpen
        >
          <article className="kc-doc">{current.body}</article>
        </FoldSection>

        {/* 元素 */}
        <FoldSection
          id="elements"
          title="AI 元素 / ELEMENTS"
          hint={isDemoMode ? '手动录入 · 演示模式无 AI 解析' : '可手动录入或由 AI 解析写入'}
        >
          {elements.length === 0 ? (
            <p className="kc-empty">
              还没有元素。下面可以手动登记人物、地点、物品或规则。
            </p>
          ) : (
            <ul className="kc-dir">
              {elements.map((el) => (
                <li key={el.id} className="kc-dir-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
                  {editingElId === el.id ? (
                    <div className="kc-toolbar" style={{ width: '100%', alignItems: 'flex-end' }}>
                      <select
                        value={editElKind}
                        onChange={(e) => setEditElKind(e.target.value as ElementKind)}
                        className="kc-field"
                        style={{ flex: '0 0 7rem' }}
                        aria-label="编辑元素类型"
                      >
                        {ELEMENT_KINDS.map((k) => (
                          <option key={k} value={k}>
                            {ELEMENT_KIND_LABEL[k]}
                          </option>
                        ))}
                      </select>
                      <RetroInput
                        value={editElName}
                        onChange={(e) => setEditElName(e.target.value)}
                        aria-label="编辑元素名称"
                        style={{ flex: '1 1 8rem' }}
                      />
                      <RetroInput
                        value={editElDesc}
                        onChange={(e) => setEditElDesc(e.target.value)}
                        placeholder="说明（可选）"
                        aria-label="编辑元素说明"
                        style={{ flex: '1 1 8rem' }}
                      />
                      <RetroButton
                        className="kc-btn-small"
                        onClick={() => void submitElementEdit(el.id)}
                      >
                        保存
                      </RetroButton>
                      <RetroButton
                        className="kc-btn-small"
                        onClick={() => setEditingElId(null)}
                      >
                        取消
                      </RetroButton>
                    </div>
                  ) : (
                    <>
                      <span className="kc-tag">{ELEMENT_KIND_LABEL[el.kind]}</span>
                      <span className="kc-dir-title">{el.name}</span>
                      <span className="kc-dir-status">
                        {el.origin === 'ai'
                          ? 'AI'
                          : el.origin === 'ai-edited'
                            ? 'AI(已改)'
                            : '手动'}
                      </span>
                      <span className="kc-dir-note">
                        {el.description}
                        <RetroButton
                          className="kc-btn-small"
                          onClick={() => {
                            setEditingElId(el.id)
                            setEditElKind(el.kind)
                            setEditElName(el.name)
                            setEditElDesc(el.description)
                          }}
                        >
                          编辑
                        </RetroButton>
                        <RetroButton
                          className="kc-btn-small kc-btn-danger"
                          onClick={() => void removeElement(el.id)}
                        >
                          移除
                        </RetroButton>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="kc-toolbar" style={{ marginTop: 8, alignItems: 'flex-end' }}>
            <select
              value={elKind}
              onChange={(e) => setElKind(e.target.value as ElementKind)}
              className="kc-field"
              style={{ flex: '0 0 7rem' }}
              aria-label="元素类型"
            >
              {ELEMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ELEMENT_KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <RetroInput
              value={elName}
              onChange={(e) => setElName(e.target.value)}
              placeholder="元素名称"
              aria-label="元素名称"
              style={{ flex: '1 1 8rem' }}
            />
            <RetroInput
              value={elDesc}
              onChange={(e) => setElDesc(e.target.value)}
              placeholder="说明（可选）"
              aria-label="元素说明"
              style={{ flex: '1 1 8rem' }}
            />
            <RetroButton className="kc-btn-primary" onClick={() => void submitElement()}>
              添加
            </RetroButton>
          </div>
        </FoldSection>

        {/* 关系 */}
        <FoldSection id="relations" title="关系 / RELATIONS" hint="已确认与 AI 推测分开标注">
          {relations.length === 0 ? (
            <p className="kc-empty">还没有建立关系。</p>
          ) : (
            <ul className="kc-dir">
              {relations.map((r) => {
                const isOut = r.fromStoryId === current.id
                const otherId = isOut ? r.toStoryId : r.fromStoryId
                const other = storyById.get(otherId)
                return (
                  <li key={r.id} className="kc-dir-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
                    <span className="kc-tag">{RELATION_TYPE_LABEL[r.type]}</span>
                    <span className="kc-dir-title">
                      <span className="kc-dir-no" style={{ flex: 'none' }}>
                        {isOut ? '→' : '←'}
                      </span>{' '}
                      <Link to={`/archive/${otherId}`} className="kc-dir-link">
                        {other?.title ?? otherId}
                      </Link>
                    </span>
                    <span className="kc-dir-status">{RELATION_STATUS_LABEL[r.status]}</span>
                    <span className="kc-dir-note">
                      {r.description}
                      {r.status === 'ai-suggested' && (
                        <RetroButton
                          className="kc-btn-small kc-btn-active"
                          onClick={() => void updateRelation(r.id, { status: 'confirmed' })}
                        >
                          确认
                        </RetroButton>
                      )}
                      <RetroButton
                        className="kc-btn-small kc-btn-danger"
                        onClick={() => void removeRelation(r.id)}
                      >
                        移除
                      </RetroButton>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {candidates.length === 0 ? (
            <p className="kc-empty">档案馆里还没有其它怪谈可以关联。</p>
          ) : (
            <div className="kc-toolbar" style={{ marginTop: 8, alignItems: 'flex-end' }}>
              <select
                value={relType}
                onChange={(e) => setRelType(e.target.value as RelationType)}
                className="kc-field"
                style={{ flex: '0 0 8rem' }}
                aria-label="关系类型"
              >
                {RELATION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {RELATION_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
              <select
                value={relTarget}
                onChange={(e) => setRelTarget(e.target.value)}
                className="kc-field"
                style={{ flex: '1 1 10rem' }}
                aria-label="关联怪谈"
              >
                <option value="">选择关联怪谈…</option>
                {candidates.map((s) => (
                  <option key={s.id} value={s.id}>
                    {codes.get(s.id) ?? s.title}
                  </option>
                ))}
              </select>
              <RetroInput
                value={relDesc}
                onChange={(e) => setRelDesc(e.target.value)}
                placeholder="关系说明（可选）"
                aria-label="关系说明"
                style={{ flex: '1 1 8rem' }}
              />
              <RetroButton className="kc-btn-primary" onClick={() => void submitRelation()}>
                建立关系
              </RetroButton>
            </div>
          )}

          {formError && (
            <p className="kc-stat-note" style={{ color: 'var(--accent-red)' }}>
              {formError}
            </p>
          )}
        </FoldSection>

        <p className="kc-stat-note" style={{ marginTop: 10 }}>
          关联到 {relatedStories.length} 则其它怪谈。原文 id：<code>{current.id}</code>
        </p>

        <ModeBanner compact />
      </RetroWindow>
    </div>
  )
}
