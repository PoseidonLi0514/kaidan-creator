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
import {
  apiBase,
  clearApiToken,
  isDemoMode,
  isUnauthorizedError,
  maskApiToken,
  readApiToken,
  repository,
  saveApiToken,
} from '../data'
import TokenRequired from '../components/TokenRequired'
import RetroButton from '../components/retro/RetroButton'
import RetroInput from '../components/retro/RetroInput'
import RetroWindow from '../components/retro/RetroWindow'

export default function SettingsPage() {
  const [settings, setSettings] = useState<AiSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestConnectionResult | null>(null)

  /*
   * 访问令牌。
   *
   * 只存在当前标签页的 sessionStorage 里（键 kaidan.apiToken），不进 localStorage、
   * 不进 URL、不进构建产物。输入框永远从空白开始，已经存下的值只用掩码露前 4 位，
   * 页面上不出现完整令牌 —— 截图、录屏、共享屏幕时都不会泄漏。
   */
  const [tokenDraft, setTokenDraft] = useState('')
  const [savedToken, setSavedToken] = useState(() => readApiToken())
  const [tokenNote, setTokenNote] = useState<string | null>(null)
  const [tokenNoteIsError, setTokenNoteIsError] = useState(false)
  /** 本页自己的请求（读 AI 配置、测试连接）是不是因为没令牌才失败的 */
  const [needsToken, setNeedsToken] = useState(false)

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

  /* 重试计数只用来重跑下面那个 effect：填完令牌不用整页刷新 */
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (isDemoMode) return
    getAiSettings()
      .then(apply)
      .catch((err: Error) => {
        setError(err.message)
        setNeedsToken(isUnauthorizedError(err))
      })
  }, [reloadKey])

  function retryRead() {
    setError(null)
    setNeedsToken(false)
    setReloadKey((n) => n + 1)
  }

  function onSaveToken() {
    const ok = saveApiToken(tokenDraft)
    if (!ok) {
      setTokenNote('这个浏览器不允许写 sessionStorage，令牌没有存进去。')
      setTokenNoteIsError(true)
      return
    }
    const next = readApiToken()
    setSavedToken(next)
    setTokenDraft('')
    setTokenNoteIsError(false)
    setTokenNote(
      next
        ? '已保存到当前标签页。刷新本页（或去其他页面）后，请求就会带上它。'
        : '已清除。这个标签页之后的请求不再带令牌。',
    )
  }

  function onClearToken() {
    clearApiToken()
    setSavedToken('')
    setTokenDraft('')
    setTokenNoteIsError(false)
    setTokenNote('已清除。这个标签页之后的请求不再带令牌。')
  }

  async function save() {
    const temp = Number(temperature)
    const tokens = Number(maxTokens)
    const timeout = Number(timeoutSeconds)
    if (!baseUrl.trim()) {
      setError('接口地址不能为空。')
      return
    }
    if (!model.trim()) {
      setError('模型名不能为空。')
      return
    }
    if (!Number.isFinite(temp) || temp < 0 || temp > 2) {
      setError('温度必须是 0 到 2 之间的数字。')
      return
    }
    if (!Number.isInteger(tokens) || tokens < 256 || tokens > 8192) {
      setError('max_tokens 必须是 256 到 8192 之间的整数。')
      return
    }
    if (!Number.isInteger(timeout) || timeout < 5 || timeout > 600) {
      setError('超时秒数必须是 5 到 600 之间的整数。')
      return
    }

    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const next = await updateAiSettings({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        temperature: temp,
        maxTokens: tokens,
        timeoutSeconds: timeout,
      })
      apply(next)
      setNotice('已保存。设置立即生效，不需要重启后端。')
    } catch (err) {
      setError((err as Error).message)
      setNeedsToken(isUnauthorizedError(err))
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
      setNeedsToken(isUnauthorizedError(err))
    } finally {
      setTesting(false)
    }
  }

  if (isDemoMode) {
    return (
      <div className="kc-index">
        <RetroWindow title="模型设置 / MODEL SETTINGS">
          <div className="kc-panel">
            <p className="kc-panel-h">演示模式 / DEMO</p>
            <p className="kc-map-note">
              演示模式没有后端，也就没有 AI 配置可改。把 VITE_DATA_MODE 换成 backend 并启动后端后再来。
            </p>
            <Link to="/" className="kc-link">
              回首页 →
            </Link>
          </div>
        </RetroWindow>
      </div>
    )
  }

  return (
    <div className="kc-index">
      <RetroWindow title="模型设置 / MODEL SETTINGS">
        <nav className="kc-stat-note">
          <Link to="/" className="kc-link">
            ← 首页
          </Link>
        </nav>

        {/* 数据源 */}
        <div className="kc-panel" style={{ marginTop: 6 }}>
          <p className="kc-panel-h">数据源 / DATA SOURCE</p>
          <dl className="kc-node-meta">
            <div>
              <dt>模式</dt>
              <dd>{repository.info.label}</dd>
            </div>
            <div>
              <dt>接口</dt>
              <dd>{apiBase || '同源（Vite 代理）'}</dd>
            </div>
            <div>
              <dt>坐标</dt>
              <dd>{repository.mapStorageNote()}</dd>
            </div>
          </dl>
          <p className="kc-map-note">
            数据源由前端构建时的环境变量决定：改 <code>frontend/.env.local</code> 里的
            VITE_DATA_MODE（demo = 浏览器本地 IndexedDB，backend = 调后端 REST），
            重新构建后生效。
          </p>
        </div>

        {/*
          访问令牌。刻意放在 settings && 之外：
          没填令牌时后面的请求全都 401，这个区块要是也藏在 settings 里面，就没人能填了。
        */}
        <div className="kc-panel" style={{ marginTop: 6 }}>
          <p className="kc-panel-h">访问令牌 / ACCESS TOKEN</p>
          <p className="kc-toolbar" style={{ justifyContent: 'space-between' }}>
            <span className="kc-map-note">
              {savedToken ? maskApiToken(savedToken) : '当前标签页没有令牌'}
            </span>
            <span className={savedToken ? 'kc-tag kc-tag-accent' : 'kc-tag'}>
              {savedToken ? '已保存' : '未设置'}
            </span>
          </p>
          <p className="kc-map-note">
            后端设了 <code>API_TOKEN</code> 时，这里的值要跟它一样；后端留空（没开鉴权）时这里也留空即可。
          </p>
          <div className="kc-dir" style={{ gap: 6 }}>
            <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
              <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                令牌 token
              </span>
              <RetroInput
                type="password"
                value={tokenDraft}
                onChange={(e) => setTokenDraft(e.target.value)}
                aria-label="访问令牌"
                autoComplete="off"
                placeholder={savedToken ? '想换一个就填新的，留空不改' : '后端没开鉴权就留空'}
                style={{ flex: '1 1 12rem' }}
              />
            </div>
          </div>
          <div className="kc-toolbar" style={{ marginTop: 10 }}>
            <RetroButton className="kc-btn-primary" onClick={onSaveToken} disabled={!tokenDraft.trim()}>
              保存令牌
            </RetroButton>
            <RetroButton className="kc-btn-danger" onClick={onClearToken} disabled={!savedToken && !tokenDraft}>
              清除令牌
            </RetroButton>
          </div>
          {tokenNote && (
            <p
              className="kc-map-note"
              style={{ color: tokenNoteIsError ? 'var(--accent-red)' : 'var(--accent-green)' }}
            >
              {tokenNote}
            </p>
          )}
          <p className="kc-map-note">
            只存在当前标签页（sessionStorage 的 <code>kaidan.apiToken</code>）：关掉标签页就失效，
            不进 localStorage、不进 URL、也不进构建产物。换标签页要重新填一次。
          </p>
        </div>

        {/* 密钥状态 */}
        <div className="kc-panel" style={{ marginTop: 6 }}>
          <p className="kc-panel-h">密钥 / API KEY</p>
          <p className="kc-toolbar" style={{ justifyContent: 'space-between' }}>
            <span className="kc-map-note">来源：{settings?.keySource ?? '—'}。</span>
            <span className={settings?.configured ? 'kc-tag kc-tag-accent' : 'kc-tag'}>
              {settings ? (settings.configured ? '已配置' : '未配置') : '读取中'}
            </span>
          </p>
          <p className="kc-map-note">
            密钥只存在后端 <code>backend/.env</code> 的 <code>OPENAI_API_KEY</code> 里。
            这个页面读不到它，也写不了它——前端任何地方都不应该出现密钥。
          </p>
        </div>

        {error && needsToken && (
          <>
            <TokenRequired where="这一页的接口" link={false} detail="填好上面的令牌后，点下面的「重试读取」。" />
            <div className="kc-toolbar" style={{ marginTop: 6 }}>
              <RetroButton onClick={retryRead}>重试读取</RetroButton>
            </div>
          </>
        )}
        {error && !needsToken && (
          <p className="kc-panel" style={{ marginTop: 6, color: 'var(--accent-red)' }}>
            {error}
          </p>
        )}
        {notice && (
          <p className="kc-panel" style={{ marginTop: 6, color: 'var(--accent-green)' }}>
            {notice}
          </p>
        )}

        {/* AI 配置 */}
        {settings && (
          <div className="kc-panel" style={{ marginTop: 6 }}>
            <p className="kc-panel-h">AI 配置 / MODEL</p>
            <div className="kc-dir" style={{ gap: 6 }}>
              <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
                <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                  接口地址 base_url
                </span>
                <RetroInput
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  aria-label="接口地址"
                  style={{ flex: '1 1 12rem' }}
                />
              </div>
              <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
                <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                  模型名 model
                </span>
                <RetroInput
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  aria-label="模型名"
                  style={{ flex: '1 1 12rem' }}
                />
              </div>
              <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
                <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                  温度 0-2
                </span>
                <RetroInput
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  aria-label="温度"
                  style={{ flex: '1 1 12rem' }}
                />
              </div>
              <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
                <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                  max_tokens
                </span>
                <RetroInput
                  type="number"
                  step="100"
                  min="256"
                  max="8192"
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(e.target.value)}
                  aria-label="max_tokens"
                  style={{ flex: '1 1 12rem' }}
                />
              </div>
              <div className="kc-dir-row" style={{ borderBottom: 'none', padding: '0' }}>
                <span className="kc-dir-no" style={{ flex: '0 0 9rem' }}>
                  超时（秒）
                </span>
                <RetroInput
                  type="number"
                  step="5"
                  min="5"
                  max="600"
                  value={timeoutSeconds}
                  onChange={(e) => setTimeoutSeconds(e.target.value)}
                  aria-label="超时秒数"
                  style={{ flex: '1 1 12rem' }}
                />
              </div>
            </div>

            <div className="kc-toolbar" style={{ marginTop: 12 }}>
              <RetroButton className="kc-btn-primary" onClick={() => void save()} disabled={saving}>
                {saving ? '保存中…' : '保存设置'}
              </RetroButton>
              <RetroButton onClick={() => void runTest()} disabled={testing || !settings.configured}>
                {testing ? '测试中…' : '测试连接'}
              </RetroButton>
              <span className="kc-map-note">提示词版本 {settings.promptVersion}</span>
            </div>
          </div>
        )}

        {testResult && (
          <div className="kc-panel" style={{ marginTop: 6 }}>
            <p className="kc-panel-h">连接测试 / TEST</p>
            <p className="kc-map-note" style={{ color: 'var(--text-main)' }}>
              {testResult.ok ? '连接正常' : '连接失败'}：{testResult.message}
            </p>
            <p className="kc-map-note">
              {testResult.model} · {testResult.baseUrl} · {testResult.latencyMs} ms
            </p>
          </div>
        )}

        {/* 配置密钥的步骤 */}
        <div className="kc-panel" style={{ marginTop: 6 }}>
          <p className="kc-panel-h">配置密钥的步骤 / SETUP</p>
          <p className="kc-map-note">
            1. 在 <code>backend/.env</code> 里写 <code>OPENAI_API_KEY=你的密钥</code>（照
            <code>.env.example</code> 抄）。
            <br />2. 重启后端。密钥只在启动时读一次。
            <br />3. 回到这页点「测试连接」，通了就能用解析和生成。
            <br />4. <code>.env</code> 已在 .gitignore 里，不会被提交。
          </p>
        </div>
      </RetroWindow>
    </div>
  )
}
