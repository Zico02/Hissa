import type { SessionStatus } from "./balance";
import type { MsgLang } from "./messaging/templates";

export interface Teacher {
  id: string; name: string; slug: string | null; phone: string; email: string | null;
  subject: string; bio: string; photo_url: string | null; city: string;
  default_price_mad: number; session_minutes: number; language: "fr" | "ar" | "en";
  plan: string; plan_expires_at: Date | null; auto_accept: boolean; charge_no_show: boolean;
  onboarded_at: Date | null; created_at: Date;
}
export interface Student {
  id: string; teacher_id: string; name: string; whatsapp_phone: string; parent_name: string | null;
  language: MsgLang; notes: string | null; archived_at: Date | null; created_at: Date;
}
export interface SessionRow {
  id: string; teacher_id: string; student_id: string; starts_at: Date; ends_at: Date; status: SessionStatus;
  price_mad: number; student_package_id: string | null; requested_package_id: string | null;
  recurring_rule_id: string | null; created_via: string; public_token: string; confirmed_at: Date | null; created_at: Date;
}
export interface SessionWithStudent extends SessionRow { student_name: string; whatsapp_phone: string }
export interface StudentPackage {
  id: string; student_id: string; package_id: string | null; name: string; sessions_total: number;
  sessions_used: number; price_mad: number; purchased_at: Date; status: "active" | "completed" | "cancelled";
}
export interface PackageRow { id: string; name: string; session_count: number; price_mad: number; active: boolean }
export interface Payment { id: string; student_id: string; amount_mad: number; method: string; paid_at: Date; note: string | null }
