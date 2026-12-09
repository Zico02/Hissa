"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { bookAction, type BookState } from "@/app/actions/public";

interface Props {
  slug: string; locale: string; teacherName: string;
  days: { ymd: string; weekday: string; day: string; long: string }[];
  slots: { iso: string; ymd: string; hm: string }[];
  packages: { id: string; label: string }[];
}

export function BookingForm({ slug, locale, teacherName, days, slots, packages }: Props) {
  const t = useTranslations("booking");
  const [day, setDay] = useState(days[0]?.ymd ?? "");
  const [slot, setSlot] = useState("");
  const [state, action, pending] = useActionState<BookState, FormData>(bookAction, {});

  if (state.ok) {
    const s = slots.find((x) => x.iso === state.startIso);
    const d = days.find((x) => x.ymd === s?.ymd);
    return (
      <section className="card mt-8 text-center" role="status">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-brand-soft text-2xl text-brand">✓</div>
        <h2 className="h2 mt-3">{t(state.status === "pending" ? "pendingTitle" : "confirmedTitle")}</h2>
        <p className="mt-2 text-lg font-semibold">{d?.long} · <span dir="ltr">{s?.hm}</span></p>
        <p className="mt-2 text-muted">{t(state.status === "pending" ? "pendingText" : "confirmedText", { teacher: teacherName })}</p>
      </section>
    );
  }
  if (days.length === 0) return <p className="card mt-8 text-center text-muted">{t("noSlots")}</p>;

  const picked = slots.find((s) => s.iso === slot);
  return (
    <form action={action} className="mt-8">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="start" value={slot} />
      <h2 className="h2">{t("chooseDay")}</h2>
      <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-2">
        {days.map((d) => (
          <button type="button" key={d.ymd} onClick={() => { setDay(d.ymd); setSlot(""); }} aria-pressed={d.ymd === day}
            className={`flex min-w-[68px] shrink-0 flex-col items-center rounded-2xl border px-3 py-2 ${d.ymd === day ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
            <span className="text-xs opacity-80">{d.weekday}</span>
            <span className="font-semibold">{d.day}</span>
          </button>
        ))}
      </div>
      <h2 className="h2 mt-5">{t("chooseTime")}</h2>
      <div className="mt-3 grid grid-cols-3 gap-2" dir="ltr">
        {slots.filter((s) => s.ymd === day).map((s) => (
          <button type="button" key={s.iso} onClick={() => setSlot(s.iso)} aria-pressed={s.iso === slot}
            className={`min-h-12 rounded-xl border text-base font-semibold ${s.iso === slot ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>
            {s.hm}
          </button>
        ))}
      </div>

      {picked && (
        <div className="mt-6 space-y-4">
          <h2 className="h2">{t("yourDetails")}</h2>
          <div>
            <label className="label" htmlFor="b-name">{t("name")}</label>
            <input id="b-name" name="name" required maxLength={80} autoComplete="name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="b-phone">{t("whatsapp")}</label>
            <input id="b-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required dir="ltr" placeholder="06 12 34 56 78" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="b-lang">{t("reminderLanguage")}</label>
            <select id="b-lang" name="language" defaultValue={locale} className="input">
              <option value="fr">Français</option>
              <option value="ary">Darija</option>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </div>
          {packages.length > 0 && (
            <fieldset>
              <legend className="label">{t("package")}</legend>
              <div className="space-y-2">
                {[{ id: "", label: t("singleSession") }, ...packages].map((p, i) => (
                  <label key={p.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-white px-3">
                    <input type="radio" name="package" value={p.id} defaultChecked={i === 0} className="size-5 accent-brand" />
                    {p.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      )}
      {state.error && <p className="mt-4 rounded-xl bg-clay-soft px-3 py-2 text-sm text-clay" role="alert">{t(`errors.${state.error}`)}</p>}
      <button className="btn-primary mt-6 w-full" disabled={!picked || pending}>
        {picked ? t("bookAt", { time: picked.hm }) : t("pickSlotFirst")}
      </button>
      <p className="mt-3 text-center text-sm text-muted">{t("noAccount")}</p>
    </form>
  );
}
