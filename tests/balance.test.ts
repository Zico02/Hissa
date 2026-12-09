import { describe, expect, it } from "vitest";
import { computeBalance, planStatusChange, type BalanceSession } from "@/lib/balance";

const s = (status: BalanceSession["status"], price = 150, pkg: string | null = null): BalanceSession => ({ status, price_mad: price, student_package_id: pkg });

describe("computeBalance", () => {
  it("is zero for a student with nothing", () => {
    expect(computeBalance({ sessions: [], studentPackages: [], payments: [], chargeNoShow: true }).balance).toBe(0);
  });
  it("charges done sessions paid one by one", () => {
    const b = computeBalance({ sessions: [s("done"), s("done", 200)], studentPackages: [], payments: [{ amount_mad: 150 }], chargeNoShow: true });
    expect(b).toMatchObject({ owed: 350, paid: 150, balance: 200 });
  });
  it("never charges upcoming, pending or cancelled sessions", () => {
    const b = computeBalance({ sessions: [s("scheduled"), s("pending"), s("cancelled_student"), s("cancelled_teacher")], studentPackages: [], payments: [], chargeNoShow: true });
    expect(b.balance).toBe(0);
  });
  it("charges a no-show only when the teacher charges no-shows", () => {
    const i = { sessions: [s("no_show")], studentPackages: [], payments: [] };
    expect(computeBalance({ ...i, chargeNoShow: true }).balance).toBe(150);
    expect(computeBalance({ ...i, chargeNoShow: false }).balance).toBe(0);
  });
  it("charges a package once, not its sessions", () => {
    const b = computeBalance({
      sessions: [s("done", 200, "p1"), s("done", 200, "p1"), s("no_show", 200, "p1")],
      studentPackages: [{ price_mad: 1400, status: "active" }], payments: [], chargeNoShow: true,
    });
    expect(b).toMatchObject({ owedSessions: 0, owedPackages: 1400, balance: 1400 });
  });
  it("mixes packages, extra sessions and partial payments", () => {
    const b = computeBalance({
      sessions: [s("done", 200, "p1"), s("done", 200), s("no_show", 200), s("cancelled_student", 200)],
      studentPackages: [{ price_mad: 1400, status: "completed" }, { price_mad: 1400, status: "active" }, { price_mad: 750, status: "cancelled" }],
      payments: [{ amount_mad: 1400 }, { amount_mad: 1000 }], chargeNoShow: true,
    });
    expect(b).toMatchObject({ owedSessions: 400, owedPackages: 2800, paid: 2400, balance: 800 });
  });
  it("goes negative when the student paid in advance", () => {
    expect(computeBalance({ sessions: [s("done")], studentPackages: [], payments: [{ amount_mad: 600 }], chargeNoShow: true }).balance).toBe(-450);
  });
});

describe("planStatusChange", () => {
  const pkg = { id: "p1", sessions_total: 8, sessions_used: 3 };
  it("done takes one session from the active package", () => {
    expect(planStatusChange({ from: "scheduled", to: "done", currentPackageId: null, activePackage: pkg, chargeNoShow: true }))
      .toEqual({ studentPackageId: "p1", delta: { packageId: "p1", by: 1 } });
  });
  it("done without a package is charged on its own", () => {
    expect(planStatusChange({ from: "scheduled", to: "done", currentPackageId: null, activePackage: null, chargeNoShow: true }))
      .toEqual({ studentPackageId: null, delta: null });
  });
  it("does not use a full package", () => {
    expect(planStatusChange({ from: "scheduled", to: "done", currentPackageId: null, activePackage: { ...pkg, sessions_used: 8 }, chargeNoShow: true }).delta).toBeNull();
  });
  it("undoing a done session gives the session back", () => {
    expect(planStatusChange({ from: "done", to: "cancelled_student", currentPackageId: "p1", activePackage: pkg, chargeNoShow: true }))
      .toEqual({ studentPackageId: null, delta: { packageId: "p1", by: -1 } });
  });
  it("done -> no_show keeps the same deduction (no double count)", () => {
    expect(planStatusChange({ from: "done", to: "no_show", currentPackageId: "p1", activePackage: pkg, chargeNoShow: true }))
      .toEqual({ studentPackageId: "p1", delta: null });
  });
  it("no-show does not touch the package when no-shows are free", () => {
    expect(planStatusChange({ from: "scheduled", to: "no_show", currentPackageId: null, activePackage: pkg, chargeNoShow: false }).delta).toBeNull();
  });
  it("cancelling an upcoming session changes nothing", () => {
    expect(planStatusChange({ from: "scheduled", to: "cancelled_teacher", currentPackageId: null, activePackage: pkg, chargeNoShow: true }))
      .toEqual({ studentPackageId: null, delta: null });
  });
});
