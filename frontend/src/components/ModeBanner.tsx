import { repository, isDemoMode } from '../data'

/**
 * 演示模式横幅。硬约束第 5 条：演示模式必须在界面上明确标注，
 * 且不能用假数据冒充 AI 结果。这里同时说明数据存在哪、AI 功能什么状态。
 *
 * 配色跟 retro.css 的 token 走。改色前这里写死了深色 Tailwind 类，
 * 换成经典 Windows 灰底之后整条变成深灰压深灰，几乎看不清。
 */
export default function ModeBanner({ compact = false }: { compact?: boolean }) {
  if (!isDemoMode) {
    return (
      <div className="border border-[var(--line)] bg-[var(--bg-panel)] px-4 py-2 text-xs text-[var(--text-muted)]">
        后端模式 · 接口 <span className="text-[var(--text-main)]">{repository.info.apiBase}</span>
      </div>
    )
  }

  return (
    <div className="border border-amber-700 bg-amber-100 px-4 py-3 text-xs leading-relaxed text-amber-950">
      <div className="flex items-center gap-2">
        <span className="border border-amber-700 bg-amber-200 px-1.5 py-0.5 text-[10px] tracking-wider text-amber-900 uppercase">
          演示模式
        </span>
        <span>数据只存在这台浏览器的 IndexedDB 里</span>
      </div>
      {!compact && (
        <p className="mt-2 text-amber-900">
          没有连接后端，因此没有 AI 解析与 AI 生成能力。这里显示的怪谈全部来自你手动导入的原文，
          元素与关系也由你手动填写——系统不会伪造任何 AI 结果。清除浏览器数据会一并清空这些记录。
        </p>
      )}
    </div>
  )
}
