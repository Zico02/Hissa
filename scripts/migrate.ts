import { getDriver, migrate, closeDb } from "../src/lib/db";

(async () => {
  const d = await getDriver();
  await migrate(d);
  console.log("Migrations applied.");
  await closeDb();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
