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
    <section className="space-y-3 border border-neutral-800 bg-neutral-900/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm tracking-wide text-neutral-300">AI 解析</h2>
        <span className="text-[11px] text-neutral-500">{statusLine}</span>
      </div>

      <p className="text-[11px] leading-relaxed text-neutral-500">
        解析只生成摘要、标签与元素，<span className="text-neutral-300">原文不会被改写</span>。
        解析出的元素标记为「AI」，你可以逐条删除或改写。
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
          <input
            type="checkbox"
            checked={includeManual}
            onChange={(e) => setIncludeManual(e.target.checked)}
            disabled={!canRun}
            className="accent-neutral-400"
          />
          把已手动录入的元素一起交给模型参考
        </label>
        <button
          type="button"
          onClick={() => void run()}
          disabled={!canRun}
          className="border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 disabled:cursor-not-allowed disabled:border-neutral-800 disabled:text-neutral-600"
        >
          {running ? '解析中…' : '开始解析'}
        </button>
      </div>

      {error && (
        <p className="border border-red-900/60 bg-red-950/20 px-3 py-2 text-xs text-red-300">{error}</p>
      )}

      {feedback && (
        <div className="space-y-1 border border-neutral-800 px-3 py-2 text-[11px] text-neutral-400">
          <p className="text-neutral-300">
            解析完成：新增 {feedback.created} 个元素
            {feedback.skipped > 0 && `，跳过 ${feedback.skipped} 个已存在的`}
            。
          </p>
          <p className="text-neutral-500">
            {feedback.model} · 调用 {feedback.attempts} 次 · {feedback.durationMs} ms · 原文未被改动
          </p>
        </div>
      )}
    </section>
  )
}
