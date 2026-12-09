"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { requestOtpAction, verifyOtpAction, type LoginState } from "@/app/actions/auth";

export function LoginForm() {
  const t = useTranslations("login");
  const [req, requestOtp, reqPending] = useActionState<LoginState, FormData>(requestOtpAction, { step: "phone" });
  const [ver, verify, verPending] = useActionState<LoginState, FormData>(verifyOtpAction, { step: "code" });

  if (req.step === "phone") {
    return (
      <form action={requestOtp} className="space-y-4">
        <div>
          <label className="label" htmlFor="phone">{t("phone")}</label>
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required dir="ltr" placeholder="06 12 34 56 78" className="input text-lg" />
        </div>
        {req.error && <p className="text-sm text-clay">{t(`errors.${req.error}`)}</p>}
        <button className="btn-primary w-full" disabled={reqPending}>{t("sendCode")}</button>
        <p className="text-sm text-muted">{t("codeByWhatsapp")}</p>
      </form>
    );
  }
  return (
    <form action={verify} className="space-y-4">
      <input type="hidden" name="phone" value={req.phone} />
      <p className="text-muted">{t("codeSentTo")} <span dir="ltr" className="font-semibold text-ink">{req.phone}</span></p>
      {req.devCode && (
        <p className="rounded-xl bg-gold-soft px-3 py-2 text-sm text-[#7a5a16]">
          {t("devCode")} <b dir="ltr" className="font-mono text-base">{req.devCode}</b>
        </p>
      )}
      <div>
        <label className="label" htmlFor="code">{t("code")}</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} required dir="ltr"
          defaultValue={req.devCode ?? ""} className="input text-center font-mono text-2xl tracking-[0.4em]" />
      </div>
      {(ver.error || req.error) && <p className="text-sm text-clay">{t(`errors.${ver.error ?? req.error}`)}</p>}
      <button className="btn-primary w-full" disabled={verPending}>{t("verify")}</button>
    </form>
  );
}
