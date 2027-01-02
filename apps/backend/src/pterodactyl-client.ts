import { z } from "zod";
import { readBoundedResponseText } from "./http-response.js";

const nodesResponseSchema = z.object({
  object: z.literal("list"),
  data: z.array(z.unknown()),
  meta: z.object({
    pagination: z.object({
      total: z.number().int().nonnegative(),
    }),
  }),
});

const nestEggSchema = z.object({
  object: z.literal("egg"),
  attributes: z.object({
    id: z.number().int().positive(),
    name: z.string().min(1).max(128),
    nest: z.number().int().positive(),
    docker_images: z.record(z.string(), z.string()).default({}),
  }).passthrough(),
}).passthrough();

const nestSchema = z.object({
  object: z.literal("nest"),
  attributes: z.object({
    id: z.number().int().positive(),
    name: z.string().min(1).max(128),
  }).passthrough(),
  relationships: z.object({
    eggs: z.object({
      object: z.literal("list"),
      data: z.array(nestEggSchema).max(250),
    }),
  }),
}).passthrough();

const catalogResponseSchema = z.object({
  object: z.literal("list"),
  data: z.array(nestSchema).max(100),
  meta: z.object({
    pagination: z.object({
      total: z.number().int().nonnegative(),
      current_page: z.number().int().positive(),
      total_pages: z.number().int().positive(),
    }),
  }),
});

export type PterodactylNodeList = {
  totalNodes: number;
};

export type PterodactylCatalog = {
  totalNests: number;
  hasMoreNests: boolean;
  nests: Array<{
    id: number;
    name: string;
    eggs: Array<{
      id: number;
      name: string;
      dockerImages: Record<string, string>;
    }>;
  }>;
};

async function fetchApplicationApi(
  path: string,
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const response = await fetchImpl(new URL(path, baseUrl), {
    method: "GET",
    headers: {
      accept: "application/vnd.pterodactyl.v1+json",
      authorization: `Bearer ${token}`,
    },
    redirect: "error",
    signal: AbortSignal.timeout(6_000),
  });

  if (!response.ok) {
    throw new Error(`Pterodactyl Panel returned HTTP ${response.status}`);
  }

  const body = await readBoundedResponseText(response, 524_288, "Pterodactyl Panel");
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Pterodactyl Panel returned invalid JSON");
  }
}

export async function fetchPterodactylNodes(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PterodactylNodeList> {
  const payload = await fetchApplicationApi(
    "/api/application/nodes?per_page=1",
    baseUrl,
    token,
    fetchImpl,
  );
  const parsed = nodesResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Pterodactyl Panel returned an invalid nodes response");
  }
  return { totalNodes: parsed.data.meta.pagination.total };
}

export async function fetchPterodactylCatalog(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PterodactylCatalog> {
  const payload = await fetchApplicationApi(
    "/api/application/nests?per_page=100&include=eggs",
    baseUrl,
    token,
    fetchImpl,
  );
  const parsed = catalogResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Pterodactyl Panel returned an invalid nest and egg catalog");
  }

  return {
    totalNests: parsed.data.meta.pagination.total,
    hasMoreNests: parsed.data.meta.pagination.total_pages > parsed.data.meta.pagination.current_page,
    nests: parsed.data.data.map(({ attributes, relationships }) => ({
      id: attributes.id,
      name: attributes.name,
      eggs: relationships.eggs.data.map(({ attributes: egg }) => ({
        id: egg.id,
        name: egg.name,
        dockerImages: egg.docker_images,
      })),
    })),
  };
}
