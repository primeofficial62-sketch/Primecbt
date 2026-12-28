import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleR2Upload } from "../src/handlers/r2-materials.mjs";

const secret = "test-admin-session-secret";
const key = "course-materials/safe.pdf";
const sign = value => crypto.createHmac("sha256", secret).update(value).digest("hex");

test("R2 upload links reject expired signatures and path traversal", async () => {
  const bytes = Buffer.from("%PDF-safe");
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  let writes = 0;
  const env = { ADMIN_SESSION_SECRET: secret, PDF_BUCKET: { async put() { writes++; } } };
  const expired = Math.floor(Date.now() / 1000) - 10;
  const expiredSig = sign("put|" + key + "|" + expired + "|" + hash);
  const expiredResponse = await handleR2Upload(new Request(
    "https://prime-cbt.name.ng/api/r2-upload/" + encodeURIComponent(key) + "?e=" + expired + "&h=" + hash + "&s=" + expiredSig,
    { method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes }
  ), env);
  assert.equal(expiredResponse.status, 403);

  const traversalKey = "../private/secret.pdf";
  const future = Math.floor(Date.now() / 1000) + 60;
  const traversalSig = sign("put|" + traversalKey + "|" + future + "|" + hash);
  const traversalResponse = await handleR2Upload(new Request(
    "https://prime-cbt.name.ng/api/r2-upload/" + encodeURIComponent(traversalKey) + "?e=" + future + "&h=" + hash + "&s=" + traversalSig,
    { method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes }
  ), env);
  assert.equal(traversalResponse.status, 403);
  assert.equal(writes, 0);
});
