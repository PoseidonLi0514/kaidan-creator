import { NavLink } from 'react-router-dom'

export type NavEntry = {
  id: string
  label: string
  path: string
}

/** 有页面的七个栏目。路径与 App.tsx 的路由一一对应，不新增也不改路径。 */
export const NAV_ITEMS: NavEntry[] = [
  { id: 'index', label: 'INDEX', path: '/' },
  { id: 'archive', label: 'ARCHIVE', path: '/archive' },
  { id: 'create', label: 'CREATE', path: '/create' },
  { id: 'exploration', label: 'EXPLORATION', path: '/map' },
  { id: 'graph', label: 'RELATION GRAPH', path: '/graph' },
  { id: 'data', label: 'DATA', path: '/data' },
  { id: 'settings', label: 'SETTINGS', path: '/settings' },
]

/**
 * 原设计稿里有、但没有对应页面的四个栏目。
 * 做成目录里的纯文本条目并标「未开放」：不给链接，也不建空页面。
 */
export const CLOSED_ITEMS: string[] = [
  'URBAN LEGENDS',
  'FOLKLORE',
  'GENERATED STORIES',
  'ENTITY DATABASE',
]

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
