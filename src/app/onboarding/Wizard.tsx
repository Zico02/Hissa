"use client";
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { saveProfileAction, type ProfileState } from "@/app/actions/profile";
import { AvailabilityFields, IdentityFields, PricingFields, type ProfileInitial } from "@/components/ProfileFields";

const DEFAULT_RULES = [1, 3].map((weekday) => ({ weekday, start_time: "17:00", end_time: "21:00" }));

export function Wizard({ initial }: { initial: ProfileInitial }) {
  const t = useTranslations("onboarding");
  const [step, setStep] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfileAction, {});
  const next = () => {
    if (form.current?.reportValidity()) setStep((s) => s + 1);
  };
  return (
    <form ref={form} action={action} className="mt-6">
      <input type="hidden" name="mode" value="onboarding" />
      <div className="mb-6 flex gap-2" aria-hidden>
        {[0, 1, 2].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-line"}`} />)}
      </div>
      <p className="text-sm font-semibold text-brand">{t("step", { n: step + 1, total: 3 })}</p>
      <h1 className="h1 mt-1">{t(`title${step}`)}</h1>
      <p className="mb-6 mt-1 text-muted">{t(`hint${step}`)}</p>

      {/* All fields stay mounted so one submit sends everything. */}
      <div hidden={step !== 0}><IdentityFields v={initial} /></div>
      <div hidden={step !== 1}><PricingFields v={initial} /></div>
      <div hidden={step !== 2}><AvailabilityFields v={{ ...initial, rules: DEFAULT_RULES }} /></div>

      {state.error && <p className="mt-4 text-sm text-clay">{t(`errors.${state.error}`)}</p>}
      <div className="mt-8 flex gap-3">
        {step > 0 && <button type="button" className="btn-ghost" onClick={() => setStep((s) => s - 1)}>{t("back")}</button>}
        {step < 2
          ? <button key="next" type="button" className="btn-primary flex-1" onClick={next}>{t("next")}</button>
          : <button key="finish" type="submit" className="btn-primary flex-1" disabled={pending}>{t("finish")}</button>}
      </div>
    </form>
  );
}
