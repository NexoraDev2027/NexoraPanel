import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyReply } from "fastify";

export const sessionLifetimeSeconds = 60 * 60 * 24 * 14;
export const sessionLifetimeMs = sessionLifetimeSeconds * 1000;

export type AuthCookieNames = {
  session: string;
  csrf: string;
};

export function authCookieNames(secure: boolean): AuthCookieNames {
  return secure
    ? { session: "__Host-nexora_session", csrf: "__Host-nexora_csrf" }
    : { session: "nexora_session", csrf: "nexora_csrf" };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function setAuthCookies(
  reply: FastifyReply,
  names: AuthCookieNames,
  sessionToken: string,
  csrfToken: string,
  secure: boolean,
): void {
  reply.setCookie(names.session, sessionToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
  reply.setCookie(names.csrf, csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
}

export function setCsrfCookie(
  reply: FastifyReply,
  name: string,
  csrfToken: string,
  secure: boolean,
): void {
  reply.setCookie(name, csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: sessionLifetimeSeconds,
  });
}

export function clearAuthCookies(reply: FastifyReply, names: AuthCookieNames, secure: boolean): void {
  const options = { path: "/", sameSite: "strict" as const, secure };
  reply.clearCookie(names.session, options);
  reply.clearCookie(names.csrf, options);
}
