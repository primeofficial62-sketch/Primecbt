import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Admin institution and level screens write canonical D1 rows with required IDs and slugs", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  const d1 = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(html, /fetchAllRows\('institutions'\)/);
  assert.match(html, /fetchAllRows\('faculties', \{ filters: \{ institution_id:/);
  assert.match(html, /fetchAllRows\('departments', \{ filters: \{ institution_id:/);
  assert.match(html, /function prepareDirectoryRow\(data, existing\)/);
  assert.match(html, /data\.id = existing && existing\.id \? existing\.id : \(data\.id \|\| crypto\.randomUUID\(\)\)/);
  assert.match(html, /data\.slug = directorySlug\(data\.name, data\.id\)/);
  assert.match(html, /table: 'institutions'/);
  assert.match(html, /table: 'faculties'/);
  assert.match(html, /table: 'departments'/);
  assert.match(html, /table: 'academic_levels'/);
  assert.match(html, /status: 'inactive'/);
  assert.match(html, /preserving every faculty, department, programme, course and student record/);
  assert.match(html, /beforeSave: function \(d, existing\) \{ d\.id = existing && existing\.id \? existing\.id : \(d\.id \|\| crypto\.randomUUID\(\)\); \}/);
  assert.match(d1, /institutions: \['id','name','slug','status'/);
  assert.match(d1, /faculties: \['id','institution_id','name','slug'/);
  assert.match(d1, /departments: \['id','institution_id','faculty_id','name','slug'/);
  assert.match(d1, /academic_levels: \['id','institution_id','name','sort_order'/);
});

test("Institution and academic directory deletes preserve linked records", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  const start = html.indexOf("async function deleteInstitution()");
  const end = html.indexOf("async function deleteFaculty", start);
  assert.ok(start >= 0 && end > start);
  const institutionDelete = html.slice(start, end);
  assert.match(institutionDelete, /status: 'inactive'/);
  assert.match(institutionDelete, /preserving every faculty, department, programme, course and student record/);
  assert.doesNotMatch(institutionDelete, /api\('remove', \{ table: 'institutions'/);
  const departmentStart = html.indexOf("async function deleteDepartment(item)");
  const departmentEnd = html.indexOf("view.onclick = function", departmentStart);
  const departmentDelete = html.slice(departmentStart, departmentEnd);
  assert.match(departmentDelete, /fetchAllRows\('programmes'/);
  assert.match(departmentDelete, /fetchAllRows\('student_profiles'/);
  assert.match(departmentDelete, /fetchAllRows\('courses'/);
  assert.match(departmentDelete, /cannot be deleted; keep it in the directory/);
});
