import { useState } from 'react'
import { repository } from '../data'
import { loadSampleArchive } from '../data/sampleLoader'
import RetroButton from './retro/RetroButton'

/**
 * 「载入示例档案」按钮。
 *
 * 空态里只放一个导入入口，新访客不知道该拿什么试；这里给一条不用自己准备素材的路。
 * 示例带「示例」标签，来源写成 2ch 帖，不冒充真实收藏；载入后可以照常在数据管理页清空。
 *
 * 只负责写库和报数，刷新列表交给调用方——首页和档案馆的刷新方式不一样。
 */
export default function SampleArchiveButton({ onLoaded }: { onLoaded?: (created: number) => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [failed, setFailed] = useState(false)

  async function run() {
    setBusy(true)
    setNote('')
    setFailed(false)
    try {
      const created = await loadSampleArchive(repository)
      if (created === 0) {
        setNote('示例已经载入过了，没有重复写入。')
      } else {
        setNote(`已载入 ${created} 篇示例。想看地图就去探索，想清掉就去数据管理页。`)
        onLoaded?.(created)
      }
    } catch (err) {
      setFailed(true)
      setNote(`载入失败：${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kc-sample">
      <RetroButton onClick={() => void run()} disabled={busy}>
        {busy ? '载入中…' : '载入示例档案'}
      </RetroButton>
      {note && (
        <p className="kc-map-note" style={{ color: failed ? 'var(--accent-red)' : 'var(--accent-green)' }}>
          {note}
        </p>
      )}
    </div>
  )
}
