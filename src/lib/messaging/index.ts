import type { Q } from "../db";
import { DEFAULT_TEMPLATES, TEMPLATE_VARS, renderTemplate, type MessageType, type MsgLang } from "./templates";

export interface OutboundMessage {
  to: string; // E.164
  body: string; // fully rendered text
  /** Meta only delivers business-initiated messages through pre-approved templates. */
  template?: { name: string; languageCode: string; params: string[] };
}
export interface SendResult { providerMessageId: string | null }

/** The seam for swapping providers (Twilio, SMS fallback…): implement this and register it in getMessaging(). */
export interface MessagingService {
  readonly name: string;
  send(msg: OutboundMessage): Promise<SendResult>;
}

/** Dev / no-credentials provider: prints the message instead of sending it. Costs nothing. */
export class ConsoleMessaging implements MessagingService {
  readonly name = "console";
  async send(msg: OutboundMessage): Promise<SendResult> {
    console.log(`[whatsapp:console] -> ${msg.to}\n  ${msg.body}`);
    return { providerMessageId: null };
  }
}

/** WhatsApp Business Cloud API (Meta). */
export class WhatsAppCloudMessaging implements MessagingService {
  readonly name = "whatsapp_cloud";
  constructor(private token: string, private phoneId: string, private apiVersion = "v21.0") {}
  async send(msg: OutboundMessage): Promise<SendResult> {
    const payload = msg.template
      ? {
          messaging_product: "whatsapp", to: msg.to.replace(/^\+/, ""), type: "template",
          template: {
            name: msg.template.name, language: { code: msg.template.languageCode },
            components: [{ type: "body", parameters: msg.template.params.map((text) => ({ type: "text", text })) }],
          },
        }
      : { messaging_product: "whatsapp", to: msg.to.replace(/^\+/, ""), type: "text", text: { body: msg.body } };
    const res = await fetch(`https://graph.facebook.com/${this.apiVersion}/${this.phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${json?.error?.message ?? "unknown error"}`);
    return { providerMessageId: json?.messages?.[0]?.id ?? null };
  }
}

let override: MessagingService | null = null;
/** Tests inject a fake provider here. */
export function setMessagingForTests(m: MessagingService | null) {
  override = m;
}
export function getMessaging(): MessagingService {
  if (override) return override;
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_ID } = process.env;
  if (WHATSAPP_TOKEN && WHATSAPP_PHONE_ID) return new WhatsAppCloudMessaging(WHATSAPP_TOKEN, WHATSAPP_PHONE_ID);
  return new ConsoleMessaging();
}

// Meta has no language code for Darija; register the Darija templates under "fr".
const META_LANG: Record<MsgLang, string> = { fr: "fr", ar: "ar", en: "en", ary: "fr" };

export async function loadTemplate(q: Q, type: MessageType, lang: MsgLang): Promise<string> {
  const rows = await q<{ body: string }>("select body from message_templates where type = $1 and language = $2", [type, lang]);
  return rows[0]?.body ?? DEFAULT_TEMPLATES[type][lang] ?? DEFAULT_TEMPLATES[type].fr;
}

export function buildMessage(type: MessageType, lang: MsgLang, body: string, to: string, vars: Record<string, string | number>): OutboundMessage {
  return {
    to,
    body: renderTemplate(body, vars),
    template: { name: `hissa_${type}_${lang}`, languageCode: META_LANG[lang], params: TEMPLATE_VARS[type].map((k) => String(vars[k] ?? "")) },
  };
}

/** Billable messages (confirmations + reminders) recorded for this teacher since `since`. */
export async function countBillable(q: Q, teacherId: string, since: Date): Promise<number> {
  const r = await q<{ n: number }>(
    "select count(*)::int as n from messages where teacher_id = $1 and billable and status in ('pending','sent') and created_at >= $2::timestamptz",
    [teacherId, since.toISOString()],
  );
  return r[0].n;
}
