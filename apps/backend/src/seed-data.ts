import type { PrismaClient } from "./generated/client/client.js";

const permissionDefinitions = [
  { key: "users:read", description: "View customer accounts." },
  { key: "users:manage", description: "Manage customer accounts." },
  { key: "settings:read", description: "View platform settings." },
  { key: "settings:manage", description: "Manage platform settings." },
  { key: "audit:read", description: "View audit events." },
  { key: "nodes:read", description: "View hosting nodes." },
  { key: "nodes:manage", description: "Register nodes and run node health checks." },
  { key: "integrations:manage", description: "Configure and check the Pterodactyl Panel integration." },
];

export async function seedSystemData(prisma: PrismaClient): Promise<void> {
  for (const permission of permissionDefinitions) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: { description: permission.description },
      create: permission,
    });
  }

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

  for (const permission of permissions) {
    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: { roleId: adminRole.id, permissionId: permission.id },
      },
      update: {},
      create: { roleId: adminRole.id, permissionId: permission.id },
    });
  }
}
