import { ariakeArenaSource } from './ariakeArena'
import { ariakeGardenSource } from './ariakeGarden'
import { tokyoBigSightSource } from './tokyoBigSight'
import { tokyoGardenTheaterSource } from './tokyoGardenTheater'
import { toyotaArenaTokyoSource } from './toyotaArenaTokyo'
import type { Source } from './types'

export const SOURCES: readonly Source[] = [
  ariakeGardenSource,
  tokyoGardenTheaterSource,
  ariakeArenaSource,
  toyotaArenaTokyoSource,
  tokyoBigSightSource,
]

export type { EventDraft, Source, SourceContext, SourceResult } from './types'
