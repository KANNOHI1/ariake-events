import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FACILITY_IDS, parseBusDataset, parseDataset, type FacilityId } from '@ariake/shared'
import { loadPrevious, runCli } from '../src/cli'
import type { Source, SourceResult } from '../src/sources'
import { NOW as BUS_NOW, fakeApi, fullRaw, poleId, simpleRaw } from './bus/helpers'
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

describe('runCli: バス時刻表', () => {
  // 都バスの公式データだけを返す偽の取得関数（施設の取得は sources で差し替えているので、ほかの URL は呼ばれない）
  const busPath = () => path.join(dir, 'src', 'bus.json')
  const runWithBus = (fetch: (url: string) => Promise<string>, extra: Partial<Parameters<typeof runCli>[0]> = {}) =>
    run(healthy(), { busOutputPath: busPath(), fetchText: fetch, ...extra })

  it('イベントに続けてバス時刻表も書き出し、結果をレポートに載せる', async () => {
    const reportPath = path.join(dir, 'report.md')
    const code = await runWithBus(fakeApi(fullRaw()).fetchText, { reportPath, now: BUS_NOW })
    expect(code).toBe(0)
    expect(parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8'))).events).toHaveLength(5)
    const bus = parseBusDataset(JSON.parse(readFileSync(busPath(), 'utf-8')))
    expect(bus.stops.map((stop) => stop.name)).toEqual(['有明二丁目', '有明小中学校前', '都橋住宅前'])
    const report = readFileSync(reportPath, 'utf-8')
    expect(report).toContain('バス時刻表: ✅ 正常（公式データ 2026-11-26 更新分、3 停留所・のべ 3 系統・9 便）')
    expect(report).toContain('すべての施設を正常に取得しました')
  })

  it('確認のみ（--dry-run 相当）では、バス時刻表も書き出さない', async () => {
    expect(await runWithBus(fakeApi(fullRaw()).fetchText, { now: BUS_NOW, dryRun: true })).toBe(0)
    expect(existsSync(busPath())).toBe(false)
  })

  it('公式データが筋の通らない内容なら、バス時刻表は書き出さず、理由をレポートに載せて 2 を返す', async () => {
    const reportPath = path.join(dir, 'report.md')
    // simpleRaw は「有明二丁目」だけを持つ。既定の3停留所のうち2つが見つからない
    const code = await runWithBus(fakeApi(simpleRaw()).fetchText, { reportPath })
    expect(code).toBe(2)
    expect(existsSync(outputPath)).toBe(true) // events.json は更新されている
    expect(existsSync(busPath())).toBe(false) // 筋の通らないバス時刻表は書き出さない
    const report = readFileSync(reportPath, 'utf-8')
    expect(report).toContain('バス時刻表: ❌ 更新できませんでした')
    expect(report).toContain('有明小中学校前: 停留所が見つからない')
    expect(report).not.toContain('すべての施設を正常に取得しました')
  })

  it('バス時刻表が前回より大きく減っていたら書き換えず 2 を返す。急減を受け入れる指定（acceptDrop）があれば書き換える', async () => {
    expect(await runWithBus(fakeApi(fullRaw()).fetchText, { now: BUS_NOW })).toBe(0)
    const before = readFileSync(busPath(), 'utf-8')

    // 有明二丁目 の のりば2（東京テレポート駅前方面）が、公式データから無くなった
    const shrunk = fullRaw()
    shrunk.poles['有明二丁目'] = (shrunk.poles['有明二丁目'] as unknown[]).slice(0, 1)
    delete shrunk.timetables[poleId('有明二丁目', 2)]

    const reportPath = path.join(dir, 'report.md')
    expect(await runWithBus(fakeApi(shrunk).fetchText, { now: BUS_NOW, reportPath })).toBe(2)
    expect(readFileSync(busPath(), 'utf-8')).toBe(before)
    expect(readFileSync(reportPath, 'utf-8')).toContain('有明二丁目 海01 東京テレポート駅前行（平日）が無くなった')

    expect(await runWithBus(fakeApi(shrunk).fetchText, { now: BUS_NOW, acceptDrop: true })).toBe(0)
    const bus = parseBusDataset(JSON.parse(readFileSync(busPath(), 'utf-8')))
    expect(bus.stops[0]?.routes[0]?.directions.map((direction) => direction.destination)).toEqual(['門前仲町'])
  })

  it('バス時刻表の取得に失敗しても、events.json は更新し、2 を返す', async () => {
    const code = await runWithBus(async (url) => {
      throw new Error(`${url}: HTTP 503`)
    })
    expect(code).toBe(2)
    expect(parseDataset(JSON.parse(readFileSync(outputPath, 'utf-8'))).events).toHaveLength(5)
  })

  it('バス時刻表の書き出し先を指定しなければ、バス時刻表には触れない', async () => {
    expect(await run(healthy())).toBe(0) // 既定の fetchText は、呼ばれると例外を投げる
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
