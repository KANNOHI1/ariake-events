import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeDataset } from '../test/fixtures'
import { useDataset } from './useDataset'

const MINUTE = 60 * 1000
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

const setVisibility = (value: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-29T05:30:00.000Z'))
  fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(makeDataset()), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  setVisibility('visible')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  setVisibility('visible')
})

const mount = async () => {
  const hook = renderHook(() => useDataset())
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  return hook
}

describe('useDataset', () => {
  it('最初に1回読み込む', async () => {
    const { result } = await mount()
    expect(result.current.status).toBe('ready')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('画面を出したままでも、30分ごとに取り直す', async () => {
    await mount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29 * MINUTE)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6 * MINUTE)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(35 * MINUTE)
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('画面が隠れている間は取り直さない', async () => {
    await mount()
    setVisibility('hidden')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * 60 * MINUTE)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('外したあとは、タイマーもイベントの監視も残さない', async () => {
    const { unmount } = await mount()
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * MINUTE)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
