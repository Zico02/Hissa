import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const LOCALES = ["fr", "ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale);
export const dirOf = (l: string) => (l === "ar" ? "rtl" : "ltr");

export default getRequestConfig(async ({ locale: requested }) => {
  const c = (await cookies()).get("locale")?.value;
  let locale: Locale = "fr";
  // An explicit locale (e.g. the student's language on the reminder link) wins over the visitor's cookie.
  if (isLocale(requested)) locale = requested;
  else if (isLocale(c)) locale = c;
  else {
    const al = ((await headers()).get("accept-language") ?? "").toLowerCase();
    const first = al.split(",")[0]?.slice(0, 2);
    if (isLocale(first)) locale = first;
  }
  return { locale, messages: (await import(`../../messages/${locale}.json`)).default, timeZone: "Africa/Casablanca" };
});
