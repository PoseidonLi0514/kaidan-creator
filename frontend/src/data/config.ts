/**
 * 数据层运行时配置。只读环境变量，任何密钥都不进前端。
 */

import type { DataMode } from './types'

function readMode(): DataMode {
  const raw = (import.meta.env?.VITE_DATA_MODE ?? '').trim().toLowerCase()
  if (raw === 'backend' || raw === 'rest' || raw === 'api') return 'backend'
  return 'demo'
}

/** 去掉末尾斜杠，避免拼出 //api/stories */
function normalizeBase(raw: string): string {
  const v = raw.trim()
  if (!v) return ''
  return v.replace(/\/+$/, '')
}

export const DATA_MODE: DataMode = readMode()

/**
 * 接口根地址。留空表示同源（开发期由 Vite proxy 转发 /api）。
 * 例：VITE_API_BASE=http://127.0.0.1:8000
 */
export const API_BASE: string = normalizeBase(import.meta.env?.VITE_API_BASE ?? '')

/** 拼出完整接口地址，统一在这里处理同源与跨源两种情况。 */
export function apiUrl(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`
  return API_BASE ? `${API_BASE}${p}` : p
}

export const DEMO_MODE_LABEL = '演示模式 · 数据只存在这台浏览器里'
export const BACKEND_MODE_LABEL = '后端模式 · 数据来自 API'
