import { NavLink } from 'react-router-dom'
import { NAV_ITEMS } from './navItems'

type SideNavigationProps = {
  /** 窄屏抽屉是否展开 */
  open?: boolean
  onClose?: () => void
}

/**
 * 左侧目录：仅保留真实可访问栏目，不放英文装饰副标或占位未开放条目。
 */
export default function SideNavigation({ open = false, onClose }: SideNavigationProps) {
  return (
    <>
      {open && (
        <div className="kc-nav-backdrop" aria-hidden="true" onClick={() => onClose?.()} />
      )}
      <nav className={open ? 'kc-nav kc-nav-open' : 'kc-nav'} aria-label="站点目录">
        <div className="kc-nav-drawer-head">
          <span className="kc-nav-drawer-title">目录</span>
          <button
            type="button"
            className="kc-nav-close"
            onClick={() => onClose?.()}
            aria-label="关闭目录"
          >
            ✕
          </button>
        </div>

        <ul className="kc-nav-list">
          {NAV_ITEMS.map((item) => (
            <li key={item.id} className="kc-nav-item">
              <NavLink
                to={item.path}
                end={item.path === '/'}
                className="kc-nav-link"
                onClick={() => onClose?.()}
              >
                <span className="kc-nav-link-zh">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
