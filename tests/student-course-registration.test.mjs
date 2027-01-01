import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleStudentCourseRegistration } from "../src/handlers/student-course-registration.mjs";

const read = async path => readFile(new URL(path, import.meta.url), "utf8");
const registration = await read("../src/handlers/student-course-registration.mjs");
const selections = await read("../src/handlers/student-course-selections.mjs");
const worker = await read("../src/index.mjs");
const page = await read("../my-courses.html");
const schema = await read("../migrations/0001_prime_cbt_application_core.sql");

test("course registration and enrolment use the existing D1 tables without schema changes", () => {
  assert.match(registration, /course_registrations/);
  assert.match(registration, /student_enrollments/);
  assert.match(registration, /student_course_selections/);
  assert.match(registration, /audit_logs/);
  assert.match(registration, /env\.DB\.batch\(statements\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS course_registrations/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS student_enrollments/);
  assert.doesNotMatch(registration, /CREATE TABLE|ALTER TABLE/);
});

test("registration period comes from eligible Turso course offerings, never student-supplied session data", () => {
  assert.match(registration, /co\.academic_session/);
  assert.match(registration, /co\.semester/);
  assert.match(registration, /course_offerings/);
  assert.match(schema, /course_registrations \([^;]*academic_session TEXT NOT NULL/);
  assert.match(registration, /action !== "register_selected"/);
  assert.doesNotMatch(registration, /body\.academic_session|body\.semester/);
  assert.match(registration, /ON CONFLICT\(auth_user_id,course_id,academic_session,semester\)/);
});

test("Worker exposes the authenticated registration endpoint", () => {
  assert.match(worker, /handleStudentCourseRegistration/);
  assert.match(worker, /\/api\/student-course-registration/);
});

test("My Courses provides an explicit register action and displays registration status", () => {
  assert.match(page, /id="register"/);
  assert.match(page, /\/api\/student-course-registration/);
  assert.match(page, /register_selected/);
  assert.match(page, /registrationInfo/);
  assert.match(page, /registeredCourses/);
});

test("academic level lookup uses columns that exist in the D1 schema", () => {
  assert.match(selections, /SELECT name,sort_order FROM academic_levels/);
  assert.match(registration, /SELECT name,sort_order FROM academic_levels/);
  assert.doesNotMatch(selections, /SELECT level_code FROM academic_levels/);
  assert.doesNotMatch(registration, /SELECT level_code FROM academic_levels/);
});

test("unauthenticated registration fails closed before touching D1", async () => {
  const response = await handleStudentCourseRegistration(new Request("https://prime-cbt.name.ng/api/student-course-registration"), {
    DB: { prepare() { throw new Error("D1 should not be reached"); }, batch() { throw new Error("D1 should not be reached"); } }
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /Sign in/);
});

test("unsupported registration methods are rejected", async () => {
  const response = await handleStudentCourseRegistration(new Request("https://prime-cbt.name.ng/api/student-course-registration", { method: "DELETE" }), {});
  assert.equal(response.status, 405);
});
