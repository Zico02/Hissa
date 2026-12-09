"use server";
import { revalidatePath } from "next/cache";
import { asService } from "@/lib/db";
import { limitsFor } from "@/lib/plans";
import { normalizeMoroccanPhone } from "@/lib/phone";
import { canAddStudent, changeSessionStatus, insertSession, notify, sendConfirmation } from "@/lib/service";
import { generateSlots } from "@/lib/slots";
import type { Student, Teacher } from "@/lib/types";

export type BookState = { ok?: boolean; status?: "scheduled" | "pending"; startIso?: string; error?: string };
const LANGS = ["fr", "ar", "en", "ary"];

export async function bookAction(_: BookState, fd: FormData): Promise<BookState> {
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const phone = normalizeMoroccanPhone(String(fd.get("phone") ?? ""));
  const startIso = String(fd.get("start") ?? "");
  const lang = LANGS.includes(String(fd.get("language"))) ? String(fd.get("language")) : "fr";
  if (!startIso) return { error: "pickSlot" };
  if (!name) return { error: "nameRequired" };
  if (!phone) return { error: "invalidPhone" };
  const now = new Date();

  return asService(async (q): Promise<BookState> => {
    const teacher = (await q<Teacher>("select * from teachers where slug = $1 and onboarded_at is not null", [String(fd.get("slug"))]))[0];
    if (!teacher) return { error: "generic" };
    const rules = await q<any>("select weekday, start_time, end_time from availability_rules where teacher_id = $1", [teacher.id]);
    const busy = await q<any>("select starts_at, ends_at from sessions where teacher_id = $1 and status in ('pending','scheduled','done','no_show') and ends_at > $2::timestamptz", [teacher.id, now.toISOString()]);
    // Re-derive the open slots on the server: the browser's choice is never trusted.
    const slot = generateSlots({ rules, busy, sessionMinutes: teacher.session_minutes, now }).find((s) => s.start.toISOString() === startIso);
    if (!slot) return { error: "slotTaken" };

    let student = (await q<Student>("select * from students where teacher_id = $1 and whatsapp_phone = $2 and lower(name) = lower($3)", [teacher.id, phone, name]))[0];
    if (!student || student.archived_at) {
      if (!(await canAddStudent(q, teacher))) {
        await notify(q, teacher.id, "limit_reached", name, slot.start);
        return { error: "teacherFull" };
      }
      student = student
        ? (await q<Student>("update students set archived_at = null where id = $1 returning *", [student.id]))[0]
        : (await q<Student>("insert into students (teacher_id, name, whatsapp_phone, language) values ($1,$2,$3,$4) returning *", [teacher.id, name, phone, lang]))[0];
    }

    let requestedPackageId: string | null = null;
    const pkg = String(fd.get("package") ?? "");
    if (pkg && limitsFor(teacher).packages) {
      requestedPackageId = (await q<{ id: string }>("select id from packages where id = $1 and teacher_id = $2 and active", [pkg, teacher.id]))[0]?.id ?? null;
    }
    const status = teacher.auto_accept ? "scheduled" : "pending";
    const session = await insertSession(q, { teacherId: teacher.id, studentId: student.id, startsAt: slot.start, minutes: teacher.session_minutes, priceMad: teacher.default_price_mad, status, via: "public_page", requestedPackageId });
    if (!session) return { error: "slotTaken" };
    await notify(q, teacher.id, status === "scheduled" ? "booking_new" : "booking_pending", student.name, slot.start);
    if (status === "scheduled") await sendConfirmation(q, teacher, student, session, now);
    return { ok: true, status, startIso };
  });
}

async function byToken(token: string) {
  return asService(async (q) => (await q<any>(
    `select s.*, st.name as student_name, t.charge_no_show from sessions s
     join students st on st.id = s.student_id join teachers t on t.id = s.teacher_id where s.public_token = $1`, [token]))[0]);
}

export async function confirmSessionAction(fd: FormData) {
  const token = String(fd.get("token"));
  const s = await byToken(token);
  if (s && s.status === "scheduled" && !s.confirmed_at && new Date(s.starts_at) > new Date()) {
    await asService(async (q) => {
      await q("update sessions set confirmed_at = now() where id = $1", [s.id]);
      await notify(q, s.teacher_id, "student_confirmed", s.student_name, s.starts_at);
    });
  }
  revalidatePath(`/r/${token}`);
}

export async function cancelSessionAction(fd: FormData) {
  const token = String(fd.get("token"));
  const s = await byToken(token);
  if (s && (s.status === "scheduled" || s.status === "pending") && new Date(s.starts_at) > new Date()) {
    await asService(async (q) => {
      await changeSessionStatus(q, s, s.id, "cancelled_student"); // the slot is free again immediately
      await notify(q, s.teacher_id, "student_cancelled", s.student_name, s.starts_at);
    });
  }
  revalidatePath(`/r/${token}`);
}
