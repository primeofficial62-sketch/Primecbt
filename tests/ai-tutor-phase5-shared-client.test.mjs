import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("PRIME AI Tutor uses the shared application Supabase client", async () => {
  const [chat, tutor, page, auth] = await Promise.all([
    readFile(new URL("../ai-assistant-chat.js", import.meta.url), "utf8"),
    readFile(new URL("../ai-tutor.js", import.meta.url), "utf8"),
    readFile(new URL("../ai-tutor.html", import.meta.url), "utf8"),
    readFile(new URL("../prime-auth.js", import.meta.url), "utf8")
  ]);
  assert.match(auth, /window\\.PrimeAuth\\s*=/);
  assert.match(auth, /window\\.supabaseClient\\s*=\\s*client/);
  assert.match(chat, /window\\.PrimeAuth\\s*&&\\s*window\\.PrimeAuth\\.client/);
  assert.match(tutor, /window\\.PrimeAuth\\s*&&\\s*window\\.PrimeAuth\\.client/);
  assert.doesNotMatch(chat, /window\\.supabase\\.createClient/);
  assert.doesNotMatch(tutor, /window\\.supabase\\.createClient/);
  assert.ok(page.indexOf("/prime-auth.js") < page.indexOf("ai-assistant-chat.js"));
  assert.match(auth, /autoRefreshToken:\\s*true/);
  assert.match(auth, /persistSession:\\s*true/);
});

test("PRIME AI Tutor theme uses the approved navy and mint brand tokens", async () => {
  const page = await readFile(new URL("../ai-tutor.html", import.meta.url), "utf8");
  assert.match(page, /--bg:#070D1C/);
  assert.match(page, /--panel:#10192B/);
  assert.match(page, /--blue:#31D3A2/);
  assert.doesNotMatch(page, /C75B12|F29A55/);
});
