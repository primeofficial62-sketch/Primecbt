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
  assert.match(html, /beforeSave: function \(d, existing\) \{ d\.id = existing && existing\.id \? existing\.id : \(d\.id \|\| crypto\.randomUUID\(\)\); \}/);
  assert.match(html, /This institution still has/);\n  assert.match(html, /programme record\\(s\\)/);
  assert.match(d1, /institutions: \['id','name','slug','status'/);
  assert.match(d1, /faculties: \['id','institution_id','name','slug'/);
  assert.match(d1, /departments: \['id','institution_id','faculty_id','name','slug'/);
  assert.match(d1, /academic_levels: \['id','institution_id','name','sort_order'/);
});

test("Institution directory deletion does not cascade into programme records", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  const start = html.indexOf("async function deleteInstitution()");
  const end = html.indexOf("async function deleteFaculty", start);
  assert.ok(start >= 0 && end > start);
  const deletion = html.slice(start, end);
  assert.match(deletion, /fetchAllRows\('programmes', \{ filters: \{ institution_id:/);
  assert.match(deletion, /Set its status to inactive instead/);
  assert.doesNotMatch(deletion, /removeRows\('programmes'/);
});
