export type PlanId = "free" | "pro" | "pro_plus";

export interface PlanLimits {
  priceMad: number; maxStudents: number; remindersPerMonth: number;
  packages: boolean; paymentReminders: boolean; dashboard: boolean;
}

export const PLANS: Record<PlanId, PlanLimits> = {
  free:     { priceMad: 0,   maxStudents: 5,        remindersPerMonth: 30,  packages: false, paymentReminders: false, dashboard: false },
  pro:      { priceMad: 99,  maxStudents: Infinity, remindersPerMonth: 300, packages: false, paymentReminders: false, dashboard: false },
  pro_plus: { priceMad: 149, maxStudents: Infinity, remindersPerMonth: 300, packages: true,  paymentReminders: true,  dashboard: true },
};

/** A paid plan past its expiry date behaves as Free (data is kept, limits come back). */
export function effectivePlan(t: { plan: string; plan_expires_at: Date | string | null }, now = new Date()): PlanId {
  const plan = (t.plan in PLANS ? t.plan : "free") as PlanId;
  if (plan === "free") return "free";
  if (t.plan_expires_at && new Date(t.plan_expires_at).getTime() <= now.getTime()) return "free";
  return plan;
}
export const limitsFor = (t: { plan: string; plan_expires_at: Date | string | null }, now = new Date()) => PLANS[effectivePlan(t, now)];

/**
 * Billing seam. MVP = manual virement, an admin flips the plan.
 * To add CMI or Stripe later: implement this interface and call `activatePlan` from its webhook.
 */
export interface BillingProvider {
  name: string;
  createCheckout(teacherId: string, plan: PlanId): Promise<{ redirectUrl: string } | { instructions: "bank_transfer" }>;
}
export const manualBilling: BillingProvider = {
  name: "manual",
  async createCheckout() {
    return { instructions: "bank_transfer" };
  },
};
