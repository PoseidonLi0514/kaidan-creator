/**
 * 数据管理页：导出 / 导入 / 清空。
 *
 * 只做这三件事，数据读写全部走 repository（data/backup.ts），不改存储结构。
 * 三条纪律写进界面：
 * - 导出文件带版本号与导出时间，导入先整份校验，任何一条格式问题都阻止导入
 * - 冲突（本机已有同 id 记录）由用户选「覆盖 / 跳过」，覆盖会重建记录，id 会变
 * - 清空不可撤销，先导出才有恢复的可能 —— 二次确认里明说
 */

import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import ModeBanner from '../components/ModeBanner'
import {
  applyBackup,
  buildBackup,
  downloadBackup,
  validateBackup,
  type BackupFile,
  type BackupIssue,
  type ConflictPolicy,
  type ImportReport,
} from '../data/backup'
import { repository } from '../data'

function fmtCount(n: number): string {
  return `${n} 条`
}

export default function DataPage() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /* 导出 */
  const [exportDone, setExportDone] = useState<string | null>(null)

  /* 导入 */
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [issues, setIssues] = useState<BackupIssue[]>([])
  const [policy, setPolicy] = useState<ConflictPolicy>('skip')
  const [importing, setImporting] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)

  /* 清空 */
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [clearAck, setClearAck] = useState(false)
  const [cleared, setCleared] = useState(false)

  async function doExport() {
    setBusy(true)
    setError(null)
    setExportDone(null)
    try {
      const data = await buildBackup()
      const name = downloadBackup(data)
      setExportDone(
        `${name}（${fmtCount(data.counts.stories)} 怪谈 / ${fmtCount(data.counts.elements)} 元素 / ${fmtCount(data.counts.relations)} 关系 / ${fmtCount(data.counts.mapPositions)} 坐标，版本 ${data.version}）`,
      )
    } catch (err) {
      setError(`导出失败：${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  async function onPickFile(file: File | null) {
    setPending(null)
    setIssues([])
    setReport(null)
    setError(null)
    if (!file) return
    let raw: unknown
    try {
      raw = JSON.parse(await file.text())
    } catch {
      setIssues([{ item: '(文件)', problem: '不是合法的 JSON 文本' }])
      return
    }
    const v = validateBackup(raw)
    if (!v.ok) {
      setIssues(v.issues)
      return
    }
    if (v.file) setPending(v.file)
  }

  async function doImport() {
    if (!pending) return
    setImporting(true)
    setError(null)
    setReport(null)
    try {
      setReport(await applyBackup(pending, policy))
      setPending(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      setError(`导入失败：${(err as Error).message}`)
    } finally {
      setImporting(false)
    }
  }

  async function doClear() {
    setBusy(true)
    setError(null)
    try {
      const stories = await repository.listStories({})
      for (const s of stories) {
        await repository.deleteStory(s.id)
      }
      await repository.clearMapPositions()
      setCleared(true)
      setConfirmingClear(false)
      setClearAck(false)
    } catch (err) {
      setError(`清空失败：${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-8">
      <nav className="text-xs text-neutral-500">
        <Link to="/" className="hover:text-neutral-300">
          首页
        </Link>
        <span className="mx-2">/</span>
        <span className="text-neutral-400">数据管理</span>
      </nav>

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold text-neutral-50">数据管理</h1>
        <p className="text-xs text-neutral-500">
          {repository.info.label} · {repository.mapStorageNote()}
        </p>
        <ModeBanner />
      </header>

      {error && (
        <p className="border border-red-900/60 bg-red-950/20 px-4 py-3 text-sm text-red-300">{error}</p>
      )}

      {/* 导出 */}
      <section className="space-y-3 border border-neutral-800 p-4">
        <h2 className="text-sm text-neutral-300">导出全部数据</h2>
        <p className="text-xs leading-relaxed text-neutral-500">
          把怪谈、元素、关系和地图坐标打包成一个 JSON 文件下载。文件带版本号和导出时间，
          导入时会先校验这两项。原文原样导出，不做任何改写。
        </p>
        <button
          type="button"
          onClick={doExport}
          disabled={busy}
          className="border border-neutral-600 px-3 py-1.5 text-sm text-neutral-100 hover:border-neutral-400 disabled:opacity-50"
        >
          导出为 JSON 文件
        </button>
        {exportDone && (
          <p className="text-xs text-emerald-300">已下载 {exportDone}</p>
        )}
      </section>

      {/* 导入 */}
      <section className="space-y-3 border border-neutral-800 p-4">
        <h2 className="text-sm text-neutral-300">从 JSON 文件导入</h2>
        <p className="text-xs leading-relaxed text-neutral-500">
          先整份校验格式和版本号，有任何一个条目不合法就整份不导。校验通过后，
          如果本机已有同 id 的记录，由你决定覆盖还是跳过。
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={(e) => void onPickFile(e.target.files?.[0] ?? null)}
          className="block w-full max-w-sm text-xs text-neutral-400 file:mr-3 file:border file:border-neutral-600 file:bg-transparent file:px-3 file:py-1.5 file:text-xs file:text-neutral-200 hover:file:border-neutral-400"
        />

        {issues.length > 0 && (
          <div className="border border-red-900/60 bg-red-950/20 p-3">
            <p className="text-xs text-red-300">校验未通过，整份不导入（{issues.length} 处问题）：</p>
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-red-400/90">
              {issues.slice(0, 20).map((iss, i) => (
                <li key={`${iss.item}-${i}`}>
                  <span className="text-red-300">{iss.item}</span> — {iss.problem}
                </li>
              ))}
              {issues.length > 20 && <li>… 其余 {issues.length - 20} 处同类问题</li>}
            </ul>
          </div>
        )}

        {pending && (
          <div className="space-y-3 border border-neutral-700 p-3">
            <p className="text-xs text-neutral-300">
              校验通过。版本 {pending.version} · 导出于 {new Date(pending.exportedAt).toLocaleString()} ·{' '}
              {fmtCount(pending.counts.stories)} 怪谈 / {fmtCount(pending.counts.elements)} 元素 /{' '}
              {fmtCount(pending.counts.relations)} 关系 / {fmtCount(pending.counts.mapPositions)} 坐标
            </p>
            <div className="space-y-1.5">
              <p className="text-xs text-neutral-400">冲突处理（本机已有同 id 记录时）：</p>
              <label className="flex items-start gap-2 text-xs text-neutral-300">
                <input
                  type="radio"
                  name="policy"
                  checked={policy === 'skip'}
                  onChange={() => setPolicy('skip')}
                  className="mt-0.5"
                />
                <span>
                  跳过：保留本机记录，文件里同 id 的那条不导入（推荐，最安全）
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-neutral-300">
                <input
                  type="radio"
                  name="policy"
                  checked={policy === 'overwrite'}
                  onChange={() => setPolicy('overwrite')}
                  className="mt-0.5"
                />
                <span>
                  覆盖：删除本机同 id 记录，按文件内容重建。怪谈的 id 会变，指向它的元素、关系、
                  地图坐标会跟着重映射；重建的记录时间戳按导入时刻记。
                </span>
              </label>
            </div>
            <button
              type="button"
              onClick={() => void doImport()}
              disabled={importing}
              className="border border-neutral-600 px-3 py-1.5 text-sm text-neutral-100 hover:border-neutral-400 disabled:opacity-50"
            >
              执行导入
            </button>
          </div>
        )}

        {report && (
          <div className="border border-emerald-900/60 bg-emerald-950/20 p-3 text-xs leading-relaxed text-emerald-200">
            <p>
              导入完成：怪谈 新建 {report.storiesCreated} / 覆盖 {report.storiesOverwritten} / 跳过{' '}
              {report.storiesSkipped}；元素 {report.elementsCreated}/{report.elementsOverwritten}/
              {report.elementsSkipped}；关系 {report.relationsCreated}/{report.relationsOverwritten}/
              {report.relationsSkipped}；恢复地图坐标 {report.positionsRestored} 条。
            </p>
            {report.notes.map((n, i) => (
              <p key={i} className="mt-1 text-emerald-300/80">
                {n}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* 清空 */}
      <section className="space-y-3 border border-red-900/60 p-4">
        <h2 className="text-sm text-red-300">清空全部数据</h2>
        <p className="text-xs leading-relaxed text-neutral-500">
          删除所有怪谈（元素和关系随之删除）以及地图坐标。这一步不可撤销。
          <span className="text-neutral-300">恢复的唯一办法是之前导出过备份文件，再从 JSON 导入回来。</span>
        </p>
        {cleared && (
          <p className="text-xs text-amber-300">已清空。如果之前导出过备份，可以用上面的导入功能恢复。</p>
        )}
        {!confirmingClear && (
          <button
            type="button"
            onClick={() => {
              setConfirmingClear(true)
              setClearAck(false)
              setCleared(false)
            }}
            disabled={busy}
            className="border border-red-800 px-3 py-1.5 text-sm text-red-200 hover:border-red-500 disabled:opacity-50"
          >
            清空…
          </button>
        )}
        {confirmingClear && (
          <div className="space-y-2 border border-red-800/70 bg-red-950/20 p-3">
            <p className="text-xs text-red-200">
              确认要删除全部数据吗？删除后无法从系统里找回；只有导出过的 JSON 备份能恢复内容。
            </p>
            <label className="flex items-center gap-2 text-xs text-neutral-200">
              <input
                type="checkbox"
                checked={clearAck}
                onChange={(e) => setClearAck(e.target.checked)}
              />
              我知道这一步不可恢复
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void doClear()}
                disabled={!clearAck || busy}
                className="border border-red-600 px-3 py-1.5 text-sm text-red-100 hover:border-red-400 disabled:opacity-40"
              >
                确认清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                className="border border-neutral-600 px-3 py-1.5 text-sm text-neutral-300 hover:border-neutral-400"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>
    </section>
  )
}
