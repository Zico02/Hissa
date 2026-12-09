import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { asService } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { generateSlots } from "@/lib/slots";
import { fmtDate, startOfLocalDay } from "@/lib/time";
import type { PackageRow, Teacher } from "@/lib/types";
import { Avatar } from "@/components/ui";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { BookingForm } from "./BookingForm";

async function load(slug: string) {
  const now = new Date();
  return asService(async (q) => {
    const teacher = (await q<Teacher>("select * from teachers where slug = $1 and onboarded_at is not null", [slug]))[0];
    if (!teacher) return null;
    const rules = await q<any>("select weekday, start_time, end_time from availability_rules where teacher_id = $1", [teacher.id]);
    const busy = await q<any>("select starts_at, ends_at from sessions where teacher_id = $1 and status in ('pending','scheduled','done','no_show') and ends_at > $2::timestamptz", [teacher.id, now.toISOString()]);
    const packages = limitsFor(teacher).packages
      ? await q<PackageRow>("select id, name, session_count, price_mad, active from packages where teacher_id = $1 and active order by session_count", [teacher.id])
      : [];
    return { teacher, packages, slots: generateSlots({ rules, busy, sessionMinutes: teacher.session_minutes, now }) };
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const d = await load((await params).slug);
  return d ? { title: `${d.teacher.name} · ${d.teacher.subject} · Hissa`, description: d.teacher.bio } : {};
}

export default async function PublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) notFound();
  const { teacher, slots, packages } = data;
  const locale = await getLocale();
  const t = await getTranslations("booking");

  const days: { ymd: string; weekday: string; day: string; long: string }[] = [];
  for (const s of slots) {
    if (days.some((d) => d.ymd === s.ymd)) continue;
    const noon = new Date(startOfLocalDay(s.ymd).getTime() + 12 * 3600_000);
    days.push({ ymd: s.ymd, weekday: fmtDate(noon, locale, "weekday"), day: fmtDate(noon, locale, "short"), long: fmtDate(noon, locale, "long") });
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-12 pt-5">
      <div className="flex justify-end"><LocaleSwitcher /></div>
      <header className="mt-5 flex items-center gap-4">
        <Avatar name={teacher.name} src={teacher.photo_url} size={76} />
        <div className="min-w-0">
          <h1 className="text-xl font-bold leading-tight">{teacher.name}</h1>
          <p className="text-muted">{[teacher.subject, teacher.city].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      {teacher.bio && <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed">{teacher.bio}</p>}
      <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 font-semibold text-brand-dark">
        {formatMad(teacher.default_price_mad, locale)} <span className="font-normal">· {t("perSession", { m: teacher.session_minutes })}</span>
      </p>
      <BookingForm
        slug={slug} locale={locale} days={days} teacherName={teacher.name}
        slots={slots.map((s) => ({ iso: s.start.toISOString(), ymd: s.ymd, hm: s.hm }))}
        packages={packages.map((p) => ({ id: p.id, label: `${p.name} · ${formatMad(p.price_mad, locale)}` }))}
      />
      <p className="mt-10 text-center text-xs text-muted">{t("poweredBy")} <a href="/login" className="font-semibold text-brand">Hissa</a></p>
    </main>
  );
}
