import "../config.js";
import { createPrismaClient } from "../db.js";
import { createInitialAdmin } from "../admin-bootstrap.js";

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

if (!email || !password) {
  throw new Error("BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be set");
}

const prisma = createPrismaClient();

try {
  const admin = await createInitialAdmin(prisma, email, password);

  console.log(`Created initial administrator ${admin.email} (${admin.id}).`);
} finally {
  await prisma.$disconnect();
}
