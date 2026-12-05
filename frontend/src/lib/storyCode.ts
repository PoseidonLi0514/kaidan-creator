/**
 * 档案编号。
 *
 * 编号规则：按入库时间（createdAt）升序排号，同刻用 id 兜底，格式 KC-0001。
 * 首页的「最近记录」和地图上的节点标签共用这一套编号，
 * 同一篇怪谈在两处显示同一个号。
 *
 * 排序键固定、不含随机数，也不读时钟，
 * 所以同一批怪谈刷新前后编号不变（截图才能逐字节重合）。
 */
import type { Story } from '../types/domain'

export function storyCodes(stories: Story[]): Map<string, string> {
  const sorted = [...stories].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
  const codes = new Map<string, string>()
  sorted.forEach((s, i) => codes.set(s.id, `KC-${String(i + 1).padStart(4, '0')}`))
  return codes
}
