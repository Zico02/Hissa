import { redirect } from "next/navigation";
import { requireTeacher } from "@/lib/auth";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { Wizard } from "./Wizard";

export default async function Onboarding() {
  const t = await requireTeacher({ allowNotOnboarded: true });
  if (t.onboarded_at) redirect("/today");
  return (
    <main className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-6">
      <div className="flex justify-end"><LocaleSwitcher /></div>
      <Wizard initial={{ name: t.name, subject: t.subject, city: t.city, bio: t.bio, photo_url: t.photo_url, default_price_mad: t.default_price_mad, session_minutes: t.session_minutes, rules: [] }} />
    </main>
  );
}
