import { useRef, useState } from 'react'
import RetroButton from './retro/RetroButton'
import { STORY_SOURCE_LABEL } from '../types/domain'
import { parseImportFile, readFileText, type ParsedImport } from '../lib/importParsers'
import { useAppStore } from '../store/useAppStore'
import { isDemoMode } from '../data'

interface Props {
  onImported: (id: string) => void
  /**
   * 未展开时那颗按钮上的字。
   *
   * 空态里希望它写「导入第一则怪谈」，工具栏里希望写「导入怪谈」，
   * 而流程（选文件 / 粘贴 / 预览 / 确认）完全一样，所以只把标题传进来，
   * 不给空态另写一套导入。
   */
  label?: string
}

export default function ImportPanel({ onImported, label = '导入怪谈' }: Props) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ParsedImport | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteTitle, setPasteTitle] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const importStory = useAppStore((s) => s.importStory)

  function reset() {
    setPreview(null)
    setPasteText('')
    setPasteTitle('')
    setError(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function handleFile(file: File) {
    setError(null)
    setBusy(true)
    try {
      const text = await readFileText(file)
      if (!text.trim()) {
        setError('这个文件是空的。')
        return
      }
      setPreview(parseImportFile(file.name, text))
    } catch (err) {
      setError(`读取失败：${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  async function commit(p: ParsedImport) {
    setBusy(true)
    setError(null)
    try {
      const story = await importStory({
        title: p.title,
        body: p.body,
        summary: p.summary,
        tags: p.tags,
        sourceType: p.sourceType,
        sourceName: p.sourceName,
      })
      reset()
      setOpen(false)
      onImported(story.id)
    } catch (err) {
      setError(`保存失败：${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  function commitPaste() {
    const body = pasteText
    if (!body.trim()) {
      setError('正文为空。')
      return
    }
    const title = pasteTitle.trim() || body.trim().split(/\r?\n/)[0].slice(0, 40) || '未命名怪谈'
    void commit({
      title,
      body,
      summary: body.replace(/\s+/g, ' ').slice(0, 120),
      tags: [],
      sourceType: 'manual',
      sourceName: '粘贴导入',
    })
  }

  if (!open) {
    return (
      <RetroButton className="kc-btn-primary" onClick={() => setOpen(true)}>
        {label}
      </RetroButton>
    )
  }

  return (
    <div className="kc-panel" style={{ marginTop: 12, width: '100%' }}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="kc-panel-h" style={{ margin: 0, borderBottom: 'none', padding: 0 }}>
            导入怪谈 / IMPORT
          </h2>
          <p className="kc-stat-note">
            支持 .txt 与 .md。原文会完整保留，不做改写。
            {isDemoMode && ' 演示模式下只存本机浏览器。'}
          </p>
        </div>
        <RetroButton
          className="kc-btn-small"
          onClick={() => {
            reset()
            setOpen(false)
          }}
        >
          取消
        </RetroButton>
      </div>

      {!preview && (
        <>
          <label
            className="kc-empty-block"
            style={{
              cursor: 'pointer',
              alignItems: 'center',
              marginTop: 12,
              padding: '18px 16px',
              backgroundColor: 'var(--paper)',
              textAlign: 'center',
              fontSize: 13.5,
              color: 'var(--petrol)',
            }}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,.markdown,text/plain,text/markdown"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFile(f)
              }}
            />
            点击选择 .txt / .md 文件
          </label>

          <div className="kc-fold-body">
            <p className="kc-stat-note" style={{ marginBottom: 8 }}>
              或者直接粘贴文本
            </p>
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="标题（留空则取首行）"
              className="kc-field"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder="把怪谈原文贴在这里……"
              className="kc-field"
              style={{ marginTop: 8 }}
            />
            <RetroButton
              className="kc-btn-primary"
              onClick={commitPaste}
              disabled={busy || !pasteText.trim()}
              style={{ marginTop: 10 }}
            >
              {busy ? '保存中…' : '保存粘贴内容'}
            </RetroButton>
          </div>
        </>
      )}

      {preview && (
        <div className="kc-fold-body">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block">
              <span className="kc-stat-note">标题</span>
              <input
                value={preview.title}
                onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                className="kc-field"
              />
            </label>
            <span className="kc-tag">
              {STORY_SOURCE_LABEL[preview.sourceType]} · {preview.sourceName}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2" style={{ marginTop: 8 }}>
            <label className="block">
              <span className="kc-stat-note">摘要（可编辑）</span>
              <textarea
                value={preview.summary}
                rows={3}
                onChange={(e) => setPreview({ ...preview, summary: e.target.value })}
                className="kc-field"
              />
            </label>
            <label className="block">
              <span className="kc-stat-note">标签（逗号分隔）</span>
              <input
                value={preview.tags.join(', ')}
                onChange={(e) =>
                  setPreview({
                    ...preview,
                    tags: e.target.value
                      .split(/[,，]/)
                      .map((t) => t.trim())
                      .filter(Boolean),
                  })
                }
                className="kc-field"
              />
            </label>
          </div>

          <div style={{ marginTop: 8 }}>
            <span className="kc-stat-note">
              原文预览（{preview.body.length} 字，将原样保存）
            </span>
            <pre className="kc-field" style={{ maxHeight: '14rem', overflow: 'auto', marginTop: 4 }}>
              {preview.body.slice(0, 2000)}
              {preview.body.length > 2000 ? '\n…' : ''}
            </pre>
          </div>

          <div className="kc-toolbar" style={{ marginTop: 8 }}>
            <RetroButton
              onClick={() => void commit(preview)}
              disabled={busy}
              className={busy ? undefined : 'kc-btn-active'}
            >
              {busy ? '保存中…' : '确认导入'}
            </RetroButton>
            <RetroButton onClick={reset}>重新选择</RetroButton>
          </div>
        </div>
      )}

      {error && <p className="kc-stat-note" style={{ color: 'var(--accent-red)' }}>{error}</p>}
    </div>
  )
}
