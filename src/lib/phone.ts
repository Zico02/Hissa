/**
 * Moroccan mobile numbers -> E.164.
 * Accepts "0649 12 34 56", "+212 6 49 12 34 56", "00212649123456", "212649123456", "649123456".
 * Returns null for anything that is not a Moroccan mobile (06/07).
 */
export function normalizeMoroccanPhone(input: string): string | null {
  let s = (input ?? "").replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  if (s.startsWith("212")) s = s.slice(3);
  s = s.replace(/^0+/, "");
  return /^[67]\d{8}$/.test(s) ? `+212${s}` : null;
}

/** "+212649123456" -> "06 49 12 34 56" */
export function displayPhone(e164: string): string {
  const n = e164.replace(/^\+212/, "0");
  return n.replace(/(\d{2})(?=\d)/g, "$1 ").trim();
}

export const waNumber = (e164: string) => e164.replace(/^\+/, "");
export function waLink(e164: string, text?: string) {
  return `https://wa.me/${waNumber(e164)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
