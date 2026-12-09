import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { archiveStudentAction, cancelStudentPackageAction, deletePaymentAction, saveStudentAction, sellPackageAction } from "@/app/actions/teacher";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { displayPhone, waLink } from "@/lib/phone";
import { sessionsOfStudent } from "@/lib/queries";
import { loadBalances } from "@/lib/service";
import { fmtDate } from "@/lib/time";
import type { PackageRow, Payment, Student, StudentPackage } from "@/lib/types";
import { FormError, UpgradePrompt } from "@/components/Bits";
import { PaymentForm } from "@/components/PaymentForm";
import { SessionCard } from "@/components/SessionCard";
import { StudentFields } from "@/components/StudentFields";
import { Avatar, Empty, WaIcon } from "@/components/ui";

export default async function StudentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("student");
  const tp = await getTranslations("payments");
  const locale = await getLocale();
  const limits = limitsFor(teacher);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const d = await asTeacher(teacher.id, async (q) => {
    const student = (await q<Student>("select * from students where id = $1", [id]))[0];
    if (!student) return null;
    return {
      student,
      balance: (await loadBalances(q, teacher.id, teacher.charge_no_show)).get(id) ?? { owed: 0, paid: 0, balance: 0 },
      packs: await q<StudentPackage>("select * from student_packages where student_id = $1 and status <> 'cancelled' order by purchased_at desc", [id]),
      catalog: await q<PackageRow>("select * from packages where active order by session_count"),
      upcoming: await sessionsOfStudent(q, id, new Date(), 20, "asc"),
      history: await sessionsOfStudent(q, id, null, 12, "desc"),
      payments: await q<Payment>("select * from payments where student_id = $1 order by paid_at desc limit 20", [id]),
    };
  });
  if (!d) notFound();
  const { student: s, balance } = d;
  const activePack = d.packs.find((p) => p.status === "active");
  const finishedPack = !activePack && d.packs[0]?.status === "completed" ? d.packs[0] : null;
  const here = `/students/${id}`;

  return (
    <>
      <Link href="/students" className="mb-3 inline-flex min-h-10 items-center text-sm font-semibold text-brand"><span className="me-1 rtl:rotate-180">‹</span>{t("back")}</Link>
      <FormError e={sp.e} />
      <header className="flex items-center gap-3">
        <Avatar name={s.name} size={56} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{s.name}</h1>
          <p className="text-sm text-muted"><span dir="ltr">{displayPhone(s.whatsapp_phone)}</span>{s.parent_name ? ` · ${s.parent_name}` : ""}</p>
        </div>
        <a href={waLink(s.whatsapp_phone)} target="_blank" rel="noreferrer" className="btn-wa btn-sm" aria-label="WhatsApp"><WaIcon /></a>
      </header>
      {s.notes && <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-sm">{s.notes}</p>}
      {s.archived_at && <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-sm font-medium">{t("isArchived")}</p>}

      {/* Balance */}
      <section className="card mt-5">
        <p className="text-sm text-muted">{balance.balance > 0 ? t("owes") : balance.balance < 0 ? t("credit") : t("settled")}</p>
        <p className={`text-3xl font-bold ${balance.balance > 0 ? "text-clay" : "text-brand"}`}>{formatMad(Math.abs(balance.balance), locale)}</p>
        <p className="mt-1 text-sm text-muted">{t("billedPaid", { billed: formatMad(balance.owed, locale), paid: formatMad(balance.paid, locale) })}</p>
        <details className="mt-3" open={false}>
          <summary className="btn-primary w-full">+ {tp("log")}</summary>
          <div className="mt-3"><PaymentForm studentId={id} back={here} suggested={balance.balance} /></div>
        </details>
        {balance.balance > 0 && (limits.paymentReminders
          ? <a href={`/wa?type=payment_reminder&student=${id}`} target="_blank" rel="noreferrer" className="btn-wa mt-2 w-full"><WaIcon /> {t("remindPayment")}</a>
          : <div className="mt-3"><UpgradePrompt feature="paymentReminders" /></div>)}
      </section>

      {/* Package */}
      <h2 className="section-title">{t("package")}</h2>
      {!limits.packages ? <UpgradePrompt feature="packages" /> : (
        <div className="card">
          {activePack ? (
            <>
              <div className="flex items-baseline justify-between">
                <p className="font-semibold">{activePack.name}</p>
                <p className="text-sm text-muted">{formatMad(activePack.price_mad, locale)}</p>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-sand" role="progressbar" aria-valuemin={0} aria-valuemax={activePack.sessions_total} aria-valuenow={activePack.sessions_used}>
                <div className="h-full rounded-full bg-brand" style={{ width: `${(activePack.sessions_used / activePack.sessions_total) * 100}%` }} />
              </div>
              <p className="mt-2 text-sm">{t("usedOf", { used: activePack.sessions_used, total: activePack.sessions_total, left: activePack.sessions_total - activePack.sessions_used })}</p>
              {activePack.sessions_total - activePack.sessions_used <= 1 && (
                <a href={`/wa?type=renewal&student=${id}`} target="_blank" rel="noreferrer" className="btn-wa mt-3 w-full"><WaIcon /> {t("sendRenewal")}</a>
              )}
              {activePack.sessions_used === 0 && (
                <form action={cancelStudentPackageAction} className="mt-2">
                  <input type="hidden" name="id" value={activePack.id} />
                  <button className="text-sm font-medium text-clay underline">{t("cancelPackage")}</button>
                </form>
              )}
            </>
          ) : finishedPack ? (
            <>
              <p className="font-semibold">{t("packageFinished", { name: finishedPack.name })}</p>
              <a href={`/wa?type=renewal&student=${id}`} target="_blank" rel="noreferrer" className="btn-wa mt-3 w-full"><WaIcon /> {t("sendRenewal")}</a>
            </>
          ) : <p className="text-muted">{t("noPackage")}</p>}
          {d.catalog.length > 0 ? (
            <form action={sellPackageAction} className="mt-3 flex gap-2 border-t border-line pt-3">
              <input type="hidden" name="student_id" value={id} />
              <select name="package_id" className="input min-w-0 flex-1" aria-label={t("package")}>
                {d.catalog.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMad(p.price_mad, locale)}</option>)}
              </select>
              <button className="btn-soft shrink-0">{activePack ? t("addPackage") : t("startPackage")}</button>
            </form>
          ) : <Link href="/settings#packages" className="mt-3 inline-block text-sm font-semibold text-brand underline">{t("createPackages")}</Link>}
        </div>
      )}

      {/* Sessions */}
      <div className="mb-2 mt-6 flex items-center justify-between">
        <h2 className="section-title m-0">{t("upcoming")}</h2>
        <Link href={`/calendar/new?student=${id}`} className="btn-soft btn-sm">+ {t("addSession")}</Link>
      </div>
      {d.upcoming.length === 0 ? <Empty>{t("noUpcoming")}</Empty> : <div className="space-y-2">{d.upcoming.map((x) => <SessionCard key={x.id} s={x} back={here} showDate />)}</div>}

      <h2 className="section-title">{t("history")}</h2>
      {d.history.filter((x) => x.starts_at < new Date()).length === 0 ? <Empty>{t("noHistory")}</Empty> : (
        <div className="space-y-2">{d.history.filter((x) => x.starts_at < new Date()).map((x) => <SessionCard key={x.id} s={x} back={here} showDate />)}</div>
      )}

      {/* Payments */}
      <h2 className="section-title">{tp("title")}</h2>
      {d.payments.length === 0 ? <Empty>{tp("none")}</Empty> : (
        <div className="card p-0">
          {d.payments.map((p) => (
            <div key={p.id} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-0">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{formatMad(p.amount_mad, locale)}</p>
                <p className="truncate text-sm text-muted">{fmtDate(p.paid_at, locale, "short")} · {tp(`methods.${p.method}`)}{p.note ? ` · ${p.note}` : ""}</p>
              </div>
              <form action={deletePaymentAction}>
                <input type="hidden" name="id" value={p.id} />
                <button className="min-h-10 px-2 text-sm text-muted underline" aria-label={tp("delete")}>{tp("delete")}</button>
              </form>
            </div>
          ))}
        </div>
      )}

      {/* Edit / archive */}
      <details className="card mt-6 p-0">
        <summary className="flex min-h-14 items-center justify-center font-semibold text-brand">{t("edit")}</summary>
        <form action={saveStudentAction} className="space-y-3 border-t border-line p-4">
          <StudentFields s={s} />
          <button className="btn-primary w-full">{t("save")}</button>
        </form>
      </details>
      <form action={archiveStudentAction} className="mt-3">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="archive" value={s.archived_at ? "0" : "1"} />
        <button className="btn-ghost w-full text-muted">{s.archived_at ? t("unarchive") : t("archive")}</button>
        {!s.archived_at && <p className="mt-1 text-center text-xs text-muted">{t("archiveHint")}</p>}
      </form>
    </>
  );
}
