import { useEffect, useMemo, useState } from 'react'
import { repository } from '../data'
import type { Story } from '../types/domain'
import { storyCodes } from './storyCode'

/**
 * 全量档案编号（KC-0001 这类）。
 *
 * 不能直接用 store 里的 stories 编号：那份带着筛选条件，
 * 在档案馆搜过之后，编号会和探索地图上的节点编号对不上。
 * 地图是按全量编号的，这里保持同一口径，所以单独取一次全量列表。
 *
 * 取不到全量时退回调用方给的列表（编号会只覆盖当前可见的那部分），
 * 属于兜底，不影响页面可用。
 */
export function useStoryCodes(fallback: Story[]): Map<string, string> {
  const [all, setAll] = useState<Story[] | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const list = await repository.listStories({})
        if (!alive) return
        setAll(list)
      } catch {
        if (!alive) return
        setAll(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  return useMemo(() => storyCodes(all ?? fallback), [all, fallback])
}
