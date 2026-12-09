import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { logoutAction } from "@/app/actions/auth";
import { removePackageAction, savePackageAction } from "@/app/actions/teacher";
import { isAdminPhone, requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { effectivePlan, limitsFor } from "@/lib/plans";
import { appUrl } from "@/lib/service";
import { fmtDate } from "@/lib/time";
import type { PackageRow } from "@/lib/types";
import { PageHeader, UpgradePrompt } from "@/components/Bits";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { ShareLink } from "@/components/ShareLink";
import { SettingsForm } from "./SettingsForm";

export default async function Settings() {
  const teacher = await requireTeacher();
  const t = await getTranslations("settings");
  const tt = await getTranslations("today");
  const locale = await getLocale();
  const plan = effectivePlan(teacher);
  const d = await asTeacher(teacher.id, async (q) => ({
    rules: await q<any>("select weekday, start_time, end_time from availability_rules order by weekday"),
    packages: await q<PackageRow>("select * from packages where active order by session_count"),
  }));

  return (
    <>
      <PageHeader title={t("title")} />

      <section className="card mb-6 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{t("plan")}</p>
          <p className="text-lg font-bold">{t(`plans.${plan}`)}</p>
          {plan !== "free" && teacher.plan_expires_at && <p className="text-xs text-muted">{t("until", { date: fmtDate(teacher.plan_expires_at, locale, "full") })}</p>}
        </div>
        <Link href="/upgrade" className="btn-soft btn-sm">{plan === "pro_plus" ? t("seePlans") : t("upgrade")}</Link>
      </section>

      <h2 className="section-title mt-0">{t("bookingLink")}</h2>
      <div className="card mb-6"><ShareLink url={`${appUrl()}/${teacher.slug}`} shareText={tt("shareText")} labels={{ copy: tt("copy"), copied: tt("copied"), share: tt("share") }} /></div>

      <h2 className="section-title mt-0">{t("language")}</h2>
      <div className="mb-6"><LocaleSwitcher /></div>

      <SettingsForm
        initial={{ name: teacher.name, subject: teacher.subject, city: teacher.city, bio: teacher.bio, photo_url: teacher.photo_url, default_price_mad: teacher.default_price_mad, session_minutes: teacher.session_minutes, rules: d.rules }}
        autoAccept={teacher.auto_accept} chargeNoShow={teacher.charge_no_show}
      />

      <h2 id="packages" className="section-title scroll-mt-4">{t("packages")}</h2>
      {!limitsFor(teacher).packages ? <UpgradePrompt feature="packages" /> : (
        <div className="card p-0">
          {d.packages.map((p) => (
            <div key={p.id} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.name}</p>
                <p className="text-sm text-muted">{t("pkgLine", { n: p.session_count, price: formatMad(p.price_mad, locale) })}</p>
              </div>
              <form action={removePackageAction}>
                <input type="hidden" name="id" value={p.id} />
                <button className="min-h-10 px-2 text-sm text-muted underline">{t("remove")}</button>
              </form>
            </div>
          ))}
          <form action={savePackageAction} className="grid grid-cols-2 gap-3 p-4">
            <div className="col-span-2">
              <label className="label">{t("pkgName")}</label>
              <input name="name" maxLength={60} required placeholder={t("pkgNamePh")} className="input" />
            </div>
            <div>
              <label className="label">{t("pkgCount")}</label>
              <input name="session_count" type="number" inputMode="numeric" min={1} max={100} required defaultValue={8} dir="ltr" className="input" />
            </div>
            <div>
              <label className="label">{t("pkgPrice")}</label>
              <input name="price" type="number" inputMode="numeric" min={0} required defaultValue={teacher.default_price_mad * 7} dir="ltr" className="input" />
            </div>
            <button className="btn-soft col-span-2">+ {t("addPackage")}</button>
          </form>
        </div>
      )}

      <div className="mt-8 space-y-3">
        {isAdminPhone(teacher.phone) && <Link href="/admin" className="btn-ghost w-full">{t("admin")}</Link>}
        <form action={logoutAction}><button className="btn-ghost w-full text-clay">{t("logout")}</button></form>
        <p className="text-center text-xs text-muted" dir="ltr">{teacher.phone}</p>
      </div>
    </>
  );
}
