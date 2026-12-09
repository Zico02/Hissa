import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { asService, asTeacher, closeDb } from "@/lib/db";
import { computeBalance } from "@/lib/balance";
import { owing, studentsWithMoney } from "@/lib/queries";
import { seedDemo } from "@/lib/seed";
import ar from "../messages/ar.json";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

afterAll(() => closeDb());

const keys = (o: any, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
const get = (o: any, k: string) => k.split(".").reduce((a, p) => a?.[p], o);

describe("translations", () => {
  it("French, Arabic and English have exactly the same keys", () => {
    expect(keys(ar).sort()).toEqual(keys(fr).sort());
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });
  it("every translation keeps the same {placeholders}", () => {
    // Names of the variables a message uses: {name} and {n, plural, …} both count.
    const ph = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort().join();
    for (const k of keys(fr)) {
      expect(ph(get(ar, k)), `ar:${k}`).toBe(ph(get(fr, k)));
      expect(ph(get(en, k)), `en:${k}`).toBe(ph(get(fr, k)));
    }
  });
  it("every key used in the code exists", () => {
    const missing: string[] = [];
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
    for (const file of walk(path.join(process.cwd(), "src"))) {
      const src = fs.readFileSync(file, "utf8");
      // const t = useTranslations("ns") / await getTranslations("ns") / getTranslations({ namespace: "ns" })
      const ns = new Map<string, string[]>();
      for (const m of src.matchAll(/const (\w+) = (?:await )?(?:useTranslations|getTranslations)\((?:\{[^}]*namespace: )?"?([\w.]*)"?/g)) ns.set(m[1], [...(ns.get(m[1]) ?? []), m[2]]);
      for (const [v, n] of ns) {
        for (const m of src.matchAll(new RegExp(`\\b${v}\\("([\\w.]+)"`, "g"))) {
          if (!n.some((x) => typeof get(fr, x ? `${x}.${m[1]}` : m[1]) === "string")) missing.push(`${path.basename(file)}: ${n.join("|")}.${m[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("demo seed", () => {
  it("creates a guitar teacher with 10 students, 2 packages, a month of sessions, and consistent balances", async () => {
    const now = new Date("2026-12-08T10:00:00Z");
    const { teacherId, freeTeacherId } = await asService((q) => seedDemo(q, now));
    const teacher = (await asService((q) => q<any>("select * from teachers where id = $1", [teacherId])))[0];
    const d = await asTeacher(teacherId, async (q) => ({
      students: await studentsWithMoney(q, teacher),
      packages: await q("select 1 from packages"),
      sessions: await q<any>("select * from sessions"),
      packs: await q<any>("select * from student_packages"),
      payments: await q<any>("select * from payments"),
    }));
    expect(d.students.length).toBe(10);
    expect(d.packages.length).toBe(2);
    expect(d.sessions.length).toBeGreaterThan(45);
    expect(d.payments.length).toBeGreaterThanOrEqual(7);

    // Package counters equal the number of chargeable sessions linked to them.
    for (const p of d.packs) {
      const linked = d.sessions.filter((s: any) => s.student_package_id === p.id);
      expect(linked.length).toBe(p.sessions_used);
      expect(linked.every((s: any) => s.status === "done" || s.status === "no_show")).toBe(true);
    }
    // "Who owes me" equals an independent recomputation, and is sorted by amount.
    const debts = owing(d.students);
    expect(debts.length).toBeGreaterThanOrEqual(3);
    expect(debts.map((s) => s.balance)).toEqual([...debts.map((s) => s.balance)].sort((a, b) => b - a));
    for (const s of d.students) {
      const expected = computeBalance({
        sessions: d.sessions.filter((x: any) => x.student_id === s.id),
        studentPackages: d.packs.filter((x: any) => x.student_id === s.id),
        payments: d.payments.filter((x: any) => x.student_id === s.id),
        chargeNoShow: true,
      }).balance;
      expect(s.balance, s.name).toBe(expected);
    }
    expect(d.students.find((s) => s.name === "Mehdi Chraibi")!.balance).toBe(1400);
    expect(d.students.find((s) => s.name === "Anas Fassi Fihri")!.balance).toBe(-200);
    const rania = d.students.find((s) => s.name === "Rania Alaoui")!;
    expect((rania.pkg_total ?? 0) - (rania.pkg_used ?? 0)).toBe(1); // triggers the renewal alert

    const freeStudents = await asTeacher(freeTeacherId, (q) => q("select 1 from students"));
    expect(freeStudents.length).toBe(5);
  });
});
