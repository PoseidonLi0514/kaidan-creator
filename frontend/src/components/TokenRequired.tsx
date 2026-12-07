import { Link } from 'react-router-dom'

interface Props {
  /** 具体是哪一块读不到，例如「档案馆」「探索地图」。省略时用通用说法。 */
  where?: string
  /** 额外一行：例如「刚才填的令牌被后端拒绝了」 */
  detail?: string
  /** 是否显示「去设置页」的链接。 */
  link?: boolean
}

export default function TokenRequired({ where, detail, link = true }: Props) {
  return (
    <div
      className="kc-panel"
      style={{
        marginTop: 10,
        borderColor: 'color-mix(in oklab, var(--brick) 45%, var(--hair))',
        backgroundColor: 'color-mix(in oklab, var(--brick) 5%, var(--surface))',
      }}
    >
      <p className="kc-panel-h" style={{ color: 'var(--brick)' }}>
        需要访问令牌 / ACCESS TOKEN
      </p>
      <p className="kc-map-note">
        {where ? `${where}读不到数据：` : ''}后端开了接口鉴权，这个标签页还没有可用的令牌。
      </p>
      {detail && (
        <p className="kc-map-note" style={{ color: 'var(--brick)' }}>
          {detail}
        </p>
      )}
      <p className="kc-map-note">
        令牌只存在当前标签页（sessionStorage 的 <code>kaidan.apiToken</code>），关掉标签页就失效；
        后端没开鉴权时留空即可。
      </p>
      {link && (
        <p style={{ margin: '10px 0 0' }}>
          <Link to="/settings" className="kc-link">
            去设置页填令牌 →
          </Link>
        </p>
      )}
    </div>
  )
}
