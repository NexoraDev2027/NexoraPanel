import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { registerAuthRoutes } from "./auth.js";
import { registerNodeRoutes } from "./nodes.js";
import { registerPterodactylIntegrationRoutes } from "./pterodactyl-integration.js";
import { javaRuntimeCatalog } from "./java-runtimes.js";
import type { AuthCookieNames } from "./session.js";
import { authCookieNames } from "./session.js";
import { createPrismaClient } from "./db.js";
import type { PrismaClient } from "./generated/client/client.js";

type AppOptions = {
  prisma?: PrismaClient;
  registrationEnabled?: boolean;
  publicAppOrigin?: string;
  secureCookies?: boolean;
  wingsEncryptionKey?: string;
  wingsFetch?: typeof fetch;
  pterodactylFetch?: typeof fetch;
};

export function createApp(options: AppOptions = {}) {
  const prisma = options.prisma ?? createPrismaClient();
  const ownsPrismaClient = !options.prisma;
  const secureCookies = options.secureCookies ?? process.env.NODE_ENV === "production";
  const cookieNames: AuthCookieNames = authCookieNames(secureCookies);
  const configuredOrigin = options.publicAppOrigin ?? process.env.PUBLIC_APP_ORIGIN ?? "http://localhost:3000";
  const parsedOrigin = new URL(configuredOrigin);
  if (parsedOrigin.origin !== configuredOrigin.replace(/\/$/, "")) {
    throw new Error("PUBLIC_APP_ORIGIN must be an origin without a path");
  }
  const publicOrigin = parsedOrigin.origin;

  if (process.env.NODE_ENV === "production" && !options.publicAppOrigin && !process.env.PUBLIC_APP_ORIGIN) {
    throw new Error("PUBLIC_APP_ORIGIN must be configured in production");
  }
  if (process.env.NODE_ENV === "production" && !publicOrigin.startsWith("https://")) {
    throw new Error("PUBLIC_APP_ORIGIN must use HTTPS in production");
  }

  const app = Fastify({
    trustProxy: process.env.TRUSTED_PROXIES
      ? process.env.TRUSTED_PROXIES.split(",").map((address) => address.trim()).filter(Boolean)
      : false,
    logger: {
      level: process.env.LOG_LEVEL ?? "info",
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "req.headers.x-csrf-token"],
        censor: "[REDACTED]",
      },
    },
  });

  app.decorateRequest("authContext", null);
  app.register(async (routes) => {
    await routes.register(cookie);
    await routes.register(rateLimit, { global: true, max: 120, timeWindow: "1 minute" });
    routes.addHook("onRequest", async (request, reply) => {
      if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
        if (request.headers.origin !== publicOrigin) {
          return reply.code(403).send({ error: "Origin validation failed" });
        }
      }
    });
    routes.addHook("onSend", async (request, reply, payload) => {
      if (request.url.startsWith("/api/auth/") || request.url.startsWith("/api/admin/")) {
        reply.header("cache-control", "no-store");
      }
      return payload;
    });

    routes.get("/api/health", async () => ({
      service: "nexora-api",
      status: "running",
      scope: "api-process",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    }));

    routes.get("/api/catalog/java-runtimes", async () => ({ data: javaRuntimeCatalog }));

    registerAuthRoutes(routes, {
      prisma,
      registrationEnabled: options.registrationEnabled ?? process.env.REGISTRATION_ENABLED === "true",
      secureCookies,
      cookieNames,
    });
    registerNodeRoutes(routes, {
      prisma,
      cookieNames,
      encryptionKey: options.wingsEncryptionKey ?? process.env.WINGS_CREDENTIAL_ENCRYPTION_KEY,
      fetchImpl: options.wingsFetch,
    });
    registerPterodactylIntegrationRoutes(routes, {
      prisma,
      cookieNames,
      encryptionKey: options.wingsEncryptionKey ?? process.env.WINGS_CREDENTIAL_ENCRYPTION_KEY,
      fetchImpl: options.pterodactylFetch,
    });
  });
  app.addHook("onClose", async () => {
    if (ownsPrismaClient) {
      await prisma.$disconnect();
    }
  });

  return app;
}
