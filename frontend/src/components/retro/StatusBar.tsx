import { isDemoMode } from '../../data'
import { useAppStore, type BackendStatus } from '../../store/useAppStore'

const STATUS_TEXT: Record<BackendStatus, string> = {
  unknown: '检测中',
  connected: '已连接',
  disconnected: '未连接',
}

/**
 * 底部状态栏：仅显示后端连接与数据模式等真实运行状态。
 */
export default function StatusBar() {
  const backendStatus = useAppStore((s) => s.backendStatus)

  return (
    <footer className="kc-statusbar">
      <div className="kc-statusbar-inner">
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
          模式 <b>{isDemoMode ? '演示模式（浏览器本地）' : '后端模式'}</b>
        </span>
      </div>
    </footer>
  )
}
