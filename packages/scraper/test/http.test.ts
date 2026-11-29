import { describe, expect, it, vi } from 'vitest'
import { HttpError, createHttpClient } from '../src/http'

const ok = (body: string): Response => new Response(body, { status: 200 })
const status = (code: number): Response => new Response('', { status: code })
const noSleep = async (): Promise<void> => {}

describe('createHttpClient', () => {
  it('本文をテキストで返し、ブラウザ相当のヘッダーを付ける', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => ok('<html>ok</html>'))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep })

    await expect(fetchText('https://example.com/a')).resolves.toBe('<html>ok</html>')
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit
    expect(init.method).toBe('GET')
    expect((init.headers as Record<string, string>)['user-agent']).toMatch(/Mozilla/)
  })

  it('フォームを POST で送る', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => ok('{}'))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep })

    await fetchText('https://example.com/api', { method: 'POST', form: { date: '2026-11' } })
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit
    expect(init.method).toBe('POST')
    expect(init.body).toBe('date=2026-11')
    expect((init.headers as Record<string, string>)['content-type']).toMatch(/x-www-form-urlencoded/)
  })

  it('一時的な失敗（503・通信断）は再試行して成功させる', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(status(503))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(ok('recovered'))
    const sleep = vi.fn(noSleep)
    const fetchText = createHttpClient({ fetchImpl, sleep, retries: 2 })

    await expect(fetchText('https://example.com/a')).resolves.toBe('recovered')
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('再試行の上限を超えたら HttpError にする', async () => {
    const fetchImpl = vi.fn(async () => status(503))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep, retries: 2 })

    const error = await fetchText('https://example.com/a').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(HttpError)
    expect((error as HttpError).status).toBe(503)
    expect((error as HttpError).message).toBe('https://example.com/a: HTTP 503')
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('本文の読み取り中に切断されても、再試行して成功させる', async () => {
    const broken = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new TypeError('terminated'))
        },
      }),
      { status: 200 }
    )
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(broken).mockResolvedValueOnce(ok('whole body'))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep, retries: 2 })

    await expect(fetchText('https://example.com/a')).resolves.toBe('whole body')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('本文の読み取りに失敗し続けたら、URL 付きの HttpError にする', async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new TypeError('terminated'))
            },
          }),
          { status: 200 }
        )
    )
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep, retries: 1 })

    const error = await fetchText('https://example.com/a').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(HttpError)
    expect((error as HttpError).message).toBe('https://example.com/a: 通信に失敗 (TypeError: terminated)')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it.each([500, 502, 520, 522, 524])('HTTP %i は再試行する', async (code) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(status(code)).mockResolvedValueOnce(ok('ok'))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep, retries: 1 })

    await expect(fetchText('https://example.com/a')).resolves.toBe('ok')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('404 や 403 は再試行しない', async () => {
    const fetchImpl = vi.fn(async () => status(404))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep, retries: 2 })

    await expect(fetchText('https://example.com/missing')).rejects.toThrow('HTTP 404')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('同じホストへのリクエストは直列にする', async () => {
    let active = 0
    let maxActive = 0
    const fetchImpl = vi.fn(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      return ok('x')
    })
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep })

    await Promise.all([1, 2, 3, 4].map((n) => fetchText(`https://example.com/${n}`)))
    expect(maxActive).toBe(1)
  })

  it('別のホストへのリクエストは並行して進める', async () => {
    let active = 0
    let maxActive = 0
    const fetchImpl = vi.fn(async () => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      return ok('x')
    })
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep })

    await Promise.all([fetchText('https://a.example.com/'), fetchText('https://b.example.com/')])
    expect(maxActive).toBe(2)
  })

  it('1件の失敗が、同じホストの後続リクエストを巻き込まない', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(status(404)).mockResolvedValueOnce(ok('second'))
    const fetchText = createHttpClient({ fetchImpl, sleep: noSleep })

    const first = fetchText('https://example.com/1').catch(() => 'failed')
    const second = fetchText('https://example.com/2')
    await expect(first).resolves.toBe('failed')
    await expect(second).resolves.toBe('second')
  })
})
