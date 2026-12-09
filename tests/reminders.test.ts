import { describe, expect, it } from "vitest";
import { dueReminders } from "@/lib/reminders";
import { generateSlots } from "@/lib/slots";
import { localHm, localYmd, monthRange, tzOffsetMinutes, zonedToUtc } from "@/lib/time";
import { normalizeMoroccanPhone } from "@/lib/phone";
import { formatMad } from "@/lib/money";
import { effectivePlan } from "@/lib/plans";

const H = 3600_000;
const start = new Date("2027-01-12T17:00:00Z"); // Tue 18:00 Casablanca
const sess = (over: Partial<{ created_at: Date; status: string }> = {}) => ({ starts_at: start, created_at: new Date(start.getTime() - 5 * 24 * H), status: "scheduled", ...over });
const at = (msBefore: number) => new Date(start.getTime() - msBefore);

describe("dueReminders", () => {
  it("nothing earlier than 24h before", () => expect(dueReminders(sess(), at(24 * H + 60_000))).toEqual([]));
  it("24h reminder exactly at 24h before", () => expect(dueReminders(sess(), at(24 * H))).toEqual(["reminder_24h"]));
  it("24h reminder still due if the cron was late", () => expect(dueReminders(sess(), at(20 * H))).toEqual(["reminder_24h"]));
  it("24h reminder is dropped once it is too late to be useful", () => expect(dueReminders(sess(), at(11 * H))).toEqual([]));
  it("nothing between the two windows", () => expect(dueReminders(sess(), at(3 * H))).toEqual([]));
  it("2h reminder at 2h before", () => expect(dueReminders(sess(), at(2 * H))).toEqual(["reminder_2h"]));
  it("2h reminder a few minutes late", () => expect(dueReminders(sess(), at(2 * H - 4 * 60_000))).toEqual(["reminder_2h"]));
  it("no 2h reminder in the last half hour", () => expect(dueReminders(sess(), at(0.4 * H))).toEqual([]));
  it("nothing after the session started", () => expect(dueReminders(sess(), at(-1 * H))).toEqual([]));
  it("never the same reminder twice", () => {
    expect(dueReminders(sess(), at(23 * H), new Set(["reminder_24h"]))).toEqual([]);
    expect(dueReminders(sess(), at(1.9 * H), new Set(["reminder_24h", "reminder_2h"]))).toEqual([]);
  });
  it("only scheduled sessions get reminders", () => {
    for (const status of ["pending", "done", "no_show", "cancelled_student", "cancelled_teacher"]) {
      expect(dueReminders(sess({ status }), at(23 * H))).toEqual([]);
    }
  });
  it("booked 20h before: skip the 24h reminder, keep the 2h one", () => {
    const s = sess({ created_at: at(20 * H) });
    expect(dueReminders(s, at(19 * H))).toEqual([]);
    expect(dueReminders(s, at(2 * H))).toEqual(["reminder_2h"]);
  });
  it("booked 1h before: no reminder at all", () => expect(dueReminders(sess({ created_at: at(1 * H) }), at(0.9 * H))).toEqual([]));
  it("every 5-minute tick over two days yields each reminder in a continuous window", () => {
    const hits: Record<string, number[]> = { reminder_24h: [], reminder_2h: [] };
    for (let ms = 48 * H; ms >= -H; ms -= 5 * 60_000) for (const r of dueReminders(sess(), at(ms))) hits[r].push(ms);
    expect(hits.reminder_24h[0]).toBe(24 * H);
    expect(hits.reminder_2h[0]).toBe(2 * H);
  });
});

describe("Africa/Casablanca time (Ramadan clock change)", () => {
  // tzdata: Morocco is UTC+1, moves to UTC+0 on 2027-02-07 and back to UTC+1 on 2027-03-14.
  it("knows the offset on both sides of the change", () => {
    expect(tzOffsetMinutes(new Date("2027-02-05T12:00:00Z"))).toBe(60);
    expect(tzOffsetMinutes(new Date("2027-02-10T12:00:00Z"))).toBe(0);
    expect(tzOffsetMinutes(new Date("2027-03-20T12:00:00Z"))).toBe(60);
  });
  it("18:00 on the wall clock is a different UTC instant during Ramadan", () => {
    expect(zonedToUtc("2027-02-05", "18:00").toISOString()).toBe("2027-02-05T17:00:00.000Z");
    expect(zonedToUtc("2027-02-10", "18:00").toISOString()).toBe("2027-02-10T18:00:00.000Z");
    expect(zonedToUtc("2027-03-15", "18:00").toISOString()).toBe("2027-03-15T17:00:00.000Z");
  });
  it("round-trips", () => {
    for (const d of ["2027-02-06", "2027-02-07", "2027-02-08", "2027-03-13", "2027-03-14", "2027-03-15"]) {
      const u = zonedToUtc(d, "18:00");
      expect(localYmd(u)).toBe(d);
      expect(localHm(u)).toBe("18:00");
    }
  });
  it("a reminder for a Ramadan session fires 24 real hours before the real start", () => {
    const s = { starts_at: zonedToUtc("2027-02-08", "18:00"), created_at: new Date("2027-01-01T00:00:00Z"), status: "scheduled" };
    // 24h before 18:00 (UTC+0) on the 8th is 18:00 UTC on the 7th.
    expect(dueReminders(s, new Date("2027-02-07T17:55:00Z"))).toEqual([]);
    expect(dueReminders(s, new Date("2027-02-07T18:00:00Z"))).toEqual(["reminder_24h"]);
  });
  it("month boundaries follow local time", () => {
    expect(monthRange(new Date("2027-01-31T23:30:00Z")).ymd).toBe("2027-02-01"); // already Feb 1st, 00:30 in Casablanca
    expect(monthRange(new Date("2027-02-15T12:00:00Z")).from.toISOString()).toBe("2027-01-31T23:00:00.000Z");
  });
});

describe("generateSlots", () => {
  const rules = [{ weekday: 1, start_time: "17:00:00", end_time: "21:00:00" }, { weekday: 3, start_time: "17:00:00", end_time: "19:00:00" }];
  const now = new Date("2027-02-01T08:00:00Z"); // Monday 09:00 local
  it("builds slots from the weekly rules for 14 days", () => {
    const slots = generateSlots({ rules, busy: [], sessionMinutes: 60, now });
    expect(slots.length).toBe(4 * 2 + 2 * 2);
    expect(slots[0]).toMatchObject({ ymd: "2027-02-01", hm: "17:00" });
  });
  it("removes booked slots and slots that start too soon", () => {
    const busy = [{ starts_at: zonedToUtc("2027-02-01", "18:00"), ends_at: zonedToUtc("2027-02-01", "19:00") }];
    const slots = generateSlots({ rules, busy, sessionMinutes: 60, now: new Date("2027-02-01T15:30:00Z") });
    const first = slots.filter((s) => s.ymd === "2027-02-01").map((s) => s.hm);
    expect(first).toEqual(["19:00", "20:00"]); // 17:00 is < 2h away, 18:00 is taken
  });
  it("keeps the same wall-clock hours across the Ramadan change", () => {
    const slots = generateSlots({ rules, busy: [], sessionMinutes: 60, now });
    expect(slots.find((s) => s.ymd === "2027-02-01")!.start.toISOString()).toBe("2027-02-01T16:00:00.000Z");
    expect(slots.find((s) => s.ymd === "2027-02-08")!.start.toISOString()).toBe("2027-02-08T17:00:00.000Z");
  });
});

describe("Morocco formats", () => {
  it("normalizes phone numbers to E.164", () => {
    for (const v of ["0649123456", "06 49 12 34 56", "+212649123456", "+212 6 49 12 34 56", "00212649123456", "212649123456", "649123456", "06-49-12-34-56", "+2120649123456"]) {
      expect(normalizeMoroccanPhone(v)).toBe("+212649123456");
    }
    expect(normalizeMoroccanPhone("0712345678")).toBe("+212712345678");
  });
  it("rejects landlines, short and foreign numbers", () => {
    for (const v of ["0522123456", "064912345", "06491234567", "+33612345678", "", "abc"]) expect(normalizeMoroccanPhone(v)).toBeNull();
  });
  it("formats MAD with a space as thousands separator", () => {
    expect(formatMad(1400).replace(/ /g, " ")).toBe("1 400 MAD");
    expect(formatMad(99).replace(/ /g, " ")).toBe("99 MAD");
    expect(formatMad(1234567).replace(/ /g, " ")).toBe("1 234 567 MAD");
  });
  it("an expired paid plan falls back to free", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    expect(effectivePlan({ plan: "pro", plan_expires_at: new Date("2027-02-01") }, now)).toBe("pro");
    expect(effectivePlan({ plan: "pro_plus", plan_expires_at: new Date("2027-01-01") }, now)).toBe("free");
    expect(effectivePlan({ plan: "pro", plan_expires_at: null }, now)).toBe("pro");
  });
});
