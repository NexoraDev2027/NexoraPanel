import assert from "node:assert/strict";
import test from "node:test";
import { javaRuntimeCatalog } from "./java-runtimes.js";

test("validated Java runtime images are digest-pinned and smoke-tested", () => {
  const validated = javaRuntimeCatalog.filter((runtime) => runtime.imageStatus === "validated");

  assert.deepEqual(validated.map((runtime) => runtime.majorVersion), [16, 17, 21, 22, 25]);
  for (const runtime of validated) {
    assert.match(runtime.image ?? "", /@sha256:[a-f0-9]{64}$/);
    assert.ok(runtime.manifestArchitectures.includes("amd64"));
    assert.ok(runtime.manifestArchitectures.includes("arm64"));
    assert.deepEqual(runtime.smokeTestedArchitectures, ["amd64"]);
    assert.match(runtime.javaVersionOutput ?? "", new RegExp(`version "${runtime.majorVersion}\\.`, "u"));
    assert.equal(runtime.provisioningEnabled, false);
  }
});

test("Java 16 and 22 are marked legacy and Java 26 stays unavailable", () => {
  for (const majorVersion of [16, 22]) {
    assert.equal(javaRuntimeCatalog.find((runtime) => runtime.majorVersion === majorVersion)?.support, "legacy");
  }

  const java26 = javaRuntimeCatalog.find((runtime) => runtime.majorVersion === 26);
  assert.equal(java26?.imageStatus, "unavailable");
  assert.equal(java26?.image, null);
});
