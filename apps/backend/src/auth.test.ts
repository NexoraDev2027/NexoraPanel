import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { createInitialAdmin } from "./admin-bootstrap.js";
import { createApp } from "./app.js";
import { createPrismaClient } from "./db.js";
import { seedSystemData } from "./seed-data.js";
import { hashToken } from "./session.js";

const prisma = createPrismaClient();
const suffix = randomUUID();
const userEmail = `phase2-user-${suffix}@example.test`;
const adminEmail = `phase2-admin-${suffix}@example.test`;
const userPassword = "User-only test password 42";
const adminPassword = "Administrator test password 82";
const origin = "http://localhost:3000";
let app: FastifyInstance;
let userId: string;
let adminId: string;

function cookieValue(response: { headers: { "set-cookie"?: string | string[] } }, name: string): string {
  const raw = response.headers["set-cookie"];
  const values = Array.isArray(raw) ? raw : [raw];
  const cookie = values.find((value) => typeof value === "string" && value.startsWith(`${name}=`));

  assert.equal(typeof cookie, "string", `Expected ${name} cookie`);
  return String(cookie).split(";", 1)[0].slice(name.length + 1);
}

async function login(email: string, password: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email, password },
  });

  return {
    response,
    sessionToken: cookieValue(response, "nexora_session"),
    csrfToken: response.json().csrfToken as string,
  };
}

before(async () => {
  await prisma.$connect();
  await seedSystemData(prisma);

  const admin = await createInitialAdmin(prisma, adminEmail, adminPassword);
  adminId = admin.id;

  app = createApp({
    prisma,
    registrationEnabled: true,
    publicAppOrigin: origin,
    secureCookies: false,
  });
  await app.ready();
});

after(async () => {
  if (app) {
    await app.close();
  }
  const userIds = [userId, adminId].filter((id): id is string => Boolean(id));
  if (userIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.$disconnect();
});

test("registration validates input, normalizes email, and assigns only the user role", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    headers: { origin },
    payload: { email: `  ${userEmail.toUpperCase()}  `, password: userPassword },
  });

  assert.equal(response.statusCode, 201);
  const body = response.json();
  assert.equal(body.user.email, userEmail);
  assert.deepEqual(body.user.roles, ["user"]);
  assert.equal("passwordHash" in body.user, false);

  const record = await prisma.user.findUniqueOrThrow({ where: { email: userEmail } });
  userId = record.id;
  assert.notEqual(record.passwordHash, userPassword);
  assert.equal(record.passwordHash.startsWith("scrypt$32768$8$1$"), true);
});

test("registration rejects weak passwords and duplicate emails", async () => {
  const weakPassword = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    headers: { origin },
    payload: { email: `weak-${suffix}@example.test`, password: "short" },
  });
  assert.equal(weakPassword.statusCode, 400);

  const duplicate = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    headers: { origin },
    payload: { email: userEmail, password: userPassword },
  });
  assert.equal(duplicate.statusCode, 409);
});

test("registration stays closed unless explicitly enabled", async () => {
  const closedApp = createApp({
    prisma,
    registrationEnabled: false,
    publicAppOrigin: origin,
    secureCookies: false,
  });
  const response = await closedApp.inject({
    method: "POST",
    url: "/api/auth/register",
    headers: { origin },
    payload: { email: `closed-${suffix}@example.test`, password: userPassword },
  });

  assert.equal(response.statusCode, 403);
  await closedApp.close();
});

test("initial administrator bootstrap is guarded against creating a second administrator", async () => {
  await assert.rejects(
    createInitialAdmin(prisma, `second-admin-${suffix}@example.test`, "Another admin password 42"),
    /An administrator already exists/,
  );
  assert.equal(await prisma.userRole.count({ where: { role: { key: "admin" } } }), 1);
});

test("login creates a hashed server-side session and me returns a safe profile", async () => {
  const loggedIn = await login(userEmail, userPassword);
  assert.equal(loggedIn.response.statusCode, 200);
  assert.equal(loggedIn.response.headers["cache-control"], "no-store");
  assert.equal(loggedIn.response.json().user.email, userEmail);
  assert.equal(loggedIn.response.json().user.passwordHash, undefined);
  assert.equal(loggedIn.response.json().csrfToken, loggedIn.csrfToken);

  const session = await prisma.session.findUniqueOrThrow({
    where: { tokenHash: hashToken(loggedIn.sessionToken) },
  });
  assert.notEqual(session.tokenHash, loggedIn.sessionToken);

  const me = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { cookie: `nexora_session=${loggedIn.sessionToken}` },
  });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().user.email, userEmail);
  assert.equal(typeof me.json().csrfToken, "string");
});

test("production cookies use the host-only Secure session cookie", async () => {
  const secureApp = createApp({
    prisma,
    registrationEnabled: true,
    publicAppOrigin: origin,
    secureCookies: true,
  });
  const response = await secureApp.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email: adminEmail, password: adminPassword },
  });
  const setCookie = response.headers["set-cookie"];
  const values = Array.isArray(setCookie) ? setCookie : [setCookie];
  const sessionCookie = values.find((value) => value?.startsWith("__Host-nexora_session="));
  const csrfCookie = values.find((value) => value?.startsWith("__Host-nexora_csrf="));

  assert.equal(response.statusCode, 200);
  assert.equal(typeof sessionCookie, "string");
  assert.match(sessionCookie ?? "", /; Secure/i);
  assert.match(sessionCookie ?? "", /; HttpOnly/i);
  assert.match(sessionCookie ?? "", /; SameSite=Strict/i);
  assert.equal(typeof csrfCookie, "string");
  assert.match(csrfCookie ?? "", /; Secure/i);
  assert.doesNotMatch(csrfCookie ?? "", /; HttpOnly/i);

  await secureApp.close();
});

test("invalid credentials use the same response and an Origin mismatch is rejected", async () => {
  const invalidLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin },
    payload: { email: userEmail, password: "incorrect password 42" },
  });
  assert.equal(invalidLogin.statusCode, 401);
  assert.deepEqual(invalidLogin.json(), { error: "Invalid email or password" });

  const invalidOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: "https://attacker.example" },
    payload: { email: userEmail, password: userPassword },
  });
  assert.equal(invalidOrigin.statusCode, 403);
});

test("normal users cannot read administrator APIs; admins can", async () => {
  const userSession = await login(userEmail, userPassword);
  const denied = await app.inject({
    method: "GET",
    url: "/api/admin/users",
    headers: { cookie: `nexora_session=${userSession.sessionToken}` },
  });
  assert.equal(denied.statusCode, 403);

  const adminSession = await login(adminEmail, adminPassword);
  const allowed = await app.inject({
    method: "GET",
    url: "/api/admin/users?limit=10",
    headers: { cookie: `nexora_session=${adminSession.sessionToken}` },
  });
  assert.equal(allowed.statusCode, 200);
  assert.equal(allowed.json().data.some((user: { email: string }) => user.email === adminEmail), true);
});

test("user suspension requires manage permission and CSRF, revokes sessions, and is audited", async () => {
  const mutationApp = createApp({
    prisma,
    registrationEnabled: true,
    publicAppOrigin: origin,
    secureCookies: false,
  });
  await mutationApp.ready();
  try {
    const normalLogin = await mutationApp.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin },
      payload: { email: userEmail, password: userPassword },
    });
    const normalToken = cookieValue(normalLogin, "nexora_session");
    const normalCsrfToken = normalLogin.json().csrfToken as string;
    const adminSession = await mutationApp.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin },
      payload: { email: adminEmail, password: adminPassword },
    });
    const adminToken = cookieValue(adminSession, "nexora_session");
    const adminCsrfToken = adminSession.json().csrfToken as string;
    const adminCookie = `nexora_session=${adminToken}; nexora_csrf=${adminCsrfToken}`;
    const normalCookie = `nexora_session=${normalToken}; nexora_csrf=${normalCsrfToken}`;

    const denied = await mutationApp.inject({
      method: "PATCH",
      url: `/api/admin/users/${userId}/status`,
      headers: {
        origin,
        cookie: normalCookie,
        "x-csrf-token": normalCsrfToken,
      },
      payload: { isActive: false },
    });
    assert.equal(denied.statusCode, 403);

    const missingCsrf = await mutationApp.inject({
      method: "PATCH",
      url: `/api/admin/users/${userId}/status`,
      headers: { origin, cookie: adminCookie },
      payload: { isActive: false },
    });
    assert.equal(missingCsrf.statusCode, 403);

    const selfSuspend = await mutationApp.inject({
      method: "PATCH",
      url: `/api/admin/users/${adminId}/status`,
      headers: {
        origin,
        cookie: adminCookie,
        "x-csrf-token": adminCsrfToken,
      },
      payload: { isActive: false },
    });
    assert.equal(selfSuspend.statusCode, 409);

    const suspended = await mutationApp.inject({
      method: "PATCH",
      url: `/api/admin/users/${userId}/status`,
      headers: {
        origin,
        cookie: adminCookie,
        "x-csrf-token": adminCsrfToken,
      },
      payload: { isActive: false },
    });
    assert.equal(suspended.statusCode, 200);
    assert.equal(suspended.json().user.isActive, false);
    assert.equal(await prisma.session.count({ where: { userId } }), 0);

    const revokedSession = await mutationApp.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: `nexora_session=${normalToken}` },
    });
    assert.equal(revokedSession.statusCode, 401);

    const audit = await prisma.auditLog.findFirst({
      where: { actorUserId: adminId, action: "admin.user.suspend", resourceId: userId },
    });
    assert.deepEqual(audit?.details, { isActive: false });

    const reactivated = await mutationApp.inject({
      method: "PATCH",
      url: `/api/admin/users/${userId}/status`,
      headers: {
        origin,
        cookie: adminCookie,
        "x-csrf-token": adminCsrfToken,
      },
      payload: { isActive: true },
    });
    assert.equal(reactivated.statusCode, 200);
    assert.equal(reactivated.json().user.isActive, true);
  } finally {
    await mutationApp.close();
  }
});

test("logout requires the session-bound CSRF token and revokes the session", async () => {
  const loggedIn = await login(userEmail, userPassword);
  const cookie = `nexora_session=${loggedIn.sessionToken}; nexora_csrf=${loggedIn.csrfToken}`;
  const missingCsrf = await app.inject({
    method: "POST",
    url: "/api/auth/logout",
    headers: { origin, cookie },
  });
  assert.equal(missingCsrf.statusCode, 403);

  const loggedOut = await app.inject({
    method: "POST",
    url: "/api/auth/logout",
    headers: { origin, cookie, "x-csrf-token": loggedIn.csrfToken },
  });
  assert.equal(loggedOut.statusCode, 204);

  const revoked = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { cookie: `nexora_session=${loggedIn.sessionToken}` },
  });
  assert.equal(revoked.statusCode, 401);
});

test("login is rate-limited per API process", async () => {
  const limitedApp = createApp({
    prisma,
    registrationEnabled: true,
    publicAppOrigin: origin,
    secureCookies: false,
  });
  const statuses: number[] = [];

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await limitedApp.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin },
      payload: {
        email: `missing-${suffix}@example.test`,
        password: "An invalid password 42",
      },
    });
    statuses.push(response.statusCode);
  }

  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429]);
  await limitedApp.close();
});
