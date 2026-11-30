import { CONGESTION_LABELS, type CongestionLevel } from '@ariake/shared'
import { LEVEL_STYLE } from '../lib/theme'

interface Props {
  level: CongestionLevel
  size?: 'sm' | 'md'
}

export default function CongestionBadge({ level, size = 'md' }: Props) {
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-3 py-1 text-sm'
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full font-bold ${sizeClass} ${LEVEL_STYLE[level].solid}`}>
      {CONGESTION_LABELS[level]}
    </span>
  )
}
