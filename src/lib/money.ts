/** 1400 -> "1 400 MAD" (non-breaking spaces so the amount never wraps). */
export function formatMad(amount: number, locale = "fr"): string {
  const n = Math.round(amount);
  const digits = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${digits} ${locale === "ar" ? "درهم" : "MAD"}`;
}
