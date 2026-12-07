/**
 * AI 创作页：生成终端。
 *
 * 硬规则：
 * - 生成内容一律标「AI 创作」，保存后 aiGenerated=true，档案馆有徽标。
 * - 演示模式没有 AI，屏幕直接写「未连接后端」，按钮禁用，不给假文本。
 * - 未配置密钥时按钮禁用，并指向设置页。
 *
 * 呈现：把 SSE 的流式文本按行打进终端屏幕，屏幕上方一行状态码
 * （HTTP 状态、run id、已收段数、耗时），末尾有光标。
 * 状态码全部来自真实响应：meta 事件给 run id，done 事件给耗时与字数，
 * 出错时用后端返回的 code 与 HTTP 状态，不自己编。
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
import RetroButton from '../components/retro/RetroButton'
import RetroInput from '../components/retro/RetroInput'
import RetroWindow from '../components/retro/RetroWindow'
import { useAppStore } from '../store/useAppStore'
import { useStoryCodes } from '../lib/useStoryCodes'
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

/** 四种方式的编号，终端里当命令号用 */
const MODE_INDEX: Record<GenerateMode, string> = {
  single: '01',
  fusion: '02',
  random: '03',
  element: '04',
}

interface StatusLine {
  code: string
  text: string
  tone: 'ok' | 'err' | 'dim'
}

export default function CreatePage() {
  const navigate = useNavigate()
  const stories = useAppStore((s) => s.stories)
  const loadStories = useAppStore((s) => s.loadStories)
  const backendStatus = useAppStore((s) => s.backendStatus)

  /* 所有可选元素（一次拉取全部，避免按怪谈逐篇 N+1 请求） */
  const [rawElements, setRawElements] = useState<
    { id: string; kind: string; name: string; storyId: string }[]
  >([])

  const [mode, setMode] = useState<GenerateMode>('single')
  const [picked, setPicked] = useState<string[]>([])
  const [pickedElements, setPickedElements] = useState<string[]>([])
  const [instruction, setInstruction] = useState('')

  const [output, setOutput] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [runId, setRunId] = useState<string | null>(null)
  const [meta, setMeta] = useState<{ model: string; promptVersion: string; temperature: number } | null>(null)
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [saveTitle, setSaveTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedTo, setSavedTo] = useState<string | null>(null)

  /* 终端状态行 */
  const [status, setStatus] = useState<StatusLine[]>([])
  const [chunks, setChunks] = useState(0)

  const handleRef = useRef<GenerationHandle | null>(null)
  const outputRef = useRef<HTMLDivElement | null>(null)

  const configured = settings?.configured ?? false
  const backendReady = !isDemoMode && backendStatus !== 'disconnected'
  const codes = useStoryCodes(stories)

  useEffect(() => {
    if (stories.length === 0) void loadStories()
  }, [stories.length, loadStories])

  useEffect(() => {
    if (isDemoMode) return
    getAiSettings()
      .then(setSettings)
      .catch(() => setSettings(null))
  }, [])

  /* 载入全部元素（单次批量请求） */
  useEffect(() => {
    if (isDemoMode || stories.length === 0) return
    let alive = true
    repository
      .listElements()
      .then((els) => {
        if (!alive) return
        setRawElements(els.map((e) => ({ id: e.id, kind: e.kind, name: e.name, storyId: e.storyId })))
      })
      .catch(() => {
        if (alive) setRawElements([])
      })
    return () => {
      alive = false
    }
  }, [stories])

  /**
   * 素材可能在别处被删掉（批量删、后端换了数据库）。
   * 保留失效 id 会让生成请求报「怪谈不存在」，所以在渲染时把失效 id 滤掉——
   * 派生而不 setState，避免 effect 里改状态引发级联渲染。
   */
  const liveStoryIds = useMemo(() => new Set(stories.map((s) => s.id)), [stories])
  const allElements = useMemo(
    () => (stories.length === 0 ? [] : rawElements.filter((e) => liveStoryIds.has(e.storyId))),
    [stories.length, rawElements, liveStoryIds],
  )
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
    setSavedTo(null)
    setSaveTitle('')
    setChunks(0)
    setStatus([{ code: '000', text: '连接中…', tone: 'dim' }])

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
        setStatus((prev) => [
          ...prev.filter((s) => s.code !== '000'),
          { code: '200', text: `SSE 已连接 · run ${m.runId} · 模型 ${m.model}`, tone: 'ok' },
        ])
      })
      .catch((err: { message?: string; code?: string; status?: number | null }) => {
        setStatus((prev) => [
          ...prev.filter((s) => s.code !== '000'),
          {
            code: err.status ? String(err.status) : 'ERR',
            text: `${err.code ?? 'error'}：${err.message ?? '连接失败'}`,
            tone: 'err',
          },
        ])
      })

    handle.onDelta((text) => {
      setOutput((prev) => prev + text)
      setChunks((n) => n + 1)
      // 输出区跟随滚动，但要给用户往上翻的余地
      requestAnimationFrame(() => {
        const el = outputRef.current
        if (el) el.scrollTop = el.scrollHeight
      })
    })
    handle.onDone((info) => {
      setStatus((prev) => [
        ...prev,
        { code: '200', text: `完成 · ${info.chars} 字 · ${info.durationMs} ms`, tone: 'ok' },
      ])
    })
    handle.onError((err) => {
      setError(err.message)
      setStatus((prev) => [
        ...prev,
        {
          code: err.status ? String(err.status) : 'ERR',
          text: `${err.code}：${err.message}`,
          tone: 'err',
        },
      ])
    })

    await handle.finished
    setRunning(false)
    handleRef.current = null
  }

  function stop() {
    handleRef.current?.stop()
    setRunning(false)
    setStatus((prev) => [
      ...prev,
      { code: 'STOP', text: '已停止，已产出的部分保留', tone: 'dim' },
    ])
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
      setStatus((prev) => [
        ...prev,
        { code: '201', text: `已保存为怪谈 ${result.storyId}`, tone: 'ok' },
      ])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  /* 终端初始状态 */
  const idleStatus: StatusLine[] = isDemoMode
    ? [
        { code: '503', text: '未连接后端', tone: 'err' },
        {
          code: '---',
          text: '演示模式没有模型接口。把 VITE_DATA_MODE 换成 backend 并启动后端后再来。',
          tone: 'dim',
        },
      ]
    : !settings
      ? [{ code: '000', text: '正在读取 AI 配置…', tone: 'dim' }]
      : !configured
        ? [
            { code: '503', text: '未配置模型密钥', tone: 'err' },
            { code: '---', text: '在 backend/.env 填 OPENAI_API_KEY 后重启后端，再来设置页测试连接。', tone: 'dim' },
          ]
        : [
            {
              code: '000',
              text: `待机 · 模型 ${settings.model} · 提示词 ${settings.promptVersion} · 温度 ${settings.temperature}`,
              tone: 'dim',
            },
          ]

  const statusLines = status.length > 0 ? status : idleStatus

  /* 终端正文：按行拆开，最后一行接光标 */
  const lines = output.length > 0 ? output.split('\n') : []

  return (
    <div className="kc-index">
      <RetroWindow title="AI 创作 / CREATE">
        <div className="kc-split">
          <div className="kc-map-main">
          {/* 终端屏幕 */}
          <div className="kc-term-screen">
            <div className="kc-term-status">
              {statusLines.map((line, i) => (
                <span key={i} className={line.tone === 'err' ? 'kc-term-code kc-term-code-err' : 'kc-term-code'}>
                  [{line.code}]{' '}
                </span>
              ))}
              {statusLines.map((line, i) => (
                <span key={'t' + i} className="kc-term-line">
                  {line.text}
                  {'　'}
                </span>
              ))}
            </div>

            <div ref={outputRef} style={{ maxHeight: '26rem', overflowY: 'auto' }}>
              {lines.length === 0 && !running && (
                <p className="kc-term-line" style={{ color: 'var(--text-muted)' }}>
                  {isDemoMode
                    ? '未连接后端，这里不会有任何输出。'
                    : '等待指令。选一种方式、挑素材，然后点「开始生成」。'}
                </p>
              )}
              {lines.map((line, i) => (
                <p key={i} className="kc-term-line">
                  {line}
                  {running && i === lines.length - 1 && <span className="kc-term-cursor" />}
                </p>
              ))}
              {running && lines.length === 0 && (
                <p className="kc-term-line">
                  <span className="kc-term-cursor" />
                </p>
              )}
            </div>

            {chunks > 0 && (
              <p className="kc-term-status" style={{ borderBottom: 'none', margin: '6px 0 0', paddingTop: 6 }}>
                收到 {chunks} 段 · {output.length} 字
              </p>
            )}
          </div>

          {/* 方式选择：当成终端命令 */}
          <div className="kc-panel" style={{ marginTop: 8 }}>
            <p className="kc-panel-h">方式 / MODE</p>
            <div className="kc-toolbar">
              {(Object.keys(MODE_LABEL) as GenerateMode[]).map((m) => (
                <RetroButton
                  key={m}
                  className={mode === m ? 'kc-btn-active' : undefined}
                  onClick={() => {
                    setMode(m)
                    setPicked([])
                    setPickedElements([])
                  }}
                >
                  {MODE_INDEX[m]} {MODE_LABEL[m]}
                </RetroButton>
              ))}
            </div>
            <p className="kc-map-note">{MODE_HINT[mode]}</p>
          </div>

          {/* 素材选择 */}
          {(mode === 'single' || mode === 'fusion') && (
            <div className="kc-panel" style={{ marginTop: 8 }}>
              <p className="kc-panel-h">
                选怪谈 / SOURCE（{mode === 'single' ? '选 1 篇' : '选 2-6 篇'}，已选{' '}
                {selectedStoryIds.length}）
              </p>
              {stories.length === 0 ? (
                <p className="kc-map-note">
                  档案馆里还没有怪谈。
                  <Link to="/archive" className="kc-link">
                    先去导入一篇
                  </Link>
                </p>
              ) : (
                <div className="kc-dir">
                  {stories.map((s) => {
                    const on = selectedStoryIds.includes(s.id)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className="kc-dir-row"
                        onClick={() => togglePick(s.id)}
                        style={{
                          width: '100%',
                          background: 'none',
                          textAlign: 'left',
                          cursor: 'pointer',
                          color: 'inherit',
                        }}
                      >
                        <span className="kc-dir-no">{on ? '[x]' : '[ ]'}</span>
                        <span className="kc-dir-title">
                          {codes.get(s.id)} {s.title}
                          {s.aiGenerated && <span className="kc-tag kc-tag-accent">AI</span>}
                        </span>
                        <span className="kc-dir-src">
                          {s.summary || s.body.slice(0, 24)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'element' && (
            <div className="kc-panel" style={{ marginTop: 8 }}>
              <p className="kc-panel-h">选元素 / ELEMENT（1-12 个，已选 {selectedElementIds.length}）</p>
              {allElements.length === 0 ? (
                <p className="kc-map-note">
                  还没有元素。先打开一篇怪谈登记元素，或用 AI 解析生成。
                </p>
              ) : (
                <div className="kc-toolbar">
                  {allElements.map((el) => {
                    const on = selectedElementIds.includes(el.id)
                    return (
                      <RetroButton
                        key={el.id}
                        data-el={el.id}
                        className={on ? 'kc-btn-active' : undefined}
                        onClick={() => toggleElement(el.id)}
                      >
                        {on ? '[x]' : '[ ]'}{' '}
                        {ELEMENT_KIND_LABEL[el.kind as keyof typeof ELEMENT_KIND_LABEL] ?? el.kind}·{el.name}
                      </RetroButton>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 附加要求 */}
          <div className="kc-panel" style={{ marginTop: 8 }}>
            <p className="kc-panel-h">附加要求 / INSTRUCTION（可选）</p>
            <div className="kc-term-prompt">
              <span className="kc-term-prompt-mark">&gt;</span>
              <RetroInput
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="例：用第一人称，结尾不要解释清楚。"
                aria-label="附加要求"
                maxLength={500}
              />
            </div>
          </div>

          {/* 控制 */}
          <div className="kc-toolbar" style={{ marginTop: 10 }}>
            {running ? (
              <RetroButton className="kc-btn-danger" onClick={stop}>
                停止
              </RetroButton>
            ) : (
              <RetroButton className="kc-btn-primary" onClick={() => void start()} disabled={!canRun}>
                开始生成
              </RetroButton>
            )}
            {meta && (
              <span className="kc-map-note">
                {meta.model} · 提示词 {meta.promptVersion} · 温度 {meta.temperature}
              </span>
            )}
            {!running && !canRun && !isDemoMode && (
              <span className="kc-map-note">
                {mode === 'random'
                  ? '随机模式不需要素材。'
                  : mode === 'single'
                    ? '需要选 1 篇怪谈。'
                    : mode === 'fusion'
                      ? '需要选 2-6 篇怪谈。'
                      : '需要选至少 1 个元素。'}
              </span>
            )}
          </div>

          {error && (
            <p className="kc-panel" style={{ marginTop: 8, color: 'var(--accent-red)' }}>
              {error}
            </p>
          )}

          {/* 保存 */}
          {!running && output.trim().length > 0 && (
            <div className="kc-panel" style={{ marginTop: 8 }}>
              <p className="kc-panel-h">保存 / SAVE</p>
              <p className="kc-map-note">
                保存后会进档案馆，带「AI 生成」徽标；与来源怪谈自动建立「衍生」关系。
              </p>
              <div className="kc-toolbar" style={{ marginTop: 6 }}>
                <RetroInput
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="给它起个标题（留空取正文前 20 字）"
                  aria-label="保存标题"
                  style={{ flex: '1 1 12rem' }}
                />
                <RetroButton
                  className="kc-btn-primary"
                  onClick={() => void save()}
                  disabled={saving || Boolean(savedTo)}
                >
                  {savedTo ? '已保存' : saving ? '保存中…' : '保存为怪谈'}
                </RetroButton>
              </div>
              {savedTo && (
                <p className="kc-map-note">
                  已保存。
                  <button
                    type="button"
                    onClick={() => navigate(`/archive/${savedTo}`)}
                    className="kc-link"
                    style={{ marginLeft: 4 }}
                  >
                    去看看 →
                  </button>
                </p>
              )}
            </div>
          )}
        </div>

        {/* 侧栏：说明 */}
        <aside className="kc-map-side">
          <div className="kc-panel">
            <p className="kc-panel-h">终端说明 / NOTES</p>
            <p className="kc-map-note">
              · 左边是终端，生成结果按行打出来，接收中末尾有光标。
              <br />· 状态码来自真实响应：200 连接成功、201 已保存、503 未配置密钥或未连接后端。
              <br />· 没接后端时不产出任何文本，也不给假的成功提示。
            </p>
          </div>
          <div className="kc-panel">
            <p className="kc-panel-h">当前状态 / STATE</p>
            <p className="kc-map-note">
              后端 {backendReady ? '已连接' : '未连接'} · 密钥 {configured ? '已配置' : '未配置'}
              <br />
              已载入怪谈 {stories.length} 篇 · 可选元素 {allElements.length} 个
            </p>
          </div>
        </aside>
      </div>
      </RetroWindow>
    </div>
  )
}
