import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BrandMark,
  HairlineRule,
  SerifHeading,
  TextAction,
} from '../components/editorial/EditorialPrimitives'
import WelcomeEntrance from '../components/retro/WelcomeEntrance'
import { isDemoMode } from '../data'
import { DelineateThemeFab } from '../features/theme/ThemeContext'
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
  const archiveNode = newestStory ? (codes.get(newestStory.id) ?? 'KC-0000') : 'KC-0000'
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
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 480
    timeoutRef.current = window.setTimeout(() => navigate('/map'), delay)
  }, [navigate])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Enter' || event.repeat) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'A' || target.tagName === 'BUTTON')) return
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
        <BrandMark to="/home" />
        <div className="kc-welcome-telemetry" aria-label="档案馆状态">
          <p>
            <span>NODE</span>
            <strong>{archiveNodeStatus}</strong>
            {!loading && !error && !newestStory && <i>EMPTY</i>}
          </p>
          <p>
            <i
              className={
                backendStatus === 'connected'
                  ? 'kc-status-dot kc-status-dot-ok'
                  : 'kc-status-dot'
              }
              aria-hidden="true"
            />
            <span>STATUS</span>
            <strong>{systemStatus}</strong>
          </p>
        </div>
      </header>

      <main className="kc-welcome-main">
        <div className="kc-welcome-stage">
          <div className="kc-welcome-visual">
            <WelcomeEntrance isEntering={isEntering} />
          </div>

          <section className="kc-welcome-copy" aria-label="Kaidan Creator">
            <p className="kc-welcome-eyebrow">KAIDAN CREATOR · UNKNOWN PHENOMENA ARCHIVE</p>
            <SerifHeading as="h1" className="kc-welcome-heading">
              未知现象档案馆
            </SerifHeading>
            <HairlineRule className="kc-welcome-rule" />
            <p className="kc-welcome-description">
              在地图之外，还有尚未被记录的地方。
            </p>
            <p className="kc-welcome-translation">
              Beyond the map, something remains unexplored.
            </p>
          </section>

          <div className="kc-welcome-actions">
            <button
              type="button"
              onClick={beginEntry}
              disabled={isEntering}
              data-loading={isEntering ? 'true' : 'false'}
              className="btn-key kc-welcome-cta"
            >
              <span className="btn-key-label">进入档案馆</span>
              <span className="btn-key-spinner" aria-hidden="true" />
            </button>

            <div className="kc-welcome-secondary">
              <TextAction to="/home" tone="ink">
                浏览档案索引 →
              </TextAction>
              <span className="kc-welcome-kbd">按 Enter 继续</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="kc-welcome-statusbar">
        <div className="kc-welcome-status">
          <span>ARCHIVE</span>
          <strong>{archiveStatus}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>MODE</span>
          <strong>{isDemoMode ? 'DEMO' : 'BACKEND'}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>RECORDS</span>
          <strong>{stories.length}</strong>
        </div>
        <div className="kc-welcome-status">
          <span>VERSION</span>
          <strong>{__APP_VERSION__}</strong>
        </div>
      </footer>

      <DelineateThemeFab />
    </div>
  )
}
