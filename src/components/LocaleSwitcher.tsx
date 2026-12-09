import { getLocale } from "next-intl/server";
import { setLocaleAction } from "@/app/actions/auth";

const NAMES = { fr: "Français", ar: "العربية", en: "English" } as const;

export async function LocaleSwitcher() {
  const current = await getLocale();
  return (
    <form action={setLocaleAction} className="flex gap-1" dir="ltr">
      {(Object.keys(NAMES) as (keyof typeof NAMES)[]).map((l) => (
        <button key={l} name="locale" value={l} aria-current={l === current}
          className={`min-h-10 rounded-full px-3 text-sm font-medium ${l === current ? "bg-brand text-white" : "bg-white text-muted border border-line"}`}>
          {NAMES[l]}
        </button>
      ))}
    </form>
  );
}
