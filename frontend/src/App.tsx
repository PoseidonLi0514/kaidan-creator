import { useEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import { useAppStore } from './store/useAppStore'

const STATUS_TEXT: Record<string, string> = {
  unknown: '检测中',
  connected: '后端已连接',
  disconnected: '后端未连接',
}

function App() {
  const backendStatus = useAppStore((s) => s.backendStatus)
  const setBackendStatus = useAppStore((s) => s.setBackendStatus)

  useEffect(() => {
    // 探活失败不算错误：GitHub Pages 上没有后端，属预期状态。
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data) => setBackendStatus('connected', data.version ?? null))
      .catch(() => setBackendStatus('disconnected'))
    return () => controller.abort()
  }, [setBackendStatus])

  return (
    <div className="min-h-full bg-neutral-950 text-neutral-200">
      <header className="border-b border-neutral-800">
        <nav className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
          <Link to="/" className="text-sm tracking-[0.2em] text-neutral-100 uppercase">
            Kaidan Creator
          </Link>
          <Link to="/archive" className="text-sm text-neutral-400 hover:text-neutral-100">
            档案馆
          </Link>
          <Link to="/map" className="text-sm text-neutral-400 hover:text-neutral-100">
            探索地图
          </Link>
          <span className="ml-auto text-xs text-neutral-500">
            {STATUS_TEXT[backendStatus]}
          </span>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-12">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  )
}

export default App
