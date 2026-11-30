import { describe, expect, it } from 'vitest'
import { classifyBigSightEvent, classifyGardenEvent, classifyStageEvent } from '../../src/lib/category'

describe('classifyStageEvent', () => {
  it.each([
    'りそなグループ B.LEAGUE 2026-27 アルバルク東京 vs 宇都宮ブレックス',
    '第一生命 D.LEAGUE 26-27 REGULAR SEASON ROUND3',
    '2026-27 大同生命SV.LEAGUE レギュラーシーズン 東京グレートベアーズ vs ジェイテクトSTINGS愛知',
    '天皇杯 第52回日本車いすバスケットボール選手権大会',
    '第17回 世界相撲大会 白鵬杯 HAKUHO CUP 2027',
    'ねりまバスケドリームデー in トヨタアリーナ東京',
    'SLS TOKYO 2026',
  ])('%s はスポーツ', (title) => {
    expect(classifyStageEvent({ title })).toBe('sports')
  })

  it('時刻表記の TIPOFF でもスポーツと判定する', () => {
    expect(classifyStageEvent({ title: 'アルバルク東京 ホームゲーム', timeText: 'TIPOFF：15:05' })).toBe('sports')
  })

  it.each([
    'GLAY ARENA TOUR 2026-2027 “EXOFIRE”',
    'Endless SHOCK Memories -CONTINUE-',
    'GIFT ～Girls Idol Festival Tokyo～',
    '弁論2026',
    '有明ガーデンで、みんなで乾杯！',
    '私立恵比寿中学 大学芸会2027 This is GR8',
    'CL6th LDH紅白頂上決戦',
    'カップリングコレクション LIVE',
    'ファンクラブイベント 2026',
  ])('%s はライブ・公演', (title) => {
    expect(classifyStageEvent({ title })).toBe('live')
  })

  it('競技名を含む舞台作品はスポーツ扱いしない', () => {
    expect(classifyStageEvent({ title: 'ミュージカル『テニスの王子様』Dream Live 2027' })).toBe('live')
    expect(classifyStageEvent({ title: '舞台「黒子のバスケ」' })).toBe('live')
  })

  it('式典はその他', () => {
    expect(classifyStageEvent({ title: '○○大学 入学式' })).toBe('other')
    expect(classifyStageEvent({ title: '第50期 定時株主総会' })).toBe('other')
  })
})

describe('classifyBigSightEvent', () => {
  it('一般公開のみのものを一般イベント、それ以外を展示会にする', () => {
    expect(classifyBigSightEvent('general')).toBe('fair')
    expect(classifyBigSightEvent('business')).toBe('expo')
    expect(classifyBigSightEvent('mixed')).toBe('expo')
    expect(classifyBigSightEvent('closed')).toBe('expo')
    expect(classifyBigSightEvent(null)).toBe('expo')
  })
})

describe('classifyGardenEvent', () => {
  it.each([
    [['ライブ'], 'live'],
    [['ライブ', 'スポーツ', '物販'], 'live'],
    [['スポーツ'], 'sports'],
    [['ワークショップ'], 'kids'],
    [['イベント', 'キッズ'], 'kids'],
    [['おすすめ', 'イベント', 'ワークショップ', 'キッズ', 'フード'], 'kids'],
    [['イベント'], 'other'],
    [['おすすめ', '展示'], 'other'],
    [['フード'], 'shop'],
    [['物販', 'キャンペーン'], 'shop'],
    [['特集', 'おすすめ'], 'shop'],
    [['おすすめ'], 'other'],
    [[], 'other'],
  ] as const)('%j → %s', (labels, expected) => {
    expect(classifyGardenEvent(labels)).toBe(expected)
  })
})
