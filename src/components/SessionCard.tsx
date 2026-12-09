import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { rescheduleAction, setSessionStatusAction, stopRecurringAction } from "@/app/actions/teacher";
import type { SessionView } from "@/lib/queries";
import { waLink } from "@/lib/phone";
import { fmtDate, fmtTime, localYmd } from "@/lib/time";
import { StatusChip, WaIcon } from "./ui";

/** One session. Tap to open: status buttons, reschedule, WhatsApp. Pure HTML forms, no client JS. */
export async function SessionCard({ s, back, showDate = false }: { s: SessionView; back: string; showDate?: boolean }) {
  const t = await getTranslations("session");
  const locale = await getLocale();
  const minutes = Math.round((s.ends_at.getTime() - s.starts_at.getTime()) / 60000);
  const pending = s.status === "pending";
  const options = pending
    ? ([["scheduled", "accept", "btn-primary"], ["cancelled_teacher", "decline", "btn-ghost"]] as const)
    : ([["done", "done", "btn-primary"], ["no_show", "no_show", "btn-clay"], ["cancelled_student", "cancelled_student", "btn-ghost"], ["cancelled_teacher", "cancelled_teacher", "btn-ghost"]] as const);

  return (
    <details className="card overflow-hidden p-0">
      <summary className="flex min-h-16 items-center gap-3 p-3">
        <div className="w-16 shrink-0 text-center">
          <div className="text-lg font-bold leading-tight">{fmtTime(s.starts_at)}</div>
          <div className="text-xs text-muted">{showDate ? fmtDate(s.starts_at, locale, "short") : t("min", { m: minutes })}</div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{s.student_name}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <StatusChip status={s.status} label={t(`status.${s.status}`)} />
            {s.confirmed_at && s.status === "scheduled" && <span className="chip bg-[#e7f7ec] text-[#12703a]">✓ {t("confirmed")}</span>}
            {s.recurring && <span className="chip bg-sand text-muted">↻ {t("weekly")}</span>}
            {s.requested_package_name && <span className="chip bg-gold-soft text-gold">{t("wantsPackage", { name: s.requested_package_name })}</span>}
          </div>
        </div>
        <span className="px-1 text-xl text-muted" aria-hidden>⋯</span>
      </summary>
      <div className="space-y-3 border-t border-line bg-cream/60 p-3">
        <form action={setSessionStatusAction} className="grid grid-cols-2 gap-2">
          <input type="hidden" name="id" value={s.id} />
          <input type="hidden" name="back" value={back} />
          {options.filter(([v]) => v !== s.status).map(([value, label, cls]) => (
            <button key={value} name="status" value={value} className={`${cls} btn-sm`}>{t(`action.${label}`)}</button>
          ))}
          {!pending && s.status !== "scheduled" && <button name="status" value="scheduled" className="btn-ghost btn-sm col-span-2">{t("action.undo")}</button>}
        </form>
        <form action={rescheduleAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={s.id} />
          <input type="hidden" name="back" value={back} />
          <label className="min-w-0 flex-1">
            <span className="label">{t("moveTo")}</span>
            <input type="date" name="date" required defaultValue={localYmd(s.starts_at)} className="input min-h-10" />
          </label>
          <input type="time" name="time" required defaultValue={fmtTime(s.starts_at)} aria-label={t("time")} className="input min-h-10 w-28" />
          <button className="btn-soft btn-sm">{t("move")}</button>
        </form>
        <div className="flex flex-wrap gap-2">
          <a href={waLink(s.whatsapp_phone)} target="_blank" rel="noreferrer" className="btn-wa btn-sm"><WaIcon /> WhatsApp</a>
          <Link href={`/students/${s.student_id}`} className="btn-ghost btn-sm">{t("studentPage")}</Link>
          {s.recurring && s.recurring_rule_id && (
            <form action={stopRecurringAction}>
              <input type="hidden" name="rule" value={s.recurring_rule_id} />
              <button className="btn-ghost btn-sm text-clay">{t("stopWeekly")}</button>
            </form>
          )}
        </div>
      </div>
    </details>
  );
}
