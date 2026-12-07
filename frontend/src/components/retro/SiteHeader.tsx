import { BrandMark } from '../editorial/EditorialPrimitives'
import { DelineateThemePill } from '../../features/theme/ThemeContext'

type SiteHeaderProps = {
  title?: string
  /** 窄屏下打开目录抽屉 */
  onToggleNav?: () => void
  navOpen?: boolean
}

/**
 * 全站顶部导航栏：对齐 xdsec-sso 纸墨顶栏比例，左侧品牌标识，右侧 Delineate 日夜胶囊切换器。
 */
export default function SiteHeader({ onToggleNav, navOpen = false }: SiteHeaderProps) {
  return (
    <header className="kc-header">
      <div className="kc-header-inner">
        <div className="kc-header-left">
          {onToggleNav && (
            <button
              type="button"
              className="kc-nav-toggle"
              onClick={onToggleNav}
              aria-label="打开目录"
              aria-expanded={navOpen}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          )}
          <BrandMark to="/" compact />
        </div>

        <div className="kc-header-right">
          <DelineateThemePill />
        </div>
      </div>
    </header>
  )
}
