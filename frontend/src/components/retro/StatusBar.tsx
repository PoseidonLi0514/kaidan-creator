import { useLocation } from 'react-router-dom'
import { isDemoMode } from '../../data'
import { useAppStore, type BackendStatus } from '../../store/useAppStore'
import { NAV_ITEMS } from './navItems'

const STATUS_TEXT: Record<BackendStatus, string> = {
  unknown: '检测中',
  connected: '已连接',
  disconnected: '未连接',
}

const EXTRA_LABEL: Record<string, string> = {
  '/prototype': 'PROTOTYPE',
}

function labelOf(pathname: string): string {
  const hit = NAV_ITEMS.find((item) => item.path === pathname)
  if (hit) return hit.label
  if (EXTRA_LABEL[pathname]) return EXTRA_LABEL[pathname]
  if (pathname.startsWith('/archive/')) return 'ARCHIVE / 详情'
  return '—'
}

/**
 * 底部静谧细线状态栏（无动态时钟，保持 /map 刷新前后截图确定性）。
 */
export default function StatusBar() {
  const { pathname } = useLocation()
  const backendStatus = useAppStore((s) => s.backendStatus)

  return (
    <footer className="kc-statusbar">
      <div className="kc-statusbar-inner">
        <span>
          栏目 <b>{labelOf(pathname)}</b>
        </span>
        <span>
          路径 <b>{pathname}</b>
        </span>
        <span className="kc-status-pill">
          <i
            className={
              backendStatus === 'connected'
                ? 'kc-status-dot kc-status-dot-ok'
                : 'kc-status-dot'
            }
            aria-hidden="true"
          />
          后端 <b>{STATUS_TEXT[backendStatus]}</b>
        </span>
        <span>
          模式 <b>{isDemoMode ? 'DEMO' : 'BACKEND'}</b>
        </span>
      </div>
    </footer>
  )
}
