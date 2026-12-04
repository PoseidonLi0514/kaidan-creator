import { repository, isDemoMode } from '../data'

/**
 * 演示模式横幅。硬约束第 5 条：演示模式必须在界面上明确标注，
 * 且不能用假数据冒充 AI 结果。这里同时说明数据存在哪、AI 功能什么状态。
 */
export default function ModeBanner({ compact = false }: { compact?: boolean }) {
  if (!isDemoMode) {
    return (
      <div className="border border-neutral-800 bg-neutral-900/60 px-4 py-2 text-xs text-neutral-400">
        后端模式 · 接口 <span className="text-neutral-300">{repository.info.apiBase}</span>
      </div>
    )
  }

  return (
    <div className="border border-amber-900/60 bg-amber-950/20 px-4 py-3 text-xs leading-relaxed">
      <div className="flex items-center gap-2">
        <span className="border border-amber-800/70 px-1.5 py-0.5 text-[10px] tracking-wider text-amber-300 uppercase">
          演示模式
        </span>
        <span className="text-amber-200/90">数据只存在这台浏览器的 IndexedDB 里</span>
      </div>
      {!compact && (
        <p className="mt-2 text-neutral-400">
          没有连接后端，因此没有 AI 解析与 AI 生成能力。这里显示的怪谈全部来自你手动导入的原文，
          元素与关系也由你手动填写——系统不会伪造任何 AI 结果。清除浏览器数据会一并清空这些记录。
        </p>
      )}
    </div>
  )
}
