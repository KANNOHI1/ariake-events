import { describe, expect, it } from 'vitest'
import { cleanText, countShows, hasClockTime, textOrNull, toAbsoluteUrl } from '../../src/lib/text'

describe('cleanText', () => {
  it('全角スペース・改行・連続空白を1つの半角スペースにまとめる', () => {
    expect(cleanText('  堂本光一　佐藤勝利\n\t（timelesz） ')).toBe('堂本光一 佐藤勝利 （timelesz）')
  })

  it('PDF 由来の部首文字を通常の漢字に直す', () => {
    // ⽴ U+2F74, ⽐ U+2F50 … 見た目は同じだが別の文字
    expect(cleanText('私⽴恵⽐寿中学')).toBe('私立恵比寿中学')
    expect(cleanText('前⽥⿓⼆')).toBe('前田龍二')
  })

  it('意味のある全角記号はそのまま残す', () => {
    expect(cleanText('GIFT ～Girls Idol Festival Tokyo～')).toBe('GIFT ～Girls Idol Festival Tokyo～')
    expect(cleanText('①開場 13:00 ／ 開演 14:00')).toBe('①開場 13:00 ／ 開演 14:00')
  })

  it('null や undefined は空文字にする', () => {
    expect(cleanText(null)).toBe('')
    expect(cleanText(undefined)).toBe('')
    expect(textOrNull('   ')).toBeNull()
    expect(textOrNull(' a ')).toBe('a')
  })
})

describe('countShows', () => {
  it.each([
    ['開場 16:00 / 開演 17:00', 1],
    ['TIPOFF：15:05', 1],
    ['OPEN 18:00 / START 19:00', 1],
    ['open 17:30 / start 19:00', 1],
    ['開演 13:00 ／ 開演 19:00', 2],
    ['〈昼の部〉開場 12:00/開演 13:30 〈夜の部〉開場 17:00/開演 18:30', 2],
    ['開場／開演 ①13:00 ／ 14:00 ②18:30 ／ 19:30', 2],
    ['①開場 13:00 / 開演 14:00 ②開場 18:00 / 開演 19:00', 2],
    ['10:00-17:00', 1],
    ['16:30開場 ／ 17:30開演', 1],
    ['開場／17:30 開演／18:30', 1],
    ['開場17:00 / 開演：18:00', 1],
    ['開場16:30／開演18:00（予定）', 1],
    ['開場16:00開演17:00', 1],
    ['10:00 開場', 1],
  ])('%s → %i 公演', (text, expected) => {
    expect(countShows(text)).toBe(expected)
  })

  it('時刻が分からなければ1公演とみなす', () => {
    expect(countShows(null)).toBe(1)
    expect(countShows('')).toBe(1)
    expect(countShows('公式サイトをご覧ください')).toBe(1)
  })

  it('注記の中の「開演」「START」は数えない', () => {
    expect(countShows('開場 16:00 / 開演 17:00 ※開場・開演時間は変更になる場合がございます')).toBe(1)
    expect(countShows('OPEN 18:00 / START 19:00 (RESTART は未定)')).toBe(1)
    expect(countShows('開演前のご入場にご協力ください 開場 17:00 / 開演 18:00')).toBe(1)
  })

  it('3公演を上限にする', () => {
    expect(countShows('開演 11:00 / 開演 14:00 / 開演 17:00 / 開演 20:00')).toBe(3)
  })
})

describe('hasClockTime', () => {
  it('時刻を含む表記だけを通す', () => {
    expect(hasClockTime('10:00-17:00')).toBe(true)
    expect(hasClockTime('開場16:30／開演18:00（予定）')).toBe(true)
    expect(hasClockTime('公式サイトをご覧ください')).toBe(false)
    expect(hasClockTime('時間未定/Time not fixed')).toBe(false)
    expect(hasClockTime(null)).toBe(false)
  })
})

describe('toAbsoluteUrl', () => {
  const base = 'https://www.bigsight.jp'

  it('相対パスを絶対 URL にする', () => {
    expect(toAbsoluteUrl('/visitor/event/img/a.jpg', base)).toBe('https://www.bigsight.jp/visitor/event/img/a.jpg')
    expect(toAbsoluteUrl('https://example.com/x', base)).toBe('https://example.com/x')
  })

  it('日本語を含むパスをエンコードする', () => {
    expect(toAbsoluteUrl('/uploads/有明.jpg', base)).toBe('https://www.bigsight.jp/uploads/%E6%9C%89%E6%98%8E.jpg')
  })

  it('リンクとして使えないものは null にする', () => {
    expect(toAbsoluteUrl(undefined, base)).toBeNull()
    expect(toAbsoluteUrl('', base)).toBeNull()
    expect(toAbsoluteUrl('javascript:void(0);', base)).toBeNull()
    expect(toAbsoluteUrl('#nav', base)).toBeNull()
    expect(toAbsoluteUrl('mailto:a@example.com', base)).toBeNull()
  })
})
