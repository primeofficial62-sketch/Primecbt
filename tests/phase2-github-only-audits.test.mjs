import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("R2 material review planner is GitHub-artifact-only and never writes database links", async () => {
  const script = await read("scripts/build-r2-material-review-plan.mjs");
  assert.match(script, /LIVE_TURSO_READ_ONLY_GITHUB_ARTIFACT_NO_WRITES/);
  assert.match(script, /auto_assignments: 0/);
  assert.match(script, /database_writes: 0/);
  assert.match(script, /@libsql\/client/);
  assert.match(script, /SELECT id,course_id,title,storage_key/);
  assert.doesNotMatch(script, /CLOUDFLARE_API_TOKEN|PRIME_CBT_D1_ID|INSERT\s+INTO|UPDATE\s+course_materials|DELETE\s+FROM/i);
  assert.match(script, /single_course_candidate/);
  assert.match(script, /multi_course_document/);
  assert.match(script, /course_missing_from_catalogue/);\n  assert.match(script, /MANUAL_REVIEW_DETAIL/);\n  assert.match(script, /r2_key/);
});

test("national course catalogue audit requires official course-level evidence, not just an institution directory", async () => {
  const script = await read("scripts/validate-national-course-catalogue.mjs");
  assert.match(script, /institutions_without_course_rows/);
  assert.match(script, /official_scope_verified/);
  assert.match(script, /official_scope_source/);
  assert.match(script, /official_level_code/);
  assert.match(script, /official_programme_scope/);
  assert.match(script, /placeholder_course_titles/);
  assert.match(script, /national_course_catalogue_complete/);
  for (const check of ["duplicate_institution_ids","courses_with_unknown_institution","courses_missing_code_or_title","duplicate_course_codes_within_institution","course_metadata_parse_errors","official_level_code_valid","active_unverified_course_rows"]) assert.match(script, new RegExp(check));
  assert.match(script, /GITHUB_BACKUP_SNAPSHOT_AUDIT_NO_DATABASE_WRITES/);
});

test("R2 topic extraction is dormant unless a read-only preview is explicitly requested", async () => {
  const workflow = await read(".github/workflows/phase2-r2-topic-extraction.yml");
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("run_dry_run:"));
  assert.ok(workflow.includes("default: false"));
  assert.ok(workflow.includes('APPLY: "false"'));
  assert.ok(workflow.includes('IMPORT_DRAFTS_APPROVED: "false"'));
  assert.ok(!workflow.includes("pull_request:"));
  assert.ok(!workflow.includes("push:"));
});

test("R2 course mapping workflow cannot run automatically or write without explicit gates", async () => {
  const workflow = await read(".github/workflows/map-r2-course-materials.yml");
  const script = await read("scripts/map-r2-course-materials.mjs");
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes('default: "false"'));
  assert.ok(workflow.includes("PRIME_CBT_ALLOW_R2_COURSE_LINK_WRITES"));
  assert.ok(!workflow.includes("workflow_run:"));
  assert.ok(!workflow.includes("push:"));
  assert.ok(script.includes("APPLY_R2_COURSE_LINKS"));
});


test("national catalogue validator accepts verified university, polytechnic and college level systems", async () => {
  const directory = await mkdtemp(new URL("file://" + tmpdir() + "/prime-catalogue-"));
  try {
    const backupPath = new URL("./backup.json", "file://" + directory + "/").pathname;
    const reportPath = new URL("./report.json", "file://" + directory + "/").pathname;
    const institutions = [
      { id: "uni", name: "Test University" },
      { id: "poly", name: "Test Polytechnic" },
      { id: "college", name: "Test College" }
    ];
    const makeCourse = (institution_id, course_code, level) => ({
      institution_id, course_code, title: course_code + " verified title", status: "inactive",
      metadata_json: JSON.stringify({
        ...(institution_id === "uni" ? {
          course_title_verified: true, department_verified: true, programme_verified: true,
          offering_level_verified: true, official_source_urls: ["https://example.edu.ng/academic-calendar.pdf"],
          offering_levels: [level], programme_scope: "programme-1"
        } : {
          official_scope_verified: true,
          official_scope_source: "https://example.edu.ng/academic-calendar.pdf",
          official_level_code: level,
          official_programme_scope: ["programme-1"]
        })
      })
    });
    const backup = { tables: { institutions, courses: [
      makeCourse("uni", "BIO 101", "100"),
      makeCourse("poly", "NDM 101", "ND II"),
      makeCourse("college", "EDU 101", "NCE III")
    ] } };
    await writeFile(backupPath, JSON.stringify(backup));
    await execFileAsync(process.execPath, ["scripts/validate-national-course-catalogue.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, ACADEMIC_BACKUP_PATH: backupPath, NATIONAL_CATALOGUE_REPORT_PATH: reportPath }
    });
    const report = JSON.parse(await readFile(reportPath, "utf8"));
    assert.equal(report.course_rows_with_invalid_official_level, 0);
    assert.equal(report.institutions_with_all_courses_officially_scope_verified, 3);
    assert.equal(report.national_course_catalogue_complete, true);
    backup.tables.courses.push(makeCourse("unknown", "BIO 101", "700"));
    await writeFile(backupPath, JSON.stringify(backup));
    await execFileAsync(process.execPath, ["scripts/validate-national-course-catalogue.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, ACADEMIC_BACKUP_PATH: backupPath, NATIONAL_CATALOGUE_REPORT_PATH: reportPath }
    });
    const rejected = JSON.parse(await readFile(reportPath, "utf8"));
    assert.equal(rejected.courses_with_unknown_institution, 1);
    assert.equal(rejected.course_rows_with_invalid_official_level, 1);
    assert.equal(rejected.national_course_catalogue_complete, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
