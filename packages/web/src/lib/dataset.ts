import { parseDataset, type Dataset } from '@ariake/shared'

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

export const DATASET_URL = `${BASE_PATH}/data/events.json`

/** data/events.json を取得し、スキーマを検証して返す。 */
export async function fetchDataset(signal?: AbortSignal): Promise<Dataset> {
  const response = await fetch(DATASET_URL, { signal, cache: 'no-cache' })
  if (!response.ok) throw new Error(`イベント情報を取得できませんでした (HTTP ${response.status})`)
  return parseDataset(await response.json())
}
