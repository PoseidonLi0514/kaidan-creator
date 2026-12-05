import { useState, type FormEvent } from 'react'
import './prototype-layers.css'
import '@react95/core/themes/win95.css'
import './prototype.css'
import { Button, Frame, Input, List, ProgressBar, TextArea, TitleBar } from '@react95/core'

/*
 * M1 原型页：只验证 React95 v10 的窗口/列表/输入组件能否套上第二节的暗色 token。
 * 不接真实数据，不调 store，不调 data 层。下面的条目全部是占位文本。
 *
 * 组件取舍：
 * - 只用 @react95/core 的 v10 导出，且避开 TaskBar / Tree / Alert / Video
 *   （这四个是本批禁用项，也正是 core 里唯一会 import @react95/icons 的四个模块）。
 * - 标题栏控制按钮用 TitleBar.Option + 文本字形，不用 TitleBar.Close/Minimize/Maximize：
 *   后者渲染的是包内固定颜色的 SVG data URI，在暗色标题栏上会变成黑字。
 * - 不使用 @react95/icons 的任何位图（微软图像不在 React95 的 MIT 覆盖范围内）。
 */

type NavItem = { id: string; label: string; path: string }

const NAV_ITEMS: NavItem[] = [
  { id: 'index', label: 'INDEX', path: '/' },
  { id: 'archive', label: 'ARCHIVE', path: '/archive' },
  { id: 'create', label: 'CREATE', path: '/create' },
  { id: 'exploration', label: 'EXPLORATION', path: '/map' },
  { id: 'graph', label: 'RELATION GRAPH', path: '/graph' },
  { id: 'data', label: 'DATA', path: '/data' },
  { id: 'settings', label: 'SETTINGS', path: '/settings' },
]

type ArchiveRow = { no: string; title: string; state: string }

const ARCHIVE_PLACEHOLDER: ArchiveRow[] = [
  { no: 'KC-0001', title: '占位条目 01', state: '占位' },
  { no: 'KC-0002', title: '占位条目 02', state: '占位' },
  { no: 'KC-0003', title: '占位条目 03', state: '占位' },
]

const INITIAL_LINES = [
  'KAIDAN-CREATOR / PROTOTYPE',
  '状态：未连接后端（本页不接真实数据）',
  '输入任意内容回车，只在本地回显。',
]

export default function PrototypePage() {
  const [activeNav, setActiveNav] = useState('index')
  const [command, setCommand] = useState('')
  const [lines, setLines] = useState<string[]>(INITIAL_LINES)

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = command.trim()
    if (!text) return
    setLines((prev) => [...prev, `> ${text}`, '未连接后端，无实际执行。'])
    setCommand('')
  }

  return (
    <div className="kc-proto">
      <Frame className="kc-proto-window">
        <TitleBar title="KAIDAN-CREATOR / PROTOTYPE" active className="kc-proto-titlebar">
          <TitleBar.OptionsBox>
            <TitleBar.Option className="kc-proto-ctl" aria-label="最小化">
              _
            </TitleBar.Option>
            <TitleBar.Option className="kc-proto-ctl" aria-label="最大化">
              □
            </TitleBar.Option>
            <TitleBar.Option className="kc-proto-ctl" aria-label="关闭">
              ×
            </TitleBar.Option>
          </TitleBar.OptionsBox>
        </TitleBar>

        <div className="kc-proto-body">
          <div className="kc-proto-grid">
            <nav className="kc-proto-panel kc-proto-nav" aria-label="原型目录">
              <p className="kc-proto-h">目录 / DIRECTORY</p>
              <List className="kc-proto-nav-list">
                {NAV_ITEMS.map((item) => (
                  <List.Item
                    key={item.id}
                    className="kc-proto-nav-item"
                    aria-current={item.id === activeNav ? 'page' : undefined}
                    onClick={() => setActiveNav(item.id)}
                  >
                    {item.label}
                  </List.Item>
                ))}
              </List>
            </nav>

            <div className="kc-proto-main">
              <section className="kc-proto-panel" aria-label="档案列表占位">
                <p className="kc-proto-h">档案列表 / ARCHIVE（占位）</p>
                <List className="kc-proto-archive">
                  {ARCHIVE_PLACEHOLDER.map((row) => (
                    <List.Item key={row.no} className="kc-proto-archive-item">
                      <span className="kc-proto-no">{row.no}</span>
                      <span>{row.title}</span>
                      <span className="kc-proto-state">{row.state}</span>
                    </List.Item>
                  ))}
                </List>
              </section>

              <section className="kc-proto-panel" aria-label="地图容器占位">
                <p className="kc-proto-h">探索地图 / EXPLORATION（占位）</p>
                <div className="kc-proto-map">
                  地图容器占位 · 未接真实数据 · 后续批次接入
                </div>
                <ProgressBar percent={0} />
              </section>

              <section className="kc-proto-panel" aria-label="终端输入区">
                <p className="kc-proto-h">终端 / TERMINAL</p>
                <TextArea
                  className="kc-proto-term-out"
                  rows={5}
                  readOnly
                  value={lines.join('\n')}
                  aria-label="终端输出"
                />
                <form className="kc-proto-term-form" onSubmit={handleSubmit}>
                  <span className="kc-proto-term-prompt">&gt;</span>
                  <Input
                    className="kc-proto-term-input"
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    aria-label="终端输入"
                    placeholder="输入后回车"
                  />
                  <Button type="submit">发送</Button>
                </form>
              </section>
            </div>
          </div>

          <div className="kc-proto-status">
            <span>
              当前栏目 <b>{NAV_ITEMS.find((item) => item.id === activeNav)?.label}</b>
            </span>
            <span>
              后端 <b>未连接</b>
            </span>
            <span>
              模式 <b>DEMO 原型</b>
            </span>
          </div>
        </div>
      </Frame>
    </div>
  )
}
