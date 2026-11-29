/** 公式サイトから取り出した文字列の正規化。 */

// PDF からの貼り付けで混入する「康熙部首」「CJK部首補助」（例: ⽴ U+2F74）。
// 見た目は漢字と同じだが別の文字なので、検索やチケット照会で一致しなくなる。
const CJK_RADICALS = /[⺀-⻿⼀-⿟]/g

/**
 * 空白を1つの半角スペースにまとめ、部首文字を通常の漢字に直す。
 * 全角記号（～ ！ ① など）は表記として意味があるので、文字列全体の NFKC はかけない。
 */
export function cleanText(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .replace(CJK_RADICALS, (ch) => ch.normalize('NFKC'))
    .replace(/[\s 　​﻿]+/g, ' ')
    .trim()
}

/** 空文字なら null にする。 */
export function textOrNull(value: string | null | undefined): string | null {
  const text = cleanText(value)
  return text.length > 0 ? text : null
}

/**
 * 時刻表記から1日あたりの公演回数を数える（来場者数の見積もり用）。
 * 「開演」「START」「TIPOFF」の出現回数と、①②のような回次表記の数の大きい方。1〜3 に丸める。
 */
export function countShows(timeText: string | null | undefined): number {
  if (!timeText) return 1
  const starts = timeText.match(/開演|START|TIP\s*OFF|KICK\s*OFF/gi)?.length ?? 0
  const rounds = new Set(timeText.match(/[①-⑨]/g) ?? []).size
  return Math.min(3, Math.max(1, starts, rounds))
}

/** 時刻（H:MM）を1つでも含むか。「公式サイトをご覧ください」のような案内文を弾くために使う。 */
export function hasClockTime(text: string | null | undefined): boolean {
  return !!text && /\d{1,2}[:：]\d{2}/.test(text)
}

/** 絶対 URL に直す。直せなければ null。 */
export function toAbsoluteUrl(href: string | null | undefined, base: string): string | null {
  if (!href) return null
  const trimmed = href.trim()
  if (!trimmed || trimmed.startsWith('javascript:') || trimmed.startsWith('#')) return null
  try {
    const url = new URL(trimmed, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}
