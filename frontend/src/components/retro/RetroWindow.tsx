import type { ReactNode } from 'react'
import { HairlineRule, SerifHeading } from '../editorial/EditorialPrimitives'

type RetroWindowProps = {
  title: string
  children: ReactNode
  className?: string
  bodyClassName?: string
}

/**
 * 纸墨主卡片容器：仅展示直接传递信息的衬线主标题与 1px 细分割线，不附带装饰性英文眉标。
 */
export default function RetroWindow({
  title,
  children,
  className,
  bodyClassName,
}: RetroWindowProps) {
  return (
    <section className={['kc-window', className].filter(Boolean).join(' ')}>
      <header className="kc-window-head">
        <SerifHeading as="h1" className="kc-window-title">
          {title}
        </SerifHeading>
        <HairlineRule className="kc-window-rule" />
      </header>
      <div className={['kc-window-body', bodyClassName].filter(Boolean).join(' ')}>{children}</div>
    </section>
  )
}
