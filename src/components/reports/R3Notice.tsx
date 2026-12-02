import { useMemo, useState } from 'react'
import { Camp, Locale, Registration, Student } from '../../types'
import { ReportProps, byCampSchedule, byClassNo, campLabel, contactOf, enrolledJoin, sortCampsBySchedule } from '../../lib/report'
import { md } from '../../lib/validate'
import { normName } from '../../lib/name'
import { useI18n } from '../../lib/I18nContext'
import { displayStudentName } from '../../lib/maskName'

/** 單一學生錄取營隊 ≥ 此筆數時，改印滿版 A4，避免塞進 A5 溢出 */
const A5_MAX_CAMPS = 4

type NoticeRow = { r: Registration; s: Student; c: Camp }
type NoticeSlot = { student: Student; mine: NoticeRow[]; fullA4: boolean }
type NoticePage =
  | { kind: 'a5'; slots: NoticeSlot[] }
  | { kind: 'a4'; slot: NoticeSlot }

function packNoticePages(slots: NoticeSlot[]): NoticePage[] {
  const pages: NoticePage[] = []
  let a5buf: NoticeSlot[] = []
  const flushA5 = () => {
    if (!a5buf.length) return
    pages.push({ kind: 'a5', slots: a5buf })
    a5buf = []
  }
  for (const slot of slots) {
    if (slot.fullA4) {
      flushA5()
      pages.push({ kind: 'a4', slot })
    } else {
      a5buf.push(slot)
      if (a5buf.length === 2) flushA5()
    }
  }
  flushA5()
  return pages
}

function NoticeCard({
  slot, term, locale, profiles, variant,
}: {
  slot: NoticeSlot
  term: string
  locale: Locale
  profiles: ReportProps['profiles']
  variant: 'a5' | 'a4'
}) {
  const s = slot.student
  const mine = slot.mine
  const sname = displayStudentName(s, { locale, revealed: true })
  const en = locale === 'en'
  return (
    <div className={`flex flex-col ${variant === 'a5' ? 'notice-a5' : 'notice-a4'}`}>
      <div className="min-h-0 flex-1 overflow-hidden">
        <h3 className="text-center font-bold">
          {term} {en ? 'Camp Enrollment Notice' : '營隊錄取暨上課通知單'}
        </h3>
        <p className="text-sm">
          {s.classCode} {en ? 'Class' : '班'} {s.no} {en ? 'No.' : '號'}　{sname}
        </p>
        <p className="text-xs text-slate-600">
          {en ? 'Emergency contact' : '緊急聯絡人'}：{contactOf(s, profiles)}
        </p>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              {(en ? ['Camp', 'Class', 'Dates', 'Time', 'Location', 'Notes'] : ['營隊', '分班', '日期', '時間', '地點', '注意事項'])
                .map(h => <th key={h} className="border p-1">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {mine.map(x => (
              <tr key={x.r.id}>
                <td className="border p-1">{x.c.name}</td>
                <td className="border p-1">{x.c.sub_classes.find(z => z.id === x.r.assigned_sub_class)?.name ?? '-'}</td>
                <td className="border p-1">
                  {x.c.dates.map(d => {
                    const leave = (x.r.leave_dates ?? []).includes(d)
                    return `${md(d)}${leave ? `(${en ? 'Leave' : '請假'})` : ''}`
                  }).join('、')}
                </td>
                <td className="border p-1">{x.c.start_time}-{x.c.end_time}</td>
                <td className="border p-1">{x.c.location}</td>
                <td className="border p-1">{x.c.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[10px] text-slate-500">{en ? 'Please keep the section above for your records.' : '以上資料請家長留存。'}</p>
      </div>

      <div className="mt-auto shrink-0 pt-1">
        <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-600">
          <span aria-hidden>✂</span>
          <span className="flex-1 border-t-2 border-dashed border-slate-500" />
          <span>{en ? 'Cut along the dashed line · return the slip below' : '沿虛線剪下・交回簽收回條'}</span>
          <span className="flex-1 border-t-2 border-dashed border-slate-500" />
        </div>
        <p className="text-xs">
          <b>{en ? 'Parent acknowledgment' : '家長簽收回條'}</b>：{s.classCode} {en ? 'Class' : '班'} {s.no} {en ? 'No.' : '號'} {sname}
        </p>
        <p className="text-xs text-slate-700">{en ? 'Camps' : '報名營隊'}：{mine.map(x => campLabel(x.c, locale)).join('、')}</p>
        <p className="mt-1 text-xs">
          {en ? 'I have read the camp information above. Signature: __________ Date: ______' : '我已知悉上述營隊資訊。家長簽名：__________　日期：______'}
        </p>
      </div>
    </div>
  )
}

function A5MidCut({ en }: { en: boolean }) {
  return (
    <div className="a5-mid-cut flex items-center gap-2 text-[10px] text-slate-500" aria-hidden>
      <span>✂️</span>
      <span className="flex-1 border-t border-dashed border-slate-400" />
      <span className="shrink-0 whitespace-nowrap">
        {en ? 'A5 half-page cut guide' : 'A5 對半裁切參考線'}
      </span>
      <span className="flex-1 border-t border-dashed border-slate-400" />
      <span>✂️</span>
    </div>
  )
}

export default function R3Notice(p: ReportProps) {
  const { locale } = useI18n()
  const en = locale === 'en'
  const camps = useMemo(() => sortCampsBySchedule(p.camps), [p.camps])
  const [by, setBy] = useState<'class' | 'camp'>('class')
  const [key, setKey] = useState('101')
  const all = useMemo(
    () => camps.flatMap(c => enrolledJoin(c.id, { students: p.students, regs: p.regs }).map(x => ({ ...x, c }))),
    [camps, p.students, p.regs],
  )
  const pick = by === 'class' ? all.filter(x => x.s.classCode === key) : all.filter(x => x.c.id === key)
  const stus = [...new Map(pick.map(x => [normName(x.s.name), x.s])).values()].sort(byClassNo)

  const slots: NoticeSlot[] = stus.map(s => {
    const mine = all
      .filter(x => normName(x.s.name) === normName(s.name))
      .sort((a, b) => byCampSchedule(a.c, b.c))
    return { student: s, mine, fullA4: mine.length > A5_MAX_CAMPS }
  })
  const pages = packNoticePages(slots)
  const term = camps[0]?.term ?? p.camps[0]?.term ?? ''

  return (
    <div>
      <div className="no-print flex gap-2 mb-3">
        <select value={by} onChange={e => { setBy(e.target.value as 'class' | 'camp'); setKey(e.target.value === 'class' ? '101' : camps[0]?.id ?? '') }}>
          <option value="class">{en ? 'By class' : '依原班級'}</option>
          <option value="camp">{en ? 'By camp' : '依營隊班別'}</option>
        </select>
        <select value={key} onChange={e => setKey(e.target.value)}>
          {by === 'class'
            ? [101, 201, 301, 401, 501, 601].map(c => <option key={c} value={c}>{c}</option>)
            : camps.map(c => <option key={c.id} value={c.id}>{campLabel(c, locale)}</option>)}
        </select>
      </div>
      {pages.map((pg, i) => {
        if (pg.kind === 'a4') {
          return (
            <div key={i} className="pg pg-a4-full">
              <NoticeCard slot={pg.slot} term={term} locale={locale} profiles={p.profiles} variant="a4" />
            </div>
          )
        }
        const [top, bottom] = pg.slots
        return (
          <div key={i} className="pg">
            <NoticeCard slot={top} term={term} locale={locale} profiles={p.profiles} variant="a5" />
            <A5MidCut en={en} />
            {bottom
              ? <NoticeCard slot={bottom} term={term} locale={locale} profiles={p.profiles} variant="a5" />
              : <div className="notice-a5" aria-hidden />}
          </div>
        )
      })}
    </div>
  )
}
