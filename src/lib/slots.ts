import { addDaysYmd, hmToMin, localHm, localYmd, minToHm, weekdayOfYmd, zonedToUtc } from "./time";

export interface Rule { weekday: number; start_time: string; end_time: string }
export interface Busy { starts_at: Date; ends_at: Date }
export interface Slot { start: Date; end: Date; ymd: string; hm: string }

/** Open slots for the public page: availability rules minus booked sessions, in Casablanca time. */
export function generateSlots(o: {
  rules: Rule[]; busy: Busy[]; sessionMinutes: number; now: Date; days?: number; minLeadMinutes?: number;
}): Slot[] {
  const days = o.days ?? 14;
  const earliest = o.now.getTime() + (o.minLeadMinutes ?? 120) * 60000;
  const today = localYmd(o.now);
  const out: Slot[] = [];
  for (let i = 0; i < days; i++) {
    const ymd = addDaysYmd(today, i);
    const wd = weekdayOfYmd(ymd);
    for (const r of o.rules.filter((r) => r.weekday === wd)) {
      const endMin = hmToMin(r.end_time);
      for (let t = hmToMin(r.start_time); t + o.sessionMinutes <= endMin; t += o.sessionMinutes) {
        const hm = minToHm(t);
        const start = zonedToUtc(ymd, hm);
        if (localHm(start) !== hm) continue; // wall-clock time skipped by a clock change
        const end = new Date(start.getTime() + o.sessionMinutes * 60000);
        if (start.getTime() < earliest) continue;
        if (o.busy.some((b) => b.starts_at < end && b.ends_at > start)) continue;
        if (out.some((s) => s.start.getTime() === start.getTime())) continue;
        out.push({ start, end, ymd, hm });
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
