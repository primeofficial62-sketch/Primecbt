import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleR2Upload } from "../src/handlers/r2-materials.mjs";

test("oversized signed R2 uploads are rejected from Content-Length before body buffering", async () => {
  const secret = "test-admin-session-secret";
  const key = "course-materials/large.pdf";
  const bytes = Buffer.from("%PDF-small");
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  const expires = Math.floor(Date.now() / 1000) + 120;
  const signature = crypto.createHmac("sha256", secret)
    .update("put|" + key + "|" + expires + "|" + hash).digest("hex");
  let writes = 0;
  const env = { ADMIN_SESSION_SECRET: secret, PDF_BUCKET: { async put() { writes++; } } };
  const request = new Request(
    "https://prime-cbt.name.ng/api/r2-upload/" + encodeURIComponent(key) + "?e=" + expires + "&h=" + hash + "&s=" + signature,
    { method: "PUT", headers: { "content-type": "application/pdf", "content-length": String(96 * 1024 * 1024) }, body: bytes }
  );
  const response = await handleR2Upload(request, env);
  assert.equal(response.status, 413);
  assert.equal(writes, 0);
});
