/**
 * 東京ビッグサイトの「利用施設」表記（例: "東1-3・7・8ホール、西1・2ホール"）を
 * ホール単位に展開する。混雑度の見積もりで、同時開催の展示会の重複を除くために使う。
 */

const WING_SIZES: Record<string, number> = { 東: 8, 西: 4, 南: 4 }

const toHalfWidthDigits = (text: string): string =>
  text.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))

/** 展示ホールを "東1" の形で列挙する。会議棟などホール以外の表記は無視する。 */
export function parseHalls(venue: string | null | undefined): string[] {
  if (!venue) return []
  const normalized = toHalfWidthDigits(venue)
    // 「ホール」の長音（ー）まで置き換えないよう、ダッシュ類だけを対象にする
    .replace(/[‐‑–—−〜～]/g, '-')
    .replace(/[\s　]+/g, '')
  const halls = new Set<string>()

  for (const match of normalized.matchAll(/(東|西|南)(\d[\d\-・]*)ホール/g)) {
    const wing = match[1] as string
    const max = WING_SIZES[wing] ?? 0
    for (const item of (match[2] as string).split('・')) {
      const range = /^(\d+)(?:-(\d+))?$/.exec(item)
      if (!range) continue
      const from = Number(range[1])
      const to = range[2] === undefined ? from : Number(range[2])
      for (let n = from; n <= to; n++) {
        if (n >= 1 && n <= max) halls.add(`${wing}${n}`)
      }
    }
  }
  return [...halls]
}
