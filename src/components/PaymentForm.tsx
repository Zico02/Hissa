import { getTranslations } from "next-intl/server";
import { logPaymentAction } from "@/app/actions/teacher";
import { localYmd } from "@/lib/time";

export const METHODS = ["cash", "virement", "cmi", "other"] as const;

export async function PaymentForm({ studentId, back, suggested }: { studentId: string; back: string; suggested?: number }) {
  const t = await getTranslations("payments");
  return (
    <form action={logPaymentAction} className="space-y-3">
      <input type="hidden" name="student_id" value={studentId} />
      <input type="hidden" name="back" value={back} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">{t("amount")}</label>
          <input name="amount" type="number" inputMode="numeric" min={1} required defaultValue={suggested && suggested > 0 ? suggested : undefined} dir="ltr" className="input" />
        </div>
        <div>
          <label className="label">{t("date")}</label>
          <input name="date" type="date" defaultValue={localYmd(new Date())} className="input" />
        </div>
      </div>
      <fieldset>
        <legend className="label">{t("method")}</legend>
        <div className="grid grid-cols-4 gap-2">
          {METHODS.map((m, i) => (
            <label key={m} className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border border-line bg-white px-1 text-center text-sm font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white">
              <input type="radio" name="method" value={m} defaultChecked={i === 0} className="sr-only" />
              {t(`methods.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <input name="note" maxLength={300} placeholder={t("note")} className="input" />
      <button className="btn-primary w-full">{t("save")}</button>
    </form>
  );
}
