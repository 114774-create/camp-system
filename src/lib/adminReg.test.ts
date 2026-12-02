import { describe, expect, it } from 'vitest'
import { Camp, Student } from '../types'
import { filterStudents, transferTargets } from './adminReg'

const mk = (o: Partial<Camp> & Pick<Camp, 'id' | 'name' | 'dates'>): Camp => ({
  term: 'T', season: 'holiday', attendance_mode: 'full_course', start_time: '09:00', end_time: '12:00',
  allowed_grades: [1], max_capacity: 10, ignore_time_conflict: false, allow_concurrent_with: [],
  has_sub_classes: false, sub_classes: [], location: '', teacher: '', notes: '', ...o,
})

describe('adminReg helpers', () => {
  it('換場次：同 group_id 優先', () => {
    const a = mk({ id: 'a', name: 'A', dates: ['2026-12-05'], group_id: 'g', attendance_mode: 'single_day_choice' })
    const b = mk({ id: 'b', name: 'B', dates: ['2026-12-12'], group_id: 'g', attendance_mode: 'single_day_choice', start_time: '10:00' })
    const other = mk({ id: 'c', name: 'C', dates: ['2026-12-05'], term: 'T' })
    expect(transferTargets(a, [a, b, other]).map(c => c.id)).toEqual(['b'])
  })

  it('換場次：無 group 時同檔期', () => {
    const a = mk({ id: 'a', name: 'A', dates: ['2026-12-12'], term: '寒假' })
    const b = mk({ id: 'b', name: 'B', dates: ['2026-12-05'], term: '寒假' })
    const c = mk({ id: 'c', name: 'C', dates: ['2026-12-05'], term: '其他' })
    expect(transferTargets(a, [a, b, c]).map(x => x.id)).toEqual(['b'])
  })

  it('學生搜尋：學號或姓名', () => {
    const ss: Student[] = [
      { student_id: '10101', grade: 1, classCode: '101', no: 1, name: '王小明' },
      { student_id: '20102', grade: 2, classCode: '201', no: 2, name: '李小華' },
    ]
    expect(filterStudents(ss, '10101').map(s => s.name)).toEqual(['王小明'])
    expect(filterStudents(ss, '小華').map(s => s.name)).toEqual(['李小華'])
  })
})
