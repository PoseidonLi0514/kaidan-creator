import { TitleBar } from '@react95/core'
import TitleBarControls from './TitleBarControls'

type SiteHeaderProps = {
  title?: string
}

/**
 * 全站顶部标题栏。占满整行，不做居中容器。
 */
export default function SiteHeader({ title = 'KAIDAN-CREATOR' }: SiteHeaderProps) {
  return (
    <header className="kc-header">
      <TitleBar title={title} active className="kc-titlebar">
        <TitleBarControls />
      </TitleBar>
    </header>
  )
}
