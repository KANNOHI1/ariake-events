/**
 * 施設サイトへの HTTP 取得。
 *
 * - 同じホストへのリクエストは直列にし、間隔を空ける（相手サイトに負荷をかけない）
 * - タイムアウト・一時的な失敗（通信断、本文の読み取り中の切断、408/425/429、5xx 全般）は間隔を空けて再試行する
 * - それ以外の 4xx など、再試行しても変わらない失敗は即座に HttpError にする
 */

export interface RequestOptions {
  method?: 'GET' | 'POST'
  /** application/x-www-form-urlencoded で送るフォーム値（POST 用） */
  form?: Record<string, string>
}

export type FetchText = (url: string, options?: RequestOptions) => Promise<string>

export class HttpError extends Error {
  readonly url: string
  readonly status: number | null

  constructor(url: string, status: number | null, detail: string) {
    super(`${url}: ${detail}`)
    this.name = 'HttpError'
    this.url = url
    this.status = status
  }
}

export interface HttpClientOptions {
  timeoutMs?: number
  /** 最初の試行に加えて何回まで再試行するか */
  retries?: number
  /** 同一ホストへの連続リクエストの最小間隔 */
  minIntervalMs?: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'

const RETRYABLE_CLIENT_STATUS = new Set([408, 425, 429])

/** 待てば直る見込みのある失敗か（通信そのものの失敗は status が null） */
const isRetryable = (status: number | null): boolean =>
  status === null || status >= 500 || RETRYABLE_CLIENT_STATUS.has(status)

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export function createHttpClient(options: HttpClientOptions = {}): FetchText {
  const timeoutMs = options.timeoutMs ?? 30_000
  const retries = options.retries ?? 2
  const minIntervalMs = options.minIntervalMs ?? 300
  const fetchImpl = options.fetchImpl ?? fetch
  const sleep = options.sleep ?? defaultSleep

  /** ホストごとの「前のリクエストが終わるまで待つ」ための鎖 */
  const hostQueues = new Map<string, Promise<void>>()

  const attempt = async (url: string, request: RequestOptions): Promise<string> => {
    const headers: Record<string, string> = {
      'user-agent': USER_AGENT,
      'accept-language': 'ja,en;q=0.8',
      accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    }
    let body: string | undefined
    if (request.form) {
      headers['content-type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
      headers['x-requested-with'] = 'XMLHttpRequest'
      body = new URLSearchParams(request.form).toString()
    }

    // ヘッダーを受け取ったあと、本文の途中で切断・タイムアウトすることもある。
    // 本文の読み取りまでを1回の試行として扱い、どの段階の失敗も URL 付きの HttpError にする。
    try {
      const response = await fetchImpl(url, {
        method: request.method ?? (body === undefined ? 'GET' : 'POST'),
        headers,
        body,
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response.ok) throw new HttpError(url, response.status, `HTTP ${response.status}`)
      return await response.text()
    } catch (error) {
      if (error instanceof HttpError) throw error
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      throw new HttpError(url, null, `通信に失敗 (${reason})`)
    }
  }

  const withRetry = async (url: string, request: RequestOptions): Promise<string> => {
    for (let tryIndex = 0; ; tryIndex++) {
      try {
        return await attempt(url, request)
      } catch (error) {
        const retryable = error instanceof HttpError && isRetryable(error.status)
        if (!retryable || tryIndex >= retries) throw error
        await sleep(1_000 * (tryIndex + 1) * (tryIndex + 1))
      }
    }
  }

  return (url, request = {}) => {
    const host = new URL(url).host
    const previous = hostQueues.get(host) ?? Promise.resolve()
    const result = previous.then(() => withRetry(url, request))
    // 成否にかかわらず、間隔を空けてから次のリクエストを通す
    hostQueues.set(
      host,
      result.then(
        () => sleep(minIntervalMs),
        () => sleep(minIntervalMs)
      )
    )
    return result
  }
}
