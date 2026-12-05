/**
 * 访问令牌（可选）。
 *
 * 后端 API_TOKEN 非空时，/api/* 一律要求 Authorization: Bearer <token>；
 * 留空时后端放行全部请求，这里读到空串就什么头都不发，行为和以前完全一样。
 *
 * 为什么只存 sessionStorage：
 * - 不进构建产物。它由用户在设置页运行时写入，不经过 import.meta.env，
 *   所以公开站点打包出去的文件里永远搜不到令牌（VITE_ 开头的变量会被打进产物，不能用）。
 * - 关掉标签页就失效。一个做过演示的浏览器不会把令牌留给下一个访客。
 * - 不进 localStorage（那是长期的、跟设备走的）、不进 URL（会进历史记录和服务端日志）。
 */

import { DataError } from './types'

/** 存储键名。验收时 sessionStorage 里应该只有这一个键。 */
export const API_TOKEN_KEY = 'kaidan.apiToken'

/** 401 一律用这个 code，页面据此区分「没填令牌」和「后端挂了」。 */
export const AUTH_ERROR_CODE = 'unauthorized'

/** 页面统一展示这句话，措辞固定，落点固定在设置页。 */
export const AUTH_REQUIRED_MESSAGE = '需要访问令牌，去设置页填写。'

/**
 * 读令牌。隐私模式或沙箱里 sessionStorage 可能直接抛错，
 * 一律按「没有令牌」处理：这时请求会照常发出去，由后端决定给不给。
 */
export function readApiToken(): string {
  try {
    return globalThis.sessionStorage?.getItem(API_TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * 写令牌（空串等于清除）。返回是否真的落地了：
 * 浏览器不允许 sessionStorage 时不返回假成功，页面要如实显示「没存进去」。
 */
export function saveApiToken(value: string): boolean {
  const v = value.trim()
  try {
    if (v) globalThis.sessionStorage.setItem(API_TOKEN_KEY, v)
    else globalThis.sessionStorage.removeItem(API_TOKEN_KEY)
  } catch {
    return false
  }
  return readApiToken() === v
}

/** 清除令牌。未落地也算清除成功——目标状态就是「没有令牌」。 */
export function clearApiToken(): void {
  try {
    globalThis.sessionStorage?.removeItem(API_TOKEN_KEY)
  } catch {
    // 拿不到 sessionStorage 时本来就没有令牌可清
  }
}

/**
 * 已保存状态的掩码文案：只露前 4 位，后面固定四个星号，绝不回显完整值。
 * 令牌短到 8 位以下时连前 4 位都不露——那种长度露一半就没什么剩下。
 */
export function maskApiToken(value: string): string {
  const v = value.trim()
  if (!v) return ''
  if (v.length < 8) return '已保存（令牌较短，前 4 位也不外显）'
  return `已保存（前 4 位 ${v.slice(0, 4)} ****）`
}

/** 请求头。令牌为空返回空对象，调用方直接展开即可。 */
export function authHeader(): Record<string, string> {
  const token = readApiToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/**
 * 这是不是「缺令牌 / 令牌不对」这一类错误。
 * 同时认 status 401 和 code unauthorized：后端将来改状态码也还能认出来。
 */
export function isUnauthorizedError(err: unknown): boolean {
  if (err instanceof DataError) {
    return err.status === 401 || err.code === AUTH_ERROR_CODE
  }
  if (err && typeof err === 'object') {
    const e = err as { status?: unknown; code?: unknown }
    return e.status === 401 || e.code === AUTH_ERROR_CODE
  }
  return false
}
