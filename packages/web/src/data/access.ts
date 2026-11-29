/**
 * 会場ごとの最寄り駅・停留所。
 *
 * 各会場の公式アクセス案内（`sourceUrl`）に書かれている内容だけを載せる。
 * 徒歩分数は公式の表記のまま（「約」の有無も変えない）。公式に書かれていない分数や停留所を、推測で足さない。
 * 公式が「A または B の停留所」とまとめて案内しているものは、分けずにそのまま載せる。
 * 見直したら `ACCESS_CHECKED_ON` を更新する（画面の注記はこの日付から作る）。
 */
import type { FacilityId, ISODate } from '@ariake/shared'

interface AccessStop {
  /** 駅・停留所名 */
  name: string
  /** 公式の徒歩分数（表記のまま）。公式が分数を示していなければ null */
  walk: string | null
  /** 出口や系統など、公式が添えている補足 */
  detail?: string
}

interface AccessLine {
  /** 路線・事業者名（`OPERATOR_SITES` に公式サイトがあること） */
  line: string
  stops: AccessStop[]
}

export interface VenueAccess {
  facility: FacilityId
  /** 出典: 会場の公式アクセス案内 */
  sourceUrl: string
  lines: AccessLine[]
  /** 公式が来場者に呼びかけている注意 */
  notes?: string[]
}

/** 下の内容を、各会場の公式アクセス案内と照らし合わせた日 */
export const ACCESS_CHECKED_ON: ISODate = '2026-11-30'

export const VENUE_ACCESS: VenueAccess[] = [
  {
    facility: 'ariake-garden',
    sourceUrl: 'https://ariake.shopping-sumitomo-rd.com/access/',
    lines: [
      {
        line: 'ゆりかもめ',
        stops: [
          { name: '有明テニスの森駅', walk: '徒歩3分', detail: '2A出口' },
          { name: '有明駅', walk: '徒歩4分', detail: '2B出口' },
        ],
      },
      { line: 'りんかい線', stops: [{ name: '国際展示場駅', walk: '徒歩6分', detail: 'A出口' }] },
      { line: '東京BRT', stops: [{ name: '有明テニスの森', walk: null, detail: '幹線ルート' }] },
      // 公式は系統（海01・都05-2）と停留所（有明二丁目 または かえつ学園西）をまとめて案内している
      { line: '都バス', stops: [{ name: '有明二丁目 または かえつ学園西', walk: null, detail: '海01・都05-2' }] },
    ],
  },
  {
    facility: 'tokyo-garden-theater',
    sourceUrl: 'https://www.shopping-sumitomo-rd.com/tokyo_garden_theater/access/',
    lines: [
      {
        line: 'ゆりかもめ',
        stops: [
          { name: '有明駅', walk: '徒歩4分', detail: '2B出口' },
          { name: '有明テニスの森駅', walk: '徒歩5分', detail: '2A出口' },
        ],
      },
      { line: 'りんかい線', stops: [{ name: '国際展示場駅', walk: '徒歩7分', detail: 'A出口' }] },
      {
        line: '都バス',
        stops: [
          { name: '有明二丁目', walk: null, detail: '都05-2・海01・東16' },
          { name: '有明ガーデン', walk: null, detail: '都05-2' },
        ],
      },
    ],
  },
  {
    facility: 'ariake-arena',
    sourceUrl: 'https://ariake-arena.tokyo/access/',
    lines: [
      {
        line: 'ゆりかもめ',
        stops: [
          { name: '新豊洲駅', walk: '徒歩約8分' },
          { name: '有明テニスの森駅', walk: '徒歩約8分' },
        ],
      },
      {
        line: 'りんかい線',
        stops: [
          { name: '国際展示場駅', walk: '徒歩約17分' },
          { name: '東雲駅', walk: '徒歩約17分' },
        ],
      },
      { line: '東京BRT', stops: [{ name: '有明テニスの森', walk: '徒歩約8分' }] },
    ],
    notes: [
      '来場ルートと帰路ルートが決められています（周辺は住宅・学校のため）。公式の案内で確認してください。',
      'イベント当日の都バス 都05-2（東京駅〜東京ビッグサイト）は、混雑で乗車できないことがあります。',
    ],
  },
  {
    facility: 'toyota-arena-tokyo',
    sourceUrl: 'https://www.toyota-arena-tokyo.jp/access/',
    // 公式ページは、りんかい線の駅と2つの停留所までの徒歩を、冒頭の一覧で「5分」（距離つき）、
    // ほかの箇所で「6分」と書いている。距離の裏付けがある冒頭の一覧の値を載せる。
    lines: [
      { line: 'ゆりかもめ', stops: [{ name: '青海駅', walk: '徒歩4分' }] },
      { line: 'りんかい線', stops: [{ name: '東京テレポート駅', walk: '徒歩5分' }] },
      { line: '東京BRT', stops: [{ name: '東京テレポート', walk: '徒歩5分', detail: '幹線ルート' }] },
      {
        line: '都バス',
        stops: [
          { name: '東京テレポート駅前', walk: '徒歩5分', detail: '海01・陽12-3（陽12-3 は土日祝のみ）' },
          { name: '青海駅前', walk: '徒歩4分', detail: '急行05・直行03・急行06（土日祝のみ運行）' },
        ],
      },
      { line: 'お台場レインボーバス', stops: [{ name: 'お台場海浜公園駅前', walk: '徒歩10分', detail: '品川駅港南口発 品川・台場循環' }] },
    ],
  },
  {
    facility: 'tokyo-big-sight',
    sourceUrl: 'https://www.bigsight.jp/visitor/access/',
    lines: [
      { line: 'ゆりかもめ', stops: [{ name: '東京ビッグサイト駅', walk: '徒歩約3分' }] },
      { line: 'りんかい線', stops: [{ name: '国際展示場駅', walk: '徒歩約7分' }] },
      { line: '東京BRT', stops: [{ name: '国際展示場駅', walk: '徒歩約7分' }] },
      {
        line: '都バス',
        stops: [
          { name: '東京ビッグサイト', walk: null, detail: '都05-2・東16・門19' },
          { name: '東京ビッグサイト駅前', walk: null, detail: '急行05・急行06（土日祝のみ運行）' },
        ],
      },
    ],
  },
]

/**
 * 各社の公式サイト（時刻表・運行情報）。会場の公式アクセス案内がリンクしている URL を載せる。
 * 鉄道と BRT の時刻表はこのサイトに持たない。本数が多くダイヤ改正もあるため、写しを持つと古くなる。
 */
export const OPERATOR_SITES: Array<{ name: string; url: string }> = [
  { name: 'ゆりかもめ', url: 'https://www.yurikamome.co.jp/' },
  { name: 'りんかい線', url: 'https://www.twr.co.jp/' },
  { name: '東京BRT', url: 'https://tokyo-brt.co.jp/' },
  { name: '都バス', url: 'https://tobus.jp/blsys/navi' },
  { name: 'お台場レインボーバス', url: 'https://www.km-bus.tokyo/route/odaiba/' },
]
