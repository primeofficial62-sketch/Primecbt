import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { handleR2Upload, handleR2Pdf } from "../src/handlers/r2-materials.mjs";

const secret = "test-admin-session-secret";
const sign = value => crypto.createHmac("sha256", secret).update(value).digest("hex");
const key = "course-materials/reader-test.pdf";

test("R2 upload accepts only a signed, hash-matched PDF and stores it in the bucket", async () => {
  const bytes = Buffer.from("%PDF-test");
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  const expires = Math.floor(Date.now() / 1000) + 120;
  const signature = sign("put|" + key + "|" + expires + "|" + hash);
  let stored = null;
  const env = {
    ADMIN_SESSION_SECRET: secret,
    PDF_BUCKET: { async put(path, body, options) { stored = { path, body: Buffer.from(body), options }; } }
  };
  const request = new Request("https://prime-cbt.name.ng/api/r2-upload/" + encodeURIComponent(key) + "?e=" + expires + "&h=" + hash + "&s=" + signature, {
    method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes
  });
  const response = await handleR2Upload(request, env);
  assert.equal(response.status, 201);
  assert.equal(stored.path, key);
  assert.deepEqual(stored.body, bytes);
  assert.equal(stored.options.customMetadata.sha256, hash);
});

test("R2 upload rejects invalid signatures, MIME mismatches and altered content", async () => {
  const bytes = Buffer.from("%PDF-test");
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  const expires = Math.floor(Date.now() / 1000) + 120;
  let writes = 0;
  const env = { ADMIN_SESSION_SECRET: secret, PDF_BUCKET: { async put() { writes++; } } };
  const url = (sig, digest = hash) => "https://prime-cbt.name.ng/api/r2-upload/" + encodeURIComponent(key) + "?e=" + expires + "&h=" + digest + "&s=" + sig;
  const badSignature = await handleR2Upload(new Request(url("bad"), { method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes }), env);
  assert.equal(badSignature.status, 403);
  const badMime = await handleR2Upload(new Request(url(sign("put|" + key + "|" + expires + "|" + hash)), { method: "PUT", headers: { "content-type": "text/plain" }, body: bytes }), env);
  assert.equal(badMime.status, 415);
  const wrongHash = "0".repeat(64);
  const changed = await handleR2Upload(new Request(url(sign("put|" + key + "|" + expires + "|" + wrongHash), wrongHash), { method: "PUT", headers: { "content-type": "application/pdf" }, body: bytes }), env);
  assert.equal(changed.status, 422);
  assert.equal(writes, 0);
});

test("R2 PDF reads enforce signed paths and support byte-range requests", async () => {
  const full = Buffer.from("%PDF-abcdef");
  let requestedRange = null;
  const env = {
    ADMIN_SESSION_SECRET: secret,
    PDF_BUCKET: {
      async get(path, options) {
        requestedRange = options && options.range || null;
        if (!options) return { size: full.length, httpMetadata: { contentType: "application/pdf" }, body: new Response(full).body };
        const part = full.subarray(options.range.offset, options.range.offset + options.range.length);
        return { body: new Response(part).body };
      }
    }
  };
  const signature = sign("read|" + key);
  const response = await handleR2Pdf(new Request("https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(key) + "?s=" + signature, { headers: { range: "bytes=0-4" } }), env);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 0-4/" + full.length);
  assert.equal(response.headers.get("content-length"), "5");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), full.subarray(0, 5));
  assert.deepEqual(requestedRange, { offset: 0, length: 5 });
});

test("R2 PDF reads reject invalid ranges and unsigned URLs", async () => {
  const full = Buffer.from("%PDF-abc");
  const env = {
    ADMIN_SESSION_SECRET: secret,
    PDF_BUCKET: { async get() { return { size: full.length, httpMetadata: { contentType: "application/pdf" }, body: new Response(full).body }; } }
  };
  const unsigned = await handleR2Pdf(new Request("https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(key)), env);
  assert.equal(unsigned.status, 404);
  const signature = sign("read|" + key);
  const invalidRange = await handleR2Pdf(new Request("https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(key) + "?s=" + signature, { headers: { range: "bytes=999-1000" } }), env);
  assert.equal(invalidRange.status, 416);
});


test("R2 PDF range and HEAD requests use metadata-only reads and honor validators", async () => {
  const full = Buffer.from("%PDF-0123456789");
  let heads = 0, fullGets = 0, rangeGets = 0;
  const etag = '"reader-etag"';
  const env = {
    ADMIN_SESSION_SECRET: secret,
    PDF_BUCKET: {
      async head(path) {
        heads++;
        return { size: full.length, httpEtag: etag, httpMetadata: { contentType: "application/pdf" } };
      },
      async get(path, options) {
        if (options && options.range) {
          rangeGets++;
          const part = full.subarray(options.range.offset, options.range.offset + options.range.length);
          return { body: new Response(part).body };
        }
        fullGets++;
        return { size: full.length, httpEtag: etag, httpMetadata: { contentType: "application/pdf" }, body: new Response(full).body };
      }
    }
  };
  const signed = "https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(key) + "?s=" + sign("read|" + key);
  const range = await handleR2Pdf(new Request(signed, { headers: { range: "bytes=2-5" } }), env);
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("content-range"), "bytes 2-5/" + full.length);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), full.subarray(2, 6));
  assert.equal(heads, 1);
  assert.equal(rangeGets, 1);
  assert.equal(fullGets, 0);

  const head = await handleR2Pdf(new Request(signed, { method: "HEAD" }), env);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(full.length));
  assert.equal(heads, 2);
  assert.equal(fullGets, 0);

  const cached = await handleR2Pdf(new Request(signed, { headers: { "if-none-match": etag } }), env);
  assert.equal(cached.status, 304);
  assert.equal(heads, 3);
  assert.equal(fullGets, 0);

  const changed = await handleR2Pdf(new Request(signed, { headers: { range: "bytes=2-5", "if-range": '"old-etag"' } }), env);
  assert.equal(changed.status, 200);
  assert.deepEqual(Buffer.from(await changed.arrayBuffer()), full);
  assert.equal(fullGets, 1);
});

test("R2 PDF reads support safely nested course folders and filenames containing spaces", async () => {
  const nestedKey = "course-materials/100 Level/ACC 101/lecture 1.pdf";
  const bytes = Buffer.from("%PDF-nested");
  const env = {
    ADMIN_SESSION_SECRET: secret,
    PDF_BUCKET: {
      async get(path) {
        assert.equal(path, nestedKey);
        return { size: bytes.length, httpMetadata: { contentType: "application/pdf" }, body: new Response(bytes).body };
      }
    }
  };
  const signature = sign("read|" + nestedKey);
  const response = await handleR2Pdf(new Request(
    "https://prime-cbt.name.ng/api/material-pdf/" + encodeURIComponent(nestedKey) + "?s=" + signature
  ), env);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
});
