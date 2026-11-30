/** 時間内に終わらなければ失敗にする（裏で続いている処理は止めない。結果を待たないだけ）。 */
export const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: ${Math.round(ms / 1000)}秒でタイムアウト`)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
