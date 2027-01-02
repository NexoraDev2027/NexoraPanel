export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  source: string,
): Promise<string> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader && /^\d+$/u.test(contentLengthHeader) && Number(contentLengthHeader) > maxBytes) {
    throw new Error(`${source} response exceeded the size limit`);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    return "";
  }

  const decoder = new TextDecoder();
  let totalBytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`${source} response exceeded the size limit`);
    }
    text += decoder.decode(value, { stream: true });
  }
}
