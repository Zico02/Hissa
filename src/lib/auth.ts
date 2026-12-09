import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { asTeacher } from "./db";
import type { Teacher } from "./types";

const COOKIE = "hissa_session";
function key() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is required in production");
  return new TextEncoder().encode(s ?? "dev-only-secret-change-me");
}

export interface Session { phone: string; teacherId: string | null }

export async function createSession(s: Session) {
  const token = await new SignJWT({ phone: s.phone, tid: s.teacherId }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("60d").sign(key());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 86400 });
}
export async function clearSession() {
  (await cookies()).delete(COOKIE);
}
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    return { phone: String(payload.phone), teacherId: (payload.tid as string) ?? null };
  } catch {
    return null;
  }
}

export function isAdminPhone(phone: string) {
  const list = process.env.ADMIN_PHONES ?? (process.env.NODE_ENV === "production" ? "" : "+212600000000");
  return list.split(",").map((s) => s.trim()).filter(Boolean).includes(phone);
}

export async function getTeacher(): Promise<Teacher | null> {
  const s = await getSession();
  if (!s?.teacherId) return null;
  // No WHERE clause on purpose: RLS returns exactly one row, the signed-in teacher.
  return (await asTeacher(s.teacherId, (q) => q<Teacher>("select * from teachers")))[0] ?? null;
}

export async function requireTeacher(opts: { allowNotOnboarded?: boolean } = {}): Promise<Teacher> {
  const t = await getTeacher();
  if (!t) redirect("/login");
  if (!t.onboarded_at && !opts.allowNotOnboarded) redirect("/onboarding");
  return t;
}

export async function requireAdmin(): Promise<Session> {
  const s = await getSession();
  if (!s || !isAdminPhone(s.phone)) redirect("/login");
  return s;
}
