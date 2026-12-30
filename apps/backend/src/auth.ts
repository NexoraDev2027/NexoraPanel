import { Prisma } from "./generated/client/client.js";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "./generated/client/client.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  clearAuthCookies,
  hashToken,
  newOpaqueToken,
  safeEqual,
  sessionLifetimeMs,
  setAuthCookies,
  setCsrfCookie,
} from "./session.js";
import type { AuthCookieNames } from "./session.js";
import { z } from "zod";

const authenticationUserSelect = {
  id: true,
  email: true,
  isActive: true,
  createdAt: true,
  roles: {
    select: {
      role: {
        select: {
          key: true,
          permissions: { select: { permission: { select: { key: true } } } },
        },
      },
    },
  },
} satisfies Prisma.UserSelect;

type AuthenticationUser = Prisma.UserGetPayload<{ select: typeof authenticationUserSelect }>;

export type AuthContext = {
  sessionId: string;
  userId: string;
  email: string;
  roleKeys: string[];
  permissionKeys: string[];
  csrfTokenHash: string;
};

declare module "fastify" {
  interface FastifyRequest {
    authContext: AuthContext | null;
  }
}

export type AuthOptions = {
  prisma: PrismaClient;
  registrationEnabled: boolean;
  secureCookies: boolean;
  cookieNames: AuthCookieNames;
};

const emailSchema = z.string().trim().toLowerCase().max(320).pipe(z.email());
const registrationSchema = z.object({
  email: emailSchema,
  password: z.string().min(12).max(128),
}).strict();
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
}).strict();
const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const userIdParamsSchema = z.object({ userId: z.uuid() });
const userStatusSchema = z.object({ isActive: z.boolean() }).strict();

function publicUser(user: AuthenticationUser) {
  return {
    id: user.id,
    email: user.email,
    roles: [...new Set(user.roles.map(({ role }) => role.key))].sort(),
    createdAt: user.createdAt,
  };
}

function validationFailure(reply: FastifyReply, issues: Array<{ path: PropertyKey[]; message: string }>) {
  return reply.code(400).send({
    error: "Invalid request",
    issues: issues.map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message })),
  });
}

function authContextFromSession(
  session: {
    id: string;
    csrfTokenHash: string;
    user: AuthenticationUser;
  },
): AuthContext {
  return {
    sessionId: session.id,
    userId: session.user.id,
    email: session.user.email,
    roleKeys: [...new Set(session.user.roles.map(({ role }) => role.key))],
    permissionKeys: [...new Set(session.user.roles.flatMap(({ role }) => (
      role.permissions.map(({ permission }) => permission.key)
    )))],
    csrfTokenHash: session.csrfTokenHash,
  };
}

export function requireAuthentication(prisma: PrismaClient, names: AuthCookieNames) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const rawToken = request.cookies[names.session];
    if (!rawToken) {
      reply.code(401).send({ error: "Authentication required" });
      return;
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: { select: authenticationUserSelect } },
    });

    if (!session) {
      reply.code(401).send({ error: "Authentication required" });
      return;
    }

    if (session.expiresAt <= new Date() || !session.user.isActive) {
      await prisma.session.deleteMany({ where: { id: session.id } });
      reply.code(401).send({ error: "Session expired" });
      return;
    }

    request.authContext = authContextFromSession(session);
  };
}

export function requirePermission(permission: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.authContext) {
      reply.code(401).send({ error: "Authentication required" });
      return;
    }

    if (!request.authContext.permissionKeys.includes(permission)) {
      reply.code(403).send({ error: "Permission denied" });
    }
  };
}

export function requireCsrf(names: AuthCookieNames) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const context = request.authContext;
    const cookieToken = request.cookies[names.csrf];
    const headerToken = request.headers["x-csrf-token"];

    if (
      !context ||
      !cookieToken ||
      typeof headerToken !== "string" ||
      !safeEqual(cookieToken, headerToken) ||
      !safeEqual(hashToken(cookieToken), context.csrfTokenHash)
    ) {
      reply.code(403).send({ error: "CSRF validation failed" });
    }
  };
}

export function registerAuthRoutes(app: FastifyInstance, options: AuthOptions): void {
  const { prisma, registrationEnabled, secureCookies, cookieNames } = options;
  const authenticate = requireAuthentication(prisma, cookieNames);
  const csrfGuard = requireCsrf(cookieNames);

  app.post<{ Body: unknown }>("/api/auth/register", {
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    if (!registrationEnabled) {
      return reply.code(403).send({ error: "Registration is disabled" });
    }

    const parsed = registrationSchema.safeParse(request.body);
    if (!parsed.success) {
      return validationFailure(reply, parsed.error.issues);
    }

    try {
      const passwordHash = await hashPassword(parsed.data.password);
      const user = await prisma.user.create({
        data: {
          email: parsed.data.email,
          passwordHash,
          roles: { create: { role: { connect: { key: "user" } } } },
          auditEvents: {
            create: {
              action: "auth.register",
              resourceType: "User",
            },
          },
        },
        select: authenticationUserSelect,
      });

      return reply.code(201).send({ user: publicUser(user) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return reply.code(409).send({ error: "An account with that email already exists" });
      }

      throw error;
    }
  });

  app.post<{ Body: unknown }>("/api/auth/login", {
    config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
  }, async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return validationFailure(reply, parsed.error.issues);
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { ...authenticationUserSelect, passwordHash: true },
    });

    const passwordMatches = user
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : (await hashPassword(parsed.data.password), false);

    if (!user || !user.isActive || !passwordMatches) {
      return reply.code(401).send({ error: "Invalid email or password" });
    }

    const sessionToken = newOpaqueToken();
    const csrfToken = newOpaqueToken();
    const now = new Date();

    await prisma.$transaction([
      prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(sessionToken),
          csrfTokenHash: hashToken(csrfToken),
          expiresAt: new Date(now.getTime() + sessionLifetimeMs),
        },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "auth.login",
          resourceType: "User",
          resourceId: user.id,
        },
      }),
    ]);

    setAuthCookies(reply, cookieNames, sessionToken, csrfToken, secureCookies);
    return reply.send({ user: publicUser(user), csrfToken });
  });

  app.get("/api/auth/me", { preHandler: authenticate }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    let csrfToken = request.cookies[cookieNames.csrf];
    if (!csrfToken || !safeEqual(hashToken(csrfToken), context.csrfTokenHash)) {
      csrfToken = newOpaqueToken();
      await prisma.session.update({
        where: { id: context.sessionId },
        data: { csrfTokenHash: hashToken(csrfToken) },
      });
      setCsrfCookie(reply, cookieNames.csrf, csrfToken, secureCookies);
    }

    const user = await prisma.user.findUnique({
      where: { id: context.userId },
      select: authenticationUserSelect,
    });
    if (!user) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    return reply.send({
      user: publicUser(user),
      csrfToken,
      permissions: context.permissionKeys,
    });
  });

  app.post("/api/auth/logout", { preHandler: [authenticate, csrfGuard] }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    await prisma.$transaction([
      prisma.session.deleteMany({ where: { id: context.sessionId } }),
      prisma.auditLog.create({
        data: {
          actorUserId: context.userId,
          action: "auth.logout",
          resourceType: "User",
          resourceId: context.userId,
        },
      }),
    ]);
    clearAuthCookies(reply, cookieNames, secureCookies);
    return reply.code(204).send();
  });

  app.get("/api/admin/users", {
    preHandler: [authenticate, requirePermission("users:read")],
  }, async (request, reply) => {
    const parsed = userListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return validationFailure(reply, parsed.error.issues);
    }

    const { page, limit } = parsed.data;
    const [users, total] = await prisma.$transaction([
      prisma.user.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          isActive: true,
          createdAt: true,
          roles: { select: { role: { select: { key: true } } } },
        },
      }),
      prisma.user.count(),
    ]);

    return reply.send({
      data: users.map((user) => ({
        id: user.id,
        email: user.email,
        isActive: user.isActive,
        roles: [...new Set(user.roles.map(({ role }) => role.key))].sort(),
        createdAt: user.createdAt,
      })),
      pagination: { page, limit, total },
    });
  });

  app.patch<{ Params: unknown; Body: unknown }>("/api/admin/users/:userId/status", {
    preHandler: [authenticate, csrfGuard, requirePermission("users:manage")],
  }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsedParams = userIdParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return validationFailure(reply, parsedParams.error.issues);
    }
    const parsedBody = userStatusSchema.safeParse(request.body);
    if (!parsedBody.success) {
      return validationFailure(reply, parsedBody.error.issues);
    }

    const { userId } = parsedParams.data;
    const { isActive } = parsedBody.data;
    if (userId === context.userId && !isActive) {
      return reply.code(409).send({ error: "You cannot suspend your own account" });
    }

    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!target) {
      return reply.code(404).send({ error: "User not found" });
    }

    const action = isActive ? "admin.user.activate" : "admin.user.suspend";
    const [updatedUser] = await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { isActive },
        select: {
          id: true,
          email: true,
          isActive: true,
          createdAt: true,
          roles: { select: { role: { select: { key: true } } } },
        },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: context.userId,
          action,
          resourceType: "User",
          resourceId: userId,
          details: { isActive },
        },
      }),
      ...(!isActive ? [prisma.session.deleteMany({ where: { userId } })] : []),
    ]);

    return reply.send({
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        isActive: updatedUser.isActive,
        roles: [...new Set(updatedUser.roles.map(({ role }) => role.key))].sort(),
        createdAt: updatedUser.createdAt,
      },
    });
  });
}
