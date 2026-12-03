import { useEffect, useMemo, useState } from 'react'
import { Check, Printer } from 'lucide-react'
import { Camp, Locale, Registration, Student } from '../../types'
import { ReportProps, byCampSchedule, byClassNo, campLabel, contactOf, enrolledJoin, sortCampsBySchedule } from '../../lib/report'
import { md } from '../../lib/validate'
import { normName } from '../../lib/name'
import { filterStudents } from '../../lib/adminReg'
import { useI18n } from '../../lib/I18nContext'
import { displayStudentName } from '../../lib/maskName'

/** 單一學生錄取營隊 ≥ 此筆數時，改印滿版 A4，避免塞進 A5 溢出 */
const A5_MAX_CAMPS = 4

type NoticeRow = { r: Registration; s: Student; c: Camp }
type NoticeSlot = { student: Student; mine: NoticeRow[]; fullA4: boolean }
type NoticePage =
  | { kind: 'a5'; slots: NoticeSlot[] }
  | { kind: 'a4'; slot: NoticeSlot }

type PrintMode = 'batch' | 'pick'
type BatchBy = 'class' | 'camp'

export type R3NoticeProps = ReportProps & {
  /** 從名單管理一鍵跳轉時預勾選的學號 */
  initialStudentIds?: string[]
  /** 預選套用後回呼（父層可清掉 prefill，避免重複套用） */
  onInitialConsumed?: () => void
}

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

export default function R3Notice(p: R3NoticeProps) {
  const { locale } = useI18n()
  const en = locale === 'en'
  const camps = useMemo(() => sortCampsBySchedule(p.camps), [p.camps])
  const [mode, setMode] = useState<PrintMode>(() => (p.initialStudentIds?.length ? 'pick' : 'batch'))
  const [by, setBy] = useState<BatchBy>('class')
  const [key, setKey] = useState('all')
  const [pickQ, setPickQ] = useState('')
  const [pickedIds, setPickedIds] = useState<string[]>(() => p.initialStudentIds ?? [])

  useEffect(() => {
    if (!p.initialStudentIds?.length) return
    setMode('pick')
    setPickedIds(p.initialStudentIds)
    p.onInitialConsumed?.()
    // 僅在父層帶入新的學號清單時套用一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.initialStudentIds])

  const all = useMemo(
    () => camps.flatMap(c => enrolledJoin(c.id, { students: p.students, regs: p.regs }).map(x => ({ ...x, c }))),
    [camps, p.students, p.regs],
  )

  /** 所有已錄取學生（去重、依班級座號） */
  const enrolledStudents = useMemo(() => {
    const map = new Map<string, Student>()
    for (const x of all) {
      if (!map.has(x.s.student_id)) map.set(x.s.student_id, x.s)
    }
    return [...map.values()].sort(byClassNo)
  }, [all])

  const pickFiltered = useMemo(
    () => filterStudents(enrolledStudents, pickQ),
    [enrolledStudents, pickQ],
  )

  const classOptions = useMemo(() => {
    const set = new Set(enrolledStudents.map(s => s.classCode))
    return [...set].sort((a, b) => +a - +b)
  }, [enrolledStudents])

  const stus = useMemo(() => {
    if (mode === 'pick') {
      const set = new Set(pickedIds)
      return enrolledStudents.filter(s => set.has(s.student_id))
    }
    const pick = by === 'class'
      ? (key === 'all' ? all : all.filter(x => x.s.classCode === key))
      : all.filter(x => x.c.id === key)
    return [...new Map(pick.map(x => [x.s.student_id, x.s])).values()].sort(byClassNo)
  }, [mode, pickedIds, enrolledStudents, by, key, all])

  const slots: NoticeSlot[] = stus.map(s => {
    const mine = all
      .filter(x => normName(x.s.name) === normName(s.name))
      .sort((a, b) => byCampSchedule(a.c, b.c))
    return { student: s, mine, fullA4: mine.length > A5_MAX_CAMPS }
  })
  const pages = packNoticePages(slots)
  const term = camps[0]?.term ?? p.camps[0]?.term ?? ''

  const togglePick = (id: string) => {
    setPickedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }
  const selectAllFiltered = () => {
    setPickedIds(prev => {
      const set = new Set(prev)
      for (const s of pickFiltered) set.add(s.student_id)
      return [...set]
    })
  }
  const clearPicked = () => setPickedIds([])

  return (
    <div>
      <div className="no-print mb-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <Printer className="h-4 w-4" aria-hidden />
            {en ? 'Print mode' : '列印模式'}
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={en ? 'Print mode' : '列印模式'}>
            <button type="button"
              className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${mode === 'batch' ? 'bg-sky-600 text-white' : 'border border-slate-200 bg-slate-50 text-slate-700'}`}
              onClick={() => setMode('batch')}>
              {en ? 'A · By class / camp' : '模式 A：依班級整批列印'}
            </button>
            <button type="button"
              className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${mode === 'pick' ? 'bg-orange-500 text-white' : 'border border-slate-200 bg-slate-50 text-slate-700'}`}
              onClick={() => setMode('pick')}>
              {en ? 'B · Selected students' : '模式 B：指定學生列印'}
            </button>
          </div>
        </div>

        {mode === 'batch' ? (
          <div className="flex flex-wrap gap-2">
            <select className="input-field !w-auto" value={by}
              onChange={e => {
                const next = e.target.value as BatchBy
                setBy(next)
                setKey(next === 'class' ? 'all' : camps[0]?.id ?? '')
              }}>
              <option value="class">{en ? 'By class' : '依原班級'}</option>
              <option value="camp">{en ? 'By camp' : '依營隊班別'}</option>
            </select>
            <select className="input-field !w-auto" value={key} onChange={e => setKey(e.target.value)}>
              {by === 'class'
                ? (
                  <>
                    <option value="all">{en ? 'Whole school' : '全校'}</option>
                    {(classOptions.length ? classOptions : ['101', '201', '301', '401', '501', '601']).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </>
                )
                : camps.map(c => <option key={c.id} value={c.id}>{campLabel(c, locale)}</option>)}
            </select>
            <p className="self-center text-sm text-slate-500">
              {en ? `${stus.length} student(s) to print` : `將列印 ${stus.length} 位學生`}
            </p>
          </div>
        ) : (
          <div className="grid gap-2">
            <label className="grid gap-1.5 text-sm font-medium">
              {en ? 'Search enrolled students' : '搜尋已錄取學生（學號或姓名）'}
              <input className="input-field max-w-md" value={pickQ} onChange={e => setPickQ(e.target.value)}
                placeholder={en ? 'e.g. 30101 or 賴柏辰' : '例如 30101 或 賴柏辰'} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-ghost !py-1.5 !text-xs" onClick={selectAllFiltered}>
                {en ? 'Select all (filtered)' : '全選（目前篩選）'}
              </button>
              <button type="button" className="btn-ghost !py-1.5 !text-xs" onClick={clearPicked}>
                {en ? 'Clear selection' : '清除勾選'}
              </button>
              <span className="text-sm font-semibold text-orange-700">
                {en ? `Selected: ${pickedIds.length}` : `目前勾選 ${pickedIds.length} 位`}
              </span>
            </div>
            <ul className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/80 p-1"
              role="listbox" aria-multiselectable aria-label={en ? 'Enrolled students' : '已錄取學生'}>
              {pickFiltered.length === 0 ? (
                <li className="px-3 py-4 text-center text-sm text-slate-500">{en ? 'No match' : '查無符合學生'}</li>
              ) : pickFiltered.map(s => {
                const selected = pickedIds.includes(s.student_id)
                return (
                  <li key={s.student_id} role="option" aria-selected={selected}>
                    <button type="button"
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                        selected ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-700 hover:bg-white'
                      }`}
                      onClick={() => togglePick(s.student_id)}>
                      <span>{s.classCode}-{s.no} {s.name}（{s.student_id}）</span>
                      {selected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>

      {pages.length === 0 ? (
        <p className="no-print rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          {mode === 'pick'
            ? (en ? 'Select one or more students to preview notices.' : '請勾選至少一位學生以預覽通知單。')
            : (en ? 'No enrolled students in this range.' : '此範圍目前沒有已錄取學生。')}
        </p>
      ) : pages.map((pg, i) => {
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
