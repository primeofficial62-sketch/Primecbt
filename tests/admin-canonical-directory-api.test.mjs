import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Admin API permits canonical institution-scoped D1 directory records", async () => {
  const api = await readFile(new URL("../api/admin.js", import.meta.url), "utf8");
  const adapter = await readFile(new URL("../api/admin-d1.js", import.meta.url), "utf8");
  assert.match(api, /institutions: \{ cols: \['id','name','slug','status','institution_type','ownership','state'\]/);
  assert.match(api, /faculties: \{ cols: \['id','institution_id','name','slug'\]/);
  assert.match(api, /departments: \{ cols: \['id','institution_id','faculty_id','name','slug'\]/);
  assert.match(api, /programmes: \{ cols: \['id','institution_id','department_id','name','award','slug','status'\]/);
  assert.match(api, /academic_levels: \{ cols: \['id','institution_id','name','sort_order'\]/);
  assert.match(api, /programmes:'universities'/);
  assert.match(api, /academic_levels:'levels'/);
  assert.match(api, /'programmes'\]\s*\.includes\(table\)/);
  assert.match(adapter, /institutions: \['id','name','slug','status','institution_type','ownership','state'/);
  assert.match(adapter, /faculties: \['id','institution_id','name','slug'/);
  assert.match(adapter, /departments: \['id','institution_id','faculty_id','name','slug'/);
  assert.match(adapter, /programmes: \['id','institution_id','department_id','name','award','slug','status'/);
  assert.match(adapter, /academic_levels: \['id','institution_id','name','sort_order'/);
});

test("Legacy school and college lists are replaced by the canonical institution manager", async () => {
  const html = await readFile(new URL("../admin/admin.html", import.meta.url), "utf8");
  const start = html.indexOf("var SECTIONS = [");
  const end = html.indexOf("\n  ];", start);
  assert.ok(start >= 0 && end > start);
  const sections = html.slice(start, end);
  assert.doesNotMatch(sections, /id: 'schools'/);
  assert.doesNotMatch(sections, /id: 'colleges'/);
  assert.doesNotMatch(sections, /id: 'departments'/);
  assert.match(sections, /id: 'levels'.*table: 'academic_levels'/s);
});
