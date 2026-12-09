import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { sessionsBetween } from "@/lib/queries";
import { addDaysYmd, fmtDate, isYmd, localYmd, startOfLocalDay, weekStartYmd } from "@/lib/time";
import { FormError, PageHeader } from "@/components/Bits";
import { SessionCard } from "@/components/SessionCard";
import { Empty } from "@/components/ui";

const noon = (ymd: string) => new Date(startOfLocalDay(ymd).getTime() + 12 * 3600_000);

export default async function Calendar({ searchParams }: { searchParams: Promise<{ d?: string; v?: string; e?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("calendar");
  const locale = await getLocale();
  const today = localYmd(new Date());
  const day = isYmd(sp.d) ? sp.d : today;
  const view = sp.v === "week" ? "week" : "day";
  const monday = weekStartYmd(day);
  const days = Array.from({ length: 7 }, (_, i) => addDaysYmd(monday, i));
  const sessions = await asTeacher(teacher.id, (q) => sessionsBetween(q, startOfLocalDay(monday), startOfLocalDay(addDaysYmd(monday, 7))));
  const byDay = (ymd: string) => sessions.filter((s) => localYmd(s.starts_at) === ymd);
  const live = (ymd: string) => byDay(ymd).filter((s) => !s.status.startsWith("cancelled")).length;
  const href = (d: string, v = view) => `/calendar?d=${d}${v === "week" ? "&v=week" : ""}`;
  const back = href(day);

  return (
    <>
      <PageHeader title={t("title")} sub={`${fmtDate(noon(days[0]), locale, "short")} – ${fmtDate(noon(days[6]), locale, "short")}`}
        action={<Link href={`/calendar/new?d=${day}`} className="btn-primary btn-sm shrink-0">+ {t("add")}</Link>} />
      <FormError e={sp.e} />

      <div className="mb-3 flex items-center gap-2">
        <Link href={href(addDaysYmd(day, -7))} className="btn-ghost btn-sm" aria-label={t("prevWeek")}><span className="rtl:rotate-180">‹</span></Link>
        <Link href={href(today)} className="btn-ghost btn-sm flex-1">{t("thisWeek")}</Link>
        <Link href={href(addDaysYmd(day, 7))} className="btn-ghost btn-sm" aria-label={t("nextWeek")}><span className="rtl:rotate-180">›</span></Link>
        <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm font-semibold">
          <Link href={href(day, "day")} className={`rounded-md px-3 py-1.5 ${view === "day" ? "bg-brand text-white" : "text-muted"}`}>{t("day")}</Link>
          <Link href={href(day, "week")} className={`rounded-md px-3 py-1.5 ${view === "week" ? "bg-brand text-white" : "text-muted"}`}>{t("week")}</Link>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-7 gap-1">
        {days.map((d) => {
          const n = live(d), selected = d === day && view === "day";
          return (
            <Link key={d} href={href(d, "day")} aria-current={selected ? "date" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center rounded-xl border text-center ${selected ? "border-brand bg-brand text-white" : d === today ? "border-brand bg-white" : "border-line bg-white"}`}>
              <span className="text-[11px] opacity-80">{fmtDate(noon(d), locale, "weekday")}</span>
              <span className="font-bold">{+d.slice(8)}</span>
              <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${n ? (selected ? "bg-white" : "bg-clay") : "bg-transparent"}`} />
            </Link>
          );
        })}
      </div>

      {view === "day" ? (
        <>
          <h2 className="section-title mt-0">{fmtDate(noon(day), locale)}</h2>
          {byDay(day).length === 0 ? <Empty>{t("empty")}</Empty> : <div className="space-y-2">{byDay(day).map((s) => <SessionCard key={s.id} s={s} back={back} />)}</div>}
        </>
      ) : (
        days.map((d) => (
          <section key={d}>
            <h2 className="section-title mt-4 flex justify-between"><span>{fmtDate(noon(d), locale)}</span><span>{live(d) || ""}</span></h2>
            {byDay(d).length === 0 ? <p className="px-1 text-sm text-muted">—</p> : <div className="space-y-2">{byDay(d).map((s) => <SessionCard key={s.id} s={s} back={back} />)}</div>}
          </section>
        ))
      )}
    </>
  );
}
