import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold text-neutral-50">这里什么都没有</h1>
      <p className="text-neutral-400">该路径尚未实现。</p>
      <Link to="/" className="text-sm text-neutral-300 underline underline-offset-4">
        回到首页
      </Link>
    </section>
  )
}
