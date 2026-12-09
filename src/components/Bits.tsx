import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Notice } from "./ui";

/** Shows the error passed back by a server action through `?e=code`. */
export async function FormError({ e }: { e?: string }) {
  if (!e) return null;
  const t = await getTranslations("errors");
  const known = ["slot", "invalid", "required", "invalidPhone", "limit", "duplicate", "amount"];
  return (
    <div className="mb-4" role="alert">
      <Notice tone="clay">
        {t(known.includes(e) ? e : "generic")}
        {e === "limit" && <> <Link href="/upgrade" className="font-semibold underline">{t("seePlans")}</Link></>}
      </Notice>
    </div>
  );
}

/** Clear upgrade prompt for a feature the current plan does not include. */
export async function UpgradePrompt({ feature }: { feature: "packages" | "paymentReminders" | "dashboard" | "students" | "reminders" }) {
  const t = await getTranslations("upgrade");
  return (
    <div className="rounded-2xl border border-gold/30 bg-gold-soft p-4">
      <p className="font-semibold text-[#7a5a16]">{t(`prompt.${feature}.title`)}</p>
      <p className="mt-1 text-sm text-[#7a5a16]">{t(`prompt.${feature}.text`)}</p>
      <Link href={`/upgrade?why=${feature}`} className="btn-primary btn-sm mt-3">{t("seePlans")}</Link>
    </div>
  );
}

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="h1">{title}</h1>
        {sub && <p className="mt-0.5 text-muted">{sub}</p>}
      </div>
      {action}
    </header>
  );
}
