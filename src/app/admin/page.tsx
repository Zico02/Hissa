import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { saveTemplateAction, setPlanAction } from "@/app/actions/admin";
import { logoutAction } from "@/app/actions/auth";
import { requireAdmin } from "@/lib/auth";
import { asService } from "@/lib/db";
import { DEFAULT_TEMPLATES, MESSAGE_TYPES, MSG_LANGS, TEMPLATE_VARS } from "@/lib/messaging/templates";
import { effectivePlan } from "@/lib/plans";
import { displayPhone } from "@/lib/phone";
import { addDaysYmd, fmtDate, localYmd, monthRange } from "@/lib/time";

export const metadata = { title: "Hissa · Admin", robots: { index: false } };
const LANG_NAMES = { fr: "Français", ar: "العربية", en: "English", ary: "Darija" } as const;

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await requireAdmin();
  const tab = (await searchParams).tab === "templates" ? "templates" : "teachers";
  const t = await getTranslations("admin");
  const locale = await getLocale();
  const now = new Date();
  const monthStart = monthRange(now).from.toISOString();

  const d = await asService(async (q) => ({
    teachers: await q<any>(
      `select t.id, t.name, t.slug, t.phone, t.plan, t.plan_expires_at, t.created_at, t.onboarded_at,
              (select count(*)::int from students s where s.teacher_id = t.id and s.archived_at is null) as students,
              (select count(*)::int from messages m where m.teacher_id = t.id and m.billable and m.status = 'sent' and m.created_at >= $1::timestamptz) as messages
       from teachers t order by t.created_at desc`, [monthStart]),
    overrides: await q<{ type: string; language: string; body: string }>("select type, language, body from message_templates"),
  }));
  const tabCls = (on: boolean) => `rounded-lg px-4 py-2 text-sm font-semibold ${on ? "bg-brand text-white" : "bg-white text-muted border border-line"}`;

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 pb-16 pt-6">
      <header className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="h1">{t("title")}</h1>
          <p className="text-sm text-muted" dir="ltr">{session.phone}</p>
        </div>
        <div className="flex gap-2">
          {session.teacherId && <Link href="/today" className="btn-ghost btn-sm">{t("backToApp")}</Link>}
          <form action={logoutAction}><button className="btn-ghost btn-sm text-clay">{t("logout")}</button></form>
        </div>
      </header>
      <nav className="mb-5 flex gap-2">
        <Link href="/admin" className={tabCls(tab === "teachers")}>{t("teachers", { n: d.teachers.length })}</Link>
        <Link href="/admin?tab=templates" className={tabCls(tab === "templates")}>{t("templates")}</Link>
      </nav>

      {tab === "teachers" ? (
        <div className="space-y-3">
          {d.teachers.map((x: any) => {
            const eff = effectivePlan(x, now);
            return (
              <section key={x.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold">{x.name || t("notOnboarded")} {x.slug && <Link href={`/${x.slug}`} className="text-sm font-normal text-brand underline">/{x.slug}</Link>}</p>
                    <p className="text-sm text-muted"><span dir="ltr">{displayPhone(x.phone)}</span> · {t("signedUp", { date: fmtDate(x.created_at, locale, "full") })}</p>
                  </div>
                  <span className={`chip ${eff === "free" ? "bg-sand text-muted" : "bg-brand-soft text-brand-dark"}`}>
                    {t(`plans.${eff}`)}{x.plan !== "free" && eff === "free" ? ` (${t("expired")})` : ""}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-muted">{t("students")}</dt><dd className="text-lg font-bold">{x.students}</dd></div>
                  <div><dt className="text-muted">{t("messages")}</dt><dd className="text-lg font-bold">{x.messages}</dd></div>
                  <div><dt className="text-muted">{t("expires")}</dt><dd className="font-semibold">{x.plan_expires_at ? fmtDate(x.plan_expires_at, locale, "full") : "—"}</dd></div>
                </dl>
                <form action={setPlanAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                  <input type="hidden" name="id" value={x.id} />
                  <label className="min-w-28 flex-1"><span className="label">{t("plan")}</span>
                    <select name="plan" defaultValue={x.plan} className="input min-h-10">
                      {(["free", "pro", "pro_plus"] as const).map((p) => <option key={p} value={p}>{t(`plans.${p}`)}</option>)}
                    </select>
                  </label>
                  <label className="min-w-36 flex-1"><span className="label">{t("expires")}</span>
                    <input type="date" name="expires" defaultValue={x.plan_expires_at ? localYmd(x.plan_expires_at) : addDaysYmd(localYmd(now), 31)} className="input min-h-10" />
                  </label>
                  <button className="btn-primary btn-sm">{t("apply")}</button>
                </form>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-sm text-muted">{t("templatesHint")}</p>
          {MESSAGE_TYPES.map((type) => (
            <section key={type}>
              <h2 className="h2">{t(`types.${type}`)}</h2>
              <p className="mb-2 text-sm text-muted" dir="ltr">{TEMPLATE_VARS[type].map((v) => `{${v}}`).join("  ")}</p>
              <div className="space-y-2">
                {MSG_LANGS.map((lang) => {
                  const custom = d.overrides.find((o) => o.type === type && o.language === lang);
                  return (
                    <form key={lang} action={saveTemplateAction} className="card p-3">
                      <input type="hidden" name="type" value={type} />
                      <input type="hidden" name="language" value={lang} />
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-sm font-semibold">{LANG_NAMES[lang]}</span>
                        {custom && <span className="chip bg-gold-soft text-gold">{t("customised")}</span>}
                      </div>
                      <textarea name="body" rows={3} dir={lang === "ar" ? "rtl" : "ltr"} defaultValue={custom?.body ?? DEFAULT_TEMPLATES[type][lang]} className="input py-2 text-[15px]" />
                      <div className="mt-2 flex gap-2">
                        <button className="btn-soft btn-sm">{t("save")}</button>
                        {custom && <button name="reset" value="1" className="btn-ghost btn-sm">{t("reset")}</button>}
                      </div>
                    </form>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
