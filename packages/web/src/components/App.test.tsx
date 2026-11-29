import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NOW, makeDataset } from '../test/fixtures'
import App from './App'

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

const setUrl = (query: string) => window.history.replaceState(null, '', `/${query}`)
const showTab = (visibility: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
const nav = () => screen.getByRole('navigation', { name: '表示の切り替え' })
const currentTab = () => within(nav()).getByRole('button', { current: 'page' }).textContent
const eventTitles = () => screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
const renderReady = async () => {
  render(<App />)
  await screen.findByRole('heading', { level: 2 })
}

beforeEach(() => {
  // Date だけを固定する（Promise やタイマーは本物のまま動かす）
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW) // 日本時間 2026-11-29(日) 14:30
  fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(makeDataset()))
  vi.stubGlobal('fetch', fetchMock)
  window.scrollTo = vi.fn()
  window.localStorage.clear()
  setUrl('')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
})

describe('App: 読み込み', () => {
  it('読み込み中の表示のあと、今日のイベントを出す', async () => {
    render(<App />)
    expect(screen.getByText('読み込み中…')).toBeInTheDocument()

    expect(await screen.findByRole('heading', { level: 2, name: '11月29日(日)' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/data/events.json', expect.objectContaining({ cache: 'no-cache' }))
    expect(screen.getByText('今日')).toBeInTheDocument()
    expect(eventTitles()).toContain('Endless SHOCK Memories -CONTINUE-')
    expect(screen.getByText('非常に混雑')).toBeInTheDocument()
    expect(currentTab()).toBe('日')
  })

  it('最終更新の時刻を日本時間で出す', async () => {
    await renderReady()
    expect(screen.getByText('11/29 06:07')).toBeInTheDocument()
  })

  it('取得に失敗したらエラーを出し、再読み込みで復帰できる', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 503))
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('イベント情報を読み込めませんでした。')
    expect(screen.getByRole('alert')).toHaveTextContent('HTTP 503')

    fireEvent.click(screen.getByRole('button', { name: '再読み込み' }))
    expect(await screen.findByRole('heading', { level: 2, name: '11月29日(日)' })).toBeInTheDocument()
  })

  it('形式の違うデータ（旧バージョンの配列）は表示せず、エラーにする', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ eventName: '旧形式' }]))
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent('events.json の形式が不正です')
  })

  it('データの更新が止まっていたら、そのことを知らせる', async () => {
    vi.setSystemTime(new Date('2026-12-05T05:30:00Z'))
    await renderReady()
    expect(screen.getByRole('status')).toHaveTextContent('情報の自動更新が止まっています（最終更新 11/29 06:07）。')
  })
})

describe('App: タブの切り替え', () => {
  it('月・カレンダー・交通に切り替えられ、URL に反映する', async () => {
    await renderReady()

    fireEvent.click(within(nav()).getByRole('button', { name: '月' }))
    expect(screen.getByRole('heading', { level: 2, name: '2026年11月' })).toBeInTheDocument()
    expect(window.location.search).toBe('?view=month')

    fireEvent.click(within(nav()).getByRole('button', { name: 'カレンダー' }))
    expect(document.querySelectorAll('button[data-date]')).toHaveLength(30)
    expect(window.location.search).toBe('?view=calendar')

    fireEvent.click(within(nav()).getByRole('button', { name: '交通' }))
    expect(screen.getByRole('button', { name: '会場への行き方' })).toHaveAttribute('aria-pressed', 'true')
    // バスの時刻表は、アプリの現在時刻（日本時間）と祝日の一覧で判定する
    fireEvent.click(screen.getByRole('button', { name: 'バス時刻表' }))
    expect(screen.getByText('14:30 現在・休日ダイヤ')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /絞り込み/ })).not.toBeInTheDocument()
    expect(window.location.search).toBe('?view=transport')

    fireEvent.click(within(nav()).getByRole('button', { name: '日' }))
    expect(window.location.search).toBe('')
    expect(window.location.pathname).toBe('/')
  })

  it('月の予定表で日付を押すと、その日の日ビューに移る', async () => {
    setUrl('?view=month')
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '次の月' }))
    fireEvent.click(within(screen.getByRole('region', { name: '12月6日(日)' })).getByRole('button', { name: /12月6日/ }))

    expect(currentTab()).toBe('日')
    expect(screen.getByRole('heading', { level: 2, name: '12月6日(日)' })).toBeInTheDocument()
    expect(window.location.search).toBe('?date=2026-12-06')
  })
})

describe('App: URL からの復元', () => {
  it('URL で指定されたタブ・日付・絞り込みで開く', async () => {
    setUrl('?date=2026-11-30&facility=tokyo-garden-theater')
    await renderReady()

    expect(screen.getByRole('heading', { level: 2, name: '11月30日(月)' })).toBeInTheDocument()
    expect(eventTitles()).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(screen.getByTestId('filter-count')).toHaveTextContent('1')
    expect(screen.getByRole('button', { name: '今日に戻る' })).toBeInTheDocument()
  })

  it('旧バージョンの共有 URL を新しい値に書き換える', async () => {
    setUrl('?facility=ariakeArena&category=music')
    await renderReady()
    expect(eventTitles()).toEqual(['GLAY ARENA TOUR 2026-2027 “EXOFIRE”'])
    expect(window.location.search).toBe('?facility=ariake-arena&category=live')
  })

  it('「今日に戻る」で URL から日付が消える', async () => {
    setUrl('?date=2026-12-06')
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: '今日に戻る' }))
    expect(screen.getByRole('heading', { level: 2, name: '11月29日(日)' })).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })
})

describe('App: 絞り込みと表示形式', () => {
  it('絞り込むと一覧と URL に反映し、解除で戻る', async () => {
    await renderReady()
    fireEvent.click(screen.getByRole('button', { name: /絞り込み/ }))
    fireEvent.click(screen.getByRole('button', { name: '東京ビッグサイト' }))
    fireEvent.click(screen.getByRole('button', { name: 'この条件で表示' }))

    expect(eventTitles()).toEqual(['COMIC CITY 東京153'])
    expect(window.location.search).toBe('?facility=tokyo-big-sight')

    fireEvent.click(screen.getByRole('button', { name: '解除' }))
    expect(eventTitles()).toHaveLength(4)
    expect(window.location.search).toBe('')
  })

  it('表示形式の選択を端末に保存し、次回も使う', async () => {
    const first = render(<App />)
    await screen.findByRole('heading', { level: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'グリッド表示に切り替え' }))
    expect(window.localStorage.getItem('ariake-events:layout')).toBe('grid')
    first.unmount()

    await renderReady()
    expect(screen.getByRole('button', { name: 'リスト表示に切り替え' })).toBeInTheDocument()
  })
})

describe('App: 開いたままのタブ', () => {
  it('日付が変わったら、「今日」の表示が翌日に進む', async () => {
    await renderReady()
    expect(screen.getByRole('heading', { level: 2, name: '11月29日(日)' })).toBeInTheDocument()

    vi.setSystemTime(new Date('2026-11-29T15:05:00Z')) // 日本時間 11/30 00:05
    showTab('visible')

    expect(await screen.findByRole('heading', { level: 2, name: '11月30日(月)' })).toBeInTheDocument()
    expect(screen.getByText('今日')).toBeInTheDocument()
    expect(eventTitles()).toEqual(['Endless SHOCK Memories -CONTINUE-'])
    expect(window.location.search).toBe('')
  })

  it('明日を開いたまま日付が変わると「今日」になり、その後は今日に追従する', async () => {
    setUrl('?date=2026-11-30')
    await renderReady()
    expect(screen.getByRole('button', { name: '今日に戻る' })).toBeInTheDocument()

    vi.setSystemTime(new Date('2026-11-29T15:05:00Z')) // 日本時間 11/30 00:05
    showTab('visible')
    await waitFor(() => expect(screen.getByText('今日')).toBeInTheDocument())
    expect(screen.getByRole('heading', { level: 2, name: '11月30日(月)' })).toBeInTheDocument()
    expect(window.location.search).toBe('')

    // さらに翌日。11/30 に固定されたままにならず、12/1 に進む
    vi.setSystemTime(new Date('2026-11-30T15:05:00Z')) // 日本時間 12/1 00:05
    showTab('visible')
    expect(await screen.findByRole('heading', { level: 2, name: '12月1日(火)' })).toBeInTheDocument()
    expect(screen.getByText('今日')).toBeInTheDocument()
  })

  it('URL の日付が今日なら、今日への追従として扱う', async () => {
    setUrl('?date=2026-11-29')
    await renderReady()
    await waitFor(() => expect(window.location.search).toBe(''))

    vi.setSystemTime(new Date('2026-11-29T15:05:00Z'))
    showTab('visible')
    expect(await screen.findByRole('heading', { level: 2, name: '11月30日(月)' })).toBeInTheDocument()
  })

  it('特定の日を開いているときは、日付が変わってもその日のままにする', async () => {
    setUrl('?date=2026-12-06')
    await renderReady()
    vi.setSystemTime(new Date('2026-11-29T15:05:00Z'))
    showTab('visible')

    await waitFor(() => expect(screen.getByText('11月30日(月)')).toBeInTheDocument()) // ヘッダーの今日
    expect(screen.getByRole('heading', { level: 2, name: '12月6日(日)' })).toBeInTheDocument()
  })

  it('しばらくぶりに画面へ戻ったら、データを取り直す', async () => {
    await renderReady()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date(NOW.getTime() + 5 * 60 * 1000))
    showTab('visible')
    expect(fetchMock).toHaveBeenCalledTimes(1) // 10分以内は取り直さない

    vi.setSystemTime(new Date(NOW.getTime() + 11 * 60 * 1000))
    showTab('visible')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it('取り直しに失敗しても、表示中のデータは消さない', async () => {
    await renderReady()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    vi.setSystemTime(new Date(NOW.getTime() + 11 * 60 * 1000))
    showTab('visible')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(eventTitles()).toContain('Endless SHOCK Memories -CONTINUE-')
  })
})
