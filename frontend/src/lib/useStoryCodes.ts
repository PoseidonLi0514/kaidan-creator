import { useEffect, useMemo } from 'react'
import { useAppStore } from '../store/useAppStore'
import type { Story } from '../types/domain'
import { storyCodes } from './storyCode'

/**
 * 全量档案编号（KC-0001 这类）。
 *
 * 共用 store 里的 allStories 缓存，避免首页/档案馆/详情页各自重复全量请求；
 * 未就绪时退回调用方给的 fallback 列表兜底。
 */
export function useStoryCodes(fallback: Story[]): Map<string, string> {
  const allStories = useAppStore((s) => s.allStories)
  const ensureAllStories = useAppStore((s) => s.ensureAllStories)

  useEffect(() => {
    if (allStories === null) void ensureAllStories()
  }, [allStories, ensureAllStories])

  return useMemo(() => storyCodes(allStories ?? fallback), [allStories, fallback])
}
