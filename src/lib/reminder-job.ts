import { asService } from "./db";
import { buildMessage, countBillable, getMessaging, loadTemplate } from "./messaging";
import type { MsgLang } from "./messaging/templates";
import { limitsFor } from "./plans";
import { dueReminders, MAX_LEAD_MS } from "./reminders";
import { materializeRecurring, messageVars } from "./service";
import { monthRange } from "./time";

/**
 * Called every 5 minutes. For each scheduled session in the next 24h:
 *   1. work out which reminder (24h / 2h) is due,
 *   2. CLAIM it by inserting the messages row; a unique index makes the insert a no-op
 *      if any other run already claimed it, so a reminder is sent at most once,
 *   3. send, then record sent / failed. A failed send is not retried automatically:
 *      one missed reminder is better than a student getting the same message twice.
 */
export async function runReminderJob(now = new Date()) {
  const stats = { sent: 0, failed: 0, skippedQuota: 0, recurringCreated: 0 };
  const messaging = getMessaging();

  const rows = await asService((q) =>
    q<any>(
      `select s.id, s.teacher_id, s.student_id, s.starts_at, s.created_at, s.status, s.public_token,
              st.name as student_name, st.whatsapp_phone, st.language as student_lang,
              t.name as teacher_name, t.plan, t.plan_expires_at,
              coalesce((select string_agg(m.type, ',') from messages m
                        where m.session_id = s.id and m.type in ('reminder_24h','reminder_2h')), '') as handled
       from sessions s join students st on st.id = s.student_id join teachers t on t.id = s.teacher_id
       where s.status = 'scheduled' and s.starts_at > $1::timestamptz and s.starts_at <= $2::timestamptz
       order by s.starts_at`,
      [now.toISOString(), new Date(now.getTime() + MAX_LEAD_MS).toISOString()],
    ),
  );

  for (const r of rows) {
    const handled = new Set<string>(String(r.handled).split(",").filter(Boolean));
    for (const type of dueReminders(r, now, handled)) {
      const lang = r.student_lang as MsgLang;
      const claim = await asService(async (q) => {
        const used = await countBillable(q, r.teacher_id, monthRange(now).from);
        const overQuota = used >= limitsFor(r, now).remindersPerMonth;
        const body = await loadTemplate(q, type, lang);
        const msg = buildMessage(type, lang, body, r.whatsapp_phone, messageVars({ name: r.teacher_name }, { name: r.student_name, language: lang }, r));
        const ins = await q<{ id: string }>(
          `insert into messages (teacher_id, student_id, session_id, type, status, body, billable, provider)
           values ($1,$2,$3,$4,$5,$6,true,$7)
           on conflict (session_id, type) where type in ('reminder_24h','reminder_2h') do nothing
           returning id`,
          [r.teacher_id, r.student_id, r.id, type, overQuota ? "skipped_quota" : "pending", msg.body, messaging.name],
        );
        return ins[0] ? { id: ins[0].id, overQuota, msg } : null;
      });
      if (!claim) continue; // another run got there first
      if (claim.overQuota) {
        stats.skippedQuota++;
        continue;
      }
      try {
        const res = await messaging.send(claim.msg);
        await asService((q) => q("update messages set status = 'sent', sent_at = now(), provider_message_id = $2 where id = $1", [claim.id, res.providerMessageId]));
        stats.sent++;
      } catch (e) {
        console.error("reminder send failed", r.id, type, e);
        await asService((q) => q("update messages set status = 'failed' where id = $1", [claim.id]));
        stats.failed++;
      }
    }
  }

  // Once an hour, keep weekly recurring sessions booked 8 weeks ahead.
  if (now.getUTCMinutes() < 5) {
    stats.recurringCreated = await asService(async (q) => {
      let n = 0;
      for (const rule of await q<any>("select * from recurring_rules where active")) n += await materializeRecurring(q, rule, now);
      return n;
    });
  }
  return stats;
}
