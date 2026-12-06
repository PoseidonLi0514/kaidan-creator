import assert from 'node:assert/strict'
import test from 'node:test'

import { BACKUP_KIND, BACKUP_VERSION, validateBackup } from '../src/data/backupValidation.ts'
import { contourField, marchingSquares } from '../src/lib/contour.ts'
import { formatClock, formatDateTime } from '../src/lib/date.ts'
import { computeDeterministicLayout, normalizeLayout, resolveOverlaps } from '../src/lib/graphLayout.ts'
import { parseImportFile, summarize } from '../src/lib/importParsers.ts'
import { storyCodes } from '../src/lib/storyCode.ts'
import type { Story } from '../src/types/domain.ts'

test('parseImportFile preserves original markdown body after frontmatter', () => {
  const raw = [
    '---',
    'title: 深夜车站',
    'tags: [电车, 规则]',
    '---',
    '# 深夜车站',
    '末班车之后不要回头。',
  ].join('\n')

  const parsed = parseImportFile('station.md', raw)
  assert.equal(parsed.title, '深夜车站')
  assert.deepEqual(parsed.tags, ['电车', '规则'])
  assert.equal(parsed.sourceType, 'import-md')
  assert.equal(parsed.body, '# 深夜车站\n末班车之后不要回头。')
})

test('parseImportFile infers short first line title for txt without mutating body', () => {
  const raw = '无人的电话亭\n\n凌晨两点电话铃响了，千万不要接听。'
  const parsed = parseImportFile('fallback.txt', raw)
  assert.equal(parsed.title, '无人的电话亭')
  assert.equal(parsed.body, raw)
  assert.equal(parsed.sourceType, 'import-txt')
  assert.ok(summarize('  # 标题\n正文内容  ').includes('正文内容'))
})

test('storyCodes orders deterministically by createdAt then id', () => {
  const mk = (id: string, createdAt: string): Story => ({
    id,
    title: id,
    body: 'body',
    summary: '',
    tags: [],
    sourceType: 'manual',
    sourceName: null,
    aiGenerated: false,
    aiModel: null,
    createdAt,
    updatedAt: createdAt,
  })
  const codes = storyCodes([
    mk('b', '2026-01-01T00:00:00Z'),
    mk('a', '2026-01-01T00:00:00Z'),
    mk('c', '2026-01-02T00:00:00Z'),
  ])
  assert.equal(codes.get('a'), 'KC-0001')
  assert.equal(codes.get('b'), 'KC-0002')
  assert.equal(codes.get('c'), 'KC-0003')
})

test('computeDeterministicLayout and resolveOverlaps are deterministic and non-overlapping', () => {
  const ids = ['s3', 's1', 's2', 's4']
  const edges = [
    { source: 's1', target: 's2' },
    { source: 's2', target: 's3' },
  ]
  const a = normalizeLayout(computeDeterministicLayout(ids, edges), 600)
  const b = normalizeLayout(computeDeterministicLayout([...ids].reverse(), [...edges].reverse()), 600)
  assert.deepEqual(a, b)

  const resolved = resolveOverlaps(a, { width: 208, height: 84, gapX: 28, gapY: 22 })
  const pts = Object.values(resolved)
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const dx = Math.abs(pts[i].x - pts[j].x)
      const dy = Math.abs(pts[i].y - pts[j].y)
      assert.ok(dx >= 208 + 27.9 || dy >= 84 + 21.9, 'nodes should not overlap after resolution')
    }
  }
})

test('contourField produces deterministic closed paths across density bands', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 40, y: 10 },
    { x: 20, y: 45 },
  ]
  const res1 = contourField(points, { radius: 165, cellSize: 11, thresholds: [0.33, 0.55, 0.78] })
  const res2 = contourField(points, { radius: 165, cellSize: 11, thresholds: [0.33, 0.55, 0.78] })
  assert.deepEqual(res1, res2)
  assert.equal(res1.levels.length, 3)
  assert.ok(res1.levels[0].paths.length >= 1)

  const single = marchingSquares(points, { radius: 165, cellSize: 11, threshold: 0.33 })
  assert.deepEqual(single.paths, res1.levels[0].paths)
})

test('date formatters handle valid dates and invalid strings gracefully', () => {
  const d = new Date(2026, 0, 2, 3, 4, 5)
  assert.equal(formatClock(d), '2026-01-02 03:04:05')
  assert.equal(formatDateTime(d.toISOString()), '2026-01-02 03:04')
  assert.equal(formatDateTime('not-a-date'), 'not-a-date')
})

test('validateBackup accepts ai-edited origin and rejects dangling references', () => {
  const valid = validateBackup({
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: '2026-12-06T00:00:00Z',
    stories: [
      {
        id: 'story_1',
        title: '测试',
        body: '正文',
        summary: '',
        tags: [],
        sourceType: 'manual',
        sourceName: null,
        aiGenerated: false,
        aiModel: null,
        createdAt: '2026-12-06T00:00:00Z',
        updatedAt: '2026-12-06T00:00:00Z',
      },
    ],
    elements: [
      {
        id: 'el_1',
        storyId: 'story_1',
        kind: 'rule',
        name: '禁忌',
        description: '',
        origin: 'ai-edited',
        createdAt: '2026-12-06T00:00:00Z',
      },
    ],
    relations: [],
    mapPositions: [{ storyId: 'story_1', x: 1, y: 2 }],
  })
  assert.equal(valid.ok, true)

  const broken = validateBackup({
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: '2026-12-06T00:00:00Z',
    stories: [],
    elements: [
      {
        id: 'el_1',
        storyId: 'missing_story',
        kind: 'rule',
        name: '禁忌',
        description: '',
        origin: 'user',
        createdAt: '2026-12-06T00:00:00Z',
      },
    ],
    relations: [],
    mapPositions: [],
  })
  assert.equal(broken.ok, false)
  assert.ok(broken.issues.some((i) => i.item === 'elements[0].storyId'))
})
