import type { ButtonHTMLAttributes } from 'react'

type RetroButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  className?: string
}

/**
 * 纸墨风格按钮：默认干净纸面 1px 描边，激活/主按钮（kc-btn-active / kc-btn-primary）切换为纯墨底反白。
 */
export default function RetroButton({ className, type, children, ...rest }: RetroButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      className={['kc-btn', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </button>
  )
}
