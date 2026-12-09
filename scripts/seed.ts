/**
 * npm run db:seed
 * Re-creates the demo teachers (their old rows are replaced, nothing else is touched).
 * With the embedded dev database, stop `npm run dev` first: only one process can open it.
 */
import { asService, closeDb, getDriver, migrate } from "../src/lib/db";
import { DEMO_FREE_TEACHER_PHONE, DEMO_TEACHER_PHONE, seedDemo } from "../src/lib/seed";

(async () => {
  await migrate(await getDriver());
  await asService((q) => seedDemo(q));
  console.log(`Seeded. Log in with ${DEMO_TEACHER_PHONE} (Pro+ guitar teacher) or ${DEMO_FREE_TEACHER_PHONE} (Free plan, at the limit).`);
  await closeDb();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
