import { Prisma } from "./generated/client/client.js";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "./generated/client/client.js";
import { requireAuthentication, requireCsrf, requirePermission } from "./auth.js";
import type { AuthCookieNames } from "./session.js";
import { decryptCredential, encryptCredential, parseWingsEncryptionKey } from "./wings-credentials.js";
import { fetchPterodactylCatalog, fetchPterodactylNodes } from "./pterodactyl-client.js";
import type { PterodactylCatalog, PterodactylNodeList } from "./pterodactyl-client.js";
import { safeOutboundFetch } from "./safe-outbound-fetch.js";
import { z } from "zod";

type IntegrationRouteOptions = {
  prisma: PrismaClient;
  cookieNames: AuthCookieNames;
  encryptionKey?: string;
  fetchImpl?: typeof fetch;
};

const configureSchema = z.object({
  baseUrl: z.string().trim().url().max(512),
  token: z.string().min(16).max(512),
}).strict();

function safeIntegration(integration: {
  baseUrl: string;
  status: string;
  lastCheckAt: Date | null;
  lastError: string | null;
  createdAt: Date;
}) {
  return {
    baseUrl: integration.baseUrl,
    status: integration.status,
    lastCheckAt: integration.lastCheckAt,
    lastError: integration.lastError,
    createdAt: integration.createdAt,
  };
}

function normalizeBaseUrl(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Pterodactyl Panel URL must be an HTTPS origin without credentials, path, query, or fragment");
  }
  return url.origin;
}

export function registerPterodactylIntegrationRoutes(
  app: FastifyInstance,
  options: IntegrationRouteOptions,
): void {
  const { prisma, cookieNames } = options;
  const encryptionKey = parseWingsEncryptionKey(options.encryptionKey);
  const fetchImpl = options.fetchImpl ?? safeOutboundFetch;
  const authenticate = requireAuthentication(prisma, cookieNames);
  const csrf = requireCsrf(cookieNames);
  const permission = requirePermission("integrations:manage");

  app.get("/api/admin/integrations/pterodactyl", {
    preHandler: [authenticate, permission],
  }, async () => {
    const integration = await prisma.pterodactylIntegration.findUnique({ where: { id: "primary" } });
    return integration
      ? { configured: true, integration: safeIntegration(integration) }
      : { configured: false, integration: null };
  });

  app.post<{ Body: unknown }>("/api/admin/integrations/pterodactyl", {
    preHandler: [authenticate, csrf, permission],
  }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsed = configureSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid request",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      });
    }
    if (!encryptionKey) {
      return reply.code(503).send({ error: "Credential encryption is not configured" });
    }

    let baseUrl: string;
    try {
      baseUrl = normalizeBaseUrl(parsed.data.baseUrl);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid Panel URL" });
    }

    try {
      const integration = await prisma.$transaction(async (transaction) => {
        const saved = await transaction.pterodactylIntegration.upsert({
          where: { id: "primary" },
          update: {
            baseUrl,
            encryptedToken: encryptCredential(parsed.data.token, encryptionKey),
            status: "UNKNOWN",
            lastCheckAt: null,
            lastError: null,
          },
          create: {
            id: "primary",
            baseUrl,
            encryptedToken: encryptCredential(parsed.data.token, encryptionKey),
          },
        });
        await transaction.auditLog.create({
          data: {
            actorUserId: context.userId,
            action: "admin.pterodactyl.configure",
            resourceType: "PterodactylIntegration",
            resourceId: saved.id,
            details: { baseUrl },
          },
        });
        return saved;
      });
      return reply.code(200).send({ integration: safeIntegration(integration) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return reply.code(409).send({ error: "The configured Panel URL conflicts with another integration" });
      }
      throw error;
    }
  });

  app.post("/api/admin/integrations/pterodactyl/check", {
    preHandler: [authenticate, csrf, permission],
  }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const integration = await prisma.pterodactylIntegration.findUnique({ where: { id: "primary" } });
    if (!integration) {
      return reply.code(404).send({ error: "Pterodactyl Panel integration is not configured" });
    }
    if (!encryptionKey) {
      return reply.code(503).send({ error: "Credential encryption is not configured" });
    }

    let result: PterodactylNodeList;
    try {
      const token = decryptCredential(integration.encryptedToken, encryptionKey);
      result = await fetchPterodactylNodes(integration.baseUrl, token, fetchImpl);
    } catch (error) {
      const [updated] = await prisma.$transaction([
        prisma.pterodactylIntegration.update({
          where: { id: integration.id },
          data: {
            status: "OFFLINE",
            lastCheckAt: new Date(),
            lastError: "Pterodactyl Panel API check failed",
          },
        }),
        prisma.auditLog.create({
          data: {
            actorUserId: context.userId,
            action: "admin.pterodactyl.check_failed",
            resourceType: "PterodactylIntegration",
            resourceId: integration.id,
            details: { reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" },
          },
        }),
      ]);
      request.log.warn({ err: error }, "Pterodactyl Panel API check failed");
      return reply.code(502).send({
        error: "Pterodactyl Panel API check failed",
        integration: safeIntegration(updated),
      });
    }

    const checkedAt = new Date();
    const [updated] = await prisma.$transaction([
      prisma.pterodactylIntegration.update({
        where: { id: integration.id },
        data: { status: "ONLINE", lastCheckAt: checkedAt, lastError: null },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: context.userId,
          action: "admin.pterodactyl.check_succeeded",
          resourceType: "PterodactylIntegration",
          resourceId: integration.id,
        },
      }),
    ]);
    return reply.send({ integration: safeIntegration(updated), panel: result });
  });

  app.get("/api/admin/integrations/pterodactyl/catalog", {
    preHandler: [authenticate, permission],
  }, async (request, reply) => {
    const integration = await prisma.pterodactylIntegration.findUnique({ where: { id: "primary" } });
    if (!integration) {
      return reply.code(404).send({ error: "Pterodactyl Panel integration is not configured" });
    }
    if (!encryptionKey) {
      return reply.code(503).send({ error: "Credential encryption is not configured" });
    }

    let catalog: PterodactylCatalog;
    try {
      const token = decryptCredential(integration.encryptedToken, encryptionKey);
      catalog = await fetchPterodactylCatalog(integration.baseUrl, token, fetchImpl);
    } catch (error) {
      request.log.warn({ err: error }, "Pterodactyl Egg catalog request failed");
      return reply.code(502).send({ error: "Pterodactyl Egg catalog request failed" });
    }
    return reply.send({ data: catalog });
  });
}
