/**
 * AI 能力的前端客户端。
 *
 * 两条硬规则：
 * 1. 演示模式没有 AI。所有方法直接抛错，页面必须如实显示「未连接」，不给假结果。
 * 2. 密钥永远不经过前端。这里只发请求，不存 Key、不读 Key、不在日志里打印。
 */

import { AUTH_ERROR_CODE, AUTH_REQUIRED_MESSAGE, authHeader } from './apiToken'
import { API_BASE } from './config'
import { DataError } from './types'
import type { ElementKind } from '../types/domain'

/** 生成方式：单篇衍生 / 多篇融合 / 随机 / 指定元素 */
export type GenerateMode = 'single' | 'fusion' | 'random' | 'element'

export interface AiSettings {
  configured: boolean
  keySource: string
  baseUrl: string
  model: string
  temperature: number
  maxTokens: number
  timeoutSeconds: number
  promptVersion: string
}

export interface AnalysisResult {
  storyId: string
  model: string
  promptVersion: string
  temperature: number
  maxTokens: number
  attempts: number
  summary: string
  tags: string[]
  createdElements: string[]
  skippedElements: string[]
  bodyUntouched: boolean
  durationMs: number
}

export interface GenerationMeta {
  runId: string
  model: string
  promptVersion: string
  temperature: number
  maxTokens: number
  mode: string
}

export interface GenerationHandle {
  /** 逐块回调，用于边收边渲染 */
  onDelta: (fn: (text: string) => void) => void
  onDone: (fn: (info: { chars: number; durationMs: number }) => void) => void
  onError: (fn: (err: DataError) => void) => void
  meta: Promise<GenerationMeta>
  /** 用户点「停止」。后端会把已产出的部分存成 stopped 记录。 */
  stop: () => void
  /** 正常结束或出错都会 resolve */
  finished: Promise<string>
}

/** 演示模式没有后端，也就没有 AI。判断放在这里，避免和 config 循环依赖。 */
const IS_DEMO = (import.meta.env.VITE_DATA_MODE ?? '').trim().toLowerCase()
const isDemoMode = !['backend', 'rest', 'api'].includes(IS_DEMO)

function aiUnavailable(): DataError {
  return new DataError(
    '演示模式没有 AI 能力。把 VITE_DATA_MODE 换成 backend 并启动后端后再用。',
    'ai_unavailable',
  )
}

/** 与 restRepository 保持同一约定：业务路径一律带 /api 前缀。 */
function apiUrl(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}/api${p}`
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (isDemoMode) throw aiUnavailable()
  const res = await fetch(apiUrl(path), {
    ...init,
    // 设置页读 /api/settings/ai 也走这里，所以同一枚令牌要带上，否则填完令牌这页还是 401。
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}), ...authHeader() },
  })
  if (!res.ok) {
    if (res.status === 401) throw new DataError(AUTH_REQUIRED_MESSAGE, AUTH_ERROR_CODE, 401)
    let code = `http_${res.status}`
    let message = `请求失败（${res.status}）`
    try {
      const body = (await res.json()) as { code?: string; message?: string }
      if (body.code) code = body.code
      if (body.message) message = body.message
    } catch {
      // 响应不是 JSON 时保留默认文案
    }
    throw new DataError(message, code, res.status)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/* ---------------- 设置 ---------------- */

interface WireAiSettings {
  configured: boolean
  key_source: string
  base_url: string
  model: string
  temperature: number
  max_tokens: number
  timeout_seconds: number
  prompt_version: string
}

function toAiSettings(w: WireAiSettings): AiSettings {
  return {
    configured: w.configured,
    keySource: w.key_source,
    baseUrl: w.base_url,
    model: w.model,
    temperature: w.temperature,
    maxTokens: w.max_tokens,
    timeoutSeconds: w.timeout_seconds,
    promptVersion: w.prompt_version,
  }
}

export async function getAiSettings(): Promise<AiSettings> {
  return toAiSettings(await request<WireAiSettings>('/settings/ai'))
}

export interface AiSettingsPatch {
  baseUrl?: string
  model?: string
  temperature?: number
  maxTokens?: number
  timeoutSeconds?: number
}

export async function updateAiSettings(patch: AiSettingsPatch): Promise<AiSettings> {
  const wire: Record<string, unknown> = {}
  if (patch.baseUrl !== undefined) wire.base_url = patch.baseUrl
  if (patch.model !== undefined) wire.model = patch.model
  if (patch.temperature !== undefined) wire.temperature = patch.temperature
  if (patch.maxTokens !== undefined) wire.max_tokens = patch.maxTokens
  if (patch.timeoutSeconds !== undefined) wire.timeout_seconds = patch.timeoutSeconds
  return toAiSettings(
    await request<WireAiSettings>('/settings/ai', {
      method: 'PATCH',
      body: JSON.stringify(wire),
    }),
  )
}

export interface TestConnectionResult {
  ok: boolean
  model: string
  baseUrl: string
  latencyMs: number
  message: string
}

export async function testConnection(): Promise<TestConnectionResult> {
  const w = await request<{
    ok: boolean
    model: string
    base_url: string
    latency_ms: number
    message: string
  }>('/settings/test-connection', { method: 'POST' })
  return {
    ok: w.ok,
    model: w.model,
    baseUrl: w.base_url,
    latencyMs: w.latency_ms,
    message: w.message,
  }
}

/* ---------------- 解析 ---------------- */

interface WireAnalysis {
  story_id: string
  model: string
  prompt_version: string
  temperature: number
  max_tokens: number
  attempts: number
  summary: string
  tags: string[]
  created_elements: string[]
  skipped_elements: string[]
  body_untouched: boolean
  duration_ms: number
}

export async function analyzeStory(
  storyId: string,
  options: { includeManualElements?: boolean; temperature?: number } = {},
): Promise<AnalysisResult> {
  const w = await request<WireAnalysis>(`/stories/${storyId}/analyze`, {
    method: 'POST',
    body: JSON.stringify({
      include_manual_elements: options.includeManualElements ?? true,
      temperature: options.temperature ?? null,
    }),
  })
  return {
    storyId: w.story_id,
    model: w.model,
    promptVersion: w.prompt_version,
    temperature: w.temperature,
    maxTokens: w.max_tokens,
    attempts: w.attempts,
    summary: w.summary,
    tags: w.tags,
    createdElements: w.created_elements,
    skippedElements: w.skipped_elements,
    bodyUntouched: w.body_untouched,
    durationMs: w.duration_ms,
  }
}

/** 供详情页提示用：解析结果里每个元素的类型由后端决定，这里只描述文案 */
export function elementKindHint(kind: ElementKind): string {
  return kind
}

/* ---------------- 生成（SSE） ---------------- */

export interface GenerateInput {
  mode: GenerateMode
  storyIds?: string[]
  elementIds?: string[]
  instruction?: string
  temperature?: number
}

/**
 * 发起流式生成。返回一个可停止、可订阅的句柄。
 *
 * 用 fetch + ReadableStream 手解 SSE，而不是 EventSource：
 * EventSource 只能 GET，发不了 JSON body，也不能中途 abort。
 */
export function generateStory(input: GenerateInput): GenerationHandle {
  const deltaFns: ((text: string) => void)[] = []
  const doneFns: ((info: { chars: number; durationMs: number }) => void)[] = []
  const errorFns: ((err: DataError) => void)[] = []

  const controller = new AbortController()
  let stopped = false
  let buffer = ''

  let resolveMeta!: (m: GenerationMeta) => void
  let rejectMeta!: (e: DataError) => void
  const meta = new Promise<GenerationMeta>((res, rej) => {
    resolveMeta = res
    rejectMeta = rej
  })
  // 没人 await meta 时不要抛未捕获拒绝
  meta.catch(() => {})

  const finished = (async (): Promise<string> => {
    if (isDemoMode) {
      const err = aiUnavailable()
      errorFns.forEach((fn) => fn(err))
      rejectMeta(err)
      return ''
    }

    try {
      const res = await fetch(apiUrl('/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({
          mode: input.mode,
          story_ids: input.storyIds ?? [],
          element_ids: input.elementIds ?? [],
          instruction: input.instruction ?? '',
          temperature: input.temperature ?? null,
        }),
        signal: controller.signal,
      })

      if (!res.ok || !res.body) {
        if (res.status === 401) {
          const err = new DataError(AUTH_REQUIRED_MESSAGE, AUTH_ERROR_CODE, 401)
          errorFns.forEach((fn) => fn(err))
          rejectMeta(err)
          return ''
        }
        let code = `http_${res.status}`
        let message = `生成失败（${res.status}）`
        try {
          const body = (await res.json()) as { code?: string; message?: string }
          if (body.code) code = body.code
          if (body.message) message = body.message
        } catch {
          // 非 JSON 错误体
        }
        const err = new DataError(message, code, res.status)
        errorFns.forEach((fn) => fn(err))
        rejectMeta(err)
        return ''
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let pending = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        pending += decoder.decode(value, { stream: true })

        // SSE 以空行分隔事件
        let sep = pending.indexOf('\n\n')
        while (sep !== -1) {
          const rawEvent = pending.slice(0, sep)
          pending = pending.slice(sep + 2)
          sep = pending.indexOf('\n\n')

          let eventName = 'message'
          const dataLines: string[] = []
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim()
            else if (line.startsWith('data: ')) dataLines.push(line.slice(6))
          }
          if (dataLines.length === 0) continue

          let payload: Record<string, unknown>
          try {
            payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>
          } catch {
            continue
          }

          if (eventName === 'meta') {
            resolveMeta({
              runId: String(payload.runId),
              model: String(payload.model),
              promptVersion: String(payload.promptVersion),
              temperature: Number(payload.temperature),
              maxTokens: Number(payload.maxTokens),
              mode: String(payload.mode),
            })
          } else if (eventName === 'delta') {
            const text = String(payload.text ?? '')
            buffer += text
            deltaFns.forEach((fn) => fn(text))
          } else if (eventName === 'done') {
            doneFns.forEach((fn) =>
              fn({ chars: Number(payload.chars), durationMs: Number(payload.durationMs) }),
            )
          } else if (eventName === 'error') {
            errorFns.forEach((fn) =>
              fn(new DataError(String(payload.message), String(payload.code), 502)),
            )
          }
        }
      }
      return buffer
    } catch (err) {
      // 主动停止会走到这里（AbortError），不算错误
      if (stopped) return buffer
      const e =
        err instanceof DataError
          ? err
          : new DataError('连不上生成接口，检查后端是否在运行。', 'network_error')
      errorFns.forEach((fn) => fn(e))
      rejectMeta(e)
      return buffer
    }
  })()

  return {
    meta,
    onDelta: (fn) => deltaFns.push(fn),
    onDone: (fn) => doneFns.push(fn),
    onError: (fn) => errorFns.push(fn),
    stop: () => {
      stopped = true
      controller.abort()
    },
    finished,
  }
}

/* ---------------- 保存生成结果 ---------------- */

export interface SaveGenerationResult {
  storyId: string
  title: string
  aiModel: string | null
}

export async function saveGeneration(
  runId: string,
  payload: { title: string; summary?: string; tags?: string[] },
): Promise<SaveGenerationResult> {
  const w = await request<{ id: string; title: string; ai_model: string | null }>(
    `/generate/${runId}/save`,
    { method: 'POST', body: JSON.stringify(payload) },
  )
  return { storyId: w.id, title: w.title, aiModel: w.ai_model }
}

export interface GenerationRun {
  id: string
  mode: string
  status: string
  output: string
  model: string
  promptVersion: string
  storyId: string | null
  error: string | null
}

export async function getGenerationRun(runId: string): Promise<GenerationRun> {
  const w = await request<{
    id: string
    mode: string
    status: string
    output: string
    model: string
    prompt_version: string
    story_id: string | null
    error: string | null
  }>(`/generate/${runId}`)
  return {
    id: w.id,
    mode: w.mode,
    status: w.status,
    output: w.output,
    model: w.model,
    promptVersion: w.prompt_version,
    storyId: w.story_id,
    error: w.error,
  }
}
