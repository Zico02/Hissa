export type MessageType = "confirmation" | "reminder_24h" | "reminder_2h" | "renewal" | "payment_reminder";
export type MsgLang = "fr" | "ar" | "en" | "ary";

export const MESSAGE_TYPES: MessageType[] = ["confirmation", "reminder_24h", "reminder_2h", "renewal", "payment_reminder"];
export const MSG_LANGS: MsgLang[] = ["fr", "ar", "en", "ary"];

/** Placeholders, in the order they are passed to a WhatsApp template ({{1}}, {{2}}, …). */
export const TEMPLATE_VARS: Record<MessageType, string[]> = {
  confirmation: ["student", "teacher", "date", "time", "link"],
  reminder_24h: ["student", "teacher", "date", "time", "link"],
  reminder_2h: ["student", "teacher", "time", "link"],
  renewal: ["student", "teacher", "remaining"],
  payment_reminder: ["student", "teacher", "amount"],
};

export const DEFAULT_TEMPLATES: Record<MessageType, Record<MsgLang, string>> = {
  confirmation: {
    fr: "Bonjour {student}, votre séance avec {teacher} est réservée pour {date} à {time}. Gérer la séance : {link}",
    ar: "مرحبا {student}، تم حجز حصتك مع {teacher} يوم {date} على الساعة {time}. لتدبير الحصة: {link}",
    en: "Hi {student}, your session with {teacher} is booked for {date} at {time}. Manage it here: {link}",
    ary: "Salam {student}, l7ssa dyalk m3a {teacher} tsjjlat nhar {date} m3a {time}. Ila bghiti tbddel chi 7aja: {link}",
  },
  reminder_24h: {
    fr: "Bonjour {student}, rappel : séance avec {teacher} demain ({date}) à {time}. Confirmer ou annuler : {link}",
    ar: "مرحبا {student}، تذكير: حصتك مع {teacher} غدا ({date}) على الساعة {time}. للتأكيد أو الإلغاء: {link}",
    en: "Hi {student}, reminder: your session with {teacher} is tomorrow ({date}) at {time}. Confirm or cancel: {link}",
    ary: "Salam {student}, tfakar l7ssa dyalk m3a {teacher} ghda ({date}) m3a {time}. Confirmi wla annuli mn hna: {link}",
  },
  reminder_2h: {
    fr: "Bonjour {student}, votre séance avec {teacher} commence à {time}, dans 2 heures. Un empêchement ? {link}",
    ar: "مرحبا {student}، حصتك مع {teacher} ستبدأ على الساعة {time}، بعد ساعتين. طرأ طارئ؟ {link}",
    en: "Hi {student}, your session with {teacher} starts at {time}, in 2 hours. Can't make it? {link}",
    ary: "Salam {student}, l7ssa dyalk m3a {teacher} ghatbda m3a {time}, mn daba sa3tayn. Ila ma9ddertich tji: {link}",
  },
  renewal: {
    fr: "Bonjour {student}, il vous reste {remaining} séance dans votre forfait. Souhaitez-vous le renouveler ? Merci, {teacher}",
    ar: "مرحبا {student}، بقيت لك {remaining} حصة في باقتك. هل تود تجديدها؟ شكرا، {teacher}",
    en: "Hi {student}, you have {remaining} session left in your package. Would you like to renew it? Thanks, {teacher}",
    ary: "Salam {student}, b9at lik {remaining} 7ssa f lforfait dyalk. Wach bghiti tjeddo? Choukran, {teacher}",
  },
  payment_reminder: {
    fr: "Bonjour {student}, petit rappel : il reste {amount} à régler pour nos séances. Espèces ou virement, comme vous préférez. Merci ! {teacher}",
    ar: "مرحبا {student}، تذكير بسيط: بقي مبلغ {amount} لتسوية حصصنا. نقدا أو عبر تحويل بنكي كما تفضل. شكرا! {teacher}",
    en: "Hi {student}, a gentle reminder: {amount} is still due for our sessions. Cash or bank transfer, whichever suits you. Thank you! {teacher}",
    ary: "Salam {student}, ghir tfkira sghira: ba9i {amount} dyal l7ssas. Cash wla virement, kif ma bghiti. Choukran! {teacher}",
  },
};

export function renderTemplate(body: string, vars: Record<string, string | number>): string {
  return body.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
