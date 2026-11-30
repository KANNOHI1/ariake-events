import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseBusDataset, readBusDeparture, type BusDataset } from '@ariake/shared'
import { findBusDrops, updateBusTimetable, type BusUpdateOptions } from '../../src/bus/update'
import { NOW, SATURDAYS, SUNDAYS, WEEKDAYS, calendar, fakeApi, poleId, rawData, relist, simpleRaw, timetable } from './helpers'

let dir: string
let outputPath: string

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'scraper-bus-'))
  outputPath = path.join(dir, 'data', 'bus.json')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const update = (overrides: Partial<BusUpdateOptions> = {}) =>
  updateBusTimetable({ outputPath, now: NOW, fetchText: fakeApi(simpleRaw()).fetchText, stopNames: ['有明二丁目'], ...overrides })

describe('updateBusTimetable', () => {
  it('公式データから作ったバス時刻表を書き出す', async () => {
    const result = await update()
    expect(result).toEqual({
      ok: true,
      summary: 'バス時刻表: ✅ 正常（公式データ 2026-11-26 更新分、1 停留所・のべ 1 系統・8 便）',
      notes: [],
    })
    const written = parseBusDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(written.stops.map((stop) => stop.name)).toEqual(['有明二丁目'])
    expect(written.generatedAt).toBe(NOW.toISOString())
  })

  it('1便を1行に書き出す（ダイヤ改正の差分を、そのまま読めるように）', async () => {
    await update()
    const lines = readFileSync(outputPath, 'utf-8').split('\n').map((line) => line.trim().replace(/,$/, ''))
    expect(lines).toContain('"06:46"')
    expect(lines.filter((line) => /^"\d{2}:\d{2}/.test(line)).every((line) => readBusDeparture(JSON.parse(line) as string) !== null)).toBe(true)
  })

  it('確認のみ（dryRun）のときは、ファイルを書かない', async () => {
    const result = await update({ dryRun: true })
    expect(result.ok).toBe(true)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('取得に失敗したら、前回のファイルをそのまま残し、要確認として知らせる', async () => {
    await update()
    const before = readFileSync(outputPath, 'utf-8')

    const result = await update({
      now: new Date('2026-12-05T21:07:00.000Z'),
      fetchText: async () => {
        throw new Error('https://api-public.odpt.org/…: HTTP 503')
      },
    })
    expect(result.ok).toBe(false)
    expect(result.summary).toBe('バス時刻表: ❌ 更新できませんでした（前回のデータ（公式データ 2026-11-26 更新分）を表示し続けます。）')
    expect(result.notes).toEqual([
      'バス時刻表を更新できませんでした: https://api-public.odpt.org/…: HTTP 503 前回のデータ（公式データ 2026-11-26 更新分）を表示し続けます。',
    ])
    expect(readFileSync(outputPath, 'utf-8')).toBe(before)
  })

  it('公式データが筋の通らない内容なら、書き換えずに理由を知らせる', async () => {
    await update()
    const before = readFileSync(outputPath, 'utf-8')

    const broken = simpleRaw()
    ;(broken.timetables[poleId('有明二丁目', 1)] as unknown[]).push(
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['99:99', '門前仲町']], id: 'broken' })
    )
    const result = await update({ fetchText: fakeApi(relist(broken)).fetchText })
    expect(result.ok).toBe(false)
    expect(result.notes[0]).toMatch(/^バス時刻表を更新できませんでした: 有明二丁目 海01: 読み取れない便がある/)
    expect(readFileSync(outputPath, 'utf-8')).toBe(before)
  })

  it('前回のファイルが無いときに失敗したら、表示できるデータが無いことを知らせる', async () => {
    const result = await update({ stopNames: ['存在しない停留所'] })
    expect(result.ok).toBe(false)
    expect(result.notes).toEqual(['バス時刻表を更新できませんでした: 存在しない停留所: 停留所が見つからない 表示できるバス時刻表がありません。'])
    expect(existsSync(outputPath)).toBe(false)
  })

  it('前回のファイルが壊れていても、今回の取得で作り直す', async () => {
    await update()
    writeFileSync(outputPath, '{ broken', 'utf-8')
    expect((await update()).ok).toBe(true)
    expect(() => parseBusDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))).not.toThrow()
  })

  it('時間内に終わらなければ、失敗として扱う', async () => {
    const result = await update({ timeoutMs: 20, fetchText: () => new Promise(() => {}) })
    expect(result.ok).toBe(false)
    expect(result.notes[0]).toContain('バス時刻表: 0秒でタイムアウト')
  })

  it('採用はするが知らせることがあれば、要確認にする', async () => {
    const raw = simpleRaw()
    ;(raw.timetables[poleId('有明二丁目', 1)] as unknown[]).push(
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['00:10', '門前仲町', { 'odpt:isMidnight': true }]], id: 'midnight' })
    )
    const result = await update({ fetchText: fakeApi(relist(raw)).fetchText })
    expect(result.ok).toBe(true)
    expect(result.summary).toMatch(/^バス時刻表: ⚠️ 要確認/)
    expect(result.notes).toEqual(['バス時刻表: 24時以降の便（1 本）は載せていません'])
    expect(existsSync(outputPath)).toBe(true)
  })
})

describe('updateBusTimetable: 前回のデータより大きく減ったとき', () => {
  const KEEPING = '前回のデータ（公式データ 2026-11-26 更新分）を表示し続けます。'
  /** 有明二丁目 のりば1（門前仲町方面）だけの材料。平日の便を `weekdayTimes` にする */
  const monzenOnly = (weekdayTimes: string[]) =>
    rawData(
      { 有明二丁目: [1] },
      [
        timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: weekdayTimes.map((time) => [time, '門前仲町']) }),
        timetable({ stop: '有明二丁目', pole: 1, calendar: '85-160', trips: [['06:48', '門前仲町']] }),
        timetable({ stop: '有明二丁目', pole: 1, calendar: '85-100', trips: [['06:47', '門前仲町']] }),
      ],
      [calendar('85-170', '平日', WEEKDAYS), calendar('85-160', '土曜', SATURDAYS), calendar('85-100', '休日', SUNDAYS)]
    )

  it('前回あった方面が無くなっていたら、書き換えずに知らせる（公式データの一部が欠けた応答かもしれない）', async () => {
    await update()
    const before = readFileSync(outputPath, 'utf-8')

    // のりば2（東京テレポート駅前方面）が、公式の一覧ごと無くなった
    const result = await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50'])).fetchText })
    expect(result.ok).toBe(false)
    expect(result.notes).toEqual([
      'バス時刻表を更新できませんでした: 前回のデータより大きく減っている（' +
        '有明二丁目 海01 東京テレポート駅前行（平日）が無くなった / 有明二丁目 海01 東京テレポート駅前行（土曜）が無くなった / 有明二丁目 海01 東京テレポート駅前行（休日）が無くなった' +
        `）。ダイヤ改正などの正しい変化なら、accept_drop を付けて再実行する。 ${KEEPING}`,
    ])
    expect(readFileSync(outputPath, 'utf-8')).toBe(before)
  })

  it('便が半分未満に減っていたら、書き換えずに知らせる', async () => {
    await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50', '07:00', '07:10', '07:20'])).fetchText })
    const before = readFileSync(outputPath, 'utf-8')

    const result = await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50'])).fetchText })
    expect(result.ok).toBe(false)
    expect(result.notes[0]).toContain('有明二丁目 海01 門前仲町行（平日）が 5 便から 2 便に減った')
    expect(readFileSync(outputPath, 'utf-8')).toBe(before)
  })

  it('半分以上残っていれば、ふつうのダイヤ改正として採用する', async () => {
    await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50', '07:00', '07:10'])).fetchText })
    const result = await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50'])).fetchText })
    expect(result).toMatchObject({ ok: true, notes: [] })
  })

  it('正しい変化として受け入れる指定（acceptDrop）があれば、減っていても書き換える', async () => {
    await update()
    const result = await update({ fetchText: fakeApi(monzenOnly(['06:46'])).fetchText, acceptDrop: true })
    expect(result).toMatchObject({ ok: true, notes: [] })
    const written = parseBusDataset(JSON.parse(readFileSync(outputPath, 'utf-8')))
    expect(written.stops[0]?.routes[0]?.directions.map((direction) => direction.destination)).toEqual(['門前仲町'])
  })

  it('確認のみ（dryRun）でも、大きく減っていれば失敗として知らせる', async () => {
    await update()
    const result = await update({ fetchText: fakeApi(monzenOnly(['06:46', '06:50'])).fetchText, dryRun: true })
    expect(result.ok).toBe(false)
  })

  it('前回のファイルが古い形（読めない）なら比べず、今回の取得で作り直す', async () => {
    await update()
    const old = JSON.parse(readFileSync(outputPath, 'utf-8')) as Record<string, unknown>
    writeFileSync(outputPath, JSON.stringify({ ...old, schemaVersion: 1 }), 'utf-8')
    expect(await update({ fetchText: fakeApi(monzenOnly(['06:46'])).fetchText })).toMatchObject({ ok: true, notes: [] })
  })
})

describe('findBusDrops: 前回と今回を、平日・土曜・休日のダイヤごとに比べる', () => {
  const schedules = (weekday: number, holiday: number | null, merged = false) => {
    const times = (count: number) => Array.from({ length: count }, (_, index) => `${String(6 + index).padStart(2, '0')}:00`)
    if (merged) return [{ kinds: ['weekday', 'saturday', 'holiday'] as const, dates: ['2026-11-30'], departures: times(weekday) }]
    return [
      { kinds: ['weekday'] as const, dates: ['2026-11-30'], departures: times(weekday) },
      ...(holiday === null ? [] : [{ kinds: ['holiday'] as const, dates: ['2026-12-06'], departures: times(holiday) }]),
    ]
  }
  const data = (list: ReturnType<typeof schedules>): BusDataset =>
    ({
      schemaVersion: 2,
      generatedAt: NOW.toISOString(),
      sourceUpdatedAt: '2026-11-26T03:08:07+09:00',
      stops: [{ name: '有明二丁目', routes: [{ name: '都04', directions: [{ destination: '勝どき駅前', schedules: list }] }] }],
    }) as unknown as BusDataset

  it('変わっていなければ、何も挙げない', () => {
    expect(findBusDrops(data(schedules(5, 4)), data(schedules(5, 4)))).toEqual([])
  })

  it('ある曜日のダイヤだけ無くなったことも挙げる', () => {
    expect(findBusDrops(data(schedules(5, 4)), data(schedules(5, null)))).toEqual(['有明二丁目 都04 勝どき駅前行（休日）が無くなった'])
  })

  it('別々だったダイヤが同じ時刻表になり、1つにまとまっただけなら、減ったとは数えない', () => {
    expect(findBusDrops(data(schedules(5, 5)), data(schedules(5, null, true)))).toEqual([])
  })

  it('増えた・新しくできたダイヤは挙げない', () => {
    expect(findBusDrops(data(schedules(5, null)), data(schedules(9, 4)))).toEqual([])
  })
})
