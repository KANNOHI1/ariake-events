import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeDataset } from '../test/fixtures'
import DataNotice, { buildNotices } from './DataNotice'

// データの生成時刻は 日本時間 11/29 06:07
const at = (iso: string) => new Date(iso)

describe('buildNotices', () => {
  it('更新が正常で全施設を取得できていれば、何も出さない', () => {
    expect(buildNotices(makeDataset(), at('2026-11-29T05:30:00Z'))).toEqual([])
  })

  it('30時間以上更新されていなければ、止まっていることを知らせる', () => {
    const dataset = makeDataset()
    expect(buildNotices(dataset, at('2026-11-30T03:00:00Z'))).toEqual([]) // 29時間53分後
    expect(buildNotices(dataset, at('2026-11-30T03:08:00Z'))).toEqual([
      '情報の自動更新が止まっています（最終更新 11/29 06:07）。',
    ])
  })

  it('取得に失敗している施設があれば、いつ時点の内容かを知らせる', () => {
    const dataset = makeDataset()
    dataset.sources = dataset.sources.map((source) =>
      source.facility === 'ariake-garden' ? { ...source, ok: false, lastSuccessAt: '2026-11-20T21:07:00.000Z', message: 'HTTP 503' } : source
    )
    expect(buildNotices(dataset, at('2026-11-29T05:30:00Z'))).toEqual([
      '有明ガーデンの最新情報を取得できていません（11/21 06:07 時点の内容を表示中）。',
    ])
  })

  it('一度も取得できていない施設は、その旨だけを知らせる', () => {
    const dataset = makeDataset()
    dataset.sources = dataset.sources.map((source) =>
      source.facility === 'tokyo-big-sight' ? { ...source, ok: false, lastSuccessAt: null, eventCount: 0 } : source
    )
    expect(buildNotices(dataset, at('2026-11-29T05:30:00Z'))).toEqual(['東京ビッグサイトの情報を取得できていません。'])
  })
})

describe('DataNotice', () => {
  it('知らせることが無ければ何も描画しない', () => {
    const { container } = render(<DataNotice dataset={makeDataset()} now={at('2026-11-29T05:30:00Z')} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('知らせることがあれば、公式サイトでの確認を促す', () => {
    render(<DataNotice dataset={makeDataset()} now={at('2026-12-05T00:00:00Z')} />)
    const notice = screen.getByRole('status')
    expect(notice).toHaveTextContent('情報の自動更新が止まっています（最終更新 11/29 06:07）。')
    expect(notice).toHaveTextContent('最新の情報は各施設の公式サイトで確認してください。')
  })
})
