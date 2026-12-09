import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cancelSessionAction, confirmSessionAction } from "@/app/actions/public";
import { asService } from "@/lib/db";
import { fmtDate, fmtTime } from "@/lib/time";
import { Avatar } from "@/components/ui";

export const metadata = { title: "Hissa", robots: { index: false } };

/** The link inside WhatsApp reminders. Buttons are POST forms, so link previews can't confirm or cancel by accident. */
export default async function ManageSession({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = (await asService((q) => q<any>(
    `select s.status, s.starts_at, s.confirmed_at, st.name as student_name, st.language, t.name as teacher_name, t.subject, t.photo_url, t.slug
     from sessions s join students st on st.id = s.student_id join teachers t on t.id = s.teacher_id where s.public_token = $1`, [token])))[0];
  if (!s) notFound();
  const locale = s.language === "ary" ? "fr" : s.language;
  const t = await getTranslations({ locale, namespace: "manage" });
  const future = new Date(s.starts_at) > new Date();
  const cancelled = s.status === "cancelled_student" || s.status === "cancelled_teacher";
  const live = (s.status === "scheduled" || s.status === "pending") && future;

  return (
    <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto min-h-dvh max-w-md px-5 pb-12 pt-10">
      <div className="flex items-center gap-3">
        <Avatar name={s.teacher_name} src={s.photo_url} size={56} />
        <div>
          <p className="font-bold">{s.teacher_name}</p>
          <p className="text-sm text-muted">{s.subject}</p>
        </div>
      </div>
      <section className="card mt-6">
        <p className="text-sm text-muted">{t("hello", { name: s.student_name.split(" ")[0] })}</p>
        <p className="mt-1 text-xl font-bold">{fmtDate(s.starts_at, locale)}</p>
        <p className="text-3xl font-bold text-brand">{fmtTime(s.starts_at)}</p>
        <p className="mt-3 font-medium">
          {cancelled ? t("cancelled") : !future ? t("past") : s.status === "pending" ? t("pending") : s.confirmed_at ? t("confirmed") : t("pleaseConfirm")}
        </p>
      </section>
      {live && (
        <div className="mt-6 space-y-3">
          {s.status === "scheduled" && !s.confirmed_at && (
            <form action={confirmSessionAction}>
              <input type="hidden" name="token" value={token} />
              <button className="btn-primary w-full">{t("confirmBtn")}</button>
            </form>
          )}
          <form action={cancelSessionAction}>
            <input type="hidden" name="token" value={token} />
            <button className="btn-clay w-full">{t("cancelBtn")}</button>
          </form>
        </div>
      )}
      {cancelled && s.slug && <a href={`/${s.slug}`} className="btn-soft mt-6 w-full">{t("rebook")}</a>}
    </main>
  );
}
