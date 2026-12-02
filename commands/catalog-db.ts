import { migrateDatabase } from "@/db/migrate";

if (process.argv[2] !== "migrate") {
  throw new Error("Usage: pnpm run db:migrate");
}
migrateDatabase();
console.log("Database migrations complete");
