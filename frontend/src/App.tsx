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
import SettingsPage from './pages/SettingsPage'
import StoryDetailPage from './pages/StoryDetailPage'
import WelcomePage from './pages/WelcomePage'
import { useAppStore } from './store/useAppStore'
import { repository, isDemoMode } from './data'

// 关系图谱带着 @xyflow/react，体积不小，单独拆成一个包按需加载
const GraphPage = lazy(() => import('./pages/GraphPage'))
// 原型验证页仅在本地开发态挂载，避免打进生产路由
const PrototypePage = import.meta.env.DEV ? lazy(() => import('./pages/PrototypePage')) : null

function App() {
  const setBackendStatus = useAppStore((s) => s.setBackendStatus)
  const location = useLocation()

  /* 窄屏下目录是抽屉：记录展开时的路径，换页自动失效并收起 */
  const [navOpenForPath, setNavOpenForPath] = useState<string | null>(null)
  const navOpen = navOpenForPath === location.pathname

  useEffect(() => {
    // 探活失败不算错误：演示模式与 GitHub Pages 上没有后端，属预期状态。
    if (isDemoMode) {
      setBackendStatus('disconnected')
      return
    }
    let alive = true
    repository
      .ping()
      .then((ok) => {
        if (alive) setBackendStatus(ok ? 'connected' : 'disconnected')
      })
      .catch(() => {
        if (alive) setBackendStatus('disconnected')
      })
    return () => {
      alive = false
    }
  }, [setBackendStatus])

  const pages = (
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/home" element={<HomePage />} />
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
      {PrototypePage && (
        <Route
          path="/prototype"
          element={
            <Suspense fallback={<p className="kc-empty">加载中…</p>}>
              <PrototypePage />
            </Suspense>
          }
        />
      )}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )

  if (location.pathname === '/') return pages

  return (
    <div className="kc-shell">
      <SiteHeader
        navOpen={navOpen}
        onToggleNav={() =>
          setNavOpenForPath((prev) => (prev === location.pathname ? null : location.pathname))
        }
      />

      <div className="kc-shell-body">
        <SideNavigation open={navOpen} onClose={() => setNavOpenForPath(null)} />

        <main className="kc-content">
          <div className="kc-content-inner">{pages}</div>
        </main>
      </div>

      <StatusBar />
    </div>
  )
}

export default App
