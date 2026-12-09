import { migrateDatabase } from "@/db/migrate";

migrateDatabase();
console.log("Database migrations complete");
