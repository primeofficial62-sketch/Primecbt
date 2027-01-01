import { createClient } from "@libsql/client";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseId = process.env.PRIME_CBT_D1_ID;
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
for (const [name, value] of Object.entries({ accountId, apiToken, databaseId, tursoUrl, tursoToken })) {
  if (!value) throw new Error("Missing " + name);
}
if (!tursoUrl.startsWith("libsql://")) throw new Error("TURSO_DATABASE_URL must use libsql://.");

const db = createClient({ url: tursoUrl, authToken: tursoToken });
const d1Url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
async function d1(sql) {
  const response = await fetch(d1Url, {
    method: "POST",
    headers: { Authorization: "Bearer " + apiToken, "Content-Type": "application/json" },
    body: JSON.stringify({ sql })
  });
  const payload = await response.json();
  if (!response.ok || payload.success !== true) throw new Error("D1 query failed: " + JSON.stringify(payload.errors || []));
  return payload.result?.[0] || {};
}
const lit = value => "'" + String(value).replace(/'/g, "''") + "'";
try {
  const d1Rows = (await d1("SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 101'")).results || [];
  const tursoRows = (await db.execute("SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 101'")).rows;
  if (d1Rows.length !== 1 || tursoRows.length !== 1) throw new Error("Expected exactly one MTS 101 row in D1 and Turso.");
  const a = d1Rows[0], b = tursoRows[0];
  if (String(a.id) !== String(b.id)) throw new Error("D1/Turso MTS 101 IDs differ.");
  if (String(a.title) !== "Algebra and Trigonometry" || String(b.title) !== "Algebra and Trigonometry") {
    throw new Error("MTS 101 title is not the expected legacy value; no write performed.");
  }
  if (String(a.status) !== "inactive" || String(b.status) !== "inactive") {
    throw new Error("MTS 101 is not inactive in both stores; no write performed.");
  }

  const set = await db.execute({
    sql: "SELECT s.id,s.title,s.status,s.question_count,COUNT(DISTINCT q.id) AS actual_questions,COUNT(DISTINCT o.id) AS actual_options FROM question_sets s LEFT JOIN question_set_items i ON i.question_set_id=s.id LEFT JOIN questions q ON q.id=i.question_id LEFT JOIN question_options o ON o.question_id=q.id WHERE s.course_id=? GROUP BY s.id",
    args: [String(b.id)]
  });
  const matchingSets = set.rows.filter(x => String(x.title).includes("Algebra and Trigonometry"));
  if (matchingSets.length !== 1 || String(matchingSets[0].status) !== "draft" ||
      Number(matchingSets[0].question_count) !== 100 ||
      Number(matchingSets[0].actual_questions) !== 100 ||
      Number(matchingSets[0].actual_options) !== 400) {
    throw new Error("Expected the 100-question Algebra and Trigonometry set to remain a complete draft; no write performed.");
  }

  const note = "Official FUNAAB MTS course synopsis identifies MTS 101 as Algebra. The imported 100-question source is titled Algebra and Trigonometry; review for MTS 102 content and split only after item-level academic verification. Keep course inactive and question set draft.";
  const metadataUpdate = "json_set(COALESCE(metadata_json,'{}'),'$.official_title_source','https://funaab.edu.ng/mts-course-synopsis/','$.official_course_title_verified',json('true'),'$.question_content_review',"+lit(note)+")";
  await d1("UPDATE courses SET title='Algebra',metadata_json=" + metadataUpdate + ",updated_at=datetime('now') WHERE id=" + lit(String(a.id)) + " AND course_code='MTS 101' AND title='Algebra and Trigonometry' AND status='inactive'");
  await db.execute({
    sql: "UPDATE courses SET title='Algebra',metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_course_title_verified',json('true'),'$.question_content_review',?),updated_at=datetime('now') WHERE id=? AND course_code='MTS 101' AND title='Algebra and Trigonometry' AND status='inactive'",
    args: ["https://funaab.edu.ng/mts-course-synopsis/", note, String(b.id)]
  });

  const d1After = (await d1("SELECT id,course_code,title,status FROM courses WHERE id=" + lit(String(a.id)))).results || [];
  const tursoAfter = (await db.execute({ sql: "SELECT id,course_code,title,status FROM courses WHERE id=?", args: [String(b.id)] })).rows;
  if (d1After.length !== 1 || tursoAfter.length !== 1 ||
      String(d1After[0].title) !== "Algebra" || String(tursoAfter[0].title) !== "Algebra" ||
      String(d1After[0].status) !== "inactive" || String(tursoAfter[0].status) !== "inactive") {
    throw new Error("Post-update D1/Turso title verification failed.");
  }
  console.log("MTS101_OFFICIAL_TITLE: Algebra");
  console.log("OFFICIAL_SOURCE: https://funaab.edu.ng/mts-course-synopsis/");
  console.log("D1_TURSO_TITLE_PARITY: verified");
  console.log("COURSE_STATUS: inactive (unchanged)");
  console.log("QUESTION_SET_STATUS: draft (unchanged)");
  console.log("QUESTIONS_OPTIONS_AND_SET_ITEMS: unchanged");
  console.log("MTS101_QUESTION_CONTENT_REVIEW_REQUIRED: true");
  console.log("NO_OTHER_COURSES_OR_STUDENT_PAYMENT_AUTH_DATA_TOUCHED: true");
} finally {
  await db.close();
}
