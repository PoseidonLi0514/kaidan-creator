import { Link, Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'

function App() {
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
