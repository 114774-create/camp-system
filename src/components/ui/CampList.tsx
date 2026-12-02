import { useState } from 'react'
import { ArrowUpCircle, ChevronDown, ChevronUp, Copy, Hourglass, KeyRound, Layers, ListChecks, Pencil, Plus, Trash2, UserMinus, Users, Wand2 } from 'lucide-react'
import { Camp, Registration, Student } from '../../types'
import { campLabel, enrolledJoin, sortCampsBySchedule } from '../../lib/report'
import { useI18n } from '../../lib/I18nContext'
import { canPromote, waitlistOf } from '../../lib/waitlist'
import { VResult } from '../../lib/validate'
import { teacherLink } from '../../lib/route'
import { studentIndex } from '../../lib/name'
import Notice from './Notice'

export interface CampListProps {
  students: Student[]; camps: Camp[]; regs: Registration[]
  onNew: () => void; onEdit: (c: Camp) => void; onDelete: (id: string) => void
  onAutoAssign: (campId: string) => void; onSetSubClass: (regId: string, sc: string) => void
  /** 候補遞補轉正（後台手動） */
  onPromote: (regId: string) => Promise<VResult>
  /** 後台：把單一學生移出名單（正取或候補；保留紀錄，學生之後可重新報名） */
  onAdminCancel?: (regId: string) => Promise<VResult>
  /** 一鍵複製（帶入設定、清空上課日期，開啟新增模式） */
  onDuplicate: (c: Camp) => void
  /** camp_id → 教師點名 PIN */
  teacherPins: Record<string, string>
}

function capacityTone(n: number, max: number) {
  if (n >= max) return 'bg-rose-500'
  if (max > 0 && (max - n) / max < 0.2) return 'bg-amber-500'
  return 'bg-emerald-500'
}

export default function CampList(p: CampListProps) {
  const { t, locale } = useI18n()
  const [wmsg, setWmsg] = useState(''), [wok, setWok] = useState(false)
  const [copied, setCopied] = useState('')
  const [openRoster, setOpenRoster] = useState<Record<string, boolean>>({})
  /** 移出名單：二次確認 → 取消該筆報名 → 提示是否可遞補候補 */
  const removeFromCamp = async (regId: string, who: string, c: Camp, waitCount: number, wasEnrolled: boolean) => {
    if (!p.onAdminCancel) return
    const name = campLabel(c, locale)
    if (!confirm(locale === 'en' ? `Remove ${who} from 「${name}」?` : `確定把「${who}」移出「${name}」？\n（會保留紀錄，學生之後可以重新報名）`)) return
    const v = await p.onAdminCancel(regId)
    setWok(v.ok)
    setWmsg(v.ok
      ? (locale === 'en' ? `Removed ${who}.` : `已將「${who}」移出名單。`) + (wasEnrolled && waitCount > 0 ? (locale === 'en' ? ` ${waitCount} on the waitlist — use Promote to fill the seat.` : ` 候補名單還有 ${waitCount} 人，可按「遞補轉正」補位。`) : '')
      : v.message)
  }
  const copyLink = (id: string) => { navigator.clipboard?.writeText(teacherLink(id)).then(() => { setCopied(id); setTimeout(() => setCopied(''), 1500) }) }
  const camps = sortCampsBySchedule(p.camps)
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">{t('nav.camps')}</h2>
        </div>
        <button type="button" onClick={p.onNew} className="btn-primary" aria-label="new camp">
          <Plus className="h-4 w-4" />
          {locale === 'en' ? 'New camp' : '新增營隊'}
        </button>
      </div>

      <Notice msg={wmsg} ok={wok} onClose={() => setWmsg('')} />
      <div className="grid gap-3">
        {camps.map(c => {
          const list = enrolledJoin(c.id, p)
          const wait = waitlistOf(c.id, p.regs)
          const seatOpen = canPromote(c, p.regs)
          const pct = Math.min(100, Math.round((list.length / Math.max(1, c.max_capacity)) * 100))
          const isSingle = c.attendance_mode === 'single_day_choice'
          return (
            <article key={c.id} className="camp-card p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    <span className={`badge-pill ${isSingle ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      {isSingle ? t('camp.singleDay') : t('camp.fullCourse')}
                    </span>
                    <span className="badge-pill bg-sky-100 text-sky-800">{c.season === 'winter' ? t('nav.winter') : c.season === 'holiday' ? t('nav.holiday') : t('nav.summer')}</span>
                    {c.has_sub_classes && (
                      <span className="badge-pill bg-violet-50 text-violet-700"><Layers className="h-3 w-3" />{locale === 'en' ? 'Sub-classes' : '需分班'}</span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold">{campLabel(c, locale)}</h3>
                  <p className="mt-1 text-sm text-slate-500">{c.dates.join('、')} · {c.start_time}-{c.end_time}</p>
                  {p.teacherPins[c.id] && (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <KeyRound className="h-3.5 w-3.5" aria-hidden />{locale === 'en' ? 'Roll-call PIN' : '教師點名 PIN'}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-bold text-slate-700">{p.teacherPins[c.id]}</code>
                      <button type="button" className="text-sky-700 underline" onClick={() => copyLink(c.id)}>{copied === c.id ? (locale === 'en' ? 'Copied' : '已複製') : (locale === 'en' ? 'Copy link' : '複製點名連結')}</button>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => p.onDuplicate(c)} className="btn-ghost !px-3 !py-2"><Copy className="h-4 w-4" />{locale === 'en' ? 'Duplicate' : '一鍵複製'}</button>
                  <button type="button" onClick={() => p.onEdit(c)} className="btn-ghost !px-3 !py-2"><Pencil className="h-4 w-4" />{locale === 'en' ? 'Edit' : '編輯'}</button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600"
                    onClick={() => { if (confirm(locale === 'en' ? `Delete 「${campLabel(c, locale)}」?` : `刪除「${campLabel(c, locale)}」及其報名紀錄？`)) p.onDelete(c.id) }}
                  >
                    <Trash2 className="h-4 w-4" />{locale === 'en' ? 'Delete' : '刪除'}
                  </button>
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-600"><Users className="h-3.5 w-3.5" />{list.length} / {c.max_capacity}{wait.length > 0 && <span className="ml-2 text-amber-700">{t('camp.waitCount', { n: wait.length })}</span>}</span>
                  <span className="text-slate-400">{pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${capacityTone(list.length, c.max_capacity)}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
              {p.onAdminCancel && (
                <div className="mt-3">
                  <button type="button" aria-expanded={!!openRoster[c.id]}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => setOpenRoster(o => ({ ...o, [c.id]: !o[c.id] }))}>
                    <ListChecks className="h-4 w-4" aria-hidden />
                    {locale === 'en' ? `Roster (${list.length})` : `名單管理（正取 ${list.length}）`}
                    {openRoster[c.id] ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                  </button>
                  {openRoster[c.id] && (
                    <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
                      {list.length === 0 ? (
                        <p className="text-sm text-slate-500">{locale === 'en' ? 'No one is enrolled yet.' : '目前還沒有人報名。'}</p>
                      ) : (
                        <ol className="grid gap-2">
                          {list.map(({ r, s }, i) => {
                            const who = s.classCode && s.no ? `${s.classCode}-${s.no} ${s.name}` : s.name
                            const sc = c.sub_classes.find(x => x.id === r.assigned_sub_class)
                            return (
                              <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-white bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                                <span className="text-sm font-medium">
                                  <span className="mr-2 text-xs text-slate-400">{i + 1}.</span>{who}
                                  {sc && <span className="ml-2 badge-pill bg-sky-100 text-sky-700">{sc.name}</span>}
                                  {(r.leave_dates?.length ?? 0) > 0 && <span className="ml-2 badge-pill bg-rose-100 text-rose-700">{locale === 'en' ? 'Leave' : '請假'} {r.leave_dates!.length}</span>}
                                  <span className="ml-2 text-xs text-slate-400">{new Date(r.created_at).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW', { hour12: false })}</span>
                                </span>
                                <button type="button" aria-label={`${locale === 'en' ? 'Remove' : '移出名單'} ${who}`}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-600"
                                  onClick={() => removeFromCamp(r.id, who, c, wait.length, true)}>
                                  <UserMinus className="h-4 w-4" aria-hidden />{locale === 'en' ? 'Remove' : '移出名單'}
                                </button>
                              </li>
                            )
                          })}
                        </ol>
                      )}
                      <p className="mt-2 text-xs text-slate-500">{locale === 'en' ? 'Waitlist (with Promote / Remove) is shown below when someone is waiting.' : '候補名單（可遞補轉正或移除）在有人候補時會顯示在下方。'}</p>
                    </div>
                  )}
                </div>
              )}
              {c.has_sub_classes && (
                <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50/50 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-sky-800">{locale === 'en' ? 'Sub-class management' : '分班管理'}</p>
                    <button type="button" onClick={() => p.onAutoAssign(c.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white">
                      <Wand2 className="h-3.5 w-3.5" />{locale === 'en' ? 'Auto-assign' : '依規則自動分班'}
                    </button>
                  </div>
                  <ul className="grid gap-2">
                    {list.map(({ r, s }) => (
                      <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-white bg-white/90 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm font-medium">{s.classCode}-{s.no} {s.name}</span>
                        <select className="input-field !w-auto !py-1.5" value={r.assigned_sub_class ?? ''} onChange={e => p.onSetSubClass(r.id, e.target.value)}>
                          <option value="">{locale === 'en' ? 'Unassigned' : '未分班'}</option>
                          {c.sub_classes.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {wait.length > 0 && (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900"><Hourglass className="h-4 w-4" aria-hidden />{t('admin.waitlist')}（{wait.length}）</p>
                  <ol className="grid gap-2">
                    {wait.map((r, i) => {
                      const s = studentIndex(p.students).get(r.student_name)
                      return (
                        <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-white bg-white/90 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                          <span className="text-sm font-medium">#{i + 1}　{s ? `${s.classCode}-${s.no} ${s.name}` : r.student_name}<span className="ml-2 text-xs text-slate-400">{new Date(r.created_at).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW', { hour12: false })}</span></span>
                          <div className="flex flex-wrap gap-2">
                          <button type="button" disabled={!seatOpen} title={!seatOpen ? t('admin.noSeat') : undefined}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
                            onClick={async () => { const v = await p.onPromote(r.id); setWok(v.ok); setWmsg(v.ok ? t('admin.promoted') : v.message) }}>
                            <ArrowUpCircle className="h-4 w-4" aria-hidden />{t('admin.promote')}
                          </button>
                          {p.onAdminCancel && (
                            <button type="button" aria-label={`${locale === 'en' ? 'Remove' : '移出候補'} ${s ? s.name : r.student_name}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-600"
                              onClick={() => removeFromCamp(r.id, s ? `${s.classCode}-${s.no} ${s.name}` : r.student_name, c, wait.length, false)}>
                              <UserMinus className="h-4 w-4" aria-hidden />{locale === 'en' ? 'Remove' : '移出候補'}
                            </button>
                          )}
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
