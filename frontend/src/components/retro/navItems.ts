export type NavEntry = {
  id: string
  label: string
  path: string
}

/** 有页面的七个栏目。路径与 App.tsx 的路由一一对应，不新增也不改路径。 */
export const NAV_ITEMS: NavEntry[] = [
  { id: 'index', label: 'INDEX', path: '/home' },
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
