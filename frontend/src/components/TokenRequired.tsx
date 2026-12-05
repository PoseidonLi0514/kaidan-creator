/**
 * 「需要访问令牌」的统一提示块。
 *
 * 六个页面共用：档案馆、详情、地图、图谱、数据页、设置页。
 * 文案与落点只写在这里，页面只负责判断「这次失败是不是 401」。
 * 不自动重试、不轮询：填完令牌由用户自己刷新或点重试，避免填错时打成死循环。
 */

import { Link } from 'react-router-dom'

interface Props {
  /** 具体是哪一块读不到，例如「档案馆」「探索地图」。省略时用通用说法。 */
  where?: string
  /** 额外一行：例如「刚才填的令牌被后端拒绝了」 */
  detail?: string
  /**
   * 是否显示「去设置页」的链接。
   * 设置页自己的请求失败时传 false：令牌输入框就在上面，再给一个指回本页的链接是废话。
   */
  link?: boolean
}

export default function TokenRequired({ where, detail, link = true }: Props) {
  return (
    <div className="kc-panel" style={{ marginTop: 6, borderColor: 'var(--accent-red)' }}>
      <p className="kc-panel-h">需要访问令牌 / ACCESS TOKEN</p>
      <p className="kc-map-note">
        {where ? `${where}读不到数据：` : ''}后端开了接口鉴权，这个标签页还没有可用的令牌。
      </p>
      {detail && (
        <p className="kc-map-note" style={{ color: 'var(--accent-red)' }}>
          {detail}
        </p>
      )}
      <p className="kc-map-note">
        令牌只存在当前标签页（sessionStorage 的 <code>kaidan.apiToken</code>），关掉标签页就失效；
        后端没开鉴权时留空即可。
      </p>
      {link && (
        <p style={{ margin: '6px 0 0' }}>
          <Link to="/settings" className="kc-link">
            去设置页填令牌 →
          </Link>
        </p>
      )}
    </div>
  )
}
