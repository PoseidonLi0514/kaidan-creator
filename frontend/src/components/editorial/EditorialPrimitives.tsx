import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'

/**
 * 逐字模糊浮现的思源宋体 / Newsreader 细体主标题（复刻 xdsec-sso SerifHeading）
 */
export function SerifHeading({
  children,
  as = 'h1',
  ariaLabel,
  className = '',
}: {
  children: string
  as?: 'h1' | 'h2' | 'h3'
  ariaLabel?: string
  className?: string
}) {
  const Tag = as
  return (
    <Tag
      aria-label={ariaLabel ?? children}
      className={`kc-serif-heading ${className}`.trim()}
    >
      <span aria-hidden="true">
        {Array.from(children).map((glyph, index) => (
          <span
            key={index}
            style={{ '--glyph-i': index } as CSSProperties}
            className="stage-glyph"
          >
            {glyph === ' ' ? '\u00A0' : glyph}
          </span>
        ))}
      </span>
    </Tag>
  )
}

/**
 * 自左向右舒展的 1px 细分割线（复刻 xdsec-sso HairlineRule）
 */
export function HairlineRule({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`stage-rule kc-hairline ${className}`.trim()} />
}

/**
 * 网站品牌标识（对齐 xdsec-sso BrandMark 比例与字重）
 */
export function BrandMark({
  to = '/',
  compact = false,
}: {
  to?: string
  compact?: boolean
}) {
  return (
    <Link to={to} className="kc-brand-mark">
      <span className="kc-brand-seal" aria-hidden="true">
        <svg viewBox="0 0 28 28" fill="none">
          <rect x="2.5" y="2.5" width="23" height="23" rx="6" stroke="currentColor" strokeWidth="1.4" />
          <path d="M9 21.5L11.5 8.5L14 7L16.5 8.5L19 21.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="14" cy="14" r="1.7" fill="var(--petrol)" />
        </svg>
      </span>
      <span className="kc-brand-words">
        <span className={compact ? 'kc-brand-en kc-brand-en-sm' : 'kc-brand-en'}>KAIDAN</span>
        <span className={compact ? 'kc-brand-zh kc-brand-zh-sm' : 'kc-brand-zh'}>
          未知现象档案馆
        </span>
      </span>
    </Link>
  )
}

/**
 * 滑动底线的静谧文字操作链接/按钮（复刻 xdsec-sso TextAction）
 */
export function TextAction({
  to,
  onClick,
  tone = 'petrol',
  children,
  className = '',
}: {
  to?: string
  onClick?: () => void
  tone?: 'ink' | 'petrol' | 'pine'
  children: ReactNode
  className?: string
}) {
  const cls = `kc-text-action kc-text-action-${tone} ${className}`.trim()
  if (to) {
    return (
      <Link to={to} className={cls}>
        <span>{children}</span>
        <span aria-hidden="true" className="kc-text-action-line" />
      </Link>
    )
  }
  return (
    <button type="button" onClick={onClick} className={cls}>
      <span>{children}</span>
      <span aria-hidden="true" className="kc-text-action-line" />
    </button>
  )
}
