"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { saveProfileAction, type ProfileState } from "@/app/actions/profile";
import { AvailabilityFields, IdentityFields, PricingFields, type ProfileInitial } from "@/components/ProfileFields";

export function SettingsForm({ initial, autoAccept, chargeNoShow }: { initial: ProfileInitial; autoAccept: boolean; chargeNoShow: boolean }) {
  const t = useTranslations("settings");
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveProfileAction, {});
  const Toggle = ({ name, on, title, hint }: { name: string; on: boolean; title: string; hint: string }) => (
    <label className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-white p-3">
      <input type="checkbox" name={name} defaultChecked={on} className="size-5 shrink-0 accent-brand" />
      <span><span className="font-semibold">{title}</span><br /><span className="text-sm text-muted">{hint}</span></span>
    </label>
  );
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="mode" value="settings" />
      <section><h2 className="section-title mt-0">{t("profile")}</h2><IdentityFields v={initial} /></section>
      <section><h2 className="section-title">{t("pricing")}</h2><PricingFields v={initial} /></section>
      <section><h2 className="section-title">{t("availability")}</h2><AvailabilityFields v={initial} /></section>
      <section className="space-y-2">
        <h2 className="section-title">{t("rules")}</h2>
        <Toggle name="auto_accept" on={autoAccept} title={t("autoAccept")} hint={t("autoAcceptHint")} />
        <Toggle name="charge_no_show" on={chargeNoShow} title={t("chargeNoShow")} hint={t("chargeNoShowHint")} />
      </section>
      {state.error && <p className="text-sm text-clay" role="alert">{t(`errors.${state.error}`)}</p>}
      {state.saved && <p className="rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-brand-dark" role="status">✓ {t("saved")}</p>}
      <button className="btn-primary w-full" disabled={pending}>{t("save")}</button>
    </form>
  );
}
