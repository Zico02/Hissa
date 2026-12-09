import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireTeacher } from "@/lib/auth";
import { isChargeable } from "@/lib/balance";
import { asTeacher } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { owing, studentsWithMoney } from "@/lib/queries";
import { fmtMonth, localYmd, monthRange, startOfLocalDay } from "@/lib/time";
import { PageHeader, UpgradePrompt } from "@/components/Bits";
import { Empty } from "@/components/ui";

const shiftMonth = (ym: string, by: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("dashboard");
  const locale = await getLocale();
  const thisMonth = localYmd(new Date()).slice(0, 7);
  const ym = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : thisMonth;
  const { from, to } = monthRange(new Date(startOfLocalDay(`${ym}-15`).getTime()));

  if (!limitsFor(teacher).dashboard) {
    return (
      <>
        <PageHeader title={t("title")} />
        <UpgradePrompt feature="dashboard" />
      </>
    );
  }

  const range = [from.toISOString(), to.toISOString()];
  const d = await asTeacher(teacher.id, async (q) => ({
    sessions: await q<any>(
      `select s.status, s.price_mad, s.student_package_id, s.confirmed_at, s.student_id, st.name,
              extract(epoch from (s.ends_at - s.starts_at))::int as seconds
       from sessions s join students st on st.id = s.student_id
       where s.starts_at >= $1::timestamptz and s.starts_at < $2::timestamptz`, range),
    received: (await q<{ n: number }>("select coalesce(sum(amount_mad),0)::int as n from payments where paid_at >= $1::timestamptz and paid_at < $2::timestamptz", range))[0].n,
    packagesSold: (await q<{ n: number }>("select coalesce(sum(price_mad),0)::int as n from student_packages where status <> 'cancelled' and purchased_at >= $1::timestamptz and purchased_at < $2::timestamptz", range))[0].n,
    outstanding: owing(await studentsWithMoney(q, teacher)).reduce((a, s) => a + s.balance, 0),
  }));

  const done = d.sessions.filter((s: any) => s.status === "done");
  const noShows = d.sessions.filter((s: any) => s.status === "no_show").length;
  const held = done.length + noShows;
  const billed = d.packagesSold + d.sessions.filter((s: any) => isChargeable(s.status, teacher.charge_no_show) && !s.student_package_id).reduce((a: number, s: any) => a + s.price_mad, 0);
  const hours = done.reduce((a: number, s: any) => a + s.seconds, 0) / 3600;
  // "Prevented": the student confirmed through the reminder link and did show up.
  const prevented = done.filter((s: any) => s.confirmed_at).length;
  const counts = new Map<string, { name: string; n: number }>();
  for (const s of done) counts.set(s.student_id, { name: s.name, n: (counts.get(s.student_id)?.n ?? 0) + 1 });
  const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  const pct = billed > 0 ? Math.min(100, Math.round((d.received / billed) * 100)) : 0;

  const Stat = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
    <div className="card">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="mb-4 flex items-center gap-2">
        <Link href={`/dashboard?m=${shiftMonth(ym, -1)}`} className="btn-ghost btn-sm" aria-label={t("prev")}><span className="rtl:rotate-180">‹</span></Link>
        <p className="flex-1 text-center font-semibold capitalize">{fmtMonth(new Date(from.getTime() + 15 * 86400_000), locale)}</p>
        {ym < thisMonth ? <Link href={`/dashboard?m=${shiftMonth(ym, 1)}`} className="btn-ghost btn-sm" aria-label={t("next")}><span className="rtl:rotate-180">›</span></Link> : <span className="w-10" />}
      </div>

      <section className="card">
        <p className="text-sm text-muted">{t("income")}</p>
        <p className="mt-1 text-3xl font-bold text-brand">{formatMad(d.received, locale)}</p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-sand"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
        <div className="mt-2 flex justify-between text-sm">
          <span className="text-muted">{t("billed")}: <b className="text-ink">{formatMad(billed, locale)}</b></span>
          <span className="text-muted">{t("outstanding")}: <b className="text-clay">{formatMad(d.outstanding, locale)}</b></span>
        </div>
      </section>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label={t("hours")} value={t("hoursValue", { h: Math.round(hours * 10) / 10 })} hint={t("sessionsDone", { n: done.length })} />
        <Stat label={t("noShowRate")} value={held ? `${Math.round((noShows / held) * 100)} %` : "—"} hint={t("noShows", { n: noShows })} />
        <div className="col-span-2"><Stat label={t("prevented")} value={String(prevented)} hint={t("preventedHint")} /></div>
      </div>

      <h2 className="section-title">{t("top")}</h2>
      {top.length === 0 ? <Empty>{t("noData")}</Empty> : (
        <ol className="card space-y-3">
          {top.map((s, i) => (
            <li key={i}>
              <div className="flex justify-between text-sm"><span className="font-medium">{i + 1}. {s.name}</span><span className="text-muted">{t("nSessions", { n: s.n })}</span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-sand"><div className="h-full rounded-full bg-gold" style={{ width: `${(s.n / top[0].n) * 100}%` }} /></div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
