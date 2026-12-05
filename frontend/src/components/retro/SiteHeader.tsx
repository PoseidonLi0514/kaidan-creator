import { TitleBar } from '@react95/core'
import RetroButton from './RetroButton'
import TitleBarControls from './TitleBarControls'

type SiteHeaderProps = {
  title?: string
  /** 窄屏下打开目录抽屉 */
  onToggleNav?: () => void
}

/**
 * 全站顶部标题栏。占满整行，不做居中容器。
 *
 * 窄屏时左侧多一个「≡」按钮，用来开目录抽屉（桌面端是常驻左栏）。
 */
export default function SiteHeader({ title = 'KAIDAN-CREATOR', onToggleNav }: SiteHeaderProps) {
  return (
    <header className="kc-header">
      <TitleBar
        title={title}
        active
        className="kc-titlebar"
        icon={
          onToggleNav ? (
            <RetroButton
              className="kc-nav-toggle"
              onClick={onToggleNav}
              aria-label="打开目录"
              aria-expanded={false}
            >
              ≡
            </RetroButton>
          ) : undefined
        }
      >
        <TitleBarControls />
      </TitleBar>
    </header>
  )
}
