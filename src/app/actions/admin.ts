"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { asService } from "@/lib/db";
import { DEFAULT_TEMPLATES, MESSAGE_TYPES, MSG_LANGS, type MessageType, type MsgLang } from "@/lib/messaging/templates";
import { isYmd, zonedToUtc } from "@/lib/time";

/** The single place a plan changes. A future CMI/Stripe webhook would call the same update. */
export async function setPlanAction(fd: FormData) {
  await requireAdmin();
  const plan = String(fd.get("plan"));
  if (!["free", "pro", "pro_plus"].includes(plan)) return;
  const expires = String(fd.get("expires") ?? "");
  const expiresAt = plan !== "free" && isYmd(expires) ? zonedToUtc(expires, "23:59").toISOString() : null;
  await asService((q) => q("update teachers set plan = $2, plan_expires_at = $3::timestamptz where id = $1", [String(fd.get("id")), plan, expiresAt]));
  revalidatePath("/admin");
}

export async function saveTemplateAction(fd: FormData) {
  await requireAdmin();
  const type = String(fd.get("type")) as MessageType, lang = String(fd.get("language")) as MsgLang;
  if (!MESSAGE_TYPES.includes(type) || !MSG_LANGS.includes(lang)) return;
  const body = String(fd.get("body") ?? "").trim().slice(0, 1000);
  await asService((q) =>
    !body || fd.get("reset") || body === DEFAULT_TEMPLATES[type][lang]
      ? q("delete from message_templates where type = $1 and language = $2", [type, lang])
      : q("insert into message_templates (type, language, body) values ($1,$2,$3) on conflict (type, language) do update set body = excluded.body, updated_at = now()", [type, lang, body]),
  );
  revalidatePath("/admin");
}
