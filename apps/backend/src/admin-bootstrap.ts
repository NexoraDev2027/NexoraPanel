import { Prisma } from "./generated/client/client.js";
import type { PrismaClient } from "./generated/client/client.js";
import { hashPassword } from "./password.js";
import { z } from "zod";

export async function createInitialAdmin(
  prisma: PrismaClient,
  emailInput: string,
  password: string,
): Promise<{ id: string; email: string }> {
  const email = emailInput.trim().toLowerCase();
  if (email.length > 320 || !z.email().safeParse(email).success) {
    throw new Error("BOOTSTRAP_ADMIN_EMAIL must be a valid email address");
  }
  if (password.length < 12 || password.length > 128) {
    throw new Error("The administrator password must contain between 12 and 128 characters");
  }

  const passwordHash = await hashPassword(password);
  return prisma.$transaction(
    async (transaction) => {
      const existingAdminCount = await transaction.userRole.count({
        where: { role: { key: "admin" } },
      });

      if (existingAdminCount > 0) {
        throw new Error("An administrator already exists; refusing to create another bootstrap account");
      }

      const user = await transaction.user.create({
        data: {
          email,
          passwordHash,
          roles: { create: { role: { connect: { key: "admin" } } } },
        },
        select: { id: true, email: true },
      });
      await transaction.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "admin.bootstrap",
          resourceType: "User",
          resourceId: user.id,
        },
      });
      return user;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
