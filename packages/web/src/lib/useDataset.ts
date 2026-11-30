'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dataset } from '@ariake/shared'
import { fetchDataset } from './dataset'

export type DatasetState =
  | { status: 'loading'; dataset: null; error: null }
  | { status: 'ready'; dataset: Dataset; error: null }
  | { status: 'error'; dataset: null; error: string }

/** タブに戻ってきたとき、前回の取得からこれだけ経っていたら取り直す */
const REFRESH_ON_RETURN_MS = 10 * 60 * 1000
/** 表示したままのタブでも、これだけ経ったら取り直す（データの更新は1日2回） */
const REFRESH_WHILE_VISIBLE_MS = 30 * 60 * 1000
const CHECK_INTERVAL_MS = 5 * 60 * 1000

/**
 * イベント情報を読み込む。
 * スマホではタブを開いたまま日をまたぐことが多いので、画面に戻ったタイミングと、一定時間ごとに取り直す。
 * 取り直しに失敗しても、すでに表示しているデータは消さない。
 */
export function useDataset(): DatasetState & { reload: () => void } {
  const [state, setState] = useState<DatasetState>({ status: 'loading', dataset: null, error: null })
  const lastFetchedAt = useRef(0)
  const hasData = useRef(false)

  const load = useCallback(() => {
    fetchDataset().then(
      (dataset) => {
        lastFetchedAt.current = Date.now()
        hasData.current = true
        setState({ status: 'ready', dataset, error: null })
      },
      (error: unknown) => {
        if (hasData.current) return
        setState({ status: 'error', dataset: null, error: error instanceof Error ? error.message : String(error) })
      }
    )
  }, [])

  useEffect(() => {
    load()
    const elapsed = (): number => Date.now() - lastFetchedAt.current
    const onVisible = () => {
      if (document.visibilityState === 'visible' && elapsed() > REFRESH_ON_RETURN_MS) load()
    }
    // 画面を出したままにしている場合（常時表示の端末など）は visibilitychange が来ないので、定期的にも確かめる
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && elapsed() > REFRESH_WHILE_VISIBLE_MS) load()
    }, CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  return { ...state, reload: load }
}
