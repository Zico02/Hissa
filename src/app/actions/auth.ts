"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { clearSession, createSession, isAdminPhone } from "@/lib/auth";
import { asService } from "@/lib/db";
import { requestOtp, verifyOtp } from "@/lib/otp";
import { normalizeMoroccanPhone } from "@/lib/phone";
import { isLocale } from "@/i18n/request";

export type LoginState = { step: "phone" | "code"; phone?: string; devCode?: string; error?: string };

export async function requestOtpAction(_: LoginState, fd: FormData): Promise<LoginState> {
  const phone = normalizeMoroccanPhone(String(fd.get("phone") ?? ""));
  if (!phone) return { step: "phone", error: "invalidPhone" };
  const r = await requestOtp(phone);
  if (!r.ok && r.error === "send_failed") return { step: "phone", error: "sendFailed" };
  return { step: "code", phone, devCode: r.ok ? r.devCode : undefined, error: r.ok ? undefined : "tooSoon" };
}

export async function verifyOtpAction(prev: LoginState, fd: FormData): Promise<LoginState> {
  const phone = normalizeMoroccanPhone(String(fd.get("phone") ?? ""));
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  if (!phone) return { step: "phone", error: "invalidPhone" };
  if (!(await verifyOtp(phone, code))) return { ...prev, step: "code", phone, error: "badCode" };

  const locale = (await cookies()).get("locale")?.value;
  const teacher = await asService(async (q) => {
    const found = (await q<{ id: string; onboarded_at: Date | null }>("select id, onboarded_at from teachers where phone = $1", [phone]))[0];
    if (found) return found;
    if (isAdminPhone(phone)) return null; // admin-only account
    return (await q<{ id: string; onboarded_at: Date | null }>("insert into teachers (phone, language) values ($1, $2) returning id, onboarded_at", [phone, isLocale(locale) ? locale : "fr"]))[0];
  });
  await createSession({ phone, teacherId: teacher?.id ?? null });
  redirect(!teacher ? "/admin" : teacher.onboarded_at ? "/today" : "/onboarding");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

export async function setLocaleAction(fd: FormData) {
  const l = fd.get("locale");
  if (isLocale(l)) (await cookies()).set("locale", l, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  revalidatePath("/", "layout");
}
