import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BLEAGUE, CAMPAIGN, CANCELLED, COMIC_CITY, EXPO, SHOCK, TODAY, makeEvent } from '../test/fixtures'
import EventCard from './EventCard'

const renderCard = (event = makeEvent(), props: Partial<Parameters<typeof EventCard>[0]> = {}) =>
  render(<EventCard event={event} today={TODAY} date={TODAY} {...props} />)

describe('EventCard: 基本情報', () => {
  it('公演名を公式ページへのリンクとして出す（別タブ）', () => {
    renderCard()
    const link = screen.getByRole('link', { name: 'GLAY ARENA TOUR 2026-2027 “EXOFIRE”' })
    expect(link).toHaveAttribute('href', 'https://www.glay.co.jp/feature/arenatour2026_27')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('施設（短い名前）とカテゴリのバッジを出す', () => {
    renderCard(SHOCK)
    expect(screen.getByText('ガーデンシアター')).toBeInTheDocument()
    expect(screen.getByText('ライブ・公演')).toBeInTheDocument()
  })

  it('出演者が公演名に含まれるときは繰り返さない', () => {
    renderCard() // 出演者 "GLAY"、公演名 "GLAY ARENA TOUR…"
    expect(screen.queryByText('GLAY')).not.toBeInTheDocument()
  })

  it('出演者が公演名と別なら出す', () => {
    renderCard(SHOCK)
    expect(screen.getByText(/^堂本光一 佐藤勝利/)).toBeInTheDocument()
  })

  it('出演者欄が無ければ、公式サイトの説明文を出す', () => {
    renderCard(COMIC_CITY)
    expect(screen.getByText('同人誌即売会')).toBeInTheDocument()
  })
})

describe('EventCard: 日時', () => {
  it('表示している日の時刻を出す', () => {
    renderCard(SHOCK, { date: '2026-11-29' })
    expect(screen.getByText('開演 13:00 ／ 開演 19:00')).toBeInTheDocument()
    expect(screen.queryByText('開演 18:00')).not.toBeInTheDocument()
  })

  it('別の日を表示していれば、その日の時刻に変わる', () => {
    renderCard(SHOCK, { date: '2026-11-28' })
    expect(screen.getByText('開演 18:00')).toBeInTheDocument()
  })

  it('日付別の時刻が無ければ、全日共通の時刻を出す', () => {
    renderCard(EXPO, { date: '2026-12-03' })
    expect(screen.getByText('10:00-17:00')).toBeInTheDocument()
  })

  it('複数日開催は、期間と「何日目か」を出す', () => {
    renderCard(SHOCK, { date: '2026-11-29' })
    expect(screen.getByText('11/28〜11/30・2日目')).toBeInTheDocument()
  })

  it('月の予定表では、期間を曜日つきで出す', () => {
    renderCard(SHOCK, { date: '2026-11-28', context: 'agenda' })
    expect(screen.getByText('11/28(土)〜11/30(月)')).toBeInTheDocument()
  })

  it('月の予定表では、日によって違う時刻を日付つきで並べる（初日の時刻だけを見せない）', () => {
    renderCard(SHOCK, { date: '2026-11-28', context: 'agenda' })
    expect(screen.getByText('11/28 開演 18:00')).toBeInTheDocument()
    expect(screen.getByText('11/29 開演 13:00 ／ 開演 19:00')).toBeInTheDocument()
    expect(screen.getByText('11/30 開演 13:00')).toBeInTheDocument()
  })

  it('1日だけの開催は、見出しと同じ日付を繰り返さない', () => {
    renderCard(COMIC_CITY)
    expect(screen.queryByText(/11\/29/)).not.toBeInTheDocument()
  })

  it('長期開催は期間だけを出す', () => {
    renderCard(CAMPAIGN)
    expect(screen.getByText('11/20〜2027/2/26')).toBeInTheDocument()
  })

  it('東京ビッグサイトは使用ホールと入場区分を出す', () => {
    renderCard(COMIC_CITY)
    expect(screen.getByText('一般公開・西1-4ホール')).toBeInTheDocument()
  })

  it('"MAIN ARENA" は会場として出さない（施設名と同じ意味なので）', () => {
    renderCard(BLEAGUE, { date: '2026-12-06' })
    expect(screen.queryByText(/MAIN ARENA/)).not.toBeInTheDocument()
    expect(screen.getByText('TIPOFF：17:05')).toBeInTheDocument()
  })
})

describe('EventCard: 入場区分', () => {
  it('商談展は「商談」を会場名より先に出す', () => {
    renderCard(EXPO, { date: '2026-12-03' })
    expect(screen.getByText('商談・西1・2ホール、南1-4ホール')).toBeInTheDocument()
  })
})

describe('EventCard: 画像', () => {
  const mainImage = (container: HTMLElement) => container.querySelector('img:not([aria-hidden])') as HTMLImageElement

  it('イベント画像があればそれを使う', () => {
    const { container } = renderCard(SHOCK)
    expect(mainImage(container)).toHaveAttribute('src', SHOCK.imageUrl)
  })

  it('画像は背景のぼかしも含めて、遅延読み込み・リファラなしで取得する', () => {
    const { container } = renderCard(SHOCK)
    const images = container.querySelectorAll('img')
    expect(images).toHaveLength(2)
    for (const image of images) {
      expect(image).toHaveAttribute('loading', 'lazy')
      expect(image).toHaveAttribute('referrerpolicy', 'no-referrer')
    }
  })

  it('イベント画像が無ければ施設の写真を使う', () => {
    const { container } = renderCard()
    expect(mainImage(container)).toHaveAttribute('src', '/facilities/ariake-arena.jpg')
  })

  it('イベント画像の読み込みに失敗したら施設の写真に切り替える', () => {
    const { container } = renderCard(SHOCK)
    fireEvent.error(mainImage(container))
    expect(mainImage(container)).toHaveAttribute('src', '/facilities/tokyo-garden-theater.webp')
  })
})

describe('EventCard: 中止・延期', () => {
  it('中止公演には「中止」を明示し、チケット検索は出さない', () => {
    renderCard(CANCELLED)
    expect(screen.getByText('中止')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /チケットを探す/ })).not.toBeInTheDocument()
  })

  it('延期公演には「延期」を明示する', () => {
    renderCard(makeEvent({ status: 'postponed', visitors: null }))
    expect(screen.getByText('延期')).toBeInTheDocument()
  })

  it('開催予定の公演には状態の表示を出さない', () => {
    renderCard()
    expect(screen.queryByText('中止')).not.toBeInTheDocument()
    expect(screen.queryByText('延期')).not.toBeInTheDocument()
  })
})

describe('EventCard: チケット検索', () => {
  it('ライブ・スポーツにはボタンを出し、押すと3社の検索リンクを開く', () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: '「GLAY ARENA TOUR 2026-2027 “EXOFIRE”」のチケットを探す' }))

    const dialog = screen.getByRole('dialog', { name: 'チケットを探す' })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'チケットぴあで探す' })).toHaveAttribute(
      'href',
      `https://t.pia.jp/pia/search_all.do?kw=${encodeURIComponent('GLAY 有明アリーナ')}`
    )
    expect(screen.getByRole('link', { name: 'ローチケで探す' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'イープラスで探す' })).toBeInTheDocument()
  })

  it('展示会・商業施設の催事・終了した公演にはボタンを出さない', () => {
    const { unmount } = renderCard(COMIC_CITY)
    expect(screen.queryByRole('button', { name: /チケットを探す/ })).not.toBeInTheDocument()
    unmount()

    renderCard(makeEvent(), { today: '2026-12-01' })
    expect(screen.queryByRole('button', { name: /チケットを探す/ })).not.toBeInTheDocument()
  })

  it('ダイアログは閉じるボタンと Esc で閉じる', () => {
    renderCard()
    const open = () => fireEvent.click(screen.getByRole('button', { name: /チケットを探す/ }))

    open()
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    open()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
