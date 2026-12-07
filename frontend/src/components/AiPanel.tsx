/**
 * 详情页的 AI 解析面板。
 *
 * 行为约束：
 * - 解析只写摘要、标签、元素；原文一字不改（后端有护栏，这里也明说）。
 * - 演示模式或后端未配置密钥时，按钮禁用并说明原因，不给假结果。
 * - 解析成功后重新载入详情，让 AI 元素与更新后的摘要立刻可见。
 */

import { useEffect, useState } from 'react'
import { analyzeStory, getAiSettings, type AiSettings } from '../data/aiClient'
import { isDemoMode } from '../data'
import RetroButton from './retro/RetroButton'
import { useAppStore } from '../store/useAppStore'
import type { Story } from '../types/domain'

interface Props {
  story: Story
}

interface AnalysisFeedback {
  created: number
  skipped: number
  attempts: number
  durationMs: number
  model: string
}

export default function AiPanel({ story }: Props) {
  const refreshStory = useAppStore((s) => s.refreshStory)
  const backendStatus = useAppStore((s) => s.backendStatus)

  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<AnalysisFeedback | null>(null)
  const [includeManual, setIncludeManual] = useState(true)

  const backendReady = !isDemoMode && backendStatus !== 'disconnected'

  useEffect(() => {
    if (isDemoMode) return
    let alive = true
    getAiSettings()
      .then((s) => {
        if (alive) setSettings(s)
      })
      .catch((err: Error) => {
        if (alive) setSettingsError(err.message)
      })
    return () => {
      alive = false
    }
  }, [])

  const configured = settings?.configured ?? false
  const canRun = backendReady && configured && !running

  async function run() {
    setRunning(true)
    setError(null)
    setFeedback(null)
    try {
      const result = await analyzeStory(story.id, { includeManualElements: includeManual })
      // 静默重载：摘要、标签、AI 元素都变了。
      // 不能用 loadStory——它会先清空 current 导致整个详情页卸载，本面板的反馈也一起没了。
      await refreshStory(story.id)
      setFeedback({
        created: result.createdElements.length,
        skipped: result.skippedElements.length,
        attempts: result.attempts,
        durationMs: result.durationMs,
        model: result.model,
      })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setRunning(false)
    }
  }

  let statusLine: string
  if (isDemoMode) {
    statusLine = '演示模式没有 AI 解析能力。切到后端模式并配置密钥后可用。'
  } else if (settingsError) {
    statusLine = `读不到 AI 配置：${settingsError}`
  } else if (!settings) {
    statusLine = '正在读取 AI 配置…'
  } else if (!configured) {
    statusLine = `未配置密钥（${settings.keySource}）。在后端 .env 填 OPENAI_API_KEY 后重启。`
  } else {
    statusLine = `模型 ${settings.model} · 温度 ${settings.temperature} · 提示词 ${settings.promptVersion}`
  }

  return (
    <section className="kc-panel" style={{ marginTop: 10 }}>
      <div className="kc-toolbar" style={{ justifyContent: 'space-between' }}>
        <h2 className="kc-panel-h" style={{ margin: 0, borderBottom: 'none', padding: 0 }}>
          AI 解析 / ANALYZE
        </h2>
        <span className="kc-stat-note">{statusLine}</span>
      </div>

      <p className="kc-stat-note" style={{ marginTop: 4 }}>
        解析只生成摘要、标签与元素，<span style={{ color: 'var(--text-main)' }}>原文不会被改写</span>。
        解析出的元素标记为「AI」，你可以逐条删除或改写。
      </p>

      <div className="kc-toolbar" style={{ marginTop: 10 }}>
        <label className="kc-stat-note" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
          <input
            type="checkbox"
            checked={includeManual}
            onChange={(e) => setIncludeManual(e.target.checked)}
            disabled={!canRun}
            style={{ accentColor: 'var(--petrol)' }}
          />
          把已手动录入的元素一起交给模型参考
        </label>
        <RetroButton className="kc-btn-primary" onClick={() => void run()} disabled={!canRun}>
          {running ? '解析中…' : '开始解析'}
        </RetroButton>
      </div>

      {error && (
        <p className="kc-stat-note" style={{ color: 'var(--accent-red)', marginTop: 6 }}>
          {error}
        </p>
      )}

      {feedback && (
        <div className="kc-panel" style={{ marginTop: 6 }}>
          <p className="kc-stat-note" style={{ color: 'var(--text-main)' }}>
            解析完成：新增 {feedback.created} 个元素
            {feedback.skipped > 0 && `，跳过 ${feedback.skipped} 个已存在的`}。
          </p>
          <p className="kc-stat-note">
            {feedback.model} · 调用 {feedback.attempts} 次 · {feedback.durationMs} ms · 原文未被改动
          </p>
        </div>
      )}
    </section>
  )
}
