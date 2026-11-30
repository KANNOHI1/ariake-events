/**
 * 漢字が中国語の字形で表示されないための設定。
 *
 * 日本語と中国語は同じ文字コードの漢字を共有していて、どちらの字形で描くかは、
 * 「ページの言語（lang）」と「選ばれたフォント」で決まる。どちらかが欠けると、
 * 端末によっては中国語のフォントが選ばれる（日本語フォントの無い Linux で実際に起きた）。
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import config from '../../tailwind.config'

const sans = (config.theme?.extend?.fontFamily as { sans: string[] }).sans
// ページ全体の枠（<html> と <body>）を書いているファイル
const layout = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'layout.tsx'), 'utf8')

describe('日本語の字形で表示するための設定', () => {
  it('ページの言語を日本語（lang="ja"）と宣言している', () => {
    expect(layout).toContain('<html lang="ja">')
  })

  it('最後の sans-serif に落ちる前に、各端末の日本語フォントを名前で挙げている', () => {
    const generic = sans.indexOf('sans-serif')
    expect(generic).toBe(sans.length - 1)
    for (const family of [
      '"Hiragino Sans"', // iPhone / iPad / Mac
      '"Noto Sans JP"',
      '"Noto Sans CJK JP"', // Linux（既定の sans-serif が中国語フォントになる環境がある）
      '"Yu Gothic UI"', // Windows
      'Meiryo',
    ]) {
      expect(sans, family).toContain(family)
      expect(sans.indexOf(family), family).toBeLessThan(generic)
    }
  })

  it('中国語・韓国語向けのフォントを挙げていない', () => {
    expect(sans.join(',')).not.toMatch(/CJK (SC|TC|HK|KR)|PingFang|Microsoft YaHei|SimSun|SimHei|WenQuanYi|Malgun/i)
  })

  it('本文（body）に、このフォントの並びを使っている', () => {
    expect(layout).toMatch(/<body className="[^"]*\bfont-sans\b/)
  })
})
