import { NavLink } from 'react-router-dom'
import { CLOSED_ITEMS, NAV_ITEMS } from './navItems'

type SideNavigationProps = {
  /** 窄屏抽屉是否展开 */
  open?: boolean
  onClose?: () => void
}

const NAV_SUBTITLE: Record<string, string> = {
  index: '档案索引',
  archive: '档案馆',
  create: 'AI 创作',
  exploration: '探索地图',
  graph: '关系图谱',
  data: '数据管理',
  settings: '系统设置',
}

/**
 * 左侧目录：静谧纸墨导航栏，宽屏常驻，窄屏平滑抽屉展开。
 */
export default function SideNavigation({ open = false, onClose }: SideNavigationProps) {
  return (
    <>
      {open && (
        <div className="kc-nav-backdrop" aria-hidden="true" onClick={() => onClose?.()} />
      )}
      <nav className={open ? 'kc-nav kc-nav-open' : 'kc-nav'} aria-label="站点目录">
        <div className="kc-nav-drawer-head">
          <span className="kc-nav-drawer-title">目录导航</span>
          <button
            type="button"
            className="kc-nav-close"
            onClick={() => onClose?.()}
            aria-label="关闭目录"
          >
            ✕
          </button>
        </div>

        <p className="kc-nav-h">DIRECTORY · 目录</p>
        <ul className="kc-nav-list">
          {NAV_ITEMS.map((item) => (
            <li key={item.id} className="kc-nav-item">
              <NavLink
                to={item.path}
                end={item.path === '/'}
                className="kc-nav-link"
                onClick={() => onClose?.()}
              >
                <span className="kc-nav-link-zh">{NAV_SUBTITLE[item.id] ?? item.label}</span>
                <span className="kc-nav-link-en">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        <p className="kc-nav-h">ARCHIVED · 未开放</p>
        <ul className="kc-nav-list">
          {CLOSED_ITEMS.map((label) => (
            <li key={label} className="kc-nav-item">
              <span className="kc-nav-closed">
                <span>{label}</span>
                <span className="kc-nav-tag">未开放</span>
              </span>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
