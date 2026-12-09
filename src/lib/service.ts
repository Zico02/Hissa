/** Domain operations shared by server actions, the cron job, the seed script and the tests. */
import type { Q } from "./db";
import { computeBalance, planStatusChange, type SessionStatus } from "./balance";
import { buildMessage, countBillable, getMessaging, loadTemplate } from "./messaging";
import type { MessageType, MsgLang } from "./messaging/templates";
import { limitsFor } from "./plans";
import { addDaysYmd, fmtDate, fmtTime, localYmd, monthRange, weekdayOfYmd, zonedToUtc } from "./time";
import type { SessionRow, Student, Teacher } from "./types";

export const appUrl = () => (process.env.APP_URL || `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, "");
export const sessionLink = (token: string) => `${appUrl()}/r/${token}`;
const dateLocale = (l: MsgLang) => (l === "ary" ? "fr" : l);

// ------------------------------------------------------------- sessions --
export async function insertSession(q: Q, s: {
  teacherId: string; studentId: string; startsAt: Date; minutes: number; priceMad: number;
  status?: SessionStatus; via?: "public_page" | "manual" | "recurring"; recurringRuleId?: string | null; requestedPackageId?: string | null;
}): Promise<SessionRow | null> {
  const rows = await q<SessionRow>(
    `insert into sessions (teacher_id, student_id, starts_at, ends_at, status, price_mad, created_via, recurring_rule_id, requested_package_id)
     values ($1, $2, $3::timestamptz, $4::timestamptz, $5, $6, $7, $8, $9)
     on conflict (teacher_id, starts_at) where status in ('pending','scheduled') do nothing
     returning *`,
    [s.teacherId, s.studentId, s.startsAt.toISOString(), new Date(s.startsAt.getTime() + s.minutes * 60000).toISOString(),
     s.status ?? "scheduled", s.priceMad, s.via ?? "manual", s.recurringRuleId ?? null, s.requestedPackageId ?? null],
  );
  return rows[0] ?? null;
}

/** Change a session's status and keep the student's package counter in step. */
export async function changeSessionStatus(q: Q, teacher: { charge_no_show: boolean }, sessionId: string, to: SessionStatus): Promise<SessionRow | null> {
  const s = (await q<SessionRow>("select * from sessions where id = $1 for update", [sessionId]))[0];
  if (!s) return null;
  if (s.status === to) return s;
  const active = (await q<{ id: string; sessions_total: number; sessions_used: number }>(
    `select id, sessions_total, sessions_used from student_packages
     where student_id = $1 and status = 'active' and sessions_used < sessions_total order by purchased_at limit 1 for update`,
    [s.student_id],
  ))[0] ?? null;
  const plan = planStatusChange({ from: s.status, to, currentPackageId: s.student_package_id, activePackage: active, chargeNoShow: teacher.charge_no_show });
  if (plan.delta) {
    await q(
      `update student_packages set sessions_used = sessions_used + $2,
         status = case when status = 'cancelled' then 'cancelled'
                       when sessions_used + $2 >= sessions_total then 'completed' else 'active' end
       where id = $1`,
      [plan.delta.packageId, plan.delta.by],
    );
  }
  return (await q<SessionRow>("update sessions set status = $2, student_package_id = $3 where id = $1 returning *", [sessionId, to, plan.studentPackageId]))[0];
}

/** Create the next `weeks` occurrences of a weekly rule (idempotent: existing slots are skipped). */
export async function materializeRecurring(q: Q, rule: {
  id: string; teacher_id: string; student_id: string; weekday: number; start_time: string; session_minutes: number; price_mad: number;
}, now: Date, weeks = 8): Promise<number> {
  let ymd = localYmd(now);
  while (weekdayOfYmd(ymd) !== rule.weekday) ymd = addDaysYmd(ymd, 1);
  let created = 0;
  for (let i = 0; i < weeks; i++, ymd = addDaysYmd(ymd, 7)) {
    const startsAt = zonedToUtc(ymd, rule.start_time.slice(0, 5));
    if (startsAt <= now) continue;
    const exists = await q("select 1 from sessions where recurring_rule_id = $1 and starts_at = $2::timestamptz", [rule.id, startsAt.toISOString()]);
    if (exists.length) continue;
    const row = await insertSession(q, {
      teacherId: rule.teacher_id, studentId: rule.student_id, startsAt, minutes: rule.session_minutes,
      priceMad: rule.price_mad, via: "recurring", recurringRuleId: rule.id,
    });
    if (row) created++;
  }
  return created;
}

// ------------------------------------------------------------- students --
export async function countActiveStudents(q: Q, teacherId: string): Promise<number> {
  return (await q<{ n: number }>("select count(*)::int as n from students where teacher_id = $1 and archived_at is null", [teacherId]))[0].n;
}
export async function canAddStudent(q: Q, teacher: Pick<Teacher, "id" | "plan" | "plan_expires_at">): Promise<boolean> {
  return (await countActiveStudents(q, teacher.id)) < limitsFor(teacher).maxStudents;
}

// -------------------------------------------------------------- balances --
export interface StudentBalance { owed: number; paid: number; balance: number }

/** Balance of every student visible to `q` (under RLS: this teacher's students). */
export async function loadBalances(q: Q, teacherId: string, chargeNoShow: boolean): Promise<Map<string, StudentBalance>> {
  const sessions = await q<any>("select student_id, status, price_mad, student_package_id from sessions where teacher_id = $1 and status in ('done','no_show')", [teacherId]);
  const packs = await q<any>("select student_id, price_mad, status from student_packages where teacher_id = $1", [teacherId]);
  const pays = await q<any>("select student_id, amount_mad from payments where teacher_id = $1", [teacherId]);
  const ids = new Set<string>([...sessions, ...packs, ...pays].map((r) => r.student_id));
  const out = new Map<string, StudentBalance>();
  for (const id of ids) {
    const b = computeBalance({
      sessions: sessions.filter((r: any) => r.student_id === id),
      studentPackages: packs.filter((r: any) => r.student_id === id),
      payments: pays.filter((r: any) => r.student_id === id),
      chargeNoShow,
    });
    out.set(id, { owed: b.owed, paid: b.paid, balance: b.balance });
  }
  return out;
}

// -------------------------------------------------------------- messages --
export function messageVars(teacher: { name: string }, student: { name: string; language: MsgLang }, session?: { starts_at: Date; public_token: string }) {
  return {
    student: student.name.split(" ")[0],
    teacher: teacher.name,
    ...(session ? { date: fmtDate(session.starts_at, dateLocale(student.language)), time: fmtTime(session.starts_at), link: sessionLink(session.public_token) } : {}),
  };
}

/**
 * Send a WhatsApp booking confirmation, respecting the monthly quota.
 * Must run with service access (the provider result is written back to `messages`).
 */
export async function sendConfirmation(q: Q, teacher: Pick<Teacher, "id" | "name" | "plan" | "plan_expires_at">, student: Pick<Student, "id" | "name" | "language" | "whatsapp_phone">, session: SessionRow, now = new Date()) {
  const used = await countBillable(q, teacher.id, monthRange(now).from);
  const body = await loadTemplate(q, "confirmation", student.language);
  const msg = buildMessage("confirmation", student.language, body, student.whatsapp_phone, messageVars(teacher, student, session));
  if (used >= limitsFor(teacher, now).remindersPerMonth) {
    await recordMessage(q, { teacherId: teacher.id, studentId: student.id, sessionId: session.id, type: "confirmation", status: "skipped_quota", body: msg.body, billable: true });
    return "skipped_quota" as const;
  }
  const messaging = getMessaging();
  let status: "sent" | "failed" = "sent";
  let providerId: string | null = null;
  try {
    providerId = (await messaging.send(msg)).providerMessageId;
  } catch (e) {
    console.error("confirmation send failed", e);
    status = "failed";
  }
  await recordMessage(q, { teacherId: teacher.id, studentId: student.id, sessionId: session.id, type: "confirmation", status, body: msg.body, billable: true, provider: messaging.name, providerMessageId: providerId });
  return status;
}

export async function recordMessage(q: Q, m: {
  teacherId: string; studentId: string | null; sessionId: string | null; type: MessageType; status: string;
  body: string; billable: boolean; provider?: string; providerMessageId?: string | null;
}) {
  await q(
    `insert into messages (teacher_id, student_id, session_id, type, status, body, billable, provider, provider_message_id, sent_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9, case when $5 = 'sent' then now() else null end)`,
    [m.teacherId, m.studentId, m.sessionId, m.type, m.status, m.body, m.billable, m.provider ?? null, m.providerMessageId ?? null],
  );
}

export async function notify(q: Q, teacherId: string, kind: string, studentName: string | null, startsAt: Date | null) {
  await q("insert into notifications (teacher_id, kind, student_name, session_starts_at) values ($1,$2,$3,$4::timestamptz)", [teacherId, kind, studentName, startsAt ? startsAt.toISOString() : null]);
}
