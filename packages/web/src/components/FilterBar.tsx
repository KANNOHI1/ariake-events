'use client'

import { useEffect, useState } from 'react'
import { CATEGORIES, FACILITIES, getCategoryLabel, getFacility, type CategoryId, type FacilityId } from '@ariake/shared'
import { useIsDesktop } from '../lib/useIsDesktop'
import { hasActiveFilters, type Filters } from '../lib/urlState'
import type { CardLayout } from './EventCard'
import { GridIcon, ListIcon, SlidersIcon } from './icons'
import Sheet from './Sheet'

interface Props {
  filters: Filters
  onChange: (filters: Filters) => void
  layout: CardLayout
  onToggleLayout: () => void
}

const CHIP = 'rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors'
const CHIP_ON = 'bg-primary-500 text-white'
const CHIP_OFF = 'border border-slate-200 bg-white text-slate-700 hover:border-slate-400'

interface ChipProps {
  label: string
  selected: boolean
  onSelect: () => void
}

function Chip({ label, selected, onSelect }: ChipProps) {
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} className={`${CHIP} ${selected ? CHIP_ON : CHIP_OFF}`}>
      {label}
    </button>
  )
}

function FilterOptions({ filters, onChange }: Pick<Props, 'filters' | 'onChange'>) {
  const setFacility = (facility: FacilityId | null) => onChange({ ...filters, facility })
  const setCategory = (category: CategoryId | null) => onChange({ ...filters, category })

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-xs font-bold text-slate-500">施設</legend>
        <div className="flex flex-wrap gap-2">
          <Chip label="すべての施設" selected={filters.facility === null} onSelect={() => setFacility(null)} />
          {FACILITIES.map((facility) => (
            <Chip
              key={facility.id}
              label={facility.name}
              selected={filters.facility === facility.id}
              onSelect={() => setFacility(facility.id)}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-xs font-bold text-slate-500">カテゴリ</legend>
        <div className="flex flex-wrap gap-2">
          <Chip label="すべてのカテゴリ" selected={filters.category === null} onSelect={() => setCategory(null)} />
          {CATEGORIES.map((category) => (
            <Chip
              key={category.id}
              label={category.label}
              selected={filters.category === category.id}
              onSelect={() => setCategory(category.id)}
            />
          ))}
        </div>
      </fieldset>
    </div>
  )
}

export default function FilterBar({ filters, onChange, layout, onToggleLayout }: Props) {
  const [open, setOpen] = useState(false)
  const isDesktop = useIsDesktop()

  const activeCount = (filters.facility ? 1 : 0) + (filters.category ? 1 : 0)
  const active = hasActiveFilters(filters)
  const activeLabel = [
    filters.facility ? getFacility(filters.facility).name : null,
    filters.category ? getCategoryLabel(filters.category) : null,
  ]
    .filter(Boolean)
    .join(' / ')

  // PC のポップオーバーは Esc で閉じる（スマホのシートは Sheet 側が処理する）
  useEffect(() => {
    if (!open || !isDesktop) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, isDesktop])

  return (
    <div className="relative flex items-center gap-3 border-b border-slate-100 bg-white px-4 py-2.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`flex shrink-0 items-center gap-1.5 ${CHIP} ${active ? CHIP_ON : CHIP_OFF}`}
      >
        <SlidersIcon size={16} />
        絞り込み
        {activeCount > 0 ? (
          <span
            data-testid="filter-count"
            className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-xs font-bold text-primary-700"
          >
            {activeCount}
          </span>
        ) : null}
      </button>

      {active ? (
        <>
          <span className="min-w-0 truncate text-sm text-slate-600">{activeLabel}</span>
          <button
            type="button"
            onClick={() => onChange({ facility: null, category: null })}
            className="shrink-0 text-sm font-medium text-primary-700 underline underline-offset-2"
          >
            解除
          </button>
        </>
      ) : null}

      <button
        type="button"
        onClick={onToggleLayout}
        aria-label={layout === 'list' ? 'グリッド表示に切り替え' : 'リスト表示に切り替え'}
        className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-400"
      >
        {layout === 'list' ? <GridIcon size={18} /> : <ListIcon size={18} />}
      </button>

      {open && isDesktop ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            role="dialog"
            aria-label="絞り込み"
            className="absolute left-4 top-full z-50 mt-1 w-[34rem] rounded-2xl border border-slate-100 bg-white p-5 shadow-card-hover"
          >
            <FilterOptions filters={filters} onChange={onChange} />
          </div>
        </>
      ) : null}

      <Sheet open={open && !isDesktop} onClose={() => setOpen(false)} title="絞り込み">
        <FilterOptions filters={filters} onChange={onChange} />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-6 w-full rounded-xl bg-near-black px-4 py-3 text-sm font-bold text-white"
        >
          この条件で表示
        </button>
      </Sheet>
    </div>
  )
}
