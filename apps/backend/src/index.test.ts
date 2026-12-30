import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "./app.js";

test("health endpoint reports API process liveness", async () => {
  const app = createApp();

  const response = await app.inject({ method: "GET", url: "/api/health" });

  assert.equal(response.statusCode, 200);
  const body = response.json();
  assert.equal(body.service, "nexora-api");
  assert.equal(body.status, "running");
  assert.equal(body.scope, "api-process");
  assert.equal(typeof body.timestamp, "string");
  assert.equal(typeof body.uptimeSeconds, "number");

  await app.close();
});
