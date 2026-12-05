import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ImportPanel from '../components/ImportPanel'
import ModeBanner from '../components/ModeBanner'
import SampleArchiveButton from '../components/SampleArchiveButton'
import RetroButton from '../components/retro/RetroButton'
import RetroInput from '../components/retro/RetroInput'
import RetroWindow from '../components/retro/RetroWindow'
import { repository } from '../data'
import { storyCodes } from '../lib/storyCode'
import { useAppStore } from '../store/useAppStore'
import type { Story } from '../types/domain'
import { STORY_SOURCE_LABEL } from '../types/domain'

const RECENT_LIMIT = 5

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatClock(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * 首页：档案索引页。
 *
 * 只读：收录数来自 store 的 loadStories()，探索区数来自数据层已写入的地图坐标，
 * 不在这里生成坐标（那是 /map 的 ensurePositions 的事），也不写任何数据。
 */
export default function HomePage() {
  const navigate = useNavigate()
  const stories = useAppStore((s) => s.stories)
  const loading = useAppStore((s) => s.loading)
  const error = useAppStore((s) => s.error)
  const filter = useAppStore((s) => s.filter)
  const loadStories = useAppStore((s) => s.loadStories)
  const setFilter = useAppStore((s) => s.setFilter)

  const [query, setQuery] = useState('')
  const [positionCount, setPositionCount] = useState<number | null>(null)
  const [positionError, setPositionError] = useState(false)

  /*
   * 系统时间只取一次，不做定时器：硬约束第 2 条要求同一份数据、同一视口
   * 刷新前后截图逐字节一致，一个跳动的时钟会直接打破它。
   */
  const [loadedAt] = useState(() => new Date())

  useEffect(() => {
    void loadStories()
  }, [loadStories])

  /* 探索区数：数据层里已经落过坐标的怪谈数。只读，不补算。 */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const positions = await repository.listMapPositions()
        if (!alive) return
        const ids = new Set(stories.map((s) => s.id))
        setPositionCount(positions.filter((p) => ids.has(p.storyId)).length)
        setPositionError(false)
      } catch {
        if (!alive) return
        setPositionCount(null)
        setPositionError(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [stories])

  /*
   * 档案编号：按入库时间升序的序号，纯展示用，不是数据层字段。
   *
   * 编号必须以「全部怪谈」为基准，不能用 store 里那一份：
   * store 的 stories 带着筛选条件，在档案馆搜过之后回到首页，
   * 用筛选后的列表编号会和地图上的编号对不上（地图是按全量编号的）。
   * 所以这里单独取一次全量列表来编号；取不到就退回用筛选后的列表兜底。
   */
  const [allStories, setAllStories] = useState<Story[] | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const all = await repository.listStories({})
        if (!alive) return
        setAllStories(all)
      } catch {
        if (alive) setAllStories(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const seqById = useMemo(
    () => storyCodes(allStories ?? stories),
    [allStories, stories],
  )

  const recent = useMemo(
    () =>
      [...stories]
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
          return a.id < b.id ? 1 : -1
        })
        .slice(0, RECENT_LIMIT),
    [stories],
  )

  const filterActive = Boolean(filter.query) || (filter.sourceType ?? 'all') !== 'all'

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFilter({ query: query.trim() })
    navigate('/archive')
  }

  return (
    <div className="kc-index">
      <RetroWindow title="档案索引 / ARCHIVE INDEX">
        <div className="kc-index-stats">
          <div className="kc-stat">
            <p className="kc-stat-label">收录数 / RECORDS</p>
            <p className="kc-stat-value">{stories.length}</p>
            <p className="kc-stat-note">
              {filterActive ? '当前带筛选条件，计数为筛选结果' : '则怪谈已入库'}
            </p>
          </div>

          <div className="kc-stat">
            <p className="kc-stat-label">探索区数 / EXPLORED</p>
            <p className="kc-stat-value">{positionCount === null ? '—' : positionCount}</p>
            <p className="kc-stat-note">
              {positionError
                ? '坐标读取失败'
                : positionCount === 0
                  ? '还没有坐标，进探索地图后生成'
                  : '已落坐标的怪谈'}
            </p>
          </div>

          <div className="kc-stat">
            <p className="kc-stat-label">系统时间 / CLOCK</p>
            <p className="kc-stat-value">{formatClock(loadedAt)}</p>
            <p className="kc-stat-note">本次载入时刻，静态不跳动</p>
          </div>
        </div>

        <form className="kc-search-form" onSubmit={handleSearch}>
          <RetroInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="检索标题、正文、标签"
            aria-label="检索档案"
          />
          <RetroButton type="submit">检索</RetroButton>
        </form>
      </RetroWindow>

      <RetroWindow title="最近记录 / RECENT">
        {error && <p className="kc-empty">读取失败：{error}</p>}
        {!error && loading && stories.length === 0 && <p className="kc-empty">读取中…</p>}
        {/*
          空态不再只留一行字。
          下面的空白留给一个明确的落点：复用 ImportPanel 的完整导入流程
          （选文件 / 粘贴 / 预览 / 确认），不另建页面、不另写一套解析。
        */}
        {!error && !loading && recent.length === 0 && (
          <div className="kc-empty-block">
            <p className="kc-empty-block-h">导入第一则怪谈 / FIRST RECORD</p>
            <p className="kc-empty">档案还是空的。</p>
            <p className="kc-stat-note">
              放一篇 .txt 或 .md 进来，它会成为档案里的第一则，也会出现在探索地图上。
            </p>
            <div className="kc-empty-block-act">
              <ImportPanel
                onImported={(id) => navigate(`/archive/${id}`)}
                label="导入第一则怪谈"
              />
              <SampleArchiveButton
                onLoaded={() => {
                  void loadStories()
                  navigate('/archive')
                }}
              />
            </div>
            <p className="kc-stat-note">
              手边没有素材也可以先看示例：七则 2ch 怪谈，带人物、地点与关系，载入后能直接看地图和图谱。
            </p>
          </div>
        )}
        {recent.length > 0 && (
          <ul className="kc-recent-list">
            {recent.map((story) => (
              <li key={story.id} className="kc-recent-item">
                <span className="kc-recent-no">{seqById.get(story.id)}</span>
                <Link to={`/archive/${story.id}`} className="kc-recent-link">
                  {story.title}
                </Link>
                <span className="kc-recent-meta">
                  {STORY_SOURCE_LABEL[story.sourceType]} · {formatDateTime(story.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </RetroWindow>

      <ModeBanner />
    </div>
  )
}
