/**
 * 数据层入口。页面一律从这里拿 repository，不要直接 import 具体实现。
 */

import { API_BASE, DATA_MODE } from './config'
import { demoRepository } from './indexedDbRepository'
import { restRepository } from './restRepository'
import type { DataMode, StoryRepository } from './types'

export const repository: StoryRepository = DATA_MODE === 'backend' ? restRepository : demoRepository

export const dataMode: DataMode = DATA_MODE
export const apiBase: string = API_BASE
export const isDemoMode = dataMode === 'demo'

export * from './types'
export { DataError } from './types'
export {
  API_TOKEN_KEY,
  AUTH_ERROR_CODE,
  AUTH_REQUIRED_MESSAGE,
  authHeader,
  clearApiToken,
  isUnauthorizedError,
  maskApiToken,
  readApiToken,
  saveApiToken,
} from './apiToken'
