import type { InputHTMLAttributes } from 'react'

type RetroInputProps = InputHTMLAttributes<HTMLInputElement> & {
  className?: string
}

/**
 * 纸墨圆角输入框：复刻 xdsec-sso field-shell 质感（surface 静息底 + 聚焦普鲁士蓝环绕光晕）。
 */
export default function RetroInput({ className, ...rest }: RetroInputProps) {
  return <input className={['kc-input', className].filter(Boolean).join(' ')} {...rest} />
}
