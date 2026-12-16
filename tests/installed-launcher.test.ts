import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createServer } from "node:net";
const { validate, available } = createRequire(import.meta.url)(
  "../scripts/run-installed.cjs",
);
test("Installed launcher refuses missing builds and malformed configuration", () => {
  mkdirSync("work", { recursive: true });
  const root = mkdtempSync(resolve("work", "installed-launcher-"));
  const env = {
    DATABASE_URL: "postgres://fixture",
    APP_ORIGIN: "http://localhost:3000",
    PORT: "3001",
  };
  assert.throws(() => validate(root, {}), /Configuration is missing/);
  assert.throws(
    () =>
      validate(root, { ...env, APP_ORIGIN: "http://localhost:3000/candidate" }),
    /without a path/,
  );
  assert.throws(() => validate(root, { ...env, PORT: "3004" }), /API port/);
  assert.throws(() => validate(root, env), /build is incomplete/);
  for (const file of [
    "apps/api/dist/main.js",
    "apps/web/.next/BUILD_ID",
    "node_modules/next/dist/bin/next",
  ]) {
    const target = resolve(root, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, "fixture");
  }
  assert.equal(validate(root, env), "http://localhost:3000");
});
test("Installed launcher refuses an occupied port without stopping its owner", async () => {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "0.0.0.0", done));
  const address = server.address();
  assert(address && typeof address !== "string");
  try {
    await assert.rejects(available(address.port), /already in use/);
    assert(server.listening);
  } finally {
    await new Promise<void>((done, reject) =>
      server.close((e) => (e ? reject(e) : done())),
    );
  }
  await available(address.port);
});
