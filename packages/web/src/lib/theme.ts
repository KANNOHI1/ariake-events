/** 施設・カテゴリ・混雑度の配色（Tailwind のクラス名）。 */
import type { CategoryId, CongestionLevel, FacilityId } from '@ariake/shared'

export const FACILITY_BADGE: Record<FacilityId, string> = {
  'ariake-garden': 'bg-emerald-100 text-emerald-800',
  'tokyo-garden-theater': 'bg-pink-100 text-pink-800',
  'ariake-arena': 'bg-rose-100 text-rose-800',
  'toyota-arena-tokyo': 'bg-amber-100 text-amber-900',
  'tokyo-big-sight': 'bg-sky-100 text-sky-800',
}

export const FACILITY_DOT: Record<FacilityId, string> = {
  'ariake-garden': 'bg-emerald-500',
  'tokyo-garden-theater': 'bg-pink-500',
  'ariake-arena': 'bg-rose-500',
  'toyota-arena-tokyo': 'bg-amber-500',
  'tokyo-big-sight': 'bg-sky-500',
}

export const CATEGORY_BADGE: Record<CategoryId, string> = {
  live: 'bg-violet-100 text-violet-800',
  sports: 'bg-green-100 text-green-800',
  expo: 'bg-blue-100 text-blue-800',
  fair: 'bg-cyan-100 text-cyan-800',
  kids: 'bg-fuchsia-100 text-fuchsia-800',
  shop: 'bg-orange-100 text-orange-800',
  other: 'bg-slate-100 text-slate-700',
}

export interface LevelStyle {
  /** 塗りつぶしのバッジ */
  solid: string
  /** 淡い背景（カレンダーのマス、要約カード） */
  soft: string
  /** 文字色 */
  text: string
  /** 細い帯・点 */
  bar: string
}

// 塗りつぶしバッジは、文字とのコントラスト比 4.5 以上になる組み合わせにしている
//（黄色系は白文字だと読めないので、濃い文字を載せる）。
export const LEVEL_STYLE: Record<CongestionLevel, LevelStyle> = {
  0: { solid: 'bg-emerald-700 text-white', soft: 'bg-emerald-50', text: 'text-emerald-700', bar: 'bg-emerald-400' },
  1: { solid: 'bg-amber-400 text-amber-950', soft: 'bg-amber-50', text: 'text-amber-800', bar: 'bg-amber-400' },
  2: { solid: 'bg-orange-700 text-white', soft: 'bg-orange-50', text: 'text-orange-800', bar: 'bg-orange-500' },
  3: { solid: 'bg-rose-600 text-white', soft: 'bg-rose-50', text: 'text-rose-700', bar: 'bg-rose-600' },
}
