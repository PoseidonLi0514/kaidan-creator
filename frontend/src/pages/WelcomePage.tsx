import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import WelcomeEntrance from '../components/retro/WelcomeEntrance'
import { isDemoMode } from '../data'
import { storyCodes } from '../lib/storyCode'
import { useAppStore } from '../store/useAppStore'
import type { Story } from '../types/domain'
import './welcome.css'

function isNewerStory(candidate: Story, current: Story): boolean {
  if (candidate.createdAt !== current.createdAt) return candidate.createdAt > current.createdAt
  return candidate.id > current.id
}

export default function WelcomePage() {
  const navigate = useNavigate()
  const backendStatus = useAppStore((state) => state.backendStatus)
  const stories = useAppStore((state) => state.stories)
  const loading = useAppStore((state) => state.loading)
  const error = useAppStore((state) => state.error)
  const loadStories = useAppStore((state) => state.loadStories)
  const [isEntering, setIsEntering] = useState(false)
  const enteringRef = useRef(false)
  const timeoutRef = useRef<number | null>(null)

  useEffect(() => {
    void loadStories()
  }, [loadStories])

  /*
   * 入口页是深色的，但全站根元素是浅灰底、滚动条常驻。
   * 只在挂载期间给 <html> 挂一个标记，让根元素背景和滚动条跟着变深；
   * 卸载时摘掉，站内页面恢复原样。
   *
   * 不动 overflow / scrollbar-gutter：地图页依赖滚动条恒定占位来保证截图一致，
   * 这里只改颜色，不改宽度。
   */
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('kc-welcome-active')
    return () => root.classList.remove('kc-welcome-active')
  }, [])

  useEffect(
    () => () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
    },
    [],
  )

  const codes = useMemo(() => storyCodes(stories), [stories])
  const newestStory = useMemo(
    () =>
      stories.reduce<Story | null>(
        (newest, story) => (newest === null || isNewerStory(story, newest) ? story : newest),
        null,
      ),
    [stories],
  )
  const archiveNode = newestStory ? codes.get(newestStory.id) ?? 'KC-0000' : 'KC-0000'
  const systemStatus = isDemoMode
    ? 'DEMO'
    : backendStatus === 'connected'
      ? 'READY'
      : backendStatus === 'disconnected'
        ? 'API OFFLINE'
        : 'CHECKING'
  const archiveNodeStatus =
    loading && stories.length === 0
      ? 'CHECKING'
      : error && stories.length === 0
        ? 'UNAVAILABLE'
        : archiveNode

  const beginEntry = useCallback(() => {
    if (enteringRef.current) return
    enteringRef.current = true
    setIsEntering(true)
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 340
    timeoutRef.current = window.setTimeout(() => navigate('/map'), delay)
  }, [navigate])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' || event.repeat) return
      event.preventDefault()
      beginEntry()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [beginEntry])

  const archiveStatus =
    stories.length > 0
      ? `${stories.length} RECORDS`
      : loading
        ? 'CHECKING'
        : error
          ? 'UNAVAILABLE'
          : 'EMPTY'

  return (
    <div className={`kc-welcome${isEntering ? ' is-entering' : ''}`}>
      <header className="kc-welcome-header">
        <div className="kc-welcome-brand">
          <span>KAIDAN CREATOR</span>
          <span>UNKNOWN PHENOMENA ARCHIVE</span>
        </div>
        <div className="kc-welcome-telemetry" aria-label="档案馆状态">
          <p>
            <span>ARCHIVE NODE:</span>
            <strong>{archiveNodeStatus}</strong>
            {!loading && !error && !newestStory && <i>EMPTY</i>}
          </p>
          <p>
            <span>SYSTEM STATUS:</span>
            <strong>{systemStatus}</strong>
          </p>
        </div>
      </header>

      <main className="kc-welcome-main">
        <WelcomeEntrance isEntering={isEntering} />

        <section className="kc-welcome-title" aria-label="Kaidan Creator">
          <h1>KAIDAN CREATOR</h1>
          <p className="kc-welcome-subtitle">UNKNOWN PHENOMENA ARCHIVE</p>
          <p className="kc-welcome-chinese">未知现象档案馆</p>
          <p className="kc-welcome-description">在地图之外，还有尚未被记录的地方。</p>
          <p className="kc-welcome-translation">
            BEYOND THE MAP, SOMETHING REMAINS UNEXPLORED.
          </p>
        </section>

        <button
          className="kc-welcome-button"
          type="button"
          onClick={beginEntry}
          aria-disabled={isEntering}
        >
          <span>ENTER THE ARCHIVE</span>
          <small>PRESS ENTER TO CONTINUE</small>
        </button>
      </main>

      <footer className="kc-welcome-statusbar">
        <div className="kc-welcome-status">
          <span>ARCHIVE STATUS</span>
          <strong>{archiveStatus}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>DATA MODE</span>
          <strong>{isDemoMode ? 'DEMO' : 'BACKEND'}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>RECORD COUNT</span>
          <strong>{stories.length}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>VERSION</span>
          <strong>{__APP_VERSION__}</strong>
        </div>
      </footer>
    </div>
  )
}
