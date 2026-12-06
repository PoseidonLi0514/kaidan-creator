import { NavLink } from 'react-router-dom'
import { CLOSED_ITEMS, NAV_ITEMS } from './navItems'

type SideNavigationProps = {
  /** 窄屏抽屉是否展开 */
  open?: boolean
  onClose?: () => void
}

/**
 * 左侧目录。
 *
 * 用普通 nav/ul/li + NavLink，不用 React95 的 List：
 * List 会渲染成 role="menu" / role="menuitem"，那是菜单语义，
 * 用来装站点链接会误导读屏软件。
 *
 * 窄屏时它是抽屉（retro.css 的 .kc-nav），桌面端是常驻左栏。
 */
export default function SideNavigation({ open = false, onClose }: SideNavigationProps) {
  return (
    <>
      {open && (
        <div className="kc-nav-backdrop" aria-hidden="true" onClick={() => onClose?.()} />
      )}
      <nav className={open ? 'kc-nav kc-nav-open' : 'kc-nav'} aria-label="站点目录">
        <button type="button" className="kc-nav-close" onClick={() => onClose?.()}>
          关闭 ✕
        </button>
        <p className="kc-nav-h">目录 / DIRECTORY</p>
        <ul className="kc-nav-list">
          {NAV_ITEMS.map((item) => (
            <li key={item.id} className="kc-nav-item">
              <NavLink to={item.path} end={item.path === '/'} className="kc-nav-link">
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <p className="kc-nav-h">未开放 / CLOSED</p>
        <ul className="kc-nav-list">
          {CLOSED_ITEMS.map((label) => (
            <li key={label} className="kc-nav-item">
              <span className="kc-nav-closed">
                {label}
                <span className="kc-nav-tag">未开放</span>
              </span>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
