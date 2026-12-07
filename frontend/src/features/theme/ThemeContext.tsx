import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import {
  type CrayonStrand,
  MOON_CLIP_PATH_D,
  MOON_STRANDS,
  SUN_STRANDS,
} from './delineate-strands'

export type ThemeMode = 'day' | 'night'

interface ThemeContextValue {
  theme: ThemeMode
  toggleTheme: () => void
  setTheme: (next: ThemeMode) => void
}

const STORAGE_KEY = 'kaidan-creator-theme'
const FILM_FPS = 24

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme
    if (attr === 'day' || attr === 'night') {
      return attr
    }
  }
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'day' || stored === 'night') {
      return stored
    }
  } catch {}
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    !window.matchMedia('(prefers-color-scheme: light)').matches
  ) {
    return 'night'
  }
  return 'day'
}

function applyDomTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = mode
  root.classList.toggle('dark', mode === 'night')
}

function prefersCalmMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 复刻 delineate 24fps 胶片手绘帧步进器：
 * 让蜡笔每一笔线条按固定 24 帧节拍同步绘制。
 */
function playCrayonFilm(element: HTMLElement) {
  if (typeof element.getAnimations !== 'function') return
  const strands = element
    .getAnimations({ subtree: true })
    .filter((anim) => anim.timeline === document.timeline)
  if (!strands.length) return

  for (const anim of strands) {
    anim.pause()
  }
  const start = performance.now()
  const end = Math.max(
    ...strands.map((anim) => Number(anim.effect?.getComputedTiming().endTime ?? 0)),
  )
  let shown = -1

  const step = (now: number) => {
    const frameIndex = Math.floor(((now - start) / 1000) * FILM_FPS)
    if (frameIndex !== shown) {
      shown = frameIndex
      const currentMs = Math.min(end, (frameIndex * 1000) / FILM_FPS)
      for (const anim of strands) {
        anim.currentTime = currentMs
      }
    }
    if ((frameIndex * 1000) / FILM_FPS < end) {
      requestAnimationFrame(step)
    } else {
      for (const anim of strands) {
        anim.finish()
      }
    }
  }
  requestAnimationFrame(step)
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => {
    finished: Promise<void>
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme)

  useEffect(() => {
    applyDomTheme(theme)
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.add('is-ready')
      })
    })
    return () => cancelAnimationFrame(id)
  }, [theme])

  const commitTheme = useCallback((next: ThemeMode) => {
    const apply = () => {
      applyDomTheme(next)
      setThemeState(next)
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch {}
    }

    const doc = document as ViewTransitionDocument
    if (typeof doc.startViewTransition === 'function' && !prefersCalmMotion()) {
      document.documentElement.dataset.vt = 'theme'
      doc
        .startViewTransition(apply)
        .finished.catch(() => {})
        .finally(() => {
          delete document.documentElement.dataset.vt
        })
    } else {
      apply()
    }
  }, [])

  const toggleTheme = useCallback(() => {
    commitTheme(theme === 'day' ? 'night' : 'day')
  }, [commitTheme, theme])

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme: commitTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    return {
      theme: 'day',
      toggleTheme: () => {},
      setTheme: () => {},
    }
  }
  return ctx
}

function renderStrand(strand: CrayonStrand, index: number) {
  const style = {
    '--d': strand.delay,
    '--t': strand.dur,
  } as CSSProperties

  return (
    <path
      key={index}
      d={strand.d}
      pathLength={1}
      className={strand.cls}
      strokeWidth={strand.sw}
      strokeOpacity={strand.so}
      style={style}
    />
  )
}

/**
 * Delineate 右下角悬浮手绘蜡笔日月切换按钮
 */
export function DelineateThemeFab() {
  const { theme, toggleTheme } = useTheme()
  const btnRef = useRef<HTMLButtonElement>(null)
  const settleTimerRef = useRef<number>(0)
  const moonClipId = useId().replace(/:/g, '')

  const triggerDraw = useCallback(() => {
    const el = btnRef.current
    if (!el) return
    window.clearTimeout(settleTimerRef.current)
    if (prefersCalmMotion()) {
      el.classList.remove('is-drawing')
      el.classList.add('is-drawn')
      return
    }
    if (el.classList.contains('is-drawing')) return
    el.classList.remove('is-drawn')
    void el.offsetWidth
    el.classList.add('is-drawing')
    playCrayonFilm(el)
    settleTimerRef.current = window.setTimeout(() => {
      el.classList.remove('is-drawing')
      el.classList.add('is-drawn')
    }, 1150)
  }, [])

  useEffect(() => {
    triggerDraw()
    return () => window.clearTimeout(settleTimerRef.current)
  }, [triggerDraw])

  const isNight = theme === 'night'

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={() => {
        toggleTheme()
        requestAnimationFrame(() => triggerDraw())
      }}
      onPointerEnter={triggerDraw}
      aria-label={isNight ? '切换至浅色模式' : '切换至深色模式'}
      className="delineate-fab draw is-drawn"
    >
      <svg className="wax icon icon--sun" viewBox="0 0 160 160" aria-hidden="true">
        <g>{SUN_STRANDS.map(renderStrand)}</g>
      </svg>

      <svg className="wax icon icon--moon" viewBox="0 0 160 160" aria-hidden="true">
        <defs>
          <clipPath id={moonClipId}>
            <path clipRule="evenodd" d={MOON_CLIP_PATH_D} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${moonClipId})`}>{MOON_STRANDS.map(renderStrand)}</g>
      </svg>

      <span className="delineate-tip" aria-hidden="true">
        {isNight ? '浅色 · Day' : '深色 · Night'}
      </span>
    </button>
  )
}

/**
 * Delineate 顶栏胶囊轨道切换器（与悬浮蜡笔按钮状态完全同步）
 */
export function DelineateThemePill() {
  const { theme, toggleTheme } = useTheme()
  const isNight = theme === 'night'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isNight}
      aria-label={isNight ? '切换至浅色模式' : '切换至深色模式'}
      onClick={toggleTheme}
      className="delineate-pill-toggle"
    >
      <span className="delineate-toggle-track">
        <span className="delineate-toggle-knob" />
        <svg className="delineate-pill-sun" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="2.8" />
          <path d="M8 1.6v1.3M8 13.1v1.3M1.6 8h1.3M13.1 8h1.3M3.5 3.5l.9.9M11.6 11.6l.9.9M3.5 12.5l.9-.9M11.6 4.4l.9-.9" />
        </svg>
        <svg className="delineate-pill-moon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M13.6 10.1A6 6 0 0 1 5.9 2.4a6 6 0 1 0 7.7 7.7z" />
        </svg>
      </span>
    </button>
  )
}
