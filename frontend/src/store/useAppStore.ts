import { create } from 'zustand'

export type BackendStatus = 'unknown' | 'connected' | 'disconnected'

interface AppState {
  backendStatus: BackendStatus
  backendVersion: string | null
  setBackendStatus: (status: BackendStatus, version?: string | null) => void
}

/**
 * 全局应用状态。阶段 B 只放后端连通性，用于验证 Zustand 接线。
 * 阶段 C 起地图、档案馆、选中节点等状态都进这里。
 */
export const useAppStore = create<AppState>((set) => ({
  backendStatus: 'unknown',
  backendVersion: null,
  setBackendStatus: (backendStatus, backendVersion = null) =>
    set({ backendStatus, backendVersion }),
}))
