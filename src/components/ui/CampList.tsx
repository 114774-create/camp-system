import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, ArrowUpCircle, Check, ChevronDown, ChevronUp, Copy, Hourglass, KeyRound, Layers, ListChecks, Pencil, Plus, Printer, Trash2, UserMinus, UserPlus, Users, Wand2 } from 'lucide-react'
import { AdminManageRegResult, Camp, Registration, Student } from '../../types'
import { campLabel, enrolledJoin, sortCampsBySchedule } from '../../lib/report'
import { isCampHidden } from '../../lib/campArchive'
import { filterStudents, transferTargets } from '../../lib/adminReg'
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
  /** 後台：強制退選（正取或候補） */
  onAdminCancel?: (regId: string) => Promise<VResult>
  /** 後台：人工補報（無視截止；滿額回 FULL_CONFIRM） */
  onAdminForceEnroll?: (student: Student, campId: string, forceOverCapacity?: boolean) => Promise<AdminManageRegResult>
  /** 後台：一鍵換場次 */
  onAdminTransfer?: (regId: string, toCampId: string, forceOverCapacity?: boolean) => Promise<AdminManageRegResult>
  /** 一鍵複製（帶入設定、清空上課日期，開啟新增模式） */
  onDuplicate: (c: Camp) => void
  /** camp_id → 教師點名 PIN */
  teacherPins: Record<string, string>
  /** 跳轉報名通知單並預選該生 */
  onPrintNotice?: (studentId: string) => void
  /** 歷史紀錄模式：傳入的是已過期營隊。唯讀（不可新增／補報／換場次／退選／分班／遞補），只供查閱與印通知單；排序為最近結束的在最前 */
  archived?: boolean
}

function capacityTone(n: number, max: number) {
  if (n >= max) return 'bg-rose-500'
  if (max > 0 && (max - n) / max < 0.2) return 'bg-amber-500'
  return 'bg-emerald-500'
}

type EnrollModal = { camp: Camp }
type TransferModal = { camp: Camp; reg: Registration; who: string }

export default function CampList(p: CampListProps) {
  const { t, locale } = useI18n()
  const en = locale === 'en'
  const [wmsg, setWmsg] = useState(''), [wok, setWok] = useState(false)
  const [copied, setCopied] = useState('')
  const [openRoster, setOpenRoster] = useState<Record<string, boolean>>({})
  const [enrollModal, setEnrollModal] = useState<EnrollModal | null>(null)
  const [transferModal, setTransferModal] = useState<TransferModal | null>(null)
  const [q, setQ] = useState('')
  const [pickedId, setPickedId] = useState('')
  const [toCampId, setToCampId] = useState('')
  const [busy, setBusy] = useState(false)

  const archived = !!p.archived
  const camps = archived ? sortCampsBySchedule(p.camps).reverse() : sortCampsBySchedule(p.camps)
  const filtered = useMemo(() => filterStudents(p.students, q), [p.students, q])

  /** 搜尋結果只剩 1 人，或目前選取已不在清單中 → 自動預選 */
  useEffect(() => {
    if (!enrollModal) return
    if (!filtered.length) {
      if (pickedId) setPickedId('')
      return
    }
    if (filtered.length === 1) {
      const only = filtered[0]!.student_id
      if (pickedId !== only) setPickedId(only)
      return
    }
    if (pickedId && !filtered.some(s => s.student_id === pickedId)) {
      setPickedId(filtered[0]!.student_id)
    }
  }, [enrollModal, filtered, pickedId])

  const flash = (ok: boolean, msg: string) => { setWok(ok); setWmsg(msg) }

  /** 移出名單／強制退選 */
  const removeFromCamp = async (regId: string, who: string, c: Camp, waitCount: number, wasEnrolled: boolean) => {
    if (!p.onAdminCancel) return
    const name = campLabel(c, locale)
    if (!confirm(en
      ? `Force-drop ${who} from 「${name}」?`
      : `確定強制退選「${who}」？\n將從「${name}」移除（保留紀錄，之後可再報名）。`)) return
    const v = await p.onAdminCancel(regId)
    flash(v.ok, v.ok
      ? (en ? `Removed ${who}.` : `已強制退選「${who}」。`) + (wasEnrolled && waitCount > 0 ? (en ? ` ${waitCount} on the waitlist — use Promote to fill the seat.` : ` 候補名單還有 ${waitCount} 人，可按「遞補轉正」補位。`) : '')
      : v.message)
  }

  const runEnroll = async (force = false) => {
    if (!enrollModal || !p.onAdminForceEnroll) return
    const stu = p.students.find(s => s.student_id === pickedId)
    if (!stu) { flash(false, en ? 'Please select a student.' : '請先選擇學生'); return }
    setBusy(true)
    try {
      const r = await p.onAdminForceEnroll(stu, enrollModal.camp.id, force)
      if (!r.ok && r.code === 'FULL_CONFIRM') {
        if (confirm(r.message || (en ? 'Camp is full. Over-enroll anyway?' : '目前人數已滿，確定要超額加收嗎？'))) {
          const r2 = await p.onAdminForceEnroll(stu, enrollModal.camp.id, true)
          if (r2.ok) {
            flash(true, en ? `Enrolled ${stu.name}.` : `已人工補報「${stu.name}」。`)
            setEnrollModal(null); setQ(''); setPickedId('')
          } else flash(false, r2.message)
        }
        return
      }
      if (r.ok) {
        flash(true, en ? `Enrolled ${stu.name}.` : `已人工補報「${stu.name}」。`)
        setEnrollModal(null); setQ(''); setPickedId('')
      } else flash(false, r.message)
    } finally { setBusy(false) }
  }

  const runTransfer = async (force = false) => {
    if (!transferModal || !p.onAdminTransfer || !toCampId) return
    setBusy(true)
    try {
      const r = await p.onAdminTransfer(transferModal.reg.id, toCampId, force)
      if (!r.ok && r.code === 'FULL_CONFIRM') {
        if (confirm(r.message || (en ? 'Target camp is full. Over-enroll anyway?' : '目標場次目前人數已滿，確定要超額加收嗎？'))) {
          const r2 = await p.onAdminTransfer(transferModal.reg.id, toCampId, true)
          if (r2.ok) {
            flash(true, en ? `Transferred ${transferModal.who}.` : `已將「${transferModal.who}」換至新場次。`)
            setTransferModal(null); setToCampId('')
          } else flash(false, r2.message)
        }
        return
      }
      if (r.ok) {
        flash(true, en ? `Transferred ${transferModal.who}.` : `已將「${transferModal.who}」換至新場次。`)
        setTransferModal(null); setToCampId('')
      } else flash(false, r.message)
    } finally { setBusy(false) }
  }

  const copyLink = (id: string) => { navigator.clipboard?.writeText(teacherLink(id)).then(() => { setCopied(id); setTimeout(() => setCopied(''), 1500) }) }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">{archived ? t('nav.history') : t('nav.camps')}</h2>
          {archived && <p className="mt-1 text-sm text-slate-500">{t('history.desc')}</p>}
        </div>
        {!archived && (
          <button type="button" onClick={p.onNew} className="btn-primary" aria-label="new camp">
            <Plus className="h-4 w-4" />
            {en ? 'New camp' : '新增營隊'}
          </button>
        )}
      </div>
      {archived && <p role="note" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{t('history.readonlyNote')}</p>}
      {archived && camps.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 px-4 py-10 text-center text-slate-500">{t('history.empty')}</div>
      )}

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
                      <span className="badge-pill bg-violet-50 text-violet-700"><Layers className="h-3 w-3" />{en ? 'Sub-classes' : '需分班'}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold">{campLabel(c, locale)}</h3>
                    {isCampHidden(c) && (
                      <span className="badge-pill border border-rose-300 bg-rose-100 font-bold text-rose-700" role="status">{t('camp.hiddenBadge')}</span>
                    )}
                    {archived && <span className="badge-pill bg-slate-200 text-slate-700">{t('history.ended')}</span>}
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{c.dates.join('、')} · {c.start_time}-{c.end_time}</p>
                  {p.teacherPins[c.id] && (
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <KeyRound className="h-3.5 w-3.5" aria-hidden />{en ? 'Roll-call PIN' : '教師點名 PIN'}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-bold text-slate-700">{p.teacherPins[c.id]}</code>
                      <button type="button" className="text-sky-700 underline" onClick={() => copyLink(c.id)}>{copied === c.id ? (en ? 'Copied' : '已複製') : (en ? 'Copy link' : '複製點名連結')}</button>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => p.onDuplicate(c)} className="btn-ghost !px-3 !py-2"><Copy className="h-4 w-4" />{en ? 'Duplicate' : '一鍵複製'}</button>
                  <button type="button" onClick={() => p.onEdit(c)} className="btn-ghost !px-3 !py-2"><Pencil className="h-4 w-4" />{en ? 'Edit' : '編輯'}</button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600"
                    onClick={() => { if (confirm(en ? `Delete 「${campLabel(c, locale)}」?` : `刪除「${campLabel(c, locale)}」及其報名紀錄？`)) p.onDelete(c.id) }}
                  >
                    <Trash2 className="h-4 w-4" />{en ? 'Delete' : '刪除'}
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
                    {en ? `Roster (${list.length})` : `名單管理（正取 ${list.length}）`}
                    {openRoster[c.id] ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                  </button>
                  {openRoster[c.id] && (
                    <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
                      {!archived && p.onAdminForceEnroll && (
                        <div className="mb-3">
                          <button type="button"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600"
                            onClick={() => { setEnrollModal({ camp: c }); setQ(''); setPickedId('') }}>
                            <UserPlus className="h-4 w-4" aria-hidden />{en ? 'Manual enroll' : '➕ 人工補報學生'}
                          </button>
                          <p className="mt-1 text-xs text-slate-500">{en ? 'Ignores registration deadline and missing contacts.' : '可在報名截止後執行；未填緊急聯絡人也不阻擋。'}</p>
                        </div>
                      )}
                      {list.length === 0 ? (
                        <p className="text-sm text-slate-500">{en ? 'No one is enrolled yet.' : '目前還沒有人報名。'}</p>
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
                                  {(r.leave_dates?.length ?? 0) > 0 && <span className="ml-2 badge-pill bg-rose-100 text-rose-700">{en ? 'Leave' : '請假'} {r.leave_dates!.length}</span>}
                                  <span className="ml-2 text-xs text-slate-400">{new Date(r.created_at).toLocaleString(en ? 'en-US' : 'zh-TW', { hour12: false })}</span>
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {p.onPrintNotice && (
                                    <button type="button" title={en ? 'Print enrollment notice' : '印通知單'}
                                      aria-label={`${en ? 'Print notice for' : '印通知單'} ${who}`}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700"
                                      onClick={() => p.onPrintNotice?.(s.student_id)}>
                                      <Printer className="h-4 w-4" aria-hidden />{en ? 'Notice' : '🖨️ 印通知單'}
                                    </button>
                                  )}
                                  {!archived && p.onAdminTransfer && (
                                    <button type="button"
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-700"
                                      onClick={() => {
                                        const targets = transferTargets(c, camps)
                                        setTransferModal({ camp: c, reg: r, who })
                                        setToCampId(targets[0]?.id ?? '')
                                      }}>
                                      <ArrowLeftRight className="h-4 w-4" aria-hidden />{en ? 'Transfer' : '🔄 換場次'}
                                    </button>
                                  )}
                                  {!archived && <button type="button" aria-label={`${en ? 'Force drop' : '強制退選'} ${who}`}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-600"
                                    onClick={() => removeFromCamp(r.id, who, c, wait.length, true)}>
                                    <Trash2 className="h-4 w-4" aria-hidden />{en ? 'Force drop' : '🗑️ 強制退選'}
                                  </button>}
                                </div>
                              </li>
                            )
                          })}
                        </ol>
                      )}
                      <p className="mt-2 text-xs text-slate-500">{en ? 'Waitlist (with Promote / Remove) is shown below when someone is waiting.' : '候補名單（可遞補轉正或移除）在有人候補時會顯示在下方。'}</p>
                    </div>
                  )}
                </div>
              )}
              {c.has_sub_classes && (
                <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50/50 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-sky-800">{en ? 'Sub-class management' : '分班管理'}</p>
                    <button type="button" disabled={archived} onClick={() => p.onAutoAssign(c.id)} className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
                      <Wand2 className="h-3.5 w-3.5" />{en ? 'Auto-assign' : '依規則自動分班'}
                    </button>
                  </div>
                  <ul className="grid gap-2">
                    {list.map(({ r, s }) => (
                      <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-white bg-white/90 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm font-medium">{s.classCode}-{s.no} {s.name}</span>
                        <select className="input-field !w-auto !py-1.5" disabled={archived} value={r.assigned_sub_class ?? ''} onChange={e => p.onSetSubClass(r.id, e.target.value)}>
                          <option value="">{en ? 'Unassigned' : '未分班'}</option>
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
                          <span className="text-sm font-medium">#{i + 1}　{s ? `${s.classCode}-${s.no} ${s.name}` : r.student_name}<span className="ml-2 text-xs text-slate-400">{new Date(r.created_at).toLocaleString(en ? 'en-US' : 'zh-TW', { hour12: false })}</span></span>
                          <div className="flex flex-wrap gap-2">
                          <button type="button" disabled={!seatOpen || archived} title={!seatOpen ? t('admin.noSeat') : undefined}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
                            onClick={async () => { const v = await p.onPromote(r.id); flash(v.ok, v.ok ? t('admin.promoted') : v.message) }}>
                            <ArrowUpCircle className="h-4 w-4" aria-hidden />{t('admin.promote')}
                          </button>
                          {!archived && p.onAdminCancel && (
                            <button type="button" aria-label={`${en ? 'Remove' : '移出候補'} ${s ? s.name : r.student_name}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-600"
                              onClick={() => removeFromCamp(r.id, s ? `${s.classCode}-${s.no} ${s.name}` : r.student_name, c, wait.length, false)}>
                              <UserMinus className="h-4 w-4" aria-hidden />{en ? 'Remove' : '移出候補'}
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

      {enrollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="enroll-title">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <h3 id="enroll-title" className="text-lg font-bold text-slate-800">{en ? 'Manual enroll' : '人工補報學生'}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {en ? 'Camp' : '營隊'}：{campLabel(enrollModal.camp, locale)}
            </p>
            <label className="mt-3 grid gap-1.5 text-sm font-medium">
              {en ? 'Search by ID or name' : '依學號或姓名搜尋'}
              <input className="input-field" value={q} onChange={e => setQ(e.target.value)}
                placeholder={en ? 'e.g. 10101 or 王小明' : '例如 10101 或 王小明'} autoFocus />
            </label>
            <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/80 p-1"
              role="listbox" aria-label={en ? 'Student list' : '學生名單'}>
              {filtered.length === 0 ? (
                <li className="px-3 py-4 text-center text-sm text-slate-500">{en ? 'No match' : '查無符合學生'}</li>
              ) : filtered.map(s => {
                const selected = pickedId === s.student_id
                return (
                  <li key={s.student_id} role="option" aria-selected={selected}>
                    <button type="button"
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                        selected
                          ? 'bg-orange-500 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                      onClick={() => setPickedId(s.student_id)}>
                      <span>{s.classCode}-{s.no} {s.name}（{s.student_id}）</span>
                      {selected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setEnrollModal(null)}>{en ? 'Cancel' : '取消'}</button>
              <button type="button" className="btn-primary" disabled={busy || !pickedId} onClick={() => void runEnroll(false)}>
                {en ? 'Enroll' : '確認補報'}
              </button>
            </div>
          </div>
        </div>
      )}

      {transferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="transfer-title">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl">
            <h3 id="transfer-title" className="text-lg font-bold text-slate-800">{en ? 'Transfer session' : '換場次（轉班）'}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {transferModal.who}　{en ? 'from' : '目前'}：{campLabel(transferModal.camp, locale)}
            </p>
            {(() => {
              const targets = transferTargets(transferModal.camp, camps)
              if (!targets.length) {
                return <p className="mt-3 text-sm text-amber-800">{en ? 'No related camps/sessions to transfer to.' : '找不到同檔期或其他相關場次可轉換。'}</p>
              }
              return (
                <label className="mt-3 grid gap-1.5 text-sm font-medium">
                  {en ? 'Move to' : '轉入場次'}
                  <select className="input-field" value={toCampId} onChange={e => setToCampId(e.target.value)}>
                    {targets.map(x => (
                      <option key={x.id} value={x.id}>{campLabel(x, locale)}（{x.dates.join('、')} {x.start_time}-{x.end_time}）</option>
                    ))}
                  </select>
                </label>
              )
            })()}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setTransferModal(null)}>{en ? 'Cancel' : '取消'}</button>
              <button type="button" className="btn-primary" disabled={busy || !toCampId} onClick={() => void runTransfer(false)}>
                {en ? 'Transfer' : '確認換場次'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
