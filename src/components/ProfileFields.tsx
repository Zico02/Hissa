import { useTranslations } from "next-intl";
import { PhotoInput } from "./PhotoInput";

export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export interface ProfileInitial {
  name: string; subject: string; city: string; bio: string; photo_url: string | null;
  default_price_mad: number; session_minutes: number;
  rules: { weekday: number; start_time: string; end_time: string }[];
}

export function IdentityFields({ v }: { v: ProfileInitial }) {
  const t = useTranslations("profile");
  return (
    <div className="space-y-4">
      <PhotoInput initial={v.photo_url} name={v.name} label={t("photo")} />
      <div>
        <label className="label" htmlFor="name">{t("name")}</label>
        <input id="name" name="name" required maxLength={80} defaultValue={v.name} autoComplete="name" className="input" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="subject">{t("subject")}</label>
          <input id="subject" name="subject" required maxLength={60} defaultValue={v.subject} placeholder={t("subjectPh")} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="city">{t("city")}</label>
          <input id="city" name="city" maxLength={60} defaultValue={v.city} placeholder="Casablanca" className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="bio">{t("bio")}</label>
        <textarea id="bio" name="bio" rows={3} maxLength={400} defaultValue={v.bio} placeholder={t("bioPh")} className="input py-2" />
      </div>
    </div>
  );
}

export function PricingFields({ v }: { v: ProfileInitial }) {
  const t = useTranslations("profile");
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label className="label" htmlFor="price">{t("price")}</label>
        <input id="price" name="price" type="number" inputMode="numeric" min={0} max={100000} required defaultValue={v.default_price_mad} dir="ltr" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="minutes">{t("length")}</label>
        <select id="minutes" name="minutes" defaultValue={v.session_minutes} className="input">
          {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{t("minutes", { m })}</option>)}
        </select>
      </div>
    </div>
  );
}

export function AvailabilityFields({ v }: { v: ProfileInitial }) {
  const t = useTranslations();
  return (
    <div className="space-y-2">
      {WEEK_ORDER.map((wd) => {
        const r = v.rules.find((x) => x.weekday === wd);
        return (
          <div key={wd} className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2">
            <label className="flex min-h-10 flex-1 items-center gap-3 font-medium">
              <input type="checkbox" name={`av_${wd}_on`} defaultChecked={!!r} className="size-5 accent-brand" />
              {t(`weekdays.${wd}`)}
            </label>
            <input type="time" name={`av_${wd}_start`} defaultValue={r?.start_time.slice(0, 5) ?? "17:00"} aria-label={t("profile.from")} dir="ltr" className="min-h-10 w-[5.75rem] shrink-0 rounded-lg border border-line px-1.5" />
            <span className="text-muted">–</span>
            <input type="time" name={`av_${wd}_end`} defaultValue={r?.end_time.slice(0, 5) ?? "21:00"} aria-label={t("profile.to")} dir="ltr" className="min-h-10 w-[5.75rem] shrink-0 rounded-lg border border-line px-1.5" />
          </div>
        );
      })}
    </div>
  );
}
