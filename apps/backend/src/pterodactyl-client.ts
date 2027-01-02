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

export type PterodactylNodeList = {
  totalNodes: number;
};

export async function fetchPterodactylNodes(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PterodactylNodeList> {
  const response = await fetchImpl(new URL("/api/application/nodes?per_page=1", baseUrl), {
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

  const body = await readBoundedResponseText(response, 65_536, "Pterodactyl Panel");

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error("Pterodactyl Panel returned invalid JSON");
  }
  const parsed = nodesResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Pterodactyl Panel returned an invalid nodes response");
  }
  return { totalNodes: parsed.data.meta.pagination.total };
}
