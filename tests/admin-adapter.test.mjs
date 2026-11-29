import test from "node:test";
import assert from "node:assert/strict";
import { handleAdmin } from "../src/handlers/admin.mjs";

test("admin adapter preserves method validation", async () => {
  const response = await handleAdmin(
    new Request("https://prime-cbt.name.ng/api/admin", { method: "GET" }),
    {},
    { waitUntil() {} }
  );
  assert.equal(response.status, 405);
  assert.deepEqual(await response.json(), { error: "Method not allowed." });
  assert.equal(response.headers.get("cache-control"), "no-store");
});
