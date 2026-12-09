/**
 * The money rules. Kept pure (no database) so they can be tested exhaustively.
 *
 *   owed    = price of every package sold (not cancelled)
 *           + price of every chargeable session that was NOT paid for by a package
 *   balance = owed - payments received        (> 0: the student owes the teacher)
 *
 * A session is chargeable when it is Done, or a No-show and the teacher charges no-shows.
 * Cancelled, pending and upcoming sessions never cost anything.
 */
export type SessionStatus = "pending" | "scheduled" | "done" | "no_show" | "cancelled_student" | "cancelled_teacher";

export interface BalanceSession { status: SessionStatus; price_mad: number; student_package_id: string | null }
export interface BalancePackage { price_mad: number; status: "active" | "completed" | "cancelled" }
export interface BalancePayment { amount_mad: number }

export function isChargeable(status: SessionStatus, chargeNoShow: boolean): boolean {
  return status === "done" || (status === "no_show" && chargeNoShow);
}

export function computeBalance(i: {
  sessions: BalanceSession[]; studentPackages: BalancePackage[]; payments: BalancePayment[]; chargeNoShow: boolean;
}) {
  const owedSessions = i.sessions
    .filter((s) => isChargeable(s.status, i.chargeNoShow) && !s.student_package_id)
    .reduce((a, s) => a + s.price_mad, 0);
  const owedPackages = i.studentPackages.filter((p) => p.status !== "cancelled").reduce((a, p) => a + p.price_mad, 0);
  const paid = i.payments.reduce((a, p) => a + p.amount_mad, 0);
  return { owedSessions, owedPackages, owed: owedSessions + owedPackages, paid, balance: owedSessions + owedPackages - paid };
}

export interface ActivePackage { id: string; sessions_total: number; sessions_used: number }

/**
 * What must happen to package counters when a session moves from one status to another.
 * - becoming chargeable: take one session from the active package, if there is room
 * - no longer chargeable (teacher fixes a mistake): give the session back
 */
export function planStatusChange(i: {
  from: SessionStatus; to: SessionStatus; currentPackageId: string | null;
  activePackage: ActivePackage | null; chargeNoShow: boolean;
}): { studentPackageId: string | null; delta: { packageId: string; by: 1 | -1 } | null } {
  const was = isChargeable(i.from, i.chargeNoShow);
  const will = isChargeable(i.to, i.chargeNoShow);
  if (will && !was && !i.currentPackageId) {
    const p = i.activePackage;
    if (p && p.sessions_used < p.sessions_total) return { studentPackageId: p.id, delta: { packageId: p.id, by: 1 } };
    return { studentPackageId: null, delta: null };
  }
  if (!will && i.currentPackageId) {
    return { studentPackageId: null, delta: was ? { packageId: i.currentPackageId, by: -1 } : null };
  }
  return { studentPackageId: i.currentPackageId, delta: null };
}
