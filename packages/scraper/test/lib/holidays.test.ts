import { describe, expect, it } from 'vitest'
import { holidaysBetween } from '../../src/lib/holidays'

describe('holidaysBetween', () => {
  it('期間内の祝日を日付順に返す', () => {
    const holidays = holidaysBetween('2026-11-01', '2027-01-31')
    expect(holidays).toEqual({
      '2026-11-03': '文化の日',
      '2026-11-23': '勤労感謝の日',
      '2027-01-01': '元日',
      '2027-01-11': '成人の日',
    })
    expect(Object.keys(holidays)).toEqual(Object.keys(holidays).sort())
  })

  it('振替休日を含む', () => {
    // 2027-03-21（日）が春分の日 → 翌月曜が振替休日
    expect(Object.keys(holidaysBetween('2027-03-01', '2027-03-31'))).toEqual(['2027-03-21', '2027-03-22'])
  })

  it('祝日以外の記念日（七五三など）は含めない', () => {
    expect(holidaysBetween('2026-11-10', '2026-11-20')).toEqual({})
    expect(holidaysBetween('2026-12-24', '2026-12-31')).toEqual({})
  })
})
