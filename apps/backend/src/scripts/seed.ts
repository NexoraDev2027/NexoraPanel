import "../config.js";
import { createPrismaClient } from "../db.js";
import { seedSystemData } from "../seed-data.js";

const prisma = createPrismaClient();

try {
  await seedSystemData(prisma);
} finally {
  await prisma.$disconnect();
}
