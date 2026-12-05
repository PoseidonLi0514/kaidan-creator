import type { ReactNode } from 'react'
import { Frame, TitleBar } from '@react95/core'
import TitleBarControls from './TitleBarControls'

type RetroWindowProps = {
  title: string
  children: ReactNode
  className?: string
  bodyClassName?: string
}

/**
 * 复古窗口：外框 + 标题栏 + 内容区。
 *
 * 外框的凹凸边来自 retro.css 的 --r95-shadow-out（内层 1px 亮/暗边 + 外层 1px 描边）。
 * 间距一律由 retro.css 的类控制，不用 Tailwind 工具类 —— React95 的样式在
 * `react95` layer 里，工具类压不过它，模版第四节第 5 条也要求不加 !important。
 */
export default function RetroWindow({
  title,
  children,
  className,
  bodyClassName,
}: RetroWindowProps) {
  return (
    <Frame className={['kc-window', className].filter(Boolean).join(' ')}>
      <TitleBar title={title} active className="kc-titlebar">
        <TitleBarControls />
      </TitleBar>
      <div className={['kc-window-body', bodyClassName].filter(Boolean).join(' ')}>{children}</div>
    </Frame>
  )
}
