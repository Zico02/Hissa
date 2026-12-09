import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { saveStudentAction } from "@/app/actions/teacher";
import { requireTeacher } from "@/lib/auth";
import { asTeacher } from "@/lib/db";
import { formatMad } from "@/lib/money";
import { limitsFor } from "@/lib/plans";
import { studentsWithMoney, type StudentView } from "@/lib/queries";
import { FormError, PageHeader, UpgradePrompt } from "@/components/Bits";
import { StudentFields } from "@/components/StudentFields";
import { Avatar, Empty } from "@/components/ui";

export default async function Students({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const sp = await searchParams;
  const teacher = await requireTeacher();
  const t = await getTranslations("students");
  const locale = await getLocale();
  const all = await asTeacher(teacher.id, (q) => studentsWithMoney(q, teacher));
  const active = all.filter((s) => !s.archived_at), archived = all.filter((s) => s.archived_at);
  const max = limitsFor(teacher).maxStudents;
  const full = active.length >= max;

  const Row = ({ s }: { s: StudentView }) => (
    <Link href={`/students/${s.id}`} className="flex min-h-16 items-center gap-3 border-b border-line px-3 py-2 last:border-0">
      <Avatar name={s.name} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{s.name}</p>
        <p className="truncate text-sm text-muted">
          {s.pkg_id ? t("pkgLeft", { left: (s.pkg_total ?? 0) - (s.pkg_used ?? 0), total: s.pkg_total ?? 0 }) : t("perSession")}
        </p>
      </div>
      {s.balance > 0 && <span className="chip bg-clay-soft text-clay">{formatMad(s.balance, locale)}</span>}
      {s.balance < 0 && <span className="chip bg-brand-soft text-brand-dark">+{formatMad(-s.balance, locale)}</span>}
      <span className="text-muted rtl:rotate-180" aria-hidden>›</span>
    </Link>
  );

  return (
    <>
      <PageHeader title={t("title")} sub={Number.isFinite(max) ? t("countOf", { n: active.length, max }) : t("count", { n: active.length })} />
      <FormError e={sp.e} />
      {full ? <div className="mb-4"><UpgradePrompt feature="students" /></div> : (
        <details className="card mb-4 p-0" open={active.length === 0}>
          <summary className="flex min-h-14 items-center justify-center gap-2 font-semibold text-brand">+ {t("add")}</summary>
          <form action={saveStudentAction} className="space-y-3 border-t border-line p-4">
            <StudentFields />
            <button className="btn-primary w-full">{t("save")}</button>
          </form>
        </details>
      )}
      {active.length === 0 ? <Empty>{t("empty")}</Empty> : <div className="card p-0">{active.map((s) => <Row key={s.id} s={s} />)}</div>}
      {archived.length > 0 && (
        <details className="mt-6">
          <summary className="section-title">{t("archived", { n: archived.length })}</summary>
          <div className="card p-0 opacity-70">{archived.map((s) => <Row key={s.id} s={s} />)}</div>
        </details>
      )}
    </>
  );
}
