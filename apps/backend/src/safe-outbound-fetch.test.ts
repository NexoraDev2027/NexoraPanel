import assert from "node:assert/strict";
import test from "node:test";
import { isPublicAddress, resolvePublicAddress, safeOutboundFetch } from "./safe-outbound-fetch.js";

test("public address guard rejects non-public IPv4 and IPv6 destinations", () => {
  for (const address of [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.1.2",
    "127.0.0.1",
    "169.254.169.254",
    "172.20.1.2",
    "192.168.1.2",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "2002:7f00:1::",
    "ff02::1",
  ]) {
    assert.equal(isPublicAddress(address), false, `${address} must not be public`);
  }

  assert.equal(isPublicAddress("1.1.1.1"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
});

test("DNS results are rejected when any resolved address is non-public", async () => {
  await assert.rejects(
    resolvePublicAddress("panel.example.test", async () => [
      { address: "203.0.113.8", family: 4 },
      { address: "10.0.0.12", family: 4 },
    ]),
    /non-public/u,
  );
});

test("public DNS records are resolved and returned as a single pinned address", async () => {
  const resolved = await resolvePublicAddress("panel.example.test", async () => [
    { address: "1.1.1.1", family: 4 },
    { address: "2606:4700:4700::1111", family: 6 },
  ]);

  assert.deepEqual(resolved, { address: "1.1.1.1", family: 4 });
});

test("DNS resolution has a bounded timeout", async () => {
  await assert.rejects(
    resolvePublicAddress("slow.example.test", () => new Promise(() => undefined), 10),
    /DNS lookup timed out/u,
  );
});

test("safe outbound fetch rejects private literal addresses before connecting", async () => {
  await assert.rejects(
    safeOutboundFetch("https://127.0.0.1/api/application/nodes"),
    /non-public/u,
  );
});
