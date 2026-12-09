/**
 * Read queries for the teacher screens. They always run inside asTeacher(), so
 * Row Level Security already limits every table to the signed-in teacher.
 */
import type { Q } from "./db";
import { loadBalances } from "./service";
import type { SessionWithStudent, Student, Teacher } from "./types";

export interface SessionView extends SessionWithStudent { requested_package_name: string | null; recurring: boolean }

const SESSION_SELECT = `
  select s.*, st.name as student_name, st.whatsapp_phone, p.name as requested_package_name,
         (s.recurring_rule_id is not null) as recurring
  from sessions s join students st on st.id = s.student_id
  left join packages p on p.id = s.requested_package_id`;

export function sessionsBetween(q: Q, from: Date, to: Date) {
  return q<SessionView>(`${SESSION_SELECT} where s.starts_at >= $1::timestamptz and s.starts_at < $2::timestamptz order by s.starts_at`, [from.toISOString(), to.toISOString()]);
}
export function pendingSessions(q: Q, now: Date) {
  return q<SessionView>(`${SESSION_SELECT} where s.status = 'pending' and s.starts_at > $1::timestamptz order by s.starts_at`, [now.toISOString()]);
}
export function sessionsOfStudent(q: Q, studentId: string, from: Date | null, limit: number, order: "asc" | "desc") {
  return q<SessionView>(
    `${SESSION_SELECT} where s.student_id = $1 and ${from ? "s.starts_at >= $2::timestamptz and s.status in ('pending','scheduled')" : "$2::text is null"}
     order by s.starts_at ${order} limit ${limit}`,
    [studentId, from ? from.toISOString() : null],
  );
}

export interface StudentView extends Student {
  balance: number;
  pkg_id: string | null; pkg_name: string | null; pkg_total: number | null; pkg_used: number | null;
}

export async function studentsWithMoney(q: Q, teacher: Teacher): Promise<StudentView[]> {
  const rows = await q<StudentView>(
    `select st.*, sp.id as pkg_id, sp.name as pkg_name, sp.sessions_total as pkg_total, sp.sessions_used as pkg_used
     from students st
     left join lateral (select * from student_packages x where x.student_id = st.id and x.status in ('active','completed') order by (x.status = 'active') desc, x.purchased_at desc limit 1) sp on true
     order by lower(st.name)`,
  );
  const balances = await loadBalances(q, teacher.id, teacher.charge_no_show);
  return rows.map((r) => ({ ...r, balance: balances.get(r.id)?.balance ?? 0 }));
}

export const owing = (students: StudentView[]) => students.filter((s) => s.balance > 0).sort((a, b) => b.balance - a.balance);
/** Students whose current package has one session left, or was just used up: time to offer a renewal. */
export const lowPackages = (students: StudentView[]) =>
  students.filter((s) => !s.archived_at && s.pkg_id && (s.pkg_total ?? 0) - (s.pkg_used ?? 0) <= 1);
