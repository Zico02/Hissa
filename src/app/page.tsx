import { redirect } from "next/navigation";
import { getSession, getTeacher, isAdminPhone } from "@/lib/auth";

export default async function Home() {
  const t = await getTeacher();
  if (t) redirect(t.onboarded_at ? "/today" : "/onboarding");
  const s = await getSession();
  if (s && isAdminPhone(s.phone)) redirect("/admin");
  redirect("/login");
}
