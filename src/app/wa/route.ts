import { NextResponse } from "next/server";
import { getTeacher } from "@/lib/auth";
import { asService, asTeacher } from "@/lib/db";
import { loadTemplate } from "@/lib/messaging";
import { renderTemplate } from "@/lib/messaging/templates";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { waLink } from "@/lib/phone";
import { loadBalances, messageVars, recordMessage } from "@/lib/service";
import type { Student } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * One-tap renewal / payment reminder. Opens WhatsApp on the teacher's own phone with the
 * template already written; the teacher can edit it before pressing send. Sent from the
 * teacher's number, so it is free and does not use the WhatsApp API quota.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const teacher = await getTeacher();
  if (!teacher) return NextResponse.redirect(new URL("/login", url));
  const type = url.searchParams.get("type") === "renewal" ? "renewal" : "payment_reminder";
  const limits = limitsFor(teacher);
  if ((type === "payment_reminder" && !limits.paymentReminders) || (type === "renewal" && !limits.packages)) {
    return NextResponse.redirect(new URL(`/upgrade?why=${type === "renewal" ? "packages" : "paymentReminders"}`, url));
  }
  const studentId = url.searchParams.get("student") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(studentId)) return NextResponse.redirect(new URL("/students", url));

  const d = await asTeacher(teacher.id, async (q) => {
    const student = (await q<Student>("select * from students where id = $1", [studentId]))[0];
    if (!student) return null;
    const pack = (await q<{ left: number }>("select (sessions_total - sessions_used)::int as left from student_packages where student_id = $1 and status = 'active' order by purchased_at limit 1", [studentId]))[0];
    const balance = (await loadBalances(q, teacher.id, teacher.charge_no_show)).get(studentId)?.balance ?? 0;
    return { student, left: pack?.left ?? 0, balance };
  });
  if (!d) return NextResponse.redirect(new URL("/students", url));

  const body = await asService((q) => loadTemplate(q, type, d.student.language));
  const text = renderTemplate(body, { ...messageVars(teacher, d.student), remaining: d.left, amount: formatMad(d.balance, d.student.language === "ar" ? "ar" : "fr").replace(/ /g, " ") });
  await asTeacher(teacher.id, (q) => recordMessage(q, { teacherId: teacher.id, studentId, sessionId: null, type, status: "sent", body: text, billable: false, provider: "wa_link" }));
  return NextResponse.redirect(waLink(d.student.whatsapp_phone, text));
}
