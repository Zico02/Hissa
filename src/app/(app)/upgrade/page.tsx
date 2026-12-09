import { getLocale, getTranslations } from "next-intl/server";
import { requireTeacher } from "@/lib/auth";
import { formatMad } from "@/lib/money";
import { effectivePlan, PLANS, type PlanId } from "@/lib/plans";
import { PageHeader } from "@/components/Bits";
import { Notice } from "@/components/ui";

/**
 * MVP billing is manual: the teacher sends a bank transfer and an admin activates the plan.
 * When CMI or Stripe is added, replace the bank-details card with a checkout button
 * backed by a BillingProvider (see src/lib/plans.ts).
 */
export default async function Upgrade({ searchParams }: { searchParams: Promise<{ why?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("upgrade");
  const locale = await getLocale();
  const current = effectivePlan(teacher);
  const bank = { name: process.env.BANK_NAME, holder: process.env.BANK_ACCOUNT_HOLDER, rib: process.env.BANK_RIB };
  const why = ["packages", "paymentReminders", "dashboard", "students", "reminders"].includes(sp.why ?? "") ? sp.why : null;

  const features: Record<PlanId, string[]> = {
    free: [t("f.students", { n: 5 }), t("f.reminders", { n: 30 }), t("f.bookingPage")],
    pro: [t("f.unlimitedStudents"), t("f.reminders", { n: 300 }), t("f.bookingPage")],
    pro_plus: [t("f.everythingPro"), t("f.packages"), t("f.paymentReminders"), t("f.dashboard")],
  };

  return (
    <>
      <PageHeader title={t("title")} sub={t("sub")} />
      {why && <div className="mb-4"><Notice>{t(`prompt.${why}.text`)}</Notice></div>}
      <div className="space-y-3">
        {(Object.keys(PLANS) as PlanId[]).map((id) => (
          <section key={id} className={`card ${id === current ? "border-2 border-brand" : ""}`}>
            <div className="flex items-baseline justify-between">
              <h2 className="h2">{t(`plans.${id}`)}</h2>
              <p className="font-bold">{PLANS[id].priceMad === 0 ? t("free") : t("perMonth", { price: formatMad(PLANS[id].priceMad, locale) })}</p>
            </div>
            {id === current && <span className="chip mt-1 bg-brand-soft text-brand-dark">{t("current")}</span>}
            <ul className="mt-3 space-y-1.5 text-[15px]">
              {features[id].map((f) => <li key={f} className="flex gap-2"><span className="text-brand">✓</span>{f}</li>)}
            </ul>
          </section>
        ))}
      </div>

      <h2 className="section-title">{t("howToPay")}</h2>
      <section className="card space-y-3">
        <ol className="list-inside list-decimal space-y-1.5 text-[15px]">
          <li>{t("step1")}</li>
          <li>{t("step2")} <b dir="ltr">{teacher.phone}</b></li>
          <li>{t("step3")}</li>
        </ol>
        {bank.rib ? (
          <dl className="rounded-xl bg-cream p-3 text-sm">
            {bank.name && <div className="flex justify-between gap-3 py-1"><dt className="text-muted">{t("bank")}</dt><dd className="font-semibold">{bank.name}</dd></div>}
            {bank.holder && <div className="flex justify-between gap-3 py-1"><dt className="text-muted">{t("holder")}</dt><dd className="font-semibold">{bank.holder}</dd></div>}
            <div className="py-1"><dt className="text-muted">RIB</dt><dd dir="ltr" className="select-all break-all text-start font-mono text-base font-semibold">{bank.rib}</dd></div>
          </dl>
        ) : <Notice>{t("ribMissing")}</Notice>}
      </section>
    </>
  );
}
