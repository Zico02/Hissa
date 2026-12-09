import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { markNotificationsReadAction } from "@/app/actions/teacher";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { countBillable } from "@/lib/messaging";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { lowPackages, owing, pendingSessions, sessionsBetween, studentsWithMoney } from "@/lib/queries";
import { appUrl } from "@/lib/service";
import { addDaysYmd, fmtDate, fmtTime, localYmd, monthRange, startOfLocalDay } from "@/lib/time";
import { FormError, UpgradePrompt } from "@/components/Bits";
import { SessionCard } from "@/components/SessionCard";
import { ShareLink } from "@/components/ShareLink";
import { Avatar, Empty, Notice, WaIcon } from "@/components/ui";

export default async function Today({ searchParams }: { searchParams: Promise<{ welcome?: string; e?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("today");
  const locale = await getLocale();
  const now = new Date();
  const ymd = localYmd(now);
  const limits = limitsFor(teacher, now);

  const d = await asTeacher(teacher.id, async (q) => {
    const students = await studentsWithMoney(q, teacher);
    return {
      students,
      sessions: await sessionsBetween(q, startOfLocalDay(ymd), startOfLocalDay(addDaysYmd(ymd, 1))),
      pending: await pendingSessions(q, now),
      notes: await q<any>("select * from notifications where read_at is null order by created_at desc limit 8"),
      used: await countBillable(q, teacher.id, monthRange(now).from),
    };
  });
  const debts = owing(d.students);
  const totalOwed = debts.reduce((a, s) => a + s.balance, 0);
  const renew = lowPackages(d.students);
  const activeCount = d.students.filter((s) => !s.archived_at).length;
  const bookingUrl = `${appUrl()}/${teacher.slug}`;

  return (
    <>
      <header className="mb-5 flex items-center gap-3">
        <Avatar name={teacher.name} src={teacher.photo_url} size={48} />
        <div className="min-w-0">
          <p className="text-sm text-muted">{fmtDate(now, locale)}</p>
          <h1 className="truncate text-xl font-bold">{t("hello", { name: teacher.name.split(" ")[0] })}</h1>
        </div>
      </header>
      <FormError e={sp.e} />

      {sp.welcome && (
        <section className="card mb-5 border-brand/30 bg-brand-soft">
          <h2 className="h2 text-brand-dark">{t("welcomeTitle")}</h2>
          <p className="mb-3 mt-1 text-sm text-brand-dark">{t("welcomeText")}</p>
          <ShareLink url={bookingUrl} shareText={t("shareText")} labels={{ copy: t("copy"), copied: t("copied"), share: t("share") }} />
        </section>
      )}

      {d.notes.length > 0 && (
        <section className="mb-5 space-y-2">
          {d.notes.map((n: any) => (
            <Notice key={n.id} tone={n.kind === "student_cancelled" || n.kind === "limit_reached" ? "clay" : "brand"}>
              {t(`note.${n.kind}`, { name: n.student_name ?? "", when: n.session_starts_at ? `${fmtDate(n.session_starts_at, locale, "short")} ${fmtTime(n.session_starts_at)}` : "" })}
              {n.kind === "limit_reached" && <> <Link href="/upgrade?why=students" className="font-semibold underline">{t("seePlans")}</Link></>}
            </Notice>
          ))}
          <form action={markNotificationsReadAction}><button className="text-sm font-medium text-muted underline">{t("clearNotes")}</button></form>
        </section>
      )}

      {d.pending.length > 0 && (
        <section className="mb-5">
          <h2 className="section-title mt-0">{t("toApprove", { n: d.pending.length })}</h2>
          <div className="space-y-2">{d.pending.map((s) => <SessionCard key={s.id} s={s} back="/today" showDate />)}</div>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="section-title m-0">{t("sessions", { n: d.sessions.filter((s) => s.status !== "pending").length })}</h2>
          <Link href={`/calendar/new?d=${ymd}`} className="btn-soft btn-sm">+ {t("add")}</Link>
        </div>
        {d.sessions.filter((s) => s.status !== "pending").length === 0
          ? <Empty>{t("noSessions")}</Empty>
          : <div className="space-y-2">{d.sessions.filter((s) => s.status !== "pending").map((s) => <SessionCard key={s.id} s={s} back="/today" />)}</div>}
      </section>

      {renew.length > 0 && (
        <section>
          <h2 className="section-title">{t("toRemind")}</h2>
          <div className="space-y-2">
            {renew.map((s) => (
              <div key={s.id} className="card flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/students/${s.id}`} className="block truncate font-semibold">{s.name}</Link>
                  <p className="text-sm text-muted">{t("sessionsLeft", { n: (s.pkg_total ?? 0) - (s.pkg_used ?? 0) })}</p>
                </div>
                <a href={`/wa?type=renewal&student=${s.id}`} target="_blank" rel="noreferrer" className="btn-wa btn-sm"><WaIcon /> {t("renew")}</a>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 mt-6 flex items-center justify-between">
          <h2 className="section-title m-0">{t("owesMe")}</h2>
          {debts.length > 0 && <Link href="/money" className="text-sm font-semibold text-brand">{t("seeAll")}</Link>}
        </div>
        {debts.length === 0 ? <Empty>{t("nobodyOwes")}</Empty> : (
          <div className="card p-0">
            <div className="flex items-baseline justify-between border-b border-line px-4 py-3">
              <span className="text-muted">{t("totalOwed")}</span>
              <span className="text-xl font-bold text-clay">{formatMad(totalOwed, locale)}</span>
            </div>
            {debts.slice(0, 3).map((s) => (
              <Link key={s.id} href={`/students/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2 last:border-0">
                <span className="truncate font-medium">{s.name}</span>
                <span className="font-semibold">{formatMad(s.balance, locale)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {!sp.welcome && (
        <section>
          <h2 className="section-title">{t("bookingLink")}</h2>
          <div className="card"><ShareLink url={bookingUrl} shareText={t("shareText")} labels={{ copy: t("copy"), copied: t("copied"), share: t("share") }} /></div>
        </section>
      )}

      <section className="mt-6 space-y-3">
        <p className="text-center text-sm text-muted">{t("usage", { used: d.used, max: limits.remindersPerMonth })}</p>
        {d.used >= limits.remindersPerMonth && <UpgradePrompt feature="reminders" />}
        {activeCount >= limits.maxStudents && <UpgradePrompt feature="students" />}
      </section>
    </>
  );
}
