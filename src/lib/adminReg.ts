import { Camp, Student } from '../types'
import { byCampSchedule } from './report'
import { normName } from './name'

/** 換場次候選：同 group_id（單日擇一）優先；否則同檔期 term */
export function transferTargets(from: Camp, all: Camp[]): Camp[] {
  const related = all.filter(c => {
    if (c.id === from.id) return false
    if (from.group_id) return c.group_id === from.group_id
    return c.term === from.term
  })
  return [...related].sort(byCampSchedule)
}

/** 依學號或姓名關鍵字篩選全校學生（人工補報用） */
export function filterStudents(students: Student[], q: string): Student[] {
  const key = q.trim().toLowerCase()
  if (!key) return students.slice(0, 80)
  return students.filter(s =>
    s.student_id.toLowerCase().includes(key)
    || normName(s.name).toLowerCase().includes(normName(key).toLowerCase())
    || `${s.classCode}-${s.no}`.includes(key)
  ).slice(0, 80)
}
