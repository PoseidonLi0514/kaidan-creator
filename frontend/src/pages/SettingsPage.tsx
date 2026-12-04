/**
 * 模型设置页。
 *
 * 只改非密钥字段（模型名、接口地址、温度、max_tokens、超时）。
 * 密钥永远在后端 .env 里，前端既读不到也写不了——页面上把这件事写明，
 * 免得有人以为这里能填 Key。
 */

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getAiSettings,
  testConnection,
  updateAiSettings,
  type AiSettings,
  type TestConnectionResult,
} from '../data/aiClient'
import { isDemoMode, apiBase } from '../data'

export default function SettingsPage() {
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null)

  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [temperature, setTemperature] = useState('0.9')
  const [maxTokens, setMaxTokens] = useState('2000')
  const [timeoutSeconds, setTimeoutSeconds] = useState('60')

  function apply(s: AiSettings) {
    setSettings(s)
    setBaseUrl(s.baseUrl)
    setModel(s.model)
    setTemperature(String(s.temperature))
    setMaxTokens(String(s.maxTokens))
    setTimeoutSeconds(String(s.timeoutSeconds))
  }

  useEffect(() => {
    if (isDemoMode) return
    getAiSettings()
      .then(apply)
      .catch((err: Error) => setError(err.message))
  }, [])

  async function save() {
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const next = await updateAiSettings({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        temperature: Number(temperature),
        maxTokens: Number(maxTokens),
        timeoutSeconds: Number(timeoutSeconds),
      })
      apply(next)
      setNotice('已保存。设置立即生效，不需要重启后端。')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function runTest() {
    setTesting(true)
    setError(null)
    setTestResult(null)
    try {
      setTestResult(await testConnection())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setTesting(false)
    }
  }

  if (isDemoMode) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold text-neutral-50">模型设置</h1>
        <p className="border border-amber-800/60 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">
          演示模式没有后端，也就没有 AI 配置可改。把 VITE_DATA_MODE 换成 backend 并启动后端后再来。
        </p>
        <Link to="/" className="text-sm text-neutral-400 underline underline-offset-4">
          回首页
        </Link>
      </section>
    )
  }

  return (
    <section className="space-y-8">
      <nav className="text-xs text-neutral-500">
        <Link to="/" className="hover:text-neutral-300">
          首页
        </Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-400">模型设置</span>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-50">模型设置</h1>
        <p className="text-xs text-neutral-500">
          接口根地址 {apiBase || '同源（Vite 代理）'}
        </p>
      </header>

      {/* 密钥状态 */}
      <section className="space-y-2 border border-neutral-800 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm text-neutral-300">密钥</h2>
          <span
            className={
              settings?.configured
                ? 'border border-emerald-800/70 px-2 py-0.5 text-[10px] text-emerald-300'
                : 'border border-amber-800/70 px-2 py-0.5 text-[10px] text-amber-300'
            }
          >
            {settings ? (settings.configured ? '已配置' : '未配置') : '读取中'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-neutral-500">
          来源：{settings?.keySource ?? '—'}。
          <span className="text-neutral-400">
            密钥只存在后端 <code className="text-neutral-300">backend/.env</code> 的{' '}
            <code className="text-neutral-300">OPENAI_API_KEY</code> 里。
          </span>
          这个页面读不到它，也写不了它——前端任何地方都不应该出现密钥。
        </p>
      </section>

      {error && (
        <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-xs text-red-300">{error}</p>
      )}
      {notice && (
        <p className="border border-emerald-900/60 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300">
          {notice}
        </p>
      )}

      {settings && (
        <section className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-xs text-neutral-400">接口地址（base_url）</span>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-neutral-400">模型名</span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-neutral-400">温度（0-2）</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
                className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-neutral-400">max_tokens</span>
              <input
                type="number"
                step="100"
                min="128"
                max="8000"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
                className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-neutral-400">超时（秒）</span>
              <input
                type="number"
                step="5"
                min="5"
                max="300"
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(e.target.value)}
                className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="border border-neutral-700 px-4 py-2 text-sm text-neutral-100 hover:border-neutral-500 disabled:border-neutral-800 disabled:text-neutral-600"
            >
              {saving ? '保存中…' : '保存设置'}
            </button>
            <button
              type="button"
              onClick={() => void runTest()}
              disabled={testing || !settings.configured}
              className="border border-neutral-700 px-4 py-2 text-sm text-neutral-300 hover:border-neutral-500 disabled:cursor-not-allowed disabled:border-neutral-800 disabled:text-neutral-600"
            >
              {testing ? '测试中…' : '测试连接'}
            </button>
            <span className="text-[11px] text-neutral-600">
              提示词版本 {settings.promptVersion}
            </span>
          </div>
        </section>
      )}

      {testResult && (
        <section
          className={
            testResult.ok
              ? 'space-y-1 border border-emerald-900/60 bg-emerald-950/10 px-4 py-3'
              : 'space-y-1 border border-red-900/60 bg-red-950/20 px-4 py-3'
          }
        >
          <p className={testResult.ok ? 'text-xs text-emerald-300' : 'text-xs text-red-300'}>
            {testResult.ok ? '连接正常' : '连接失败'}：{testResult.message}
          </p>
          <p className="text-[11px] text-neutral-500">
            {testResult.model} · {testResult.baseUrl} · {testResult.latencyMs} ms
          </p>
        </section>
      )}

      <section className="space-y-2 border-t border-neutral-900 pt-4">
        <h2 className="text-sm text-neutral-300">配置密钥的步骤</h2>
        <ol className="ml-4 list-decimal space-y-1 text-[11px] leading-relaxed text-neutral-500">
          <li>
            在 <code className="text-neutral-300">backend/.env</code> 里写{' '}
            <code className="text-neutral-300">OPENAI_API_KEY=你的密钥</code>
            （照 <code className="text-neutral-300">.env.example</code> 抄）。
          </li>
          <li>重启后端。密钥只在启动时读一次。</li>
          <li>回到这页点「测试连接」，通了就能用解析和生成。</li>
        </ol>
        <p className="text-[11px] text-neutral-600">
          .env 已在 .gitignore 里，不会被提交。
        </p>
      </section>
    </section>
  )
}
