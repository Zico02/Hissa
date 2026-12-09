import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getTeacher } from "@/lib/auth";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const teacher = await getTeacher();
  if (teacher) redirect(teacher.onboarded_at ? "/today" : "/onboarding");
  const t = await getTranslations("login");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-10 pt-6">
      <div className="flex justify-end"><LocaleSwitcher /></div>
      <div className="mt-10 flex items-center gap-3">
        <img src="/icon.svg" alt="" width={48} height={48} className="rounded-2xl" />
        <span className="text-3xl font-bold tracking-tight text-brand-dark">Hissa</span>
      </div>
      <h1 className="h1 mt-8">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("subtitle")}</p>
      <div className="mt-8"><LoginForm /></div>
      <ul className="mt-10 space-y-3 text-sm text-muted">
        <li>✓ {t("benefit1")}</li>
        <li>✓ {t("benefit2")}</li>
        <li>✓ {t("benefit3")}</li>
      </ul>
    </main>
  );
}
