/**
 * Which reminders are due for a session right now. Pure, so it is easy to test.
 *
 * Each reminder has a window that opens `lead` before the session and stays open for
 * `grace`. The cron runs every 5 minutes; the grace period means a late or failed run
 * still sends the reminder, and the unique index on messages(session_id, type) means
 * two overlapping runs can never send it twice.
 */
export type ReminderType = "reminder_24h" | "reminder_2h";

const H = 3600_000;
export const REMINDER_WINDOWS: Record<ReminderType, { lead: number; grace: number }> = {
  reminder_24h: { lead: 24 * H, grace: 12 * H },
  reminder_2h: { lead: 2 * H, grace: 1.5 * H },
};
export const MAX_LEAD_MS = 24 * H;

export function dueReminders(
  session: { starts_at: Date; created_at: Date; status: string },
  now: Date,
  alreadyHandled: ReadonlySet<string> = new Set(),
): ReminderType[] {
  if (session.status !== "scheduled") return [];
  const out: ReminderType[] = [];
  for (const type of Object.keys(REMINDER_WINDOWS) as ReminderType[]) {
    const { lead, grace } = REMINDER_WINDOWS[type];
    const opens = session.starts_at.getTime() - lead;
    const t = now.getTime();
    if (t < opens || t >= opens + grace) continue;
    // Booked after the window opened (e.g. booked 20h before): the student just got a
    // confirmation, so skip this reminder; the next one still goes out.
    if (session.created_at.getTime() > opens) continue;
    if (alreadyHandled.has(type)) continue;
    out.push(type);
  }
  return out;
}
