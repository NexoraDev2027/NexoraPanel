import { Prisma } from "./generated/client/client.js";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "./generated/client/client.js";
import { requireAuthentication, requireCsrf, requirePermission } from "./auth.js";
import type { AuthCookieNames } from "./session.js";
import { encryptWingsToken, decryptWingsToken, parseWingsEncryptionKey } from "./wings-credentials.js";
import { fetchWingsSystem } from "./wings-client.js";
import type { WingsSystemInfo } from "./wings-client.js";
import { safeOutboundFetch } from "./safe-outbound-fetch.js";
import { z } from "zod";

type NodeRouteOptions = {
  prisma: PrismaClient;
  cookieNames: AuthCookieNames;
  encryptionKey?: string;
  fetchImpl?: typeof fetch;
};

const createNodeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  baseUrl: z.string().trim().url().max(512),
  tokenId: z.string().trim().min(1).max(128),
  token: z.string().min(16).max(512),
}).strict();
const nodeIdSchema = z.object({ nodeId: z.uuid() });

function safeNode(node: {
  id: string;
  name: string;
  baseUrl: string;
  tokenId: string;
  status: string;
  lastCheckAt: Date | null;
  lastError: string | null;
  createdAt: Date;
}) {
  return {
    id: node.id,
    name: node.name,
    baseUrl: node.baseUrl,
    tokenId: node.tokenId,
    status: node.status,
    lastCheckAt: node.lastCheckAt,
    lastError: node.lastError,
    createdAt: node.createdAt,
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
    throw new Error("Wings node URL must be an HTTPS origin without credentials, path, query, or fragment");
  }
  return url.origin;
}

export function registerNodeRoutes(app: FastifyInstance, options: NodeRouteOptions): void {
  const { prisma, cookieNames } = options;
  const encryptionKey = parseWingsEncryptionKey(options.encryptionKey);
  const fetchImpl = options.fetchImpl ?? safeOutboundFetch;
  const authenticate = requireAuthentication(prisma, cookieNames);
  const csrf = requireCsrf(cookieNames);

  app.get("/api/admin/nodes", {
    preHandler: [authenticate, requirePermission("nodes:read")],
  }, async () => {
    const nodes = await prisma.node.findMany({ orderBy: { createdAt: "desc" } });
    return { data: nodes.map(safeNode) };
  });

  app.post<{ Body: unknown }>("/api/admin/nodes", {
    preHandler: [authenticate, csrf, requirePermission("nodes:manage")],
  }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const parsed = createNodeSchema.safeParse(request.body);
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
      return reply.code(503).send({ error: "Wings credential encryption is not configured" });
    }

    let baseUrl: string;
    try {
      baseUrl = normalizeBaseUrl(parsed.data.baseUrl);
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid Wings node URL" });
    }

    try {
      const node = await prisma.$transaction(async (transaction) => {
        const created = await transaction.node.create({
          data: {
            name: parsed.data.name,
            baseUrl,
            tokenId: parsed.data.tokenId,
            encryptedToken: encryptWingsToken(parsed.data.token, encryptionKey),
          },
        });
        await transaction.auditLog.create({
          data: {
            actorUserId: context.userId,
            action: "admin.node.register",
            resourceType: "Node",
            resourceId: created.id,
            details: { name: created.name, baseUrl: created.baseUrl, tokenId: created.tokenId },
          },
        });
        return created;
      });
      return reply.code(201).send({ node: safeNode(node) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return reply.code(409).send({ error: "A node with that name or URL already exists" });
      }
      throw error;
    }
  });

  app.post<{ Params: unknown }>("/api/admin/nodes/:nodeId/check", {
    preHandler: [authenticate, csrf, requirePermission("nodes:manage")],
  }, async (request, reply) => {
    const context = request.authContext;
    if (!context) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    const parsed = nodeIdSchema.safeParse(request.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid node ID" });
    }
    const node = await prisma.node.findUnique({ where: { id: parsed.data.nodeId } });
    if (!node) {
      return reply.code(404).send({ error: "Node not found" });
    }
    if (!encryptionKey) {
      return reply.code(503).send({ error: "Wings credential encryption is not configured" });
    }

    let system: WingsSystemInfo;
    try {
      const token = decryptWingsToken(node.encryptedToken, encryptionKey);
      system = await fetchWingsSystem(node.baseUrl, token, fetchImpl);
    } catch (error) {
      const [updated] = await prisma.$transaction([
        prisma.node.update({
          where: { id: node.id },
          data: {
            status: "OFFLINE",
            lastCheckAt: new Date(),
            lastError: "Wings health check failed",
          },
        }),
        prisma.auditLog.create({
          data: {
            actorUserId: context.userId,
            action: "admin.node.check_failed",
            resourceType: "Node",
            resourceId: node.id,
            details: { reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" },
          },
        }),
      ]);
      request.log.warn({ err: error, nodeId: node.id }, "Wings node health check failed");
      return reply.code(502).send({ error: "Wings health check failed", node: safeNode(updated) });
    }

    const checkedAt = new Date();
    const updated = await prisma.$transaction([
      prisma.node.update({
        where: { id: node.id },
        data: { status: "ONLINE", lastCheckAt: checkedAt, lastError: null },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: context.userId,
          action: "admin.node.check_succeeded",
          resourceType: "Node",
          resourceId: node.id,
        },
      }),
    ]);
    return reply.send({ node: safeNode(updated[0]), system });
  });
}
