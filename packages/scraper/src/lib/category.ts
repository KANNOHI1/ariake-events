/**
 * カテゴリ分類。
 *
 * 公式サイトが持つ構造化された手がかり（ラベル・入場区分）を優先し、
 * アリーナ／ホール系だけ、名称のキーワードでスポーツと式典を見分ける。
 */
import type { Audience, CategoryId } from '@ariake/shared'

// 誤判定しやすい語（大会・カップ・マッチ・vs など）はあえて入れていない。
const SPORTS_PATTERN =
  /LEAGUE|リーグ|選手権|TIP\s*OFF|バスケ|バレーボール|車いす|相撲|格闘|ボクシング|プロレス|柔道|空手|体操|卓球|テニス|バドミントン|フットサル|ハンドボール|スケートボード|フィギュアスケート|オリンピック|パラリンピック|(?<![A-Za-z])CUP(?![A-Za-z])|(?<![A-Za-z])SLS(?![A-Za-z])|[^乾]杯(?:\s|$)/i

const CEREMONY_PATTERN = /入学式|卒業式|入社式|成人式|株主総会|学位記|式典|総会/

// 「ミュージカル『テニスの王子様』」のように、競技名を含む舞台作品はスポーツ扱いしない。
const STAGE_PATTERN = /ミュージカル|舞台|歌劇/

/** アリーナ・ホール（有明アリーナ / TOYOTA ARENA TOKYO / 東京ガーデンシアター）の分類 */
export function classifyStageEvent(input: {
  title: string
  performers?: string | null
  timeText?: string | null
  tag?: string | null
}): CategoryId {
  const haystack = [input.title, input.performers ?? '', input.timeText ?? '', input.tag ?? ''].join(' ')
  if (STAGE_PATTERN.test(input.title)) return 'live'
  if (SPORTS_PATTERN.test(haystack)) return 'sports'
  if (CEREMONY_PATTERN.test(haystack)) return 'other'
  return 'live'
}

/** 東京ビッグサイト: 入場区分で分ける。一般公開のみのものが「一般イベント」、それ以外は「展示会」。 */
export function classifyBigSightEvent(audience: Audience | null): CategoryId {
  return audience === 'general' ? 'fair' : 'expo'
}

/** 有明ガーデン: 公式サイトのラベルで分ける。複数付いているときは上から順に優先する。 */
export function classifyGardenEvent(labels: readonly string[]): CategoryId {
  const has = (...names: string[]): boolean => names.some((name) => labels.includes(name))
  if (has('ライブ')) return 'live'
  if (has('スポーツ')) return 'sports'
  if (has('キッズ', 'ワークショップ')) return 'kids'
  if (has('イベント', '展示')) return 'other'
  if (has('フード', '物販', 'キャンペーン', '特集')) return 'shop'
  return 'other'
}
