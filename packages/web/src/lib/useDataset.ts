'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Dataset } from '@ariake/shared'
import { fetchDataset } from './dataset'

export type DatasetState =
  | { status: 'loading'; dataset: null; error: null }
  | { status: 'ready'; dataset: Dataset; error: null }
  | { status: 'error'; dataset: null; error: string }

/** タブに戻ってきたとき、前回の取得からこれだけ経っていたら取り直す */
const REFRESH_AFTER_MS = 10 * 60 * 1000

/**
 * イベント情報を読み込む。
 * スマホではタブを開いたまま日をまたぐことが多いので、画面に戻ったタイミングで取り直す。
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
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchedAt.current > REFRESH_AFTER_MS) load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  return { ...state, reload: load }
}
