import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ImportPanel from '../components/ImportPanel'
import ModeBanner from '../components/ModeBanner'
import SampleArchiveButton from '../components/SampleArchiveButton'
import TokenRequired from '../components/TokenRequired'
import RetroButton from '../components/retro/RetroButton'
import RetroInput from '../components/retro/RetroInput'
import RetroWindow from '../components/retro/RetroWindow'
import { formatDateTime } from '../lib/date'
import { useStoryCodes } from '../lib/useStoryCodes'
import { useAppStore } from '../store/useAppStore'
import {
  SOURCE_OPTIONS,
  SOURCE_TAB_LABEL,
  STORY_SOURCE_LABEL,
  type Story,
} from '../types/domain'

/**
 * 档案状态。只用档案自带字段推，不额外查库：
 * - AI 生成：产出方是模型，标出来免得和手写的混在一起
 * - 已索引：有摘要或标签，检索时能命中
 * - 仅原文：只有正文，摘要与标签都空
 */
function statusOf(story: Story): { label: string; accent: boolean } {
  if (story.aiGenerated) return { label: 'AI 生成', accent: true }
  if (story.summary || story.tags.length > 0) return { label: '已索引', accent: false }
  return { label: '仅原文', accent: false }
}

export default function ArchivePage() {
  const navigate = useNavigate()
  const stories = useAppStore((s) => s.stories)
  const loading = useAppStore((s) => s.loading)
  const error = useAppStore((s) => s.error)
  const errorNeedsToken = useAppStore((s) => s.errorNeedsToken)
  const filter = useAppStore((s) => s.filter)
  const setFilter = useAppStore((s) => s.setFilter)
  const loadStories = useAppStore((s) => s.loadStories)
  const removeStory = useAppStore((s) => s.removeStory)

  const [pendingId, setPendingId] = useState<string | null>(null)
  const [queryInput, setQueryInput] = useState(() => filter.query ?? '')
  const debounceRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    void loadStories()
    return () => {
      if (debounceRef.current !== undefined) window.clearTimeout(debounceRef.current)
    }
  }, [loadStories])

  function handleQueryChange(next: string) {
    setQueryInput(next)
    if (debounceRef.current !== undefined) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => {
      setFilter({ query: next })
    }, 180)
  }

  /*
   * 编号必须按全量算，不能用 store 里那一份：
   * store 的 stories 带着筛选条件，用筛选后的列表编号会和地图上的编号对不上。
   * 地图是按全量编号的（见 lib/storyCode.ts），这里保持同一口径。
   */
  const codes = useStoryCodes(stories)
  const filterActive = Boolean(filter.query) || (filter.sourceType ?? 'all') !== 'all'

  return (
    <div className="kc-index">
      <RetroWindow title="档案馆 / ARCHIVE">
        {/* 检索与筛选 */}
        <div className="kc-toolbar" style={{ marginBottom: 16 }}>
          <RetroInput
            value={queryInput}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="搜索标题、正文、标签"
            aria-label="搜索档案"
            style={{ flex: '1 1 200px' }}
          />
          {SOURCE_OPTIONS.map((opt) => {
            const active = (filter.sourceType ?? 'all') === opt
            return (
              <RetroButton
                key={opt}
                className={active ? 'kc-btn-active' : undefined}
                onClick={() => setFilter({ sourceType: opt })}
              >
                {SOURCE_TAB_LABEL[opt]}
              </RetroButton>
            )
          })}
          <ImportPanel onImported={(id) => navigate(`/archive/${id}`)} />
        </div>

        {/* 401 单独成块：给的是「去设置页」的落点，不是一句读不懂的报错 */}
        {error && errorNeedsToken && <TokenRequired where="档案馆" />}
        {error && !errorNeedsToken && <p className="kc-panel">读取失败：{error}</p>}

        {loading && stories.length === 0 && <p className="kc-empty">读取中…</p>}

        {/*
          空态与首页保持同一形态：一句说明 + 一个真实的导入入口。
          工具栏那颗按钮在页面上方，空态区域自己也需要落点，
          所以这里复用 ImportPanel 的同一套流程，不另建页面。
        */}
        {!loading && stories.length === 0 && !error && (
          <div className="kc-empty-block">
            <p className="kc-empty-block-h">导入第一则怪谈 / FIRST RECORD</p>
            <p className="kc-empty">档案还是空的。</p>
            <p className="kc-stat-note">
              放一篇 .txt 或 .md 进来，刷新页面后它仍然在。
            </p>
            <div className="kc-empty-block-act">
              <ImportPanel
                onImported={(id) => navigate(`/archive/${id}`)}
                label="导入第一则怪谈"
              />
              <SampleArchiveButton onLoaded={() => void loadStories()} />
            </div>
            <p className="kc-stat-note">
              手边没有素材也可以先看示例：七则 2ch 怪谈，带人物、地点与关系，载入后能直接看地图和图谱。
            </p>
          </div>
        )}

        {/*
          缺令牌时不渲染列表：store 里可能还留着上一次成功读取的数据，
          把它和「需要访问令牌」并排显示，会让人以为这些条目现在还能删能改，
          点下去照样 401。
        */}
        {stories.length > 0 && !errorNeedsToken && (
          <div className="kc-dir">
            <div className="kc-dir-head" aria-hidden="true">
              <span className="kc-dir-no">编号</span>
              <span className="kc-dir-title">标题</span>
              <span className="kc-dir-src">来源</span>
              <span className="kc-dir-size">字数</span>
              <span className="kc-dir-time">入库时间</span>
              <span className="kc-dir-status">状态</span>
              <span className="kc-dir-act">操作</span>
            </div>

            {stories.map((s) => {
              const st = statusOf(s)
              return (
                <div key={s.id} className="kc-dir-row">
                  <span className="kc-dir-no">{codes.get(s.id)}</span>
                  <span className="kc-dir-title">
                    <Link to={`/archive/${s.id}`} className="kc-dir-link">
                      {s.title}
                    </Link>
                  </span>
                  <span className="kc-dir-src">{STORY_SOURCE_LABEL[s.sourceType]}</span>
                  <span className="kc-dir-size">{s.body.length} 字</span>
                  <span className="kc-dir-time">{formatDateTime(s.createdAt)}</span>
                  <span className="kc-dir-status">
                    <span className={st.accent ? 'kc-tag kc-tag-accent' : 'kc-tag'}>{st.label}</span>
                  </span>
                  <span className="kc-dir-act">
                    <RetroButton
                      className="kc-btn-small kc-btn-danger"
                      onClick={() => {
                        if (confirm(`删除《${s.title}》？原文与相关元素、关系会一并删除。`)) {
                          setPendingId(s.id)
                          void removeStory(s.id).finally(() => setPendingId(null))
                        }
                      }}
                      disabled={pendingId === s.id}
                    >
                      {pendingId === s.id ? '删除中…' : '删除'}
                    </RetroButton>
                  </span>

                  {(s.summary || s.tags.length > 0) && (
                    <span className="kc-dir-note">
                      {s.summary}
                      {s.tags.map((t) => ` #${t}`)}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {stories.length > 0 && !errorNeedsToken && (
          <p className="kc-stat-note" style={{ marginTop: 8 }}>
            共 {stories.length} 则
            {filterActive ? '（当前筛选条件下）' : ''}。编号与探索地图上的节点编号一致。
          </p>
        )}
      </RetroWindow>

      <ModeBanner />
    </div>
  )
}
