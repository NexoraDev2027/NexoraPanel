import { z } from "zod";

const systemInfoSchema = z.object({
  architecture: z.string().min(1).max(64),
  cpu_count: z.number().int().positive(),
  kernel_version: z.string().max(256),
  os: z.string().min(1).max(128),
  version: z.string().min(1).max(64),
}).strict();

export type WingsSystemInfo = z.infer<typeof systemInfoSchema>;

export async function fetchWingsSystem(
  baseUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WingsSystemInfo> {
  const response = await fetchImpl(new URL("/api/system", baseUrl), {
    method: "GET",
    headers: {
      accept: "application/vnd.pterodactyl.v1+json",
      authorization: `Bearer ${token}`,
    },
    redirect: "error",
    signal: AbortSignal.timeout(6_000),
  });

  if (!response.ok) {
    throw new Error(`Wings returned HTTP ${response.status}`);
  }

  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > 16_384) {
    throw new Error("Wings system response exceeded the size limit");
  }
  const body = await response.text();
  if (Buffer.byteLength(body, "utf8") > 16_384) {
    throw new Error("Wings system response exceeded the size limit");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error("Wings returned invalid JSON");
  }
  const parsed = systemInfoSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Wings returned an invalid system response");
  }
  return parsed.data;
}
