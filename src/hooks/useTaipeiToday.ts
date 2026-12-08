import { useEffect, useState } from 'react'
import { taipeiToday } from '../lib/campArchive'

/**
 * 台灣時間「今天」（YYYY-MM-DD）。每 30 秒檢查一次，日期跨日（午夜 00:00 台灣時間）時才會更新並重新渲染，
 * 所以頁面開著過夜，過期營隊也會自動從前台消失、移入歷史紀錄，不必重新整理。
 */
export function useTaipeiToday(): string {
  const [today, setToday] = useState(() => taipeiToday())
  useEffect(() => {
    const tick = () => setToday(taipeiToday())   // 日期沒變時 setState 同值，不會重新渲染
    const id = setInterval(tick, 30_000)
    const onVisible = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  return today
}
