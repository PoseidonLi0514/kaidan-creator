import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BrandMark,
  HairlineRule,
  SerifHeading,
  TextAction,
} from '../components/editorial/EditorialPrimitives'
import WelcomeEntrance from '../components/retro/WelcomeEntrance'
import { DelineateThemeFab } from '../features/theme/ThemeContext'
import { useAppStore } from '../store/useAppStore'
import './welcome.css'

export default function WelcomePage() {
  const navigate = useNavigate()
  const stories = useAppStore((state) => state.stories)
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

  return (
    <div className={`kc-welcome${isEntering ? ' is-entering' : ''}`}>
      <header className="kc-welcome-header">
        <BrandMark to="/home" />
      </header>

      <main className="kc-welcome-main">
        <div className="kc-welcome-stage">
          <div className="kc-welcome-visual">
            <WelcomeEntrance isEntering={isEntering} />
          </div>

          <section className="kc-welcome-copy" aria-label="未知现象档案馆">
            <SerifHeading as="h1" className="kc-welcome-heading">
              未知现象档案馆
            </SerifHeading>
            <HairlineRule className="kc-welcome-rule" />
            <p className="kc-welcome-description">
              收录、整理并探索怪谈与它们之间的关联。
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
              <span className="btn-key-label">进入探索地图</span>
              <span className="btn-key-spinner" aria-hidden="true" />
            </button>

            <div className="kc-welcome-secondary">
              <TextAction to="/home" tone="ink">
                进入档案索引 →
              </TextAction>
              {stories.length > 0 && (
                <span className="kc-welcome-count">已收录 {stories.length} 则</span>
              )}
            </div>
          </div>
        </div>
      </main>

      <div className="kc-welcome-spacer" aria-hidden="true" />

      <DelineateThemeFab />
    </div>
  )
}
