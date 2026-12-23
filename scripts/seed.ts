import { seedDatabase } from "../src/db/seed";
import { closeDb } from "../src/db";

async function main() {
  const report = await seedDatabase();
  console.log("=== Twiggy Genie Seed Report ===");
  console.log(`Restaurants seeded: ${report.restaurantsSeeded}`);
  console.log(`Dishes seeded: ${report.dishesSeeded}`);
  console.log(`Suspicious descriptions flagged: ${report.suspiciousRestaurants.length}`);
  for (const s of report.suspiciousRestaurants) {
    console.log(`  - ${s.id} (${s.name}): ${s.reasons.join(", ")}`);
  }
  console.log(`Rejected dishes: ${report.rejectedDishes.length}`);
  for (const r of report.rejectedDishes) {
    console.log(`  - ${r.id}: ${r.reason}`);
  }
  console.log(`Odd rows / notes: ${report.oddRows.length}`);
  for (const o of report.oddRows) {
    console.log(`  - ${o}`);
  }
  await closeDb();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
