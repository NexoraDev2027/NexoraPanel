import assert from "node:assert/strict";
import test from "node:test";
import { readBoundedResponseText } from "./http-response.js";

test("bounded response reader limits streamed bodies without a content-length header", async () => {
  const response = new Response("a".repeat(32));

  await assert.rejects(
    readBoundedResponseText(response, 16, "Test service"),
    /Test service response exceeded the size limit/u,
  );
});

test("bounded response reader accepts valid UTF-8 within the limit", async () => {
  const response = new Response(JSON.stringify({ message: "Minecraft" }));

  assert.equal(
    await readBoundedResponseText(response, 64, "Test service"),
    '{"message":"Minecraft"}',
  );
});
