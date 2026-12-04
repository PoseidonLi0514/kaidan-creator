/**
 * 导入解析：TXT / Markdown → { title, body, summary, tags }。
 *
 * 原则：**body 必须尽量保留原文**。
 * - TXT：原文整体入库，只从首行猜标题，不改动正文
 * - Markdown：剥掉 YAML frontmatter 后，正文保留（含 # 标题行本身），
 *   标题取 frontmatter.title 或第一个 H1，都取不到才用文件名
 */

import type { StorySourceType } from '../types/domain'

export interface ParsedImport {
  title: string
  body: string
  summary: string
  tags: string[]
  sourceType: StorySourceType
  sourceName: string
}

const MAX_SUMMARY = 120

/** 从文件名去掉扩展名，作为兜底标题 */
export function titleFromFilename(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? filename
  return base.replace(/\.(txt|md|markdown|text)$/i, '').trim() || '未命名怪谈'
}

/** 取正文前若干字做摘要，压缩空白 */
export function summarize(body: string, limit = MAX_SUMMARY): string {
  const flat = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (flat.length <= limit) return flat
  return `${flat.slice(0, limit)}…`
}

interface Frontmatter {
  data: Record<string, string | string[]>
  rest: string
}

/** 极简 YAML frontmatter：只支持 key: value 与 key: [a, b] / 短横线列表 */
function parseFrontmatter(raw: string): Frontmatter | null {
  const normalized = raw.replace(/^\uFEFF/, '')
  if (!normalized.startsWith('---')) return null
  const end = normalized.indexOf('\n---', 3)
  if (end === -1) return null
  const head = normalized.slice(3, end)
  const rest = normalized.slice(end + 4).replace(/^\r?\n/, '')

  const data: Record<string, string | string[]> = {}
  let currentKey: string | null = null

  for (const line of head.split(/\r?\n/)) {
    if (!line.trim()) continue
    const listItem = /^\s*-\s+(.*)$/.exec(line)
    if (listItem && currentKey) {
      const prev = data[currentKey]
      const value = listItem[1].trim().replace(/^["']|["']$/g, '')
      data[currentKey] = Array.isArray(prev) ? [...prev, value] : [value]
      continue
    }
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line)
    if (kv) {
      const key = kv[1].toLowerCase()
      currentKey = key
      const value = kv[2].trim()
      if (!value) {
        data[key] = []
        continue
      }
      if (value.startsWith('[') && value.endsWith(']')) {
        data[key] = value
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean)
      } else {
        data[key] = value.replace(/^["']|["']$/g, '')
      }
    }
  }
  return { data, rest }
}

function asString(v: string | string[] | undefined): string | null {
  if (typeof v === 'string') return v.trim() || null
  if (Array.isArray(v) && v.length > 0) return v[0]
  return null
}

function asTags(v: string | string[] | undefined): string[] {
  if (!v) return []
  const list = Array.isArray(v) ? v : v.split(/[,，、]/)
  return list.map((t) => t.trim()).filter(Boolean)
}

/** 取第一个 Markdown H1，找不到返回 null */
function firstH1(md: string): string | null {
  for (const line of md.split(/\r?\n/)) {
    const m = /^#\s+(.+)$/.exec(line.trim())
    if (m) return m[1].trim() || null
  }
  return null
}

/** TXT：首行短且不像正文句子时当作标题，但不从 body 里删除 */
function guessTxtTitle(body: string): string | null {
  const lines = body.split(/\r?\n/).map((l) => l.trim())
  const first = lines.find((l) => l.length > 0)
  if (!first) return null
  if (first.length > 40) return null
  if (/[。！？!?]$/.test(first)) return null
  return first
}

export function parseTxt(text: string, filename: string): ParsedImport {
  const body = text.replace(/^\uFEFF/, '')
  return {
    title: guessTxtTitle(body) ?? titleFromFilename(filename),
    body,
    summary: summarize(body),
    tags: [],
    sourceType: 'import-txt',
    sourceName: filename,
  }
}

export function parseMarkdown(text: string, filename: string): ParsedImport {
  const raw = text.replace(/^\uFEFF/, '')
  const fm = parseFrontmatter(raw)
  const content = fm?.rest ?? raw

  const title =
    (fm && asString(fm.data.title)) ?? (fm && asString(fm.data.name)) ?? firstH1(content) ?? titleFromFilename(filename)

  return {
    title,
    // 正文保留 frontmatter 之后的内容，标题行不剥离——原文完整性优先
    body: content,
    summary: (fm && asString(fm.data.summary)) ?? summarize(content),
    tags: fm ? asTags(fm.data.tags ?? fm.data.tag) : [],
    sourceType: 'import-md',
    sourceName: filename,
  }
}

/** 按扩展名分派；未知扩展名按纯文本处理 */
export function parseImportFile(filename: string, text: string): ParsedImport {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return parseMarkdown(text, filename)
  }
  return parseTxt(text, filename)
}

/** 读取 File 对象为文本。优先 UTF-8，遇到替换字符比例过高时回退 GBK。 */
export async function readFileText(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buf)
  const bad = (utf8.match(/\uFFFD/g) ?? []).length
  if (bad > 0 && bad / Math.max(utf8.length, 1) > 0.005) {
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return utf8
    }
  }
  return utf8
}
