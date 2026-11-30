import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { EventRecord } from '@ariake/shared'
import type { EventDraft } from '../src/sources/types'

const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')

/** フィクスチャは 2026-11-29（日）時点の公式サイトの写し。 */
export const FIXTURE_TODAY = '2026-11-29'
export const FIXTURE_NOW = new Date('2026-11-29T00:10:00.000Z') // 日本時間 11/29 09:10

export const fixture = (name: string): string => readFileSync(path.join(FIXTURES_DIR, name), 'utf-8')

export const makeDraft = (overrides: Partial<EventDraft> = {}): EventDraft => ({
  facility: 'ariake-arena',
  key: '1',
  title: 'テスト公演',
  performers: null,
  category: 'live',
  status: 'scheduled',
  periods: [{ start: '2026-12-01', end: '2026-12-01' }],
  times: {},
  timeNote: null,
  venue: null,
  audience: null,
  description: null,
  imageUrl: null,
  url: 'https://example.com/event/1',
  ...overrides,
})

export const makeRecord = (overrides: Partial<EventRecord> = {}): EventRecord => ({
  id: 'ariake-arena-1',
  facility: 'ariake-arena',
  title: 'テスト公演',
  performers: null,
  category: 'live',
  status: 'scheduled',
  periods: [{ start: '2026-12-01', end: '2026-12-01' }],
  times: {},
  timeNote: null,
  venue: null,
  audience: null,
  description: null,
  imageUrl: null,
  url: 'https://example.com/event/1',
  visitors: 13_500,
  firstSeenAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
})
