import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createApp } from "./app.js";
import { createPrismaClient } from "./db.js";
import { hashPassword } from "./password.js";
import { seedSystemData } from "./seed-data.js";
import { decryptWingsToken } from "./wings-credentials.js";

const prisma = createPrismaClient();
const suffix = randomUUID();
const adminEmail = `nodes-admin-${suffix}@example.test`;
const userEmail = `nodes-user-${suffix}@example.test`;
const password = "Node-management-test-password-82";
const origin = "http://localhost:3000";
const encryptionKey = Buffer.alloc(32, 17).toString("base64");
let app: FastifyInstance;
let nodeId: string;
let failHealthCheck = false;
let lastAuthorization = "";

const wingsFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : input.toString();
  lastAuthorization = new Headers(init?.headers).get("authorization") ?? "";
  assert.equal(new URL(url).pathname, "/api/system");
  if (failHealthCheck) {
    return new Response("unavailable", { status: 503 });
  }
  return new Response(JSON.stringify({
    architecture: "amd64",
    cpu_count: 8,
    kernel_version: "test-kernel",
    os: "linux",
    version: "1.12.0",
  }), { status: 200, headers: { "content-type": "application/json" } });
};

function cookieValue(response: { headers: { "set-cookie"?: string | string[] } }, name: string): string {
  const raw = response.headers["set-cookie"];
  const values = Array.isArray(raw) ? raw : [raw];
  const cookie = values.find((value) => typeof value === "string" && value.startsWith(`${name}=`));
  assert.equal(typeof cookie, "string", `Expected ${name} cookie`);
  return String(cookie).split(";", 1)[0].slice(name.length + 1);
}

before(async () => {
  await prisma.$connect();
  await seedSystemData(prisma);
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { key: "admin" } });
  const userRole = await prisma.role.findUniqueOrThrow({ where: { key: "user" } });
  const passwordHash = await hashPassword(password);
  await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash,
      roles: { create: { role: { connect: { id: adminRole.id } } } },
    },
  });
  await prisma.user.create({
    data: {
      email: userEmail,
      passwordHash,
      roles: { create: { role: { connect: { id: userRole.id } } } },
    },
  });

  app = createApp({
    prisma,
    registrationEnabled: false,
    publicAppOrigin: origin,
    secureCookies: false,
    wingsEncryptionKey: encryptionKey,
    wingsFetch,
  });
  await app.ready();
});

after(async () => {
  if (app) {
    await app.close();
  }
  if (nodeId) {
    await prisma.node.deleteMany({ where: { id: nodeId } });
  }
  const userIds = await prisma.user.findMany({
    where: { email: { in: [adminEmail, userEmail] } },
    select: { id: true },
  });
  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds.map(({ id }) => id) } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds.map(({ id }) => id) } } });
  }
  await prisma.$disconnect();
});

test("node registration encrypts credentials and checks Wings through its authenticated system API", async () => {
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email: adminEmail, password },
  });
  assert.equal(login.statusCode, 200);
  const sessionToken = cookieValue(login, "nexora_session");
  const csrfToken = login.json().csrfToken as string;
  const cookie = `nexora_session=${sessionToken}; nexora_csrf=${csrfToken}`;

  const insecureUrl = await app.inject({
    method: "POST",
    url: "/api/admin/nodes",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
    payload: { name: "test-node", baseUrl: "http://node.example.test", tokenId: "node-01", token: "node-secret-token-82" },
  });
  assert.equal(insecureUrl.statusCode, 400);

  const created = await app.inject({
    method: "POST",
    url: "/api/admin/nodes",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
    payload: { name: "test-node", baseUrl: "https://node.example.test/", tokenId: "node-01", token: "node-secret-token-82" },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().node.baseUrl, "https://node.example.test");
  assert.equal("encryptedToken" in created.json().node, false);
  assert.equal("token" in created.json().node, false);
  nodeId = created.json().node.id as string;

  const storedNode = await prisma.node.findUniqueOrThrow({ where: { id: nodeId } });
  assert.notEqual(storedNode.encryptedToken, "node-secret-token-82");
  assert.equal(decryptWingsToken(storedNode.encryptedToken, Buffer.from(encryptionKey, "base64")), "node-secret-token-82");

  const checked = await app.inject({
    method: "POST",
    url: `/api/admin/nodes/${nodeId}/check`,
    headers: { origin, cookie, "x-csrf-token": csrfToken },
  });
  assert.equal(checked.statusCode, 200);
  assert.equal(lastAuthorization, "Bearer node-secret-token-82");
  assert.equal(checked.json().system.cpu_count, 8);
  assert.equal(checked.json().node.status, "ONLINE");

  failHealthCheck = true;
  const failed = await app.inject({
    method: "POST",
    url: `/api/admin/nodes/${nodeId}/check`,
    headers: { origin, cookie, "x-csrf-token": csrfToken },
  });
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.json().error, "Wings health check failed");
  assert.equal((await prisma.node.findUniqueOrThrow({ where: { id: nodeId } })).status, "OFFLINE");
});

test("normal users cannot read registered nodes", async () => {
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email: userEmail, password },
  });
  const sessionToken = cookieValue(login, "nexora_session");
  const response = await app.inject({
    method: "GET",
    url: "/api/admin/nodes",
    headers: { cookie: `nexora_session=${sessionToken}` },
  });
  assert.equal(response.statusCode, 403);
});
