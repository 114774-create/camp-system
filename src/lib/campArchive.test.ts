import { describe, expect, it } from 'vitest'
import { isCampHidden, isCampPast, isCampPublic, lastCampDate, partitionCamps, taipeiToday } from './campArchive'

const at = (iso: string) => new Date(iso)
describe('taipeiToday（台灣時間日曆日）', () => {
  it('UTC 16:00 已是台灣隔天 00:00', () => {
    expect(taipeiToday(at('2026-12-07T15:59:59Z'))).toBe('2026-12-07')
    expect(taipeiToday(at('2026-12-07T16:00:00Z'))).toBe('2026-12-08')
  })
  it('接受已算好的日期字串', () => expect(taipeiToday('2026-12-08')).toBe('2026-12-08'))
})
describe('過期判定：今天 > 最後一天上課日', () => {
  const c = { dates: ['2026-12-03', '2026-12-05', '2026-12-04'] }
  it('取最後一天（與陣列順序無關）', () => expect(lastCampDate(c)).toBe('2026-12-05'))
  it('最後一天當天仍算進行中，隔天起過期', () => {
    expect(isCampPast(c, '2026-12-05')).toBe(false)
    expect(isCampPast(c, '2026-12-06')).toBe(true)
    expect(isCampPast(c, '2026-12-08')).toBe(true)
  })
  it('以台灣時間為準：UTC 12/05 16:00 = 台灣 12/06 00:00 → 過期', () => {
    expect(isCampPast(c, at('2026-12-05T15:59:00Z'))).toBe(false)
    expect(isCampPast(c, at('2026-12-05T16:00:00Z'))).toBe(true)
  })
  it('沒有日期的營隊不算過期', () => expect(isCampPast({ dates: [] }, '2030-01-01')).toBe(false))
})
describe('前台可見與後台分流', () => {
  const future = { id: 'f', dates: ['2026-12-20'] }, past = { id: 'p', dates: ['2026-12-05'] }
  const hid = { id: 'h', dates: ['2026-12-20'], is_hidden: true }
  it('isCampHidden：只有明確 true 才算隱藏（舊資料沒欄位＝顯示）', () => {
    expect(isCampHidden({})).toBe(false); expect(isCampHidden({ is_hidden: false })).toBe(false); expect(isCampHidden({ is_hidden: true })).toBe(true)
  })
  it('isCampPublic：隱藏或過期都不開放', () => {
    expect(isCampPublic(future, '2026-12-08')).toBe(true)
    expect(isCampPublic(past, '2026-12-08')).toBe(false)
    expect(isCampPublic(hid, '2026-12-08')).toBe(false)
  })
  it('partitionCamps：隱藏但未過期留在 active；過期進 history', () => {
    const r = partitionCamps([future, past, hid], '2026-12-08')
    expect(r.active.map(x => x.id)).toEqual(['f', 'h']); expect(r.history.map(x => x.id)).toEqual(['p'])
  })
})
