import { getTranslations } from "next-intl/server";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { BottomNav } from "@/components/BottomNav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const teacher = await requireTeacher();
  const t = await getTranslations("nav");
  const pending = (await asTeacher(teacher.id, (q) => q<{ n: number }>("select count(*)::int as n from sessions where status = 'pending' and starts_at > now()")))[0].n;
  return (
    <>
      <main className="mx-auto min-h-dvh max-w-md px-4 pb-28 pt-5">{children}</main>
      <BottomNav
        items={[
          { key: "today", href: "/today", label: t("today"), badge: pending },
          { key: "calendar", href: "/calendar", label: t("calendar") },
          { key: "students", href: "/students", label: t("students") },
          { key: "money", href: "/money", label: t("money") },
          { key: "settings", href: "/settings", label: t("settings") },
        ]}
      />
    </>
  );
}
