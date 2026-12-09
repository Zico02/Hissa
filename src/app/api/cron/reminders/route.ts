import { NextResponse } from "next/server";
import { runReminderJob } from "@/lib/reminder-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every 5 minutes (vercel.json). Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (process.env.NODE_ENV === "production" || secret) {
    if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runReminderJob(new Date()));
}
