import { useLocation } from 'react-router-dom'
import { isDemoMode } from '../../data'
import { useAppStore, type BackendStatus } from '../../store/useAppStore'
import { NAV_ITEMS } from './SideNavigation'

const STATUS_TEXT: Record<BackendStatus, string> = {
  unknown: '检测中',
  connected: '已连接',
  disconnected: '未连接',
}

/** 目录之外、但确实存在的路由，状态栏里给个人话的名字 */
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
 * 底部状态栏：当前栏目、路径、后端状态、数据模式。
 *
 * 这里刻意不放时钟或任何随时间变化的内容：状态栏在每个页面都在，
 * 而 /map 的验收要求「刷新前后截图逐字节一致」，一个跳动的时钟会直接打破它。
 * 系统时间只出现在首页的档案索引里。
 */
export default function StatusBar() {
  const { pathname } = useLocation()
  const backendStatus = useAppStore((s) => s.backendStatus)

  return (
    <footer className="kc-statusbar">
      <span>
        栏目 <b>{labelOf(pathname)}</b>
      </span>
      <span>
        路径 <b>{pathname}</b>
      </span>
      <span>
        后端 <b>{STATUS_TEXT[backendStatus]}</b>
      </span>
      <span>
        模式 <b>{isDemoMode ? 'DEMO' : 'BACKEND'}</b>
      </span>
    </footer>
  )
}
