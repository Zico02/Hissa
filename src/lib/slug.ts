const RESERVED = new Set(["login", "onboarding", "today", "calendar", "students", "money", "settings", "upgrade", "dashboard", "admin", "api", "r", "wa", "_next", "favicon.ico"]);

export function slugify(name: string): string {
  const s = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return s && !RESERVED.has(s) ? s : "";
}
export const randomSuffix = () => Math.random().toString(36).slice(2, 6);
