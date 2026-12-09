/**
 * Demo data: Karim, a guitar teacher in Casablanca (Pro+), with 10 students, 2 packages
 * and a month of sessions and payments. Plus Salma, a maths tutor on the Free plan who
 * has hit the 5-student limit, so the upgrade prompts can be seen.
 *
 * Built with the same service functions as the app, so counters and balances are real.
 */
import type { Q } from "./db";
import { changeSessionStatus, insertSession, loadBalances } from "./service";
import { addDaysYmd, localYmd, weekdayOfYmd, zonedToUtc } from "./time";
import type { SessionStatus } from "./balance";

export const DEMO_TEACHER_PHONE = "+212600000001";
export const DEMO_FREE_TEACHER_PHONE = "+212600000002";

const STUDENTS: { name: string; phone: string; lang: string; parent?: string; notes?: string; wd: number; hm: string; since: number; pack?: 0 | 1 }[] = [
  { name: "Salma Berrada", phone: "+212661204518", lang: "ary", wd: 1, hm: "17:00", since: 30, pack: 1, notes: "Prépare l'audition du conservatoire en juin." },
  { name: "Youssef El Amrani", phone: "+212662317840", lang: "fr", wd: 1, hm: "18:00", since: 30, pack: 1 },
  { name: "Inès Tazi", phone: "+212663428951", lang: "fr", parent: "Mme Tazi", wd: 1, hm: "19:00", since: 30, pack: 1, notes: "11 ans. Guitare classique 3/4." },
  { name: "Mehdi Chraibi", phone: "+212664539062", lang: "ary", wd: 3, hm: "17:00", since: 30, pack: 1 },
  { name: "Rania Alaoui", phone: "+212665640173", lang: "ar", wd: 3, hm: "18:00", since: 21, pack: 0 },
  { name: "Adam Benjelloun", phone: "+212666751284", lang: "fr", parent: "M. Benjelloun", wd: 3, hm: "19:00", since: 30, pack: 0 },
  { name: "Hiba Lahlou", phone: "+212667862395", lang: "fr", wd: 5, hm: "17:00", since: 30 },
  { name: "Omar Kettani", phone: "+212668973406", lang: "ary", wd: 5, hm: "18:00", since: 30 },
  { name: "Lina Bennis", phone: "+212669084517", lang: "en", wd: 6, hm: "10:00", since: 30 },
  { name: "Anas Fassi Fihri", phone: "+212670195628", lang: "ar", wd: 6, hm: "11:00", since: 14 },
];

export async function seedDemo(q: Q, now = new Date()) {
  await q("delete from teachers where phone in ($1, $2)", [DEMO_TEACHER_PHONE, DEMO_FREE_TEACHER_PHONE]);
  const today = localYmd(now);
  const ago = (days: number, hm = "12:00") => zonedToUtc(addDaysYmd(today, -days), hm).toISOString();

  const teacher = (await q<any>(
    `insert into teachers (name, slug, phone, subject, bio, city, default_price_mad, session_minutes, language, plan, plan_expires_at, onboarded_at, created_at)
     values ('Karim Bennani', 'karim-guitare', $1, 'Guitare', $2, 'Casablanca', 200, 60, 'fr', 'pro_plus', now() + interval '1 year', $3::timestamptz, $3::timestamptz)
     returning *`,
    [DEMO_TEACHER_PHONE, "Guitariste et professeur depuis 12 ans. Cours de guitare classique, folk et électrique pour enfants et adultes, à Maârif ou à domicile. On avance à votre rythme, avec les morceaux que vous aimez.", ago(75)],
  ))[0];
  for (const [wd, a, b] of [[1, "17:00", "21:00"], [3, "17:00", "21:00"], [5, "17:00", "21:00"], [6, "10:00", "14:00"]] as const) {
    await q("insert into availability_rules (teacher_id, weekday, start_time, end_time) values ($1,$2,$3::time,$4::time)", [teacher.id, wd, a, b]);
  }
  const packages = [
    (await q<any>("insert into packages (teacher_id, name, session_count, price_mad) values ($1,'4 séances',4,750) returning *", [teacher.id]))[0],
    (await q<any>("insert into packages (teacher_id, name, session_count, price_mad) values ($1,'8 séances',8,1400) returning *", [teacher.id]))[0],
  ];

  const ids: string[] = [];
  for (const [i, s] of STUDENTS.entries()) {
    const id = (await q<{ id: string }>(
      "insert into students (teacher_id, name, whatsapp_phone, language, parent_name, notes, created_at) values ($1,$2,$3,$4,$5,$6,$7::timestamptz) returning id",
      [teacher.id, s.name, s.phone, s.lang, s.parent ?? null, s.notes ?? null, ago(s.since + 3)],
    ))[0].id;
    ids.push(id);
    if (s.pack !== undefined) {
      const p = packages[s.pack];
      await q("insert into student_packages (teacher_id, student_id, package_id, name, sessions_total, price_mad, purchased_at) values ($1,$2,$3,$4,$5,$6,$7::timestamptz)",
        [teacher.id, id, p.id, p.name, p.session_count, p.price_mad, ago(s.since + 1)]);
    }
    let ruleId: string | null = null;
    if (i === 0) {
      ruleId = (await q<{ id: string }>("insert into recurring_rules (teacher_id, student_id, weekday, start_time, session_minutes, price_mad) values ($1,$2,$3,$4::time,60,200) returning id", [teacher.id, id, s.wd, s.hm]))[0].id;
    }

    // One session a week on the student's usual slot: past month + next two weeks.
    let week = 0, doneCount = 0;
    for (let d = -s.since; d <= 13; d++) {
      const ymd = addDaysYmd(today, d);
      if (weekdayOfYmd(ymd) !== s.wd) continue;
      week++;
      const startsAt = zonedToUtc(ymd, s.hm);
      const past = startsAt.getTime() + 3600_000 < now.getTime();
      const row = await insertSession(q, { teacherId: teacher.id, studentId: id, startsAt, minutes: 60, priceMad: 200, via: ruleId ? "recurring" : week % 3 === 0 ? "public_page" : "manual", recurringRuleId: ruleId });
      if (!row) continue;
      await q("update sessions set created_at = $2::timestamptz where id = $1", [row.id, new Date(startsAt.getTime() - 6 * 86400_000).toISOString()]);
      if (past) {
        if (i === 4 && doneCount >= 3) continue; // Rania keeps exactly 1 session in her package: shows the renewal alert
        doneCount++;
        const status: SessionStatus = i === 4 ? "done" : (i + week) % 8 === 0 ? "no_show" : (i * 3 + week) % 9 === 4 ? "cancelled_student" : "done";
        await changeSessionStatus(q, teacher, row.id, status);
        if (status !== "cancelled_student") {
          if ((i + week) % 3 !== 0) await q("update sessions set confirmed_at = $2::timestamptz where id = $1", [row.id, new Date(startsAt.getTime() - 20 * 3600_000).toISOString()]);
          for (const [type, h] of [["reminder_24h", 24], ["reminder_2h", 2]] as const) {
            const at = new Date(startsAt.getTime() - h * 3600_000).toISOString();
            await q("insert into messages (teacher_id, student_id, session_id, type, status, provider, billable, sent_at, created_at) values ($1,$2,$3,$4,'sent','console',true,$5::timestamptz,$5::timestamptz)", [teacher.id, id, row.id, type, at]);
          }
        }
      } else if (d <= 2 && i % 2 === 0) {
        await q("update sessions set confirmed_at = now() where id = $1", [row.id]);
      }
    }
  }

  // Payments: some students are up to date, some owe, one has paid ahead.
  const pay = (i: number, amount: number, method: string, daysAgo: number, note: string | null = null) =>
    amount > 0 ? q("insert into payments (teacher_id, student_id, amount_mad, method, paid_at, note) values ($1,$2,$3,$4,$5::timestamptz,$6)", [teacher.id, ids[i], amount, method, ago(daysAgo, "19:30"), note]) : Promise.resolve([]);
  const owed = await loadBalances(q, teacher.id, true);
  const due = (i: number) => owed.get(ids[i])?.balance ?? 0;
  await pay(0, 1400, "virement", 29, "Forfait 8 séances");
  await pay(1, 700, "cash", 27, "Acompte forfait");
  await pay(2, 1400, "virement", 26);
  await pay(4, 750, "cash", 20);
  await pay(5, 750, "cmi", 28);
  await pay(6, due(6), "cash", 2);
  await pay(7, Math.max(0, due(7) - 400), "cash", 6);
  await pay(9, due(9) + 200, "virement", 1, "Avance pour la semaine prochaine");
  // 3 (Mehdi) has not paid his package, 8 (Lina) has paid nothing yet.

  // A booking request waiting for approval, and a couple of notifications for the Today screen.
  const sat = [...Array(14).keys()].map((d) => addDaysYmd(today, d + 1)).find((ymd) => weekdayOfYmd(ymd) === 6)!;
  await insertSession(q, { teacherId: teacher.id, studentId: ids[8], startsAt: zonedToUtc(sat, "12:00"), minutes: 60, priceMad: 200, status: "pending", via: "public_page", requestedPackageId: packages[0].id });
  await q("insert into notifications (teacher_id, kind, student_name, session_starts_at) values ($1,'booking_pending','Lina Bennis',$2::timestamptz)", [teacher.id, zonedToUtc(sat, "12:00").toISOString()]);

  // ------------------------------------------------- second teacher (Free plan, at the limit)
  const free = (await q<any>(
    `insert into teachers (name, slug, phone, subject, bio, city, default_price_mad, session_minutes, language, plan, onboarded_at, created_at)
     values ('Salma Idrissi', 'salma-maths', $1, 'Mathématiques', 'Soutien scolaire en maths, du collège au bac. Préparation aux examens.', 'Rabat', 150, 90, 'fr', 'free', $2::timestamptz, $2::timestamptz)
     returning *`, [DEMO_FREE_TEACHER_PHONE, ago(12)]))[0];
  await q("insert into availability_rules (teacher_id, weekday, start_time, end_time) values ($1,2,'16:00','20:30'), ($1,4,'16:00','20:30')", [free.id]);
  for (const [i, name] of ["Ziad Naciri", "Kenza Sqalli", "Ilyas Bouzidi", "Ghita Filali", "Reda Mansouri"].entries()) {
    const sid = (await q<{ id: string }>("insert into students (teacher_id, name, whatsapp_phone, language) values ($1,$2,$3,'fr') returning id", [free.id, name, `+21267120000${i}`]))[0].id;
    const ymd = [...Array(7).keys()].map((d) => addDaysYmd(today, d - 7)).find((x) => weekdayOfYmd(x) === (i % 2 ? 4 : 2))!;
    const s = await insertSession(q, { teacherId: free.id, studentId: sid, startsAt: zonedToUtc(ymd, i < 2 ? "16:00" : i < 4 ? "17:30" : "19:00"), minutes: 90, priceMad: 150 });
    if (s) await changeSessionStatus(q, free, s.id, "done");
    if (i < 2) await q("insert into payments (teacher_id, student_id, amount_mad, method, paid_at) values ($1,$2,150,'cash',$3::timestamptz)", [free.id, sid, ago(3)]);
  }
  return { teacherId: teacher.id as string, freeTeacherId: free.id as string };
}
