// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { FACILITY_IDS, firstDateOf, parseDataset } from '@ariake/shared'

/**
 * 契約テスト: 実際に配信する public/data/events.json が、Web の読むスキーマに合っていること。
 * スクレイパーの出力形式と Web の期待がずれたら、ここで落ちる。
 */
describe('public/data/events.json', () => {
  const raw: unknown = JSON.parse(readFileSync(path.resolve(__dirname, '../../public/data/events.json'), 'utf-8'))

  it('スキーマに合っている', () => {
    expect(() => parseDataset(raw)).not.toThrow()
  })

  it('5施設すべての取得状況を持ち、イベントが入っている', () => {
    const dataset = parseDataset(raw)
    expect(dataset.sources.map((source) => source.facility)).toEqual([...FACILITY_IDS])
    expect(dataset.events.length).toBeGreaterThan(0)
  })

  it('イベントは開催日順に並んでいる', () => {
    const starts = parseDataset(raw).events.map(firstDateOf)
    expect(starts).toEqual([...starts].sort())
  })
})
