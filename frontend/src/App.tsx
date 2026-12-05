import { Suspense, lazy, useEffect, useState } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import SiteHeader from './components/retro/SiteHeader'
import SideNavigation from './components/retro/SideNavigation'
import StatusBar from './components/retro/StatusBar'
import ArchivePage from './pages/ArchivePage'
import CreatePage from './pages/CreatePage'
import DataPage from './pages/DataPage'
import HomePage from './pages/HomePage'
import MapPage from './pages/MapPage'
import NotFoundPage from './pages/NotFoundPage'
import PrototypePage from './pages/PrototypePage'
import SettingsPage from './pages/SettingsPage'
import StoryDetailPage from './pages/StoryDetailPage'
import { useAppStore } from './store/useAppStore'
import { repository, isDemoMode } from './data'

// 关系图谱带着 @xyflow/react，体积不小，单独拆成一个包按需加载
const GraphPage = lazy(() => import('./pages/GraphPage'))

function App() {
  const setBackendStatus = useAppStore((s) => s.setBackendStatus)
  const location = useLocation()

  /* 窄屏下目录是抽屉：换页自动收回，别让抽屉盖住新页面 */
  const [navOpen, setNavOpen] = useState(false)
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname])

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
    <div className="kc-shell">
      <SiteHeader onToggleNav={() => setNavOpen((prev) => !prev)} />

      <div className="kc-shell-body">
        <SideNavigation open={navOpen} onClose={() => setNavOpen(false)} />

        <main className="kc-content">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/archive" element={<ArchivePage />} />
            <Route path="/archive/:id" element={<StoryDetailPage />} />
            <Route path="/create" element={<CreatePage />} />
            <Route path="/map" element={<MapPage />} />
            <Route
              path="/graph"
              element={
                <Suspense fallback={<p className="kc-empty">图谱加载中…</p>}>
                  <GraphPage />
                </Suspense>
              }
            />
            <Route path="/data" element={<DataPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/prototype" element={<PrototypePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
      </div>

      <StatusBar />
    </div>
  )
}

export default App
