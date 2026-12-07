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
import TokenRequired from '../components/TokenRequired'
import RetroButton from '../components/retro/RetroButton'
import RetroWindow from '../components/retro/RetroWindow'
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
import { isUnauthorizedError, repository } from '../data'

function fmtCount(n: number): string {
  return `${n} 条`
}

export default function DataPage() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /* 导出/导入/清空三件事失败时，都可能只是「没填令牌」，这时给的是入口而不是报错 */
  const [needsToken, setNeedsToken] = useState(false)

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
    setNeedsToken(false)
    setExportDone(null)
    try {
      const data = await buildBackup()
      const name = downloadBackup(data)
      setExportDone(
        `${name}（${fmtCount(data.counts.stories)} 怪谈 / ${fmtCount(data.counts.elements)} 元素 / ${fmtCount(data.counts.relations)} 关系 / ${fmtCount(data.counts.mapPositions)} 坐标，版本 ${data.version}）`,
      )
    } catch (err) {
      setError(`导出失败：${(err as Error).message}`)
      setNeedsToken(isUnauthorizedError(err))
    } finally {
      setBusy(false)
    }
  }

  async function onPickFile(file: File | null) {
    setPending(null)
    setIssues([])
    setReport(null)
    setError(null)
    setNeedsToken(false)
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
    setNeedsToken(false)
    setReport(null)
    try {
      setReport(await applyBackup(pending, policy))
      setPending(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      setError(`导入失败：${(err as Error).message}`)
      setNeedsToken(isUnauthorizedError(err))
    } finally {
      setImporting(false)
    }
  }

  async function doClear() {
    setBusy(true)
    setError(null)
    setNeedsToken(false)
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
      setNeedsToken(isUnauthorizedError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kc-index">
      <RetroWindow title="数据管理 / DATA">
        <nav className="kc-stat-note">
          <Link to="/" className="kc-link">
            ← 首页
          </Link>
          <span style={{ marginLeft: 8 }}>
            {repository.info.label} · {repository.mapStorageNote()}
          </span>
        </nav>

        {error && needsToken && <TokenRequired where="数据管理" />}
        {error && !needsToken && (
          <p className="kc-panel" style={{ marginTop: 6, color: 'var(--accent-red)' }}>
            {error}
          </p>
        )}

        {/* 导出 */}
        <div className="kc-panel" style={{ marginTop: 12 }}>
          <p className="kc-panel-h">导出全部数据 / EXPORT</p>
          <p className="kc-map-note">
            把怪谈、元素、关系和地图坐标打包成一个 JSON 文件下载。文件带版本号和导出时间，
            导入时会先校验这两项。原文原样导出，不做任何改写。
          </p>
          <div className="kc-toolbar" style={{ marginTop: 10 }}>
            <RetroButton className="kc-btn-primary" onClick={() => void doExport()} disabled={busy}>
              导出为 JSON 文件
            </RetroButton>
            {exportDone && <span className="kc-map-note">已下载 {exportDone}</span>}
          </div>
        </div>

        {/* 导入 */}
        <div className="kc-panel" style={{ marginTop: 12 }}>
          <p className="kc-panel-h">从 JSON 文件导入 / IMPORT</p>
          <p className="kc-map-note">
            先整份校验格式和版本号，有任何一个条目不合法就整份不导。校验通过后，
            如果本机已有同 id 的记录，由你决定覆盖还是跳过。
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void onPickFile(e.target.files?.[0] ?? null)}
            className="kc-file"
            aria-label="选择备份文件"
          />

          {issues.length > 0 && (
            <div className="kc-panel" style={{ marginTop: 6 }}>
              <p className="kc-map-note" style={{ color: 'var(--accent-red)' }}>
                校验未通过，整份不导入（{issues.length} 处问题）：
              </p>
              <ul className="kc-map-note" style={{ marginTop: 4, paddingLeft: 16 }}>
                {issues.slice(0, 20).map((iss, i) => (
                  <li key={`${iss.item}-${i}`}>
                    {iss.item} — {iss.problem}
                  </li>
                ))}
                {issues.length > 20 && <li>… 其余 {issues.length - 20} 处同类问题</li>}
              </ul>
            </div>
          )}

          {pending && (
            <div className="kc-panel" style={{ marginTop: 6 }}>
              <p className="kc-map-note" style={{ color: 'var(--text-main)' }}>
                校验通过。版本 {pending.version} · 导出于{' '}
                {new Date(pending.exportedAt).toLocaleString()} · {fmtCount(pending.counts.stories)} 怪谈 /{' '}
                {fmtCount(pending.counts.elements)} 元素 / {fmtCount(pending.counts.relations)} 关系 /{' '}
                {fmtCount(pending.counts.mapPositions)} 坐标
              </p>
              <p className="kc-map-note" style={{ marginTop: 6 }}>
                冲突处理（本机已有同 id 记录时）：
              </p>
              <label className="kc-map-note" style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  type="radio"
                  name="policy"
                  checked={policy === 'skip'}
                  onChange={() => setPolicy('skip')}
                />
                <span>
                  跳过：保留本机记录，文件里同 id 的那条不导入（推荐，最安全）
                </span>
              </label>
              <label className="kc-map-note" style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  type="radio"
                  name="policy"
                  checked={policy === 'overwrite'}
                  onChange={() => setPolicy('overwrite')}
                />
                <span>
                  覆盖：删除本机同 id 记录，按文件内容重建。怪谈的 id 会变，指向它的元素、关系、
                  地图坐标会跟着重映射；重建的记录时间戳按导入时刻记。
                </span>
              </label>
              <div className="kc-toolbar" style={{ marginTop: 10 }}>
                <RetroButton className="kc-btn-primary" onClick={() => void doImport()} disabled={importing}>
                  {importing ? '导入中…' : '执行导入'}
                </RetroButton>
              </div>
            </div>
          )}

          {report && (
            <div className="kc-panel" style={{ marginTop: 6 }}>
              <p className="kc-map-note" style={{ color: 'var(--text-main)' }}>
                导入完成：怪谈 新建 {report.storiesCreated} / 覆盖 {report.storiesOverwritten} / 跳过{' '}
                {report.storiesSkipped}；元素 {report.elementsCreated}/{report.elementsOverwritten}/
                {report.elementsSkipped}；关系 {report.relationsCreated}/{report.relationsOverwritten}/
                {report.relationsSkipped}；恢复地图坐标 {report.positionsRestored} 条。
              </p>
              {report.notes.map((n, i) => (
                <p key={i} className="kc-map-note">
                  {n}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* 清空 */}
        <div className="kc-panel" style={{ marginTop: 12 }}>
          <p className="kc-panel-h" style={{ color: 'var(--accent-red)' }}>
            清空全部数据 / CLEAR
          </p>
          <p className="kc-map-note">
            删除所有怪谈（元素和关系随之删除）以及地图坐标。这一步不可撤销。
            <span style={{ color: 'var(--text-main)' }}>
              恢复的唯一办法是之前导出过备份文件，再从 JSON 导入回来。
            </span>
          </p>
          {cleared && (
            <p className="kc-map-note">已清空。如果之前导出过备份，可以用上面的导入功能恢复。</p>
          )}
          {!confirmingClear && (
            <div className="kc-toolbar" style={{ marginTop: 10 }}>
              <RetroButton
                className="kc-btn-danger"
                onClick={() => {
                  setConfirmingClear(true)
                  setClearAck(false)
                  setCleared(false)
                }}
                disabled={busy}
              >
                清空…
              </RetroButton>
            </div>
          )}
          {confirmingClear && (
            <div
              className="kc-panel"
              style={{
                marginTop: 10,
                borderColor: 'color-mix(in oklab, var(--brick) 45%, var(--hair))',
                backgroundColor: 'color-mix(in oklab, var(--brick) 5%, var(--paper))',
              }}
            >
              <p className="kc-map-note" style={{ color: 'var(--text-main)' }}>
                确认要删除全部数据吗？删除后无法从系统里找回；只有导出过的 JSON 备份能恢复内容。
              </p>
              <label
                className="kc-map-note"
                style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}
              >
                <input
                  type="checkbox"
                  checked={clearAck}
                  onChange={(e) => setClearAck(e.target.checked)}
                  style={{ accentColor: 'var(--brick)' }}
                />
                我知道这一步不可恢复
              </label>
              <div className="kc-toolbar" style={{ marginTop: 10 }}>
                <RetroButton className="kc-btn-danger" onClick={() => void doClear()} disabled={!clearAck || busy}>
                  确认清空
                </RetroButton>
                <RetroButton onClick={() => setConfirmingClear(false)}>取消</RetroButton>
              </div>
            </div>
          )}
        </div>
      </RetroWindow>

      <ModeBanner />
    </div>
  )
}
