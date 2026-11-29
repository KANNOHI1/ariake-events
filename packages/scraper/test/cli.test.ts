import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FACILITY_IDS, parseDataset, type FacilityId } from '@ariake/shared'
import { loadPrevious, runCli } from '../src/cli'
import type { Source, SourceResult } from '../src/sources'
import { FIXTURE_NOW, makeDraft } from './helpers'

const fetchText = async (url: string): Promise<string> => {
  throw new Error(`unexpected request: ${url}`)
}

const source = (facility: FacilityId, result: Partial<SourceResult> | Error): Source => ({
  facility,
  collect: async () => {
    if (result instanceof Error) throw result
    return { drafts: [], problems: [], warnings: [], ...result }
  },
})

const healthy = (overrides: Partial<Record<FacilityId, Source>> = {}): Source[] =>
  FACILITY_IDS.map(
    (facility) => overrides[facility] ?? source(facility, { drafts: [makeDraft({ facility, key: '1', title: `${facility} の公演` })] })
  )

let dir: string
let outputPath: string
const run = (sources: Source[], extra: Partial<Parameters<typeof runCli>[0]> = {}) =>
  runCli({ outputPath, now: FIXTURE_NOW, fetchText, sources, log: () => {}, ...extra })

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'scraper-cli-'))
  outputPath = path.join(dir, 'data', 'events.json')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('runCli', () => {
  it('全施設が正常なら、スキーマに合った events.json を書き出して 0 を返す', async () => {
    expect(await run(healthy())).toBe(0)
    const dataset = parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(dataset.events).toHaveLength(5)
    expect(readFileSync(outputPath, 'utf-8').endsWith('}\n')).toBe(true)
  })

  it('失敗した施設があっても events.json は更新し、2 を返す', async () => {
    const code = await run(healthy({ 'ariake-garden': source('ariake-garden', new Error('HTTP 503')) }))
    expect(code).toBe(2)
    const dataset = parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(dataset.sources.find((status) => status.facility === 'ariake-garden')?.ok).toBe(false)
    expect(dataset.events).toHaveLength(4)
  })

  it('どの施設からも取得できず、前回のデータも無ければ、ファイルを作らずに 1 を返す', async () => {
    const code = await run(FACILITY_IDS.map((facility) => source(facility, new Error('down'))))
    expect(code).toBe(1)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('全施設が失敗しても、前回のデータがあれば消さずに残す', async () => {
    await run(healthy())
    const code = await run(FACILITY_IDS.map((facility) => source(facility, new Error('down'))))
    expect(code).toBe(2)
    const dataset = parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(dataset.events).toHaveLength(5)
    expect(dataset.sources.every((status) => !status.ok)).toBe(true)
  })

  it('--dry-run 相当では、取得はするがファイルを書き換えない', async () => {
    expect(await run(healthy(), { dryRun: true })).toBe(0)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('実行サマリーとレポートを指定の場所に書き出す', async () => {
    const summaryPath = path.join(dir, 'summary.md')
    const reportPath = path.join(dir, 'report.md')
    writeFileSync(summaryPath, '既存の内容\n')
    await run(healthy({ 'ariake-arena': source('ariake-arena', new Error('HTTP 500')) }), { summaryPath, reportPath })

    expect(readFileSync(summaryPath, 'utf-8')).toMatch(/^既存の内容\n## スクレイピング結果/)
    expect(readFileSync(reportPath, 'utf-8')).toContain('- **有明アリーナ**: HTTP 500')
  })

  it('前回の events.json が壊れていたら、取得は続けるが 2 を返してレポートに書く', async () => {
    await run(healthy())
    writeFileSync(outputPath, '{"schemaVersion": 2, "events": [')
    const reportPath = path.join(dir, 'report.md')

    expect(await run(healthy(), { reportPath })).toBe(2)
    expect(() => parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))).not.toThrow()
    const report = readFileSync(reportPath, 'utf-8')
    expect(report).toContain('前回の events.json を読み込めなかった')
    expect(report).not.toContain('すべての施設を正常に取得しました')
  })

  it('前回のデータを引き継ぎ、2回目の実行でも初出日時を保つ', async () => {
    await run(healthy())
    await runCli({ outputPath, now: new Date('2026-11-30T00:10:00.000Z'), fetchText, sources: healthy(), log: () => {} })
    const dataset = parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(dataset.generatedAt).toBe('2026-11-30T00:10:00.000Z')
    expect(dataset.events.every((event) => event.firstSeenAt === FIXTURE_NOW.toISOString())).toBe(true)
  })
})

describe('loadPrevious', () => {
  it('ファイルが無ければ、問題なしとして null を返す（初回実行）', () => {
    expect(loadPrevious(outputPath)).toEqual({ dataset: null, problem: null })
  })

  it('旧形式（配列）のファイルは、読めなかった理由を返す', () => {
    const legacyPath = path.join(dir, 'legacy.json')
    writeFileSync(legacyPath, '[{"eventName":"旧形式"}]')
    const result = loadPrevious(legacyPath)
    expect(result.dataset).toBeNull()
    expect(result.problem).toMatch(/形式が不正/)
  })
})
