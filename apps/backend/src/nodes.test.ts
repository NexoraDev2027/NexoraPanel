import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createApp } from "./app.js";
import { createPrismaClient } from "./db.js";
import { hashPassword } from "./password.js";
import { seedSystemData } from "./seed-data.js";
import { decryptCredential, decryptWingsToken } from "./wings-credentials.js";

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
let failPanelHealthCheck = false;
let lastAuthorization = "";
let lastPanelAuthorization = "";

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

const pterodactylFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : input.toString();
  lastPanelAuthorization = new Headers(init?.headers).get("authorization") ?? "";
  const parsedUrl = new URL(url);
  if (parsedUrl.pathname === "/api/application/nests") {
    assert.equal(parsedUrl.searchParams.get("per_page"), "100");
    assert.equal(parsedUrl.searchParams.get("include"), "eggs");
    return new Response(JSON.stringify({
      object: "list",
      data: [{
        object: "nest",
        attributes: { id: 1, name: "Minecraft" },
        relationships: {
          eggs: {
            object: "list",
            data: [{
              object: "egg",
              attributes: {
                id: 5,
                name: "Paper",
                nest: 1,
                docker_images: { "Java 21": "ghcr.io/pterodactyl/yolks@sha256:abc" },
                script: { install: "must-not-be-returned" },
              },
            }],
          },
        },
      }],
      meta: { pagination: { total: 1, current_page: 1, total_pages: 1 } },
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  assert.equal(parsedUrl.pathname, "/api/application/nodes");
  assert.equal(parsedUrl.searchParams.get("per_page"), "1");
  if (failPanelHealthCheck) {
    return new Response("unavailable", { status: 503 });
  }
  return new Response(JSON.stringify({
    object: "list",
    data: [],
    meta: { pagination: { total: 3 } },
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
    pterodactylFetch,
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
  await prisma.pterodactylIntegration.deleteMany({ where: { id: "primary" } });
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

test("Pterodactyl integration encrypts its token, checks the Application API, and restricts access", async () => {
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

  const insecure = await app.inject({
    method: "POST",
    url: "/api/admin/integrations/pterodactyl",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
    payload: { baseUrl: "http://panel.example.test", token: "panel-application-token-82" },
  });
  assert.equal(insecure.statusCode, 400);

  const configured = await app.inject({
    method: "POST",
    url: "/api/admin/integrations/pterodactyl",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
    payload: { baseUrl: "https://panel.example.test/", token: "panel-application-token-82" },
  });
  assert.equal(configured.statusCode, 200);
  assert.equal(configured.json().integration.baseUrl, "https://panel.example.test");
  assert.equal("encryptedToken" in configured.json().integration, false);
  assert.equal("token" in configured.json().integration, false);

  const listed = await app.inject({
    method: "GET",
    url: "/api/admin/integrations/pterodactyl",
    headers: { cookie: `nexora_session=${sessionToken}` },
  });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().configured, true);
  assert.equal("encryptedToken" in listed.json().integration, false);

  const stored = await prisma.pterodactylIntegration.findUniqueOrThrow({ where: { id: "primary" } });
  assert.notEqual(stored.encryptedToken, "panel-application-token-82");
  assert.equal(decryptCredential(stored.encryptedToken, Buffer.from(encryptionKey, "base64")), "panel-application-token-82");

  const checked = await app.inject({
    method: "POST",
    url: "/api/admin/integrations/pterodactyl/check",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
  });
  assert.equal(checked.statusCode, 200);
  assert.equal(lastPanelAuthorization, "Bearer panel-application-token-82");
  assert.equal(checked.json().panel.totalNodes, 3);
  assert.equal(checked.json().integration.status, "ONLINE");

  const catalog = await app.inject({
    method: "GET",
    url: "/api/admin/integrations/pterodactyl/catalog",
    headers: { cookie: `nexora_session=${sessionToken}` },
  });
  assert.equal(catalog.statusCode, 200);
  assert.equal(catalog.json().data.nests[0].name, "Minecraft");
  assert.deepEqual(catalog.json().data.nests[0].eggs[0], {
    id: 5,
    name: "Paper",
    dockerImages: { "Java 21": "ghcr.io/pterodactyl/yolks@sha256:abc" },
  });
  assert.equal(JSON.stringify(catalog.json()).includes("must-not-be-returned"), false);

  failPanelHealthCheck = true;
  const failed = await app.inject({
    method: "POST",
    url: "/api/admin/integrations/pterodactyl/check",
    headers: { origin, cookie, "x-csrf-token": csrfToken },
  });
  assert.equal(failed.statusCode, 502);
  assert.equal(failed.json().error, "Pterodactyl Panel API check failed");
  assert.equal(failed.json().integration.status, "OFFLINE");

  const userLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email: userEmail, password },
  });
  const userSession = cookieValue(userLogin, "nexora_session");
  const denied = await app.inject({
    method: "GET",
    url: "/api/admin/integrations/pterodactyl",
    headers: { cookie: `nexora_session=${userSession}` },
  });
  assert.equal(denied.statusCode, 403);
  const deniedCatalog = await app.inject({
    method: "GET",
    url: "/api/admin/integrations/pterodactyl/catalog",
    headers: { cookie: `nexora_session=${userSession}` },
  });
  assert.equal(deniedCatalog.statusCode, 403);
});
