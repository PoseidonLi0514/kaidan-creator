/**
 * AI 创作页：四种生成方式的入口 + 流式输出 + 停止 + 保存为怪谈。
 *
 * 硬规则：
 * - 生成内容一律标「AI 创作」，保存后 aiGenerated=true，档案馆有徽标。
 * - 演示模式没有 AI，页面直接说明，不给假文本。
 * - 未配置密钥时按钮禁用，并指向设置页。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  generateStory,
  getAiSettings,
  saveGeneration,
  type AiSettings,
  type GenerateMode,
  type GenerationHandle,
} from '../data/aiClient'
import { isDemoMode, repository } from '../data'
import { useAppStore } from '../store/useAppStore'
import { ELEMENT_KIND_LABEL } from '../types/domain'

const MODE_LABEL: Record<GenerateMode, string> = {
  single: '单篇衍生',
  fusion: '多篇融合',
  random: '随机新故事',
  element: '指定元素',
}

const MODE_HINT: Record<GenerateMode, string> = {
  single: '从一篇怪谈延伸出同世界的新故事。',
  fusion: '把两到六篇的元素混在一起，长成一篇新的。',
  random: '不给素材，让模型从最近的气氛里自己找一个题。',
  element: '只给你挑的元素，其他全部新写。',
}

export default function CreatePage() {
  const navigate = useNavigate()
  const stories = useAppStore((s) => s.stories)
  const loadStories = useAppStore((s) => s.loadStories)
  const backendStatus = useAppStore((s) => s.backendStatus)

  /* 元素来自所有已载入怪谈的合集，按需拉取 */
  const [elementsByStory, setElementsByStory] = useState<
    Record<string, { id: string; kind: string; name: string; storyId: string }[]>
  >({})

  const [mode, setMode] = useState<GenerateMode>('single')
  const [picked, setPicked] = useState<string[]>([])
  const [pickedElements, setPickedElements] = useState<string[]>([])
  const [instruction, setInstruction] = useState('')

  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const [meta, setMeta] = useState<{ model: string; promptVersion: string; temperature: number } | null>(null)
  const [stats, setStats] = useState<{ chars: number; durationMs: number } | null>(null)
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [saveTitle, setSaveTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedTo, setSavedTo] = useState<string | null>(null)

  const handleRef = useRef<GenerationHandle | null>(null)
  const outputRef = useRef<HTMLDivElement | null>(null)

  const configured = settings?.configured ?? false
  const backendReady = !isDemoMode && backendStatus !== 'disconnected'

  useEffect(() => {
    if (stories.length === 0) void loadStories()
  }, [stories.length, loadStories])

  useEffect(() => {
    if (isDemoMode) return
    getAiSettings()
      .then(setSettings)
      .catch(() => setSettings(null))
  }, [])

  /* 载入每篇怪谈的元素（懒加载，一次性） */
  useEffect(() => {
    if (isDemoMode || stories.length === 0) return
    let alive = true
    void (async () => {
      const entries = await Promise.all(
        stories.map(async (s) => {
          try {
            const els = await repository.listElements(s.id)
            return [s.id, els.map((e) => ({ id: e.id, kind: e.kind, name: e.name, storyId: s.id }))] as const
          } catch {
            return [s.id, []] as const
          }
        }),
      )
      if (alive) setElementsByStory(Object.fromEntries(entries))
    })()
    return () => {
      alive = false
    }
  }, [stories])

  const allElements = useMemo(
    () => Object.values(elementsByStory).flat(),
    [elementsByStory],
  )

  /**
   * 素材可能在别处被删掉（批量删、后端换了数据库）。
   * 保留失效 id 会让生成请求报「怪谈不存在」，所以在渲染时把失效 id 滤掉——
   * 派生而不 setState，避免 effect 里改状态引发级联渲染。
   */
  const liveStoryIds = useMemo(() => new Set(stories.map((s) => s.id)), [stories])
  const liveElementIds = useMemo(() => new Set(allElements.map((e) => e.id)), [allElements])
  const selectedStoryIds = useMemo(
    () => picked.filter((id) => liveStoryIds.has(id)),
    [picked, liveStoryIds],
  )
  const selectedElementIds = useMemo(
    () => pickedElements.filter((id) => liveElementIds.has(id)),
    [pickedElements, liveElementIds],
  )

  const canRun =
    backendReady &&
    configured &&
    !running &&
    (mode === 'random' ||
      (mode === 'single' && selectedStoryIds.length === 1) ||
      (mode === 'fusion' && selectedStoryIds.length >= 2) ||
      (mode === 'element' && selectedElementIds.length >= 1))

  function togglePick(id: string) {
    setPicked((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (mode === 'single') return [id]
      if (prev.length >= 6) return prev
      return [...prev, id]
    })
  }

  function toggleElement(id: string) {
    setPickedElements((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 12) return prev
      return [...prev, id]
    })
  }

  async function start() {
    setRunning(true)
    setError(null)
    setOutput('')
    setRunId(null)
    setStats(null)
    setSavedTo(null)
    setSaveTitle('')

    const handle = generateStory({
      mode,
      storyIds: mode === 'random' ? [] : selectedStoryIds,
      elementIds: mode === 'element' ? selectedElementIds : [],
      instruction,
    })
    handleRef.current = handle

    handle.meta
      .then((m) => {
        setRunId(m.runId)
        setMeta({ model: m.model, promptVersion: m.promptVersion, temperature: m.temperature })
      })
      .catch(() => {})

    handle.onDelta((text) => {
      setOutput((prev) => prev + text)
      // 输出区跟随滚动，但要给用户往上翻的余地
      requestAnimationFrame(() => {
        const el = outputRef.current
        if (el) el.scrollTop = el.scrollHeight
      })
    })
    handle.onDone((info) => setStats(info))
    handle.onError((err) => setError(err.message))

    await handle.finished
    setRunning(false)
    handleRef.current = null
  }

  function stop() {
    handleRef.current?.stop()
    setRunning(false)
  }

  async function save() {
    if (!runId) {
      setError('还没拿到这次生成的编号，等一下再保存。')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await saveGeneration(runId, {
        title: saveTitle.trim() || output.slice(0, 20).replace(/\s+/g, ' '),
      })
      setSavedTo(result.storyId)
      await loadStories()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  let statusLine: string
  if (isDemoMode) {
    statusLine = '演示模式没有 AI 生成能力。'
  } else if (!settings) {
    statusLine = '正在读取 AI 配置…'
  } else if (!configured) {
    statusLine = `未配置密钥（${settings.keySource}）。`
  } else {
    statusLine = `模型 ${settings.model} · 提示词 ${settings.promptVersion}`
  }

  return (
    <section className="space-y-8">
      <nav className="text-xs text-neutral-500">
        <Link to="/" className="hover:text-neutral-300">
          首页
        </Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-400">AI 创作</span>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-50">AI 创作</h1>
        <p className="text-xs text-neutral-500">
          {statusLine}
          {!isDemoMode && !configured && settings && (
            <>
              {' '}
              <Link to="/settings" className="text-neutral-300 underline underline-offset-4">
                去设置
              </Link>
            </>
          )}
        </p>
      </header>

      {/* 方式选择 */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(MODE_LABEL) as GenerateMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m)
              setPicked([])
              setPickedElements([])
            }}
            className={
              mode === m
                ? 'border border-neutral-500 bg-neutral-900 px-3 py-2 text-left'
                : 'border border-neutral-800 px-3 py-2 text-left hover:border-neutral-700'
            }
          >
            <div className="text-sm text-neutral-100">{MODE_LABEL[m]}</div>
            <div className="mt-1 text-[11px] leading-relaxed text-neutral-500">{MODE_HINT[m]}</div>
          </button>
        ))}
      </div>

      {/* 素材选择 */}
      {(mode === 'single' || mode === 'fusion') && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 pb-2">
            <h2 className="text-sm text-neutral-300">
              选怪谈 <span className="text-neutral-600">（{mode === 'single' ? '选 1 篇' : '选 2-6 篇'}）</span>
            </h2>
            <span className="text-[11px] text-neutral-600">已选 {selectedStoryIds.length}</span>
          </div>
          {stories.length === 0 ? (
            <p className="text-xs text-neutral-600">
              档案馆里还没有怪谈。
              <Link to="/archive" className="ml-1 text-neutral-400 underline underline-offset-4">
                先去导入一篇
              </Link>
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {stories.map((s) => {
                const on = selectedStoryIds.includes(s.id)
                return (
                  <li key={s.id} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => togglePick(s.id)}
                      className={
                        on
                          ? 'w-full border border-neutral-500 bg-neutral-900 px-3 py-2 text-left'
                          : 'w-full border border-neutral-800 px-3 py-2 text-left hover:border-neutral-700'
                      }
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate text-sm text-neutral-100">{s.title}</span>
                        {s.aiGenerated && (
                          <span className="shrink-0 border border-violet-800/70 px-1 text-[9px] text-violet-300">
                            AI
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-neutral-500">
                        {s.summary || s.body.slice(0, 40)}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {mode === 'element' && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 pb-2">
            <h2 className="text-sm text-neutral-300">
              选元素 <span className="text-neutral-600">（1-12 个）</span>
            </h2>
            <span className="text-[11px] text-neutral-600">已选 {selectedElementIds.length}</span>
          </div>
          {allElements.length === 0 ? (
            <p className="text-xs text-neutral-600">
              还没有元素。先打开一篇怪谈登记元素，或用 AI 解析生成。
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {allElements.map((el) => {
                const on = selectedElementIds.includes(el.id)
                return (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => toggleElement(el.id)}
                    className={
                      on
                        ? 'border border-neutral-500 bg-neutral-900 px-2 py-1 text-xs text-neutral-100'
                        : 'border border-neutral-800 px-2 py-1 text-xs text-neutral-400 hover:border-neutral-700'
                    }
                  >
                    <span className="text-[10px] text-neutral-600">
                      {ELEMENT_KIND_LABEL[el.kind as keyof typeof ELEMENT_KIND_LABEL] ?? el.kind}
                    </span>
                    <span className="ml-1.5">{el.name}</span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* 附加要求 */}
      <section className="space-y-2">
        <label htmlFor="instruction" className="block text-sm text-neutral-300">
          附加要求 <span className="text-neutral-600">（可选）</span>
        </label>
        <textarea
          id="instruction"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="例：用第一人称，结尾不要解释清楚。"
          className="w-full resize-y border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
        />
      </section>

      {/* 控制 */}
      <div className="flex flex-wrap items-center gap-3">
        {!running ? (
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canRun}
            className="border border-neutral-700 px-4 py-2 text-sm text-neutral-100 hover:border-neutral-500 disabled:cursor-not-allowed disabled:border-neutral-800 disabled:text-neutral-600"
          >
            开始生成
          </button>
        ) : (
          <button
            type="button"
            onClick={stop}
            className="border border-red-900/70 px-4 py-2 text-sm text-red-300 hover:border-red-700"
          >
            停止
          </button>
        )}
        {meta && (
          <span className="text-[11px] text-neutral-600">
            {meta.model} · 提示词 {meta.promptVersion} · 温度 {meta.temperature}
          </span>
        )}
        {running && <span className="text-[11px] text-neutral-500">流式接收中…</span>}
      </div>

      {error && (
        <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-xs text-red-300">{error}</p>
      )}

      {/* 输出 */}
      {(output || running) && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-800 pb-2">
            <h2 className="flex items-center gap-2 text-sm text-neutral-300">
              生成结果
              <span className="border border-violet-800/70 px-1.5 py-0.5 text-[10px] text-violet-300">
                AI 创作
              </span>
            </h2>
            <span className="text-[11px] text-neutral-600">
              {output.length} 字
              {stats && ` · ${stats.durationMs} ms`}
              {!running && !stats && output.length > 0 && ' · 已停止'}
            </span>
          </div>
          <div
            ref={outputRef}
            className="max-h-[32rem] overflow-y-auto border border-neutral-800 bg-neutral-900/30 px-4 py-3 text-[15px] leading-8 whitespace-pre-wrap text-neutral-300"
          >
            {output || '…'}
          </div>

          {!running && output.trim().length > 0 && (
            <div className="space-y-2 border border-neutral-800 p-3">
              <p className="text-[11px] text-neutral-500">
                保存后会进档案馆，带「AI 生成」徽标；与来源怪谈自动建立「衍生」关系。
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="给它起个标题（留空取正文前 20 字）"
                  className="min-w-40 flex-1 border border-neutral-800 bg-neutral-900 px-3 py-1.5 text-xs text-neutral-100 outline-none focus:border-neutral-600"
                />
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || Boolean(savedTo)}
                  className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 disabled:cursor-not-allowed disabled:border-neutral-800 disabled:text-neutral-600"
                >
                  {savedTo ? '已保存' : saving ? '保存中…' : '保存为怪谈'}
                </button>
              </div>
              {savedTo && (
                <p className="text-[11px] text-neutral-400">
                  已保存。
                  <button
                    type="button"
                    onClick={() => navigate(`/archive/${savedTo}`)}
                    className="ml-1 text-neutral-200 underline underline-offset-4"
                  >
                    去看看
                  </button>
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </section>
  )
}
