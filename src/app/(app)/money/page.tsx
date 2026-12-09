import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { owing, studentsWithMoney } from "@/lib/queries";
import { fmtDate, fmtMonth, monthRange } from "@/lib/time";
import { FormError, PageHeader, UpgradePrompt } from "@/components/Bits";
import { PaymentForm } from "@/components/PaymentForm";
import { Avatar, Empty, WaIcon } from "@/components/ui";

export default async function Money({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("money");
  const tp = await getTranslations("payments");
  const locale = await getLocale();
  const now = new Date();
  const { from, to } = monthRange(now);
  const limits = limitsFor(teacher, now);

  const d = await asTeacher(teacher.id, async (q) => ({
    students: await studentsWithMoney(q, teacher),
    received: (await q<{ n: number }>("select coalesce(sum(amount_mad),0)::int as n from payments where paid_at >= $1::timestamptz and paid_at < $2::timestamptz", [from.toISOString(), to.toISOString()]))[0].n,
    recent: await q<any>("select p.*, st.name as student_name from payments p join students st on st.id = p.student_id order by p.paid_at desc limit 10"),
  }));
  const debts = owing(d.students);
  const total = debts.reduce((a, s) => a + s.balance, 0);

  return (
    <>
      <PageHeader title={t("title")} sub={fmtMonth(now, locale)} />
      <FormError e={sp.e} />
      <div className="grid grid-cols-2 gap-3">
        <div className="card">
          <p className="text-sm text-muted">{t("received")}</p>
          <p className="mt-1 text-2xl font-bold text-brand">{formatMad(d.received, locale)}</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">{t("owed")}</p>
          <p className="mt-1 text-2xl font-bold text-clay">{formatMad(total, locale)}</p>
        </div>
      </div>
      <Link href="/dashboard" className="btn-soft mt-3 w-full">{t("dashboard")} <span className="rtl:rotate-180">→</span></Link>

      <h2 className="section-title">{t("whoOwes", { n: debts.length })}</h2>
      {debts.length === 0 ? <Empty>{t("nobody")}</Empty> : (
        <div className="space-y-2">
          {debts.map((s) => (
            <details key={s.id} className="card p-0">
              <summary className="flex min-h-16 items-center gap-3 p-3">
                <Avatar name={s.name} size={40} />
                <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
                <span className="text-lg font-bold text-clay">{formatMad(s.balance, locale)}</span>
              </summary>
              <div className="space-y-3 border-t border-line bg-cream/60 p-3">
                {limits.paymentReminders
                  ? <a href={`/wa?type=payment_reminder&student=${s.id}`} target="_blank" rel="noreferrer" className="btn-wa w-full"><WaIcon /> {t("remind")}</a>
                  : <UpgradePrompt feature="paymentReminders" />}
                <PaymentForm studentId={s.id} back="/money" suggested={s.balance} />
                <Link href={`/students/${s.id}`} className="block text-center text-sm font-semibold text-brand underline">{t("details")}</Link>
              </div>
            </details>
          ))}
        </div>
      )}

      <h2 className="section-title">{t("recent")}</h2>
      {d.recent.length === 0 ? <Empty>{tp("none")}</Empty> : (
        <div className="card p-0">
          {d.recent.map((p: any) => (
            <Link key={p.id} href={`/students/${p.student_id}`} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.student_name}</p>
                <p className="text-sm text-muted">{fmtDate(p.paid_at, locale, "short")} · {tp(`methods.${p.method}`)}</p>
              </div>
              <span className="font-semibold text-brand">+{formatMad(p.amount_mad, locale)}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
