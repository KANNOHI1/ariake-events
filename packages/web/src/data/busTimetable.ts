/**
 * バス時刻表。
 *
 * `bus.json` は、スクレイパーが都バスの公式オープンデータから作るファイル（1日2回、取得のたびに作り直す）。
 * 手で編集しない。作り方は `packages/scraper/src/bus/`、形は `@ariake/shared` の `BusDataset`。
 * 形が正しいことは、書き出すとき（スクレイパー）と配置の前（`bus.contract.test.ts`）に確かめている。
 */
import type { BusDataset } from '@ariake/shared'
import raw from './bus.json'

export const busDataset = raw as unknown as BusDataset

/** 都バス運行情報サービス（公式の時刻表・接近情報） */
export const BUS_OFFICIAL_URL = 'https://tobus.jp/blsys/navi'
