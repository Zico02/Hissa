import crypto from "node:crypto";
import { asService } from "./db";
import { getMessaging } from "./messaging";

const secret = () => process.env.SESSION_SECRET ?? "dev-only-secret-change-me";
const hash = (phone: string, code: string) => crypto.createHmac("sha256", secret()).update(`${phone}:${code}`).digest("hex");

/** The code may be shown on screen only in local dev, or on a deployment explicitly flagged as a demo. */
export const otpShownOnScreen = () => process.env.NODE_ENV !== "production" || process.env.HISSA_DEMO_OTP === "true";

export async function requestOtp(phone: string): Promise<{ ok: true; devCode?: string } | { ok: false; error: "too_soon" | "send_failed" }> {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const fresh = await asService(async (q) => {
    const prev = await q<{ created_at: Date }>("select created_at from otp_codes where phone = $1", [phone]);
    if (prev[0] && Date.now() - new Date(prev[0].created_at).getTime() < 30_000) return false;
    await q(
      `insert into otp_codes (phone, code_hash, expires_at, attempts, created_at) values ($1, $2, now() + interval '10 minutes', 0, now())
       on conflict (phone) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_at = now()`,
      [phone, hash(phone, code)],
    );
    return true;
  });
  if (!fresh) return { ok: false, error: "too_soon" };
  const messaging = getMessaging();
  if (messaging.name === "console" && otpShownOnScreen()) {
    console.log(`[otp] ${phone}: ${code}`);
    return { ok: true, devCode: code };
  }
  try {
    await messaging.send({
      to: phone, body: `Hissa : votre code est ${code}`,
      template: { name: "hissa_otp", languageCode: "fr", params: [code] },
    });
    return { ok: true };
  } catch (e) {
    console.error("otp send failed", e);
    return { ok: false, error: "send_failed" };
  }
}

export async function verifyOtp(phone: string, code: string): Promise<boolean> {
  return asService(async (q) => {
    const row = (await q<{ code_hash: string; expires_at: Date; attempts: number }>("select * from otp_codes where phone = $1 for update", [phone]))[0];
    if (!row || row.attempts >= 5 || new Date(row.expires_at).getTime() < Date.now()) return false;
    const a = Buffer.from(row.code_hash), b = Buffer.from(hash(phone, code.trim()));
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      await q("delete from otp_codes where phone = $1", [phone]);
      return true;
    }
    await q("update otp_codes set attempts = attempts + 1 where phone = $1", [phone]);
    return false;
  });
}
