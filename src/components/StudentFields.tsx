import { getTranslations } from "next-intl/server";
import type { Student } from "@/lib/types";

export async function StudentFields({ s }: { s?: Student }) {
  const t = await getTranslations("students");
  return (
    <>
      {s && <input type="hidden" name="id" value={s.id} />}
      <div>
        <label className="label">{t("name")}</label>
        <input name="name" required maxLength={80} defaultValue={s?.name} className="input" />
      </div>
      <div>
        <label className="label">{t("whatsapp")}</label>
        <input name="phone" type="tel" inputMode="tel" required dir="ltr" placeholder="06 12 34 56 78" defaultValue={s?.whatsapp_phone.replace("+212", "0")} className="input" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">{t("parent")}</label>
          <input name="parent_name" maxLength={80} defaultValue={s?.parent_name ?? ""} className="input" />
        </div>
        <div>
          <label className="label">{t("language")}</label>
          <select name="language" defaultValue={s?.language ?? "fr"} className="input">
            <option value="fr">Français</option>
            <option value="ary">Darija</option>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label">{t("notes")}</label>
        <textarea name="notes" rows={2} maxLength={1000} defaultValue={s?.notes ?? ""} className="input py-2" />
      </div>
    </>
  );
}
