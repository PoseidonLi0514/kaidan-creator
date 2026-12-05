import type { ButtonHTMLAttributes } from 'react'
import { Button } from '@react95/core'

type RetroButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  className?: string
}

/**
 * 复古按钮：React95 Button + 暗色 token。
 *
 * 不传 type 时默认 button，避免在表单外误触发提交。
 */
export default function RetroButton({ className, type, children, ...rest }: RetroButtonProps) {
  return (
    <Button
      type={type ?? 'button'}
      className={['kc-btn', className].filter(Boolean).join(' ')}
      {...rest}
    >
      {children}
    </Button>
  )
}
