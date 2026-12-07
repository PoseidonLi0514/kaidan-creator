import { HairlineRule, SerifHeading, TextAction } from '../components/editorial/EditorialPrimitives'

export default function NotFoundPage() {
  return (
    <section className="kc-window" style={{ maxWidth: 520, margin: '48px auto' }}>
      <p className="kc-window-eyebrow">404 · NOT FOUND</p>
      <SerifHeading as="h1" className="kc-window-title">
        这里什么都没有
      </SerifHeading>
      <HairlineRule className="kc-window-rule" />
      <p className="kc-map-note" style={{ marginTop: 18 }}>
        该路径尚未被记录在案，或对应的档案入口尚未开放。
      </p>
      <div className="kc-toolbar" style={{ marginTop: 22, gap: 18 }}>
        <TextAction to="/home" tone="petrol">
          前往档案索引 →
        </TextAction>
        <TextAction to="/" tone="ink">
          返回欢迎页
        </TextAction>
      </div>
    </section>
  )
}
