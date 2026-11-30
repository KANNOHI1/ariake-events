/**
 * テスト用フィクスチャ（公式サイトのページの写し）を撮り直す。
 *
 *   pnpm --filter scraper capture-fixtures
 *
 * フィクスチャは「ある時点の公式サイト」を固定したもので、テストはその内容（公演名・日付）を
 * 具体的に検証している。撮り直すと掲載内容が変わるので、テストの期待値も合わせて直すこと。
 * 公式サイトの構造が変わっていないかを確かめたいだけなら、撮り直しではなく
 *   pnpm --filter scraper check
 * を使う（events.json を書き換えずに、全施設の取得結果だけを表示する）。
 *
 * 下の URL のうち、月や詳細ページ番号を含むものは撮り直す時点の掲載内容に合わせて書き換える。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as cheerio from 'cheerio'
import { createHttpClient, type RequestOptions } from '../src/http'

const FIXTURES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures')

const TGT = 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater'
const TOYOTA = 'https://www.toyota-arena-tokyo.jp/events/'
const BIG_SIGHT = 'https://www.bigsight.jp/visitor/event/'

interface Target {
  file: string
  url: string
  request?: RequestOptions
}

const TARGETS: Target[] = [
  { file: 'ariake-garden/list.html', url: 'https://ariake.shopping-sumitomo-rd.com/event/' },

  { file: 'tokyo-garden-theater/calendar-2026-11.json', url: `${TGT}/api_event/`, request: { method: 'POST', form: { date: '2026-11' } } },
  { file: 'tokyo-garden-theater/list-2026-12.html', url: `${TGT}/schedule/?date=2026-12` },
  { file: 'tokyo-garden-theater/list-empty.html', url: `${TGT}/schedule/?date=2026-11` },
  { file: 'tokyo-garden-theater/detail-5807.html', url: `${TGT}/schedule/5807/` },
  { file: 'tokyo-garden-theater/detail-4423.html', url: `${TGT}/schedule/4423/` },
  { file: 'tokyo-garden-theater/detail-5815.html', url: `${TGT}/schedule/5815/` },
  { file: 'tokyo-garden-theater/detail-5338.html', url: `${TGT}/schedule/5338/` },
  { file: 'tokyo-garden-theater/detail-5683-private.html', url: `${TGT}/schedule/5683/` },

  { file: 'ariake-arena/current.html', url: 'https://ariake-arena.tokyo/event/' },
  { file: 'ariake-arena/two.html', url: 'https://ariake-arena.tokyo/event/two/' },
  { file: 'ariake-arena/three.html', url: 'https://ariake-arena.tokyo/event/three/' },

  { file: 'toyota-arena-tokyo/2026-11.html', url: `${TOYOTA}?year=2026&month=11` },
  { file: 'toyota-arena-tokyo/2026-12.html', url: `${TOYOTA}?year=2026&month=12` },
  { file: 'toyota-arena-tokyo/2027-05-empty.html', url: `${TOYOTA}?year=2027&month=05` },

  { file: 'tokyo-big-sight/page-01.html', url: BIG_SIGHT },
  { file: 'tokyo-big-sight/page-17-last.html', url: `${BIG_SIGHT}search.php?page=17` },
  { file: 'tokyo-big-sight/page-18-empty.html', url: `${BIG_SIGHT}search.php?page=18` },
]

/** パースに関係しない要素（スクリプト・スタイル・アイコン等）を落として、フィクスチャを小さくする。 */
function sanitizeHtml(html: string): string {
  const $ = cheerio.load(html)
  $('script, style, noscript, iframe, svg, link, meta, template').remove()
  $('*')
    .contents()
    .filter((_, node) => node.type === 'comment')
    .remove()
  // 画像の srcset は長大で、パースには使っていない
  $('[srcset]').removeAttr('srcset')
  $('[sizes]').removeAttr('sizes')
  return $.html().replace(/\n\s*\n+/g, '\n')
}

async function main(): Promise<void> {
  const fetchText = createHttpClient()
  for (const target of TARGETS) {
    const body = await fetchText(target.url, target.request)
    const content = target.file.endsWith('.html') ? sanitizeHtml(body) : body
    const outPath = path.join(FIXTURES_DIR, target.file)
    mkdirSync(path.dirname(outPath), { recursive: true })
    writeFileSync(outPath, content, 'utf-8')
    console.log(`${target.file}  ${(content.length / 1024).toFixed(0)} KB`)
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
