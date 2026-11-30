'use client'

import { useEffect, useState } from 'react'

const QUERY = '(min-width: 1024px)'

const matches = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches

/** 画面幅が PC 相当（1024px 以上）か。幅が変われば追従する。 */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(matches)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(QUERY)
    const onChange = () => setIsDesktop(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return isDesktop
}
