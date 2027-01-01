import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const handler = await readFile(new URL("../src/handlers/student-course-selections.mjs", import.meta.url), "utf8");
const sharedAuth = await readFile(new URL("../prime-auth.js", import.meta.url), "utf8");
const worker = await readFile(new URL("../src/index.mjs", import.meta.url), "utf8");
const page = await readFile(new URL("../my-courses.html", import.meta.url), "utf8");

test("student course selections authenticate with current Auth and store selections in D1", () => {
  assert.match(handler, /ndwoatgzmrsvedvgbrpe\.supabase\.co/);
  const handlerKey = handler.match(/const AUTH_KEY = "([^"]+)"/)?.[1];
  const sharedKey = sharedAuth.match(/var SUPABASE_KEY = '([^']+)'/)?.[1];
  assert.equal(handlerKey, sharedKey, "Worker API must use the same current project publishable key as the shared browser Auth client");
  assert.match(handler, /student_course_selections/);
  assert.match(handler, /env\.DB\.batch\(statements\)/);
  assert.match(handler, /status='active'/);
  assert.match(handler, /course_offerings/);
  assert.doesNotMatch(handler, /ibuqvaqlkpcqqreybiec/);
  assert.doesNotMatch(handler, /\/rest\/v1\//);
});

test("Worker exposes the authenticated course-selection endpoint", () => {
  assert.match(worker, /handleStudentCourseSelections/);
  assert.match(worker, /\/api\/student-course-selections/);
});

test("My Courses uses shared Auth and the D1 API, not retired database tables", () => {
  assert.match(page, /prime-auth\.js/);
  assert.match(page, /\/api\/student-course-selections/);
  assert.doesNotMatch(page, /ibuqvaqlkpcqqreybiec/);
  assert.doesNotMatch(page, /\.from\(/);
  assert.doesNotMatch(page, /\.rpc\(/);
});
