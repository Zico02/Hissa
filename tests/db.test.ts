/** Integration tests against a real (embedded, in-memory) Postgres running the production schema. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asService, asTeacher, closeDb } from "@/lib/db";
import { setMessagingForTests, type OutboundMessage } from "@/lib/messaging";
import { runReminderJob } from "@/lib/reminder-job";
import { canAddStudent, changeSessionStatus, insertSession, loadBalances } from "@/lib/service";
import { zonedToUtc } from "@/lib/time";

const sent: OutboundMessage[] = [];
let A = "", B = "", studentA = "", studentB = "", sessionB = "";

async function mkTeacher(name: string, phone: string, plan = "free") {
  return (await asService((q) => q<{ id: string }>("insert into teachers (name, phone, slug, plan, onboarded_at) values ($1,$2,$3,$4, now()) returning id", [name, phone, name.toLowerCase(), plan])))[0].id;
}
async function mkStudent(teacherId: string, name: string, phone: string, lang = "fr") {
  return (await asService((q) => q<{ id: string }>("insert into students (teacher_id, name, whatsapp_phone, language) values ($1,$2,$3,$4) returning id", [teacherId, name, phone, lang])))[0].id;
}

beforeAll(async () => {
  setMessagingForTests({ name: "fake", send: async (m) => (sent.push(m), { providerMessageId: "x" + sent.length }) });
  A = await mkTeacher("Amine", "+212600000001", "pro_plus");
  B = await mkTeacher("Btissam", "+212600000002");
  studentA = await mkStudent(A, "Salma", "+212611111111", "ary");
  studentB = await mkStudent(B, "Yassine", "+212622222222");
  await asService(async (q) => {
    sessionB = (await insertSession(q, { teacherId: B, studentId: studentB, startsAt: new Date("2030-01-01T10:00:00Z"), minutes: 60, priceMad: 100 }))!.id;
    await q("insert into payments (teacher_id, student_id, amount_mad, method) values ($1,$2,100,'cash')", [B, studentB]);
    await q("insert into packages (teacher_id, name, session_count, price_mad) values ($1,'4',4,700)", [B]);
    await q("insert into availability_rules (teacher_id, weekday, start_time, end_time) values ($1,1,'17:00','21:00')", [B]);
    await q("insert into notifications (teacher_id, kind) values ($1,'booking_new')", [B]);
    await q("insert into messages (teacher_id, type, status) values ($1,'confirmation','sent')", [B]);
    await q("insert into student_packages (teacher_id, student_id, name, sessions_total, price_mad) values ($1,$2,'4',4,700)", [B, studentB]);
    await q("insert into recurring_rules (teacher_id, student_id, weekday, start_time, session_minutes, price_mad) values ($1,$2,2,'18:00',60,100)", [B, studentB]);
  });
});
afterAll(async () => {
  setMessagingForTests(null);
  await closeDb();
});

describe("Row Level Security: a teacher never sees another teacher's data", () => {
  const tables = ["availability_rules", "students", "packages", "student_packages", "recurring_rules", "sessions", "payments", "messages", "notifications"];
  it("teacher A sees none of teacher B's rows, in any table", async () => {
    for (const t of tables) {
      const rows = await asTeacher(A, (q) => q<{ teacher_id: string }>(`select teacher_id from ${t}`));
      expect(rows.every((r) => r.teacher_id === A), t).toBe(true);
      const rowsB = await asTeacher(B, (q) => q(`select 1 from ${t}`));
      expect(rowsB.length, `${t} should have rows for B`).toBeGreaterThan(0);
    }
  });
  it("teacher A sees only their own teacher row", async () => {
    const rows = await asTeacher(A, (q) => q<{ id: string }>("select id from teachers"));
    expect(rows.map((r) => r.id)).toEqual([A]);
  });
  it("cannot read B's rows even by id", async () => {
    expect(await asTeacher(A, (q) => q("select * from sessions where id = $1", [sessionB]))).toEqual([]);
    expect(await asTeacher(A, (q) => q("select * from students where id = $1", [studentB]))).toEqual([]);
  });
  it("cannot update or delete B's rows", async () => {
    expect(await asTeacher(A, (q) => q("update students set name = 'hacked' where id = $1 returning id", [studentB]))).toEqual([]);
    expect(await asTeacher(A, (q) => q("delete from sessions where id = $1 returning id", [sessionB]))).toEqual([]);
    expect(await asTeacher(A, (q) => q("update teachers set name = 'hacked' where id = $1 returning id", [B]))).toEqual([]);
    const still = await asService((q) => q<{ name: string }>("select name from students where id = $1", [studentB]));
    expect(still[0].name).toBe("Yassine");
  });
  it("cannot insert rows for B", async () => {
    await expect(asTeacher(A, (q) => q("insert into students (teacher_id, name, whatsapp_phone) values ($1,'x','+212633333333')", [B]))).rejects.toThrow(/row-level security/);
    await expect(asTeacher(A, (q) => q("insert into payments (teacher_id, student_id, amount_mad, method) values ($1,$2,5,'cash')", [B, studentB]))).rejects.toThrow(/row-level security/);
  });
  it("cannot attach its own session or payment to B's student", async () => {
    await expect(asTeacher(A, (q) => q("insert into payments (teacher_id, student_id, amount_mad, method) values ($1,$2,5,'cash')", [A, studentB]))).rejects.toThrow(/foreign key/);
    await expect(asTeacher(A, (q) => insertSession(q, { teacherId: A, studentId: studentB, startsAt: new Date("2030-02-01T10:00:00Z"), minutes: 60, priceMad: 1 }))).rejects.toThrow(/foreign key/);
  });
  it("cannot move its own rows to B", async () => {
    await expect(asTeacher(A, (q) => q("update students set teacher_id = $1 where id = $2", [B, studentA]))).rejects.toThrow(/row-level security/);
  });
  it("cannot upgrade its own plan", async () => {
    await expect(asTeacher(B, (q) => q("update teachers set plan = 'pro_plus'"))).rejects.toThrow(/permission denied/);
    await expect(asTeacher(B, (q) => q("update teachers set plan_expires_at = now() + interval '10 years'"))).rejects.toThrow(/permission denied/);
  });
  it("cannot touch service tables or rewrite the message log", async () => {
    await expect(asTeacher(A, (q) => q("select * from otp_codes"))).rejects.toThrow(/permission denied/);
    await expect(asTeacher(A, (q) => q("update message_templates set body = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(asTeacher(A, (q) => q("delete from messages"))).rejects.toThrow(/permission denied/);
  });
  it("sees nothing at all without a teacher id", async () => {
    const d = await asService(async (q) => {
      await q("set local role app_teacher");
      return q("select 1 from students");
    });
    expect(d).toEqual([]);
  });
});

describe("packages and balances in the database", () => {
  it("done deducts from the package, the balance follows, and undo restores it", async () => {
    const teacher = { charge_no_show: true };
    const ids: string[] = [];
    const pkgId = await asTeacher(A, async (q) => {
      const p = (await q<{ id: string }>("insert into student_packages (teacher_id, student_id, name, sessions_total, price_mad) values ($1,$2,'2 séances',2,350) returning id", [A, studentA]))[0].id;
      for (let i = 1; i <= 4; i++) ids.push((await insertSession(q, { teacherId: A, studentId: studentA, startsAt: new Date(`2026-11-0${i}T10:00:00Z`), minutes: 60, priceMad: 200 }))!.id);
      return p;
    });
    const pkg = () => asTeacher(A, async (q) => (await q<any>("select sessions_used, status from student_packages where id = $1", [pkgId]))[0]);
    const bal = () => asTeacher(A, async (q) => (await loadBalances(q, A, true)).get(studentA)!.balance);

    expect(await bal()).toBe(350); // the package itself is owed
    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[0], "done"));
    expect(await pkg()).toMatchObject({ sessions_used: 1, status: "active" });
    expect(await bal()).toBe(350);

    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[1], "no_show"));
    expect(await pkg()).toMatchObject({ sessions_used: 2, status: "completed" });

    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[2], "done")); // package is full: charged alone
    expect(await pkg()).toMatchObject({ sessions_used: 2 });
    expect(await bal()).toBe(550);

    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[2], "done")); // tapping twice changes nothing
    expect(await bal()).toBe(550);

    await asTeacher(A, (q) => q("insert into payments (teacher_id, student_id, amount_mad, method) values ($1,$2,400,'virement')", [A, studentA]));
    expect(await bal()).toBe(150);

    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[1], "cancelled_student")); // fix a mistake
    expect(await pkg()).toMatchObject({ sessions_used: 1, status: "active" });
    await asTeacher(A, (q) => changeSessionStatus(q, teacher, ids[3], "cancelled_teacher"));
    expect(await bal()).toBe(150);
  });
  it("refuses two live sessions at the same time for one teacher", async () => {
    const at = new Date("2030-03-01T10:00:00Z");
    const first = await asTeacher(A, (q) => insertSession(q, { teacherId: A, studentId: studentA, startsAt: at, minutes: 60, priceMad: 1 }));
    const second = await asTeacher(A, (q) => insertSession(q, { teacherId: A, studentId: studentA, startsAt: at, minutes: 60, priceMad: 1 }));
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });
  it("free plan stops at 5 active students", async () => {
    const t = (await asService((q) => q<any>("select * from teachers where id = $1", [B])))[0];
    for (let i = 0; i < 4; i++) await mkStudent(B, "S" + i, "+21264444444" + i);
    expect(await asTeacher(B, (q) => canAddStudent(q, t))).toBe(false);
    const a = (await asService((q) => q<any>("select * from teachers where id = $1", [A])))[0];
    expect(await asTeacher(A, (q) => canAddStudent(q, a))).toBe(true);
  });
});

describe("reminder job", () => {
  it("sends each reminder exactly once, in the student's language, with Casablanca time", async () => {
    // 18:00 on the wall clock during Ramadan 2027 (UTC+0), booked a week before.
    const startsAt = zonedToUtc("2027-02-10", "18:00");
    const id = await asService(async (q) => {
      const s = (await insertSession(q, { teacherId: A, studentId: studentA, startsAt, minutes: 60, priceMad: 200 }))!;
      await q("update sessions set created_at = $2::timestamptz where id = $1", [s.id, "2027-02-01T10:00:00Z"]);
      return s.id;
    });
    sent.length = 0;
    const t = (h: number, m = 0) => new Date(startsAt.getTime() - h * 3600_000 - m * 60_000);

    expect((await runReminderJob(t(24, 3))).sent).toBe(0); // too early
    expect((await runReminderJob(t(23, 58))).sent).toBe(1);
    expect((await runReminderJob(t(23, 53))).sent).toBe(0); // next ticks: nothing
    const both = await Promise.all([runReminderJob(t(23, 48)), runReminderJob(t(23, 48))]); // overlapping runs
    expect(both[0].sent + both[1].sent).toBe(0);
    expect((await runReminderJob(t(5))).sent).toBe(0);
    expect((await runReminderJob(t(1, 58))).sent).toBe(1);
    expect((await runReminderJob(t(1, 53))).sent).toBe(0);

    expect(sent.length).toBe(2);
    expect(sent[0].to).toBe("+212611111111");
    expect(sent[0].body).toContain("Salam Salma");
    expect(sent[0].body).toContain("18:00");
    expect(sent[0].body).toMatch(/\/r\/[0-9a-f]{64}/);
    const log = await asService((q) => q<any>("select type, status from messages where session_id = $1 order by created_at", [id]));
    expect(log).toEqual([{ type: "reminder_24h", status: "sent" }, { type: "reminder_2h", status: "sent" }]);
  });
  it("a cancelled session gets no reminder", async () => {
    const startsAt = zonedToUtc("2027-04-10", "18:00");
    await asService(async (q) => {
      const s = (await insertSession(q, { teacherId: A, studentId: studentA, startsAt, minutes: 60, priceMad: 200 }))!;
      await q("update sessions set created_at = '2027-04-01T10:00:00Z', status = 'cancelled_student' where id = $1", [s.id]);
    });
    sent.length = 0;
    await runReminderJob(new Date(startsAt.getTime() - 23 * 3600_000));
    expect(sent.length).toBe(0);
  });
  it("stops at the plan's monthly quota and never retries the skipped reminder", async () => {
    const startsAt = zonedToUtc("2027-05-20", "18:00");
    const now = new Date(startsAt.getTime() - 23 * 3600_000);
    await asService(async (q) => {
      const s = (await insertSession(q, { teacherId: B, studentId: studentB, startsAt, minutes: 60, priceMad: 100 }))!;
      await q("update sessions set created_at = '2027-05-01T10:00:00Z' where id = $1", [s.id]);
      for (let i = 0; i < 30; i++) await q("insert into messages (teacher_id, type, status, created_at) values ($1,'confirmation','sent',$2::timestamptz)", [B, "2027-05-10T10:00:00Z"]);
    });
    sent.length = 0;
    expect(await runReminderJob(now)).toMatchObject({ sent: 0, skippedQuota: 1 });
    expect(await runReminderJob(now)).toMatchObject({ sent: 0, skippedQuota: 0 });
    expect(sent.length).toBe(0);
  });
});
