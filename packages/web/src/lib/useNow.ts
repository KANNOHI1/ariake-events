'use client'

import { useEffect, useState } from 'react'

/**
 * 現在時刻。1分ごと、およびタブが再表示されたときに更新する。
 * 「今日」の判定や時刻表の絞り込みは、必ずこの値から日本時間に直して行う。
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = window.setInterval(tick, intervalMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])

  return now
}
