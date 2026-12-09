import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createSessionAction } from "@/app/actions/teacher";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { isYmd, localYmd } from "@/lib/time";
import { FormError, PageHeader } from "@/components/Bits";

export default async function NewSession({ searchParams }: { searchParams: Promise<{ d?: string; student?: string; e?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("newSession");
  const students = await asTeacher(teacher.id, (q) => q<{ id: string; name: string }>("select id, name from students where archived_at is null order by lower(name)"));
  const date = isYmd(sp.d) ? sp.d : localYmd(new Date());

  return (
    <>
      <PageHeader title={t("title")} sub={t("sub")} />
      <FormError e={sp.e} />
      <form action={createSessionAction} className="space-y-4">
        <div>
          <label className="label" htmlFor="student">{t("student")}</label>
          <select id="student" name="student" defaultValue={sp.student ?? (students[0]?.id ?? "new")} className="input peer">
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="new">+ {t("newStudent")}</option>
          </select>
          {/* Shown only when "new student" is picked (CSS only, no script). */}
          <div className="mt-3 hidden grid-cols-1 gap-3 rounded-xl bg-brand-soft p-3 peer-has-[option[value=new]:checked]:grid">
            <div>
              <label className="label" htmlFor="new_name">{t("name")}</label>
              <input id="new_name" name="new_name" maxLength={80} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="new_phone">{t("whatsapp")}</label>
              <input id="new_phone" name="new_phone" type="tel" inputMode="tel" dir="ltr" placeholder="06 12 34 56 78" className="input" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="date">{t("date")}</label>
            <input id="date" name="date" type="date" required defaultValue={date} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="time">{t("time")}</label>
            <input id="time" name="time" type="time" required defaultValue="18:00" step={300} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="minutes">{t("length")}</label>
            <select id="minutes" name="minutes" defaultValue={teacher.session_minutes} className="input">
              {[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="price">{t("price")}</label>
            <input id="price" name="price" type="number" inputMode="numeric" min={0} required defaultValue={teacher.default_price_mad} dir="ltr" className="input" />
          </div>
        </div>
        <label className="card flex min-h-14 items-center gap-3 p-3">
          <input type="checkbox" name="repeat" className="size-5 accent-brand" />
          <span><span className="font-semibold">{t("repeat")}</span><br /><span className="text-sm text-muted">{t("repeatHint")}</span></span>
        </label>
        <div className="flex gap-3">
          <Link href={`/calendar?d=${date}`} className="btn-ghost">{t("cancel")}</Link>
          <button className="btn-primary flex-1">{t("save")}</button>
        </div>
      </form>
    </>
  );
}
