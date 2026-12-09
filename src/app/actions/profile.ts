"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireTeacher } from "@/lib/auth";
import { asService, asTeacher } from "@/lib/db";
import { randomSuffix, slugify } from "@/lib/slug";
import { isHm } from "@/lib/time";

export type ProfileState = { error?: string; saved?: boolean };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n) || 0));

export async function saveProfileAction(_: ProfileState, fd: FormData): Promise<ProfileState> {
  const teacher = await requireTeacher({ allowNotOnboarded: true });
  const mode = fd.get("mode") === "onboarding" ? "onboarding" : "settings";
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const subject = String(fd.get("subject") ?? "").trim().slice(0, 60);
  if (!name || !subject) return { error: "required" };

  const rules: { wd: number; start: string; end: string }[] = [];
  for (let wd = 0; wd < 7; wd++) {
    if (!fd.get(`av_${wd}_on`)) continue;
    const start = String(fd.get(`av_${wd}_start`)), end = String(fd.get(`av_${wd}_end`));
    if (!isHm(start) || !isHm(end) || end <= start) return { error: "badHours" };
    rules.push({ wd, start, end });
  }
  if (mode === "onboarding" && rules.length === 0) return { error: "noAvailability" };

  const photo = String(fd.get("photo") ?? "");
  const photoUrl = photo.startsWith("data:image/") && photo.length < 200_000 ? photo : photo === "" ? null : teacher.photo_url;

  let slug = teacher.slug;
  if (!slug) {
    const base = slugify(name) || "prof";
    slug = base;
    // Slug uniqueness spans all teachers, so this one lookup needs service access.
    while ((await asService((q) => q("select 1 from teachers where slug = $1", [slug]))).length) slug = `${base}-${randomSuffix()}`;
  }

  await asTeacher(teacher.id, async (q) => {
    await q(
      `update teachers set name=$1, subject=$2, city=$3, bio=$4, photo_url=$5, default_price_mad=$6, session_minutes=$7, slug=$8,
         auto_accept=$9, charge_no_show=$10, onboarded_at = coalesce(onboarded_at, now())`,
      [name, subject, String(fd.get("city") ?? "").trim().slice(0, 60), String(fd.get("bio") ?? "").trim().slice(0, 400), photoUrl,
       clamp(Number(fd.get("price")), 0, 100000), clamp(Number(fd.get("minutes")), 15, 240), slug,
       mode === "onboarding" ? true : fd.get("auto_accept") === "on", mode === "onboarding" ? true : fd.get("charge_no_show") === "on"],
    );
    await q("delete from availability_rules");
    for (const r of rules) await q("insert into availability_rules (teacher_id, weekday, start_time, end_time) values ($1,$2,$3::time,$4::time)", [teacher.id, r.wd, r.start, r.end]);
  });
  if (mode === "onboarding") redirect("/today?welcome=1");
  revalidatePath("/", "layout");
  return { saved: true };
}
