import type { InputHTMLAttributes } from 'react'
import { Input } from '@react95/core'

type RetroInputProps = InputHTMLAttributes<HTMLInputElement> & {
  className?: string
}

/**
 * 复古输入框：React95 Input + 暗色 token。
 *
 * 下沉边来自 retro.css 的 --r95-shadow-input（上/左暗、下/右亮）。
 */
export default function RetroInput({ className, ...rest }: RetroInputProps) {
  return <Input className={['kc-input', className].filter(Boolean).join(' ')} {...rest} />
}
