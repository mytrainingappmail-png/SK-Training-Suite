// What happened between two dates, read inside the viewer's own company (row-level security).

import { supabase } from '../../lib/supabase';
import type { Activity, ActivityKind, WeekPerson } from '../../services/weeklyReport/weeklyReportService';

const PAGE = 1000;

type Row = Record<string, unknown>;
async function all(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const list = (data ?? []) as Row[];
    out.push(...list);
    if (list.length < PAGE) return out;
  }
}

export async function loadWeekPeople(companyId: string): Promise<(WeekPerson & { mobile: string })[]> {
  const [people, branches] = await Promise.all([
    all((f, t) => supabase.from('employees').select('id, employee_code, first_name, last_name, mobile, branch_id').eq('company_id', companyId).eq('active', true).order('first_name').range(f, t)),
    all((f, t) => supabase.from('branches').select('id, branch_name').eq('company_id', companyId).range(f, t)),
  ]);
  const branch = new Map(branches.map((b) => [b.id as string, b.branch_name as string]));
  return people.map((p) => ({
    id: p.id as string,
    name: `${p.first_name as string} ${(p.last_name as string | null) ?? ''}`.trim(),
    code: p.employee_code as string,
    branch: branch.get(p.branch_id as string) ?? '',
    mobile: (p.mobile as string | null) ?? '',
  }));
}

export async function loadWeekActivity(from: Date, to: Date): Promise<Activity[]> {
  const a = from.toISOString();
  const b = to.toISOString();
  const read = async (table: string, column: string, kind: ActivityKind, extra: [string, unknown] | null = null): Promise<Activity[]> => {
    const rows = await all((f, t) => {
      let q = supabase.from(table).select(`employee_id, ${column}`).gte(column, a).lt(column, b);
      if (extra) q = q.eq(extra[0], extra[1]);
      return q.range(f, t);
    });
    return rows.map((r) => ({ employeeId: r.employee_id as string, kind, at: r[column] as string }));
  };
  const lists = await Promise.all([
    lessonActivity(a, b),
    read('induction_section_views', 'viewed_at', 'page'),
    read('induction_day_completions', 'completed_at', 'page'),
    read('real_estate_project_progress', 'completed_at', 'page'),
    read('assessment_attempts', 'started_at', 'attempt'),
    read('assessment_results', 'created_at', 'passed', ['passed', true]),
    read('certificates', 'created_at', 'certificate'),
  ]);
  return lists.flat();
}

/** Lesson ticks hang off an enrollment, which says whose they are. */
async function lessonActivity(a: string, b: string): Promise<Activity[]> {
  const rows = await all((f, t) => supabase.from('lesson_progress').select('completed_at, enrollments!inner(employee_id)').gte('completed_at', a).lt('completed_at', b).range(f, t));
  return rows.map((r) => ({ employeeId: (r.enrollments as { employee_id: string }).employee_id, kind: 'lesson' as const, at: r.completed_at as string }));
}
