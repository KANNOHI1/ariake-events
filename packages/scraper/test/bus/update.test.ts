import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseBusDataset, readBusDeparture } from '@ariake/shared'
import { updateBusTimetable, type BusUpdateOptions } from '../../src/bus/update'
import { NOW, fakeApi, poleId, simpleRaw, timetable } from './helpers'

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
    ;(broken.timetables[poleId('有明二丁目', 1)] as unknown[]).push(timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['99:99', '門前仲町']] }))
    const result = await update({ fetchText: fakeApi(broken).fetchText })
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
      timetable({ stop: '有明二丁目', pole: 1, calendar: '85-170', trips: [['00:10', '門前仲町', { 'odpt:isMidnight': true }]] })
    )
    const result = await update({ fetchText: fakeApi(raw).fetchText })
    expect(result.ok).toBe(true)
    expect(result.summary).toMatch(/^バス時刻表: ⚠️ 要確認/)
    expect(result.notes).toEqual(['バス時刻表: 24時以降の便（1 本）は載せていません'])
    expect(existsSync(outputPath)).toBe(true)
  })
})
