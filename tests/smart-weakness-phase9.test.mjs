import test from "node:test";
import assert from "node:assert/strict";
import { buildWeaknessAnalysis } from "../src/handlers/learning-intelligence.mjs";

const event = (topic, correct, total, created_at, course_code = "BIO 101") => ({
  event_type: "practice_result", topic, course_code, created_at,
  details: { correct, total }
});

test("Phase 9 groups practice evidence by course and topic without mixing courses", () => {
  const result = buildWeaknessAnalysis([
    event("Cell structure", 2, 5, "2026-12-24T10:00:00Z", "BIO 101"),
    event("Cell structure", 4, 5, "2026-12-23T10:00:00Z", "BIO 101"),
    event("Cell structure", 5, 5, "2026-12-22T10:00:00Z", "BIO 101"),
    event("Cell structure", 1, 5, "2026-12-21T10:00:00Z", "BIO 102")
  ]);
  assert.equal(result.total_topics, 2);
  assert.equal(result.topics.find(x => x.course_code === "BIO 101").accuracy, 73);
  assert.equal(result.topics.find(x => x.course_code === "BIO 102").confidence, "limited");
});

test("Phase 9 identifies evidence-backed weak topics and actionable recommendations", () => {
  const result = buildWeaknessAnalysis([
    event("Genetics", 2, 5, "2026-12-24T10:00:00Z"),
    event("Genetics", 2, 5, "2026-12-23T10:00:00Z"),
    event("Genetics", 1, 5, "2026-12-22T10:00:00Z"),
    event("Genetics", 3, 5, "2026-12-21T10:00:00Z")
  ]);
  assert.equal(result.needs_attention.length, 1);
  assert.equal(result.needs_attention[0].accuracy, 40);
  assert.match(result.needs_attention[0].recommendation, /short set of questions/i);
});

test("Phase 9 does not label low-evidence topics as weaknesses and detects improvement", () => {
  const result = buildWeaknessAnalysis([
    event("Ecology", 5, 5, "2026-12-24T10:00:00Z"),
    event("Ecology", 5, 5, "2026-12-23T10:00:00Z"),
    event("Ecology", 4, 5, "2026-12-22T10:00:00Z"),
    event("Ecology", 1, 5, "2026-12-21T10:00:00Z"),
    event("Ecology", 1, 5, "2026-12-20T10:00:00Z"),
    event("Ecology", 1, 5, "2026-12-19T10:00:00Z"),
    event("One-off topic", 0, 5, "2026-12-24T11:00:00Z")
  ]);
  const ecology = result.topics.find(x => x.topic === "Ecology");
  const oneOff = result.topics.find(x => x.topic === "One-off topic");
  assert.equal(ecology.trend, "improving");
  assert.equal(oneOff.status, "monitor");
  assert.equal(result.needs_attention.some(x => x.topic === "One-off topic"), false);
});
