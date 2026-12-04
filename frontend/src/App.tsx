import { useEffect } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import ArchivePage from './pages/ArchivePage'
import CreatePage from './pages/CreatePage'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import SettingsPage from './pages/SettingsPage'
import StoryDetailPage from './pages/StoryDetailPage'
import { useAppStore } from './store/useAppStore'
import { repository, isDemoMode } from './data'

const STATUS_TEXT: Record<string, string> = {
  unknown: '检测中',
  connected: '后端已连接',
  disconnected: '后端未连接',
}

function App() {
  const backendStatus = useAppStore((s) => s.backendStatus)
  const setBackendStatus = useAppStore((s) => s.setBackendStatus)

  useEffect(() => {
    // 探活失败不算错误：演示模式与 GitHub Pages 上没有后端，属预期状态。
    if (isDemoMode) {
      setBackendStatus('disconnected')
      return
    }
    const controller = new AbortController()
    repository
      .ping()
      .then((ok) => setBackendStatus(ok ? 'connected' : 'disconnected'))
      .catch(() => setBackendStatus('disconnected'))
    return () => controller.abort()
  }, [setBackendStatus])

  return (
    <div className="flex min-h-full flex-col bg-neutral-950 text-neutral-200">
      <header className="border-b border-neutral-800">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4">
          <Link to="/" className="text-sm tracking-[0.2em] text-neutral-100 uppercase">
            Kaidan Creator
          </Link>
          <Link to="/archive" className="text-sm text-neutral-400 hover:text-neutral-100">
            档案馆
          </Link>
          <Link to="/create" className="text-sm text-neutral-400 hover:text-neutral-100">
            AI 创作
          </Link>
          <Link to="/map" className="text-sm text-neutral-500 hover:text-neutral-300">
            探索地图
          </Link>
          <Link to="/settings" className="text-sm text-neutral-400 hover:text-neutral-100">
            设置
          </Link>
          <div className="ml-auto flex items-center gap-3 text-xs text-neutral-500">
            {isDemoMode && (
              <span className="border border-amber-800/70 px-1.5 py-0.5 text-[10px] tracking-wider text-amber-300">
                演示模式
              </span>
            )}
            <span>{STATUS_TEXT[backendStatus]}</span>
          </div>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/archive" element={<ArchivePage />} />
          <Route path="/archive/:id" element={<StoryDetailPage />} />
          <Route path="/create" element={<CreatePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="border-t border-neutral-900 px-6 py-4 text-center text-[11px] text-neutral-700">
        Kaidan Creator · 原文永不被 AI 结果覆盖
      </footer>
    </div>
  )
}

export default App
