import "./src/config.js";
import { defineConfig } from "prisma/config";

const isMigrationCommand = process.argv.includes("migrate");
const databaseUrl = process.env.DATABASE_URL;

if (isMigrationCommand && !databaseUrl) {
  throw new Error("DATABASE_URL must be configured before running database migrations");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx src/scripts/seed.ts",
  },
  datasource: {
    url: databaseUrl ?? "file:./nexora.db",
  },
});
