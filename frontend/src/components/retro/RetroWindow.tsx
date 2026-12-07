import type { ReactNode } from 'react'
import { HairlineRule, SerifHeading } from '../editorial/EditorialPrimitives'

type RetroWindowProps = {
  title: string
  children: ReactNode
  className?: string
  bodyClassName?: string
}

/**
 * 纸墨编辑部主卡片容器：
 * 自动将「中文标题 / ENGLISH SUBTITLE」拆分为思源宋体主标题 + 等宽英文眉标 + 1px 舒展细线。
 */
export default function RetroWindow({
  title,
  children,
  className,
  bodyClassName,
}: RetroWindowProps) {
  const parts = title.split(' / ')
  const hasSplit = parts.length === 2 && /^[A-Z0-9\s_-]+$/.test(parts[1].trim())
  const primaryTitle = hasSplit ? parts[0].trim() : title
  const eyebrow = hasSplit ? parts[1].trim() : null

  return (
    <section className={['kc-window', className].filter(Boolean).join(' ')}>
      <header className="kc-window-head">
        {eyebrow && <p className="kc-window-eyebrow">{eyebrow}</p>}
        <SerifHeading as="h1" className="kc-window-title">
          {primaryTitle}
        </SerifHeading>
        <HairlineRule className="kc-window-rule" />
      </header>
      <div className={['kc-window-body', bodyClassName].filter(Boolean).join(' ')}>{children}</div>
    </section>
  )
}
