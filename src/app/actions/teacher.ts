"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTeacher } from "@/lib/auth";
import type { SessionStatus } from "@/lib/balance";
import { asService, asTeacher } from "@/lib/db";
import { limitsFor } from "@/lib/plans";
import { normalizeMoroccanPhone } from "@/lib/phone";
import { canAddStudent, changeSessionStatus, insertSession, materializeRecurring, sendConfirmation } from "@/lib/service";
import { isHm, isYmd, localYmd, weekdayOfYmd, zonedToUtc } from "@/lib/time";
import type { SessionRow, Student } from "@/lib/types";

const STATUSES: SessionStatus[] = ["scheduled", "done", "no_show", "cancelled_student", "cancelled_teacher"];
const LANGS = ["fr", "ar", "en", "ary"];
const METHODS = ["cash", "virement", "cmi", "other"];

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const int = (fd: FormData, k: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(fd.get(k))) || 0));
function backTo(fd: FormData, fallback: string) {
  const b = String(fd.get("back") ?? "");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}
const withErr = (path: string, e: string) => `${path.split("?e=")[0].split("&e=")[0]}${path.includes("?") ? "&" : "?"}e=${e}`;
const refresh = () => revalidatePath("/", "layout");

// ------------------------------------------------------------- sessions --
export async function setSessionStatusAction(fd: FormData) {
  const teacher = await requireTeacher();
  const id = str(fd, "id"), to = str(fd, "status") as SessionStatus;
  if (!STATUSES.includes(to)) return;
  let approved: SessionRow | null = null, conflict = false;
  try {
    await asTeacher(teacher.id, async (q) => {
      const before = (await q<{ status: string }>("select status from sessions where id = $1", [id]))[0];
      if (!before) return;
      const s = await changeSessionStatus(q, teacher, id, to);
      if (s && before.status === "pending" && to === "scheduled") approved = s;
    });
  } catch {
    conflict = true; // another live session already holds that start time
  }
  if (conflict) redirect(withErr(backTo(fd, "/today"), "slot"));
  if (approved) {
    const s: SessionRow = approved;
    await asService(async (q) => {
      const student = (await q<Student>("select * from students where id = $1 and teacher_id = $2", [s.student_id, teacher.id]))[0];
      if (student) await sendConfirmation(q, teacher, student, s);
    });
  }
  refresh();
}

export async function rescheduleAction(fd: FormData) {
  const teacher = await requireTeacher();
  const id = str(fd, "id"), date = str(fd, "date"), time = str(fd, "time");
  const back = backTo(fd, "/calendar");
  if (!isYmd(date) || !isHm(time)) redirect(withErr(back, "invalid"));
  const startsAt = zonedToUtc(date, time);
  let ok = false;
  try {
    ok = (await asTeacher(teacher.id, (q) =>
      q("update sessions set ends_at = $2::timestamptz + (ends_at - starts_at), starts_at = $2::timestamptz, confirmed_at = null where id = $1 returning id", [id, startsAt.toISOString()]),
    )).length > 0;
  } catch {
    redirect(withErr(back, "slot"));
  }
  if (ok) {
    // Detach reminders already sent for the old time so the new time gets its own.
    await asService((q) => q("update messages set session_id = null where session_id = $1 and teacher_id = $2 and type in ('reminder_24h','reminder_2h')", [id, teacher.id]));
  }
  refresh();
  redirect(back.startsWith("/calendar") ? `/calendar?d=${date}` : back);
}

export async function createSessionAction(fd: FormData) {
  const teacher = await requireTeacher();
  const date = str(fd, "date"), time = str(fd, "time");
  const here = `/calendar/new?d=${isYmd(date) ? date : ""}`;
  if (!isYmd(date) || !isHm(time)) redirect(withErr(here, "invalid"));
  const minutes = int(fd, "minutes", 15, 240), price = int(fd, "price", 0, 100000);
  const startsAt = zonedToUtc(date, time);
  const studentSel = str(fd, "student");
  const newName = str(fd, "new_name", 80);
  const newPhone = normalizeMoroccanPhone(str(fd, "new_phone"));
  if (studentSel === "new" && (!newName || !newPhone)) redirect(withErr(here, newName ? "invalidPhone" : "required"));

  let error = "";
  try {
    error = await asTeacher(teacher.id, async (q) => {
      let studentId = studentSel;
      if (studentSel === "new") {
        if (!(await canAddStudent(q, teacher))) return "limit";
        const existing = (await q<{ id: string }>("select id from students where whatsapp_phone = $1 and lower(name) = lower($2)", [newPhone, newName]))[0];
        studentId = existing?.id ?? (await q<{ id: string }>("insert into students (teacher_id, name, whatsapp_phone, language) values ($1,$2,$3,$4) returning id", [teacher.id, newName, newPhone, teacher.language]))[0].id;
      } else if (!(await q("select 1 from students where id = $1", [studentId])).length) return "required";

      if (fd.get("repeat")) {
        const rule = (await q<any>(
          "insert into recurring_rules (teacher_id, student_id, weekday, start_time, session_minutes, price_mad) values ($1,$2,$3,$4::time,$5,$6) returning *",
          [teacher.id, studentId, weekdayOfYmd(date), time, minutes, price],
        ))[0];
        const n = await materializeRecurring(q, rule, new Date(startsAt.getTime() - 60_000));
        if (n === 0) throw new Error("slot");
      } else {
        const s = await insertSession(q, { teacherId: teacher.id, studentId, startsAt, minutes, priceMad: price, via: "manual" });
        if (!s) throw new Error("slot");
      }
      return "";
    });
  } catch {
    error = "slot";
  }
  if (error) redirect(withErr(here, error));
  refresh();
  redirect(`/calendar?d=${date}`);
}

export async function stopRecurringAction(fd: FormData) {
  const teacher = await requireTeacher();
  const ruleId = str(fd, "rule");
  await asTeacher(teacher.id, async (q) => {
    await q("update recurring_rules set active = false where id = $1", [ruleId]);
    await q("update sessions set status = 'cancelled_teacher' where recurring_rule_id = $1 and status = 'scheduled' and starts_at > now()", [ruleId]);
  });
  refresh();
}

// ------------------------------------------------------------- students --
export async function saveStudentAction(fd: FormData) {
  const teacher = await requireTeacher();
  const id = str(fd, "id");
  const here = id ? `/students/${id}` : "/students";
  const name = str(fd, "name", 80).replace(/\s+/g, " ");
  const phone = normalizeMoroccanPhone(str(fd, "phone"));
  if (!name) redirect(withErr(here, "required"));
  if (!phone) redirect(withErr(here, "invalidPhone"));
  const lang = LANGS.includes(str(fd, "language")) ? str(fd, "language") : "fr";
  const vals = [name, phone, str(fd, "parent_name", 80) || null, lang, str(fd, "notes", 1000) || null];
  let result: string;
  try {
    result = await asTeacher(teacher.id, async (q) => {
      if (id) {
        await q("update students set name=$1, whatsapp_phone=$2, parent_name=$3, language=$4, notes=$5 where id=$6", [...vals, id]);
        return id;
      }
      if (!(await canAddStudent(q, teacher))) return "!limit";
      return (await q<{ id: string }>("insert into students (name, whatsapp_phone, parent_name, language, notes, teacher_id) values ($1,$2,$3,$4,$5,$6) returning id", [...vals, teacher.id]))[0].id;
    });
  } catch {
    result = "!duplicate";
  }
  if (result.startsWith("!")) redirect(withErr(here, result.slice(1)));
  refresh();
  redirect(`/students/${result}`);
}

export async function archiveStudentAction(fd: FormData) {
  const teacher = await requireTeacher();
  const id = str(fd, "id"), archive = fd.get("archive") === "1";
  const ok = await asTeacher(teacher.id, async (q) => {
    if (archive) {
      await q("update students set archived_at = now() where id = $1", [id]);
      await q("update recurring_rules set active = false where student_id = $1", [id]);
      await q("update sessions set status = 'cancelled_teacher' where student_id = $1 and status in ('pending','scheduled') and starts_at > now()", [id]);
      return true;
    }
    if (!(await canAddStudent(q, teacher))) return false;
    await q("update students set archived_at = null where id = $1", [id]);
    return true;
  });
  if (!ok) redirect(withErr(`/students/${id}`, "limit"));
  refresh();
  redirect(archive ? "/students" : `/students/${id}`);
}

// ------------------------------------------------------------- payments --
export async function logPaymentAction(fd: FormData) {
  const teacher = await requireTeacher();
  const studentId = str(fd, "student_id");
  const back = backTo(fd, `/students/${studentId}`);
  const amount = int(fd, "amount", 0, 1_000_000);
  if (amount <= 0) redirect(withErr(back, "amount"));
  const method = METHODS.includes(str(fd, "method")) ? str(fd, "method") : "cash";
  const date = isYmd(str(fd, "date")) ? str(fd, "date") : localYmd(new Date());
  const paidAt = date === localYmd(new Date()) ? new Date() : zonedToUtc(date, "12:00");
  await asTeacher(teacher.id, (q) =>
    q("insert into payments (teacher_id, student_id, amount_mad, method, paid_at, note) values ($1,$2,$3,$4,$5::timestamptz,$6)", [teacher.id, studentId, amount, method, paidAt.toISOString(), str(fd, "note", 300) || null]),
  );
  refresh();
  redirect(back);
}

export async function deletePaymentAction(fd: FormData) {
  const teacher = await requireTeacher();
  await asTeacher(teacher.id, (q) => q("delete from payments where id = $1", [str(fd, "id")]));
  refresh();
}

// ------------------------------------------------------------- packages --
export async function savePackageAction(fd: FormData) {
  const teacher = await requireTeacher();
  if (!limitsFor(teacher).packages) redirect("/upgrade?why=packages");
  const count = int(fd, "session_count", 1, 100), price = int(fd, "price", 0, 1_000_000);
  const name = str(fd, "name", 60) || `${count}`;
  await asTeacher(teacher.id, (q) => q("insert into packages (teacher_id, name, session_count, price_mad) values ($1,$2,$3,$4)", [teacher.id, name, count, price]));
  refresh();
}

export async function removePackageAction(fd: FormData) {
  const teacher = await requireTeacher();
  await asTeacher(teacher.id, (q) => q("update packages set active = false where id = $1", [str(fd, "id")]));
  refresh();
}

export async function sellPackageAction(fd: FormData) {
  const teacher = await requireTeacher();
  if (!limitsFor(teacher).packages) redirect("/upgrade?why=packages");
  const studentId = str(fd, "student_id");
  await asTeacher(teacher.id, async (q) => {
    const p = (await q<any>("select * from packages where id = $1 and active", [str(fd, "package_id")]))[0];
    if (!p) return;
    await q("insert into student_packages (teacher_id, student_id, package_id, name, sessions_total, price_mad) values ($1,$2,$3,$4,$5,$6)", [teacher.id, studentId, p.id, p.name, p.session_count, p.price_mad]);
    await q("update sessions set requested_package_id = null where student_id = $1", [studentId]);
  });
  refresh();
  redirect(`/students/${studentId}`);
}

/** Only an untouched package can be cancelled; once sessions were taken from it, it stays on the books. */
export async function cancelStudentPackageAction(fd: FormData) {
  const teacher = await requireTeacher();
  await asTeacher(teacher.id, (q) => q("update student_packages set status = 'cancelled' where id = $1 and sessions_used = 0", [str(fd, "id")]));
  refresh();
}

export async function markNotificationsReadAction() {
  const teacher = await requireTeacher();
  await asTeacher(teacher.id, (q) => q("update notifications set read_at = now() where read_at is null"));
  refresh();
}
