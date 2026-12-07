import { repository, isDemoMode } from '../data'

/**
 * 演示/后端模式提示条：适配 Day / Night 双主题 token。
 */
export default function ModeBanner({ compact = false }: { compact?: boolean }) {
  if (!isDemoMode) {
    return (
      <div className="kc-mode-banner">
        后端模式 · 接口 <code className="ml-1">{repository.info.apiBase}</code>
      </div>
    )
  }

  return (
    <div className="kc-mode-banner kc-mode-banner-demo">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="kc-mode-badge">DEMO · 演示模式</span>
        <span style={{ color: 'var(--ink)' }}>数据只存在这台浏览器的 IndexedDB 里</span>
      </div>
      {!compact && (
        <p className="mt-2 mb-0" style={{ color: 'var(--ink-2)' }}>
          没有连接后端，因此没有 AI 解析与 AI 生成能力。这里显示的怪谈全部来自你手动导入的原文，
          元素与关系也由你手动填写——系统不会伪造任何 AI 结果。清除浏览器数据会一并清空这些记录。
        </p>
      )}
    </div>
  )
}
