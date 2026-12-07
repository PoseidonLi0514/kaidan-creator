export type NavEntry = {
  id: string
  label: string
  path: string
}

/** 有页面的七个栏目。路径与 App.tsx 的路由一一对应。 */
export const NAV_ITEMS: NavEntry[] = [
  { id: 'index', label: '档案索引', path: '/home' },
  { id: 'archive', label: '档案馆', path: '/archive' },
  { id: 'create', label: 'AI 创作', path: '/create' },
  { id: 'exploration', label: '探索地图', path: '/map' },
  { id: 'graph', label: '关系图谱', path: '/graph' },
  { id: 'data', label: '数据管理', path: '/data' },
  { id: 'settings', label: '系统设置', path: '/settings' },
]
