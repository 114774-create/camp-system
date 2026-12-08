/**
 * 營隊「前台隱藏」與「過期自動歸檔」判斷（純函式，無副作用）。
 *
 * 「今天」一律以台灣時間（Asia/Taipei，固定 UTC+8、無日光節約）的日曆日期為準，
 * 與瀏覽器所在時區無關。營隊 dates 為 'YYYY-MM-DD' 字串，字串比較即日期比較。
 * 判定規則：台灣今天 > 營隊「最後一天上課日」→ 歷史營隊（最後一天當天仍算進行中）。
 */
import type { Camp } from '../types'

const TAIPEI_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
})

/** 「現在」：Date、epoch 毫秒，或已算好的台灣日期字串（YYYY-MM-DD，例如 useTaipeiToday() 的結果） */
export type NowLike = Date | number | string

/** 台灣時間今天的日期（YYYY-MM-DD） */
export function taipeiToday(now: NowLike = new Date()): string {
  if (typeof now === 'string') return now.slice(0, 10)
  const parts = TAIPEI_DAY.formatToParts(typeof now === 'number' ? new Date(now) : now)
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** 營隊最後一天上課日；沒有任何日期時回空字串 */
export function lastCampDate(c: Pick<Camp, 'dates'>): string {
  const ds = (c.dates ?? []).map(d => d.slice(0, 10)).filter(Boolean).sort()
  return ds.length ? ds[ds.length - 1]! : ''
}

/** 已過期（歷史營隊）：台灣今天已大於最後一天上課日。沒有日期的營隊不算過期 */
export function isCampPast(c: Pick<Camp, 'dates'>, now: NowLike = new Date()): boolean {
  const last = lastCampDate(c)
  return last !== '' && taipeiToday(now) > last
}

export const isCampHidden = (c: Pick<Camp, 'is_hidden'>): boolean => c.is_hidden === true

/** 前台可見且可報名：沒被隱藏、也還沒過期 */
export function isCampPublic(c: Pick<Camp, 'dates' | 'is_hidden'>, now: NowLike = new Date()): boolean {
  return !isCampHidden(c) && !isCampPast(c, now)
}

/** 後台分流：active＝尚未過期（含被隱藏的，行政人員仍要管理）；history＝已過期 */
export function partitionCamps<T extends Pick<Camp, 'dates'>>(camps: readonly T[], now: NowLike = new Date()): { active: T[]; history: T[] } {
  const active: T[] = [], history: T[] = []
  for (const c of camps) (isCampPast(c, now) ? history : active).push(c)
  return { active, history }
}
