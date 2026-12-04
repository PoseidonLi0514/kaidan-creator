import { useRef, useState } from 'react'
import { STORY_SOURCE_LABEL } from '../types/domain'
import { parseImportFile, readFileText, type ParsedImport } from '../lib/importParsers'
import { useAppStore } from '../store/useAppStore'
import { isDemoMode } from '../data'

interface Props {
  onImported: (id: string) => void
}

export default function ImportPanel({ onImported }: Props) {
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="border border-neutral-700 px-4 py-2 text-sm text-neutral-200 transition hover:border-neutral-500 hover:bg-neutral-900"
      >
        导入怪谈
      </button>
    )
  }

  return (
    <div className="space-y-4 border border-neutral-800 bg-neutral-950/60 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm tracking-wide text-neutral-200">导入怪谈</h2>
          <p className="mt-1 text-xs text-neutral-500">
            支持 .txt 与 .md。原文会完整保留，不做改写。
            {isDemoMode && ' 演示模式下只存本机浏览器。'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            reset()
            setOpen(false)
          }}
          className="text-xs text-neutral-500 hover:text-neutral-300"
        >
          取消
        </button>
      </div>

      {!preview && (
        <>
          <label className="block cursor-pointer border border-dashed border-neutral-700 px-4 py-8 text-center text-sm text-neutral-400 transition hover:border-neutral-500">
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

          <div className="space-y-2 border-t border-neutral-800 pt-4">
            <p className="text-xs text-neutral-500">或者直接粘贴文本</p>
            <input
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="标题（留空则取首行）"
              className="w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-600"
            />
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder="把怪谈原文贴在这里……"
              className="w-full resize-y border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm leading-relaxed text-neutral-100 outline-none focus:border-neutral-600"
            />
            <button
              type="button"
              disabled={busy || !pasteText.trim()}
              onClick={commitPaste}
              className="border border-neutral-700 px-4 py-2 text-sm text-neutral-200 transition hover:border-neutral-500 disabled:opacity-40"
            >
              {busy ? '保存中…' : '保存粘贴内容'}
            </button>
          </div>
        </>
      )}

      {preview && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block">
              <span className="text-xs text-neutral-500">标题</span>
              <input
                value={preview.title}
                onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                className="mt-1 w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-neutral-600"
              />
            </label>
            <span className="border border-neutral-800 px-2 py-1 text-[11px] text-neutral-400">
              {STORY_SOURCE_LABEL[preview.sourceType]} · {preview.sourceName}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs text-neutral-500">摘要（可编辑）</span>
              <textarea
                value={preview.summary}
                rows={3}
                onChange={(e) => setPreview({ ...preview, summary: e.target.value })}
                className="mt-1 w-full resize-y border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs leading-relaxed text-neutral-200 outline-none focus:border-neutral-600"
              />
            </label>
            <label className="block">
              <span className="text-xs text-neutral-500">标签（逗号分隔）</span>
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
                className="mt-1 w-full border border-neutral-800 bg-neutral-900 px-3 py-2 text-xs text-neutral-200 outline-none focus:border-neutral-600"
              />
            </label>
          </div>

          <div>
            <span className="text-xs text-neutral-500">
              原文预览（{preview.body.length} 字，将原样保存）
            </span>
            <pre className="mt-1 max-h-56 overflow-auto border border-neutral-800 bg-black/40 p-3 text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-400">
              {preview.body.slice(0, 2000)}
              {preview.body.length > 2000 ? '\n…' : ''}
            </pre>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void commit(preview)}
              className="border border-neutral-600 bg-neutral-800 px-4 py-2 text-sm text-neutral-100 transition hover:bg-neutral-700 disabled:opacity-40"
            >
              {busy ? '保存中…' : '确认导入'}
            </button>
            <button
              type="button"
              onClick={reset}
              className="border border-neutral-800 px-4 py-2 text-sm text-neutral-400 transition hover:border-neutral-600"
            >
              重新选择
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
