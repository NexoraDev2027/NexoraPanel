import type { PrismaClient } from "./generated/client/client.js";

const permissionDefinitions = [
  { key: "users:read", description: "View customer accounts." },
  { key: "users:manage", description: "Manage customer accounts." },
  { key: "settings:read", description: "View platform settings." },
  { key: "settings:manage", description: "Manage platform settings." },
  { key: "audit:read", description: "View audit events." },
];

export async function seedSystemData(prisma: PrismaClient): Promise<void> {
  await prisma.permission.createMany({
    data: permissionDefinitions,
    skipDuplicates: true,
  });

  const adminRole = await prisma.role.upsert({
    where: { key: "admin" },
    update: { name: "Administrator", isSystem: true },
    create: { key: "admin", name: "Administrator", isSystem: true },
  });
  await prisma.role.upsert({
    where: { key: "user" },
    update: { name: "User", isSystem: true },
    create: { key: "user", name: "User", isSystem: true },
  });

  const permissions = await prisma.permission.findMany({
    where: { key: { in: permissionDefinitions.map(({ key }) => key) } },
    select: { id: true },
  });

  await prisma.rolePermission.createMany({
    data: permissions.map(({ id }) => ({ roleId: adminRole.id, permissionId: id })),
    skipDuplicates: true,
  });
}
