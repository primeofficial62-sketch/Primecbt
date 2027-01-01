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
  if (![ "Algebra and Trigonometry", "Algebra" ].includes(String(a.title)) ||
      ![ "Algebra and Trigonometry", "Algebra" ].includes(String(b.title))) {
    throw new Error("MTS 101 title is neither the expected legacy nor reconciled value.");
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

  // MTS 105 is officially Algebra and Trigonometry for Biological Sciences;
  // "Set Theory" is a topic in its published synopsis, not the course title.
  const d1Mts105 = (await d1("SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 105'")).results || [];
  const tursoMts105 = (await db.execute("SELECT id,course_code,title,status,metadata_json FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='MTS 105'")).rows;
  if (d1Mts105.length !== 1 || tursoMts105.length !== 1) throw new Error("Expected exactly one MTS 105 row in D1 and Turso.");
  const m105a = d1Mts105[0], m105b = tursoMts105[0];
  if (String(m105a.id) !== String(m105b.id)) throw new Error("D1/Turso MTS 105 IDs differ.");
  if (![ "Set Theory", "Algebra and Trigonometry for Biological Sciences" ].includes(String(m105a.title)) ||
      ![ "Set Theory", "Algebra and Trigonometry for Biological Sciences" ].includes(String(m105b.title))) {
    throw new Error("MTS 105 title is neither the expected legacy nor reconciled value.");
  }
  if (String(m105a.status) !== "inactive" || String(m105b.status) !== "inactive") throw new Error("MTS 105 is not inactive in both stores; no MTS 105 write performed.");
  const mts105Note = "Official FUNAAB MTS 105 synopsis identifies the course as Algebra and Trigonometry for Biological Sciences. Set theory is one of the listed topics, not the course title. Keep course inactive pending programme/offering and learning-content verification.";
  const mts105Source = "https://funaab.edu.ng/mts-105-course-synopsis/";
  await d1("UPDATE courses SET title='Algebra and Trigonometry for Biological Sciences',metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(mts105Source)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(mts105Note)+"),updated_at=datetime('now') WHERE id="+lit(String(m105a.id))+" AND course_code='MTS 105' AND title='Set Theory' AND status='inactive'");
  await db.execute({
    sql: "UPDATE courses SET title=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND course_code='MTS 105' AND title='Set Theory' AND status='inactive'",
    args: ["Algebra and Trigonometry for Biological Sciences", mts105Source, mts105Note, String(m105b.id)]
  });
  const d1Mts105After = (await d1("SELECT id,course_code,title,status FROM courses WHERE id="+lit(String(m105a.id)))).results || [];
  const tursoMts105After = (await db.execute({sql:"SELECT id,course_code,title,status FROM courses WHERE id=?",args:[String(m105b.id)]})).rows;
  if (d1Mts105After.length !== 1 || tursoMts105After.length !== 1 ||
      String(d1Mts105After[0].title) !== "Algebra and Trigonometry for Biological Sciences" ||
      String(tursoMts105After[0].title) !== "Algebra and Trigonometry for Biological Sciences" ||
      String(d1Mts105After[0].status) !== "inactive" || String(tursoMts105After[0].status) !== "inactive") {
    throw new Error("Post-update MTS 105 D1/Turso verification failed.");
  }
  console.log("MTS105_OFFICIAL_TITLE: Algebra and Trigonometry for Biological Sciences");
  console.log("MTS105_OFFICIAL_SOURCE: " + mts105Source);
  console.log("MTS105_D1_TURSO_TITLE_PARITY: verified");
  console.log("MTS105_COURSE_STATUS: inactive (unchanged)");
  console.log("MTS105_QUESTION_CONTENT_AND_MATERIALS: unchanged");

  // The R2 filename "ANP 102 Digestion notes" describes one topic, not the official course title.
  const d1Anp102 = (await d1("SELECT id,course_code,title,status FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='ANP 102'")).results || [];
  const tursoAnp102 = (await db.execute("SELECT id,course_code,title,status FROM courses WHERE institution_id=(SELECT id FROM institutions WHERE slug='funaab') AND course_code='ANP 102'")).rows;
  if (d1Anp102.length !== 1 || tursoAnp102.length !== 1) throw new Error("Expected exactly one ANP 102 row in D1 and Turso.");
  const anp102a = d1Anp102[0], anp102b = tursoAnp102[0];
  const anp102Official = "Introductory Animal Physiology II";
  const anp102Legacy = "Animal Physiology: Digestion";
  if (String(anp102a.id) !== String(anp102b.id)) throw new Error("D1/Turso ANP 102 IDs differ.");
  if (![anp102Legacy, anp102Official].includes(String(anp102a.title)) ||
      ![anp102Legacy, anp102Official].includes(String(anp102b.title))) throw new Error("ANP 102 title is neither the expected legacy nor official value.");
  if (String(anp102a.status) !== "inactive" || String(anp102b.status) !== "inactive") throw new Error("ANP 102 is not inactive in both stores.");
  const anp102Note = "Official FUNAAB ANP 102 synopsis identifies the course as Introductory Animal Physiology II. Digestion is one component of the broader course, not the course title. Keep inactive pending programme/offering and learning-content verification.";
  const anp102Source = "https://funaab.edu.ng/anp-102-course-synopsis/";
  await d1("UPDATE courses SET title="+lit(anp102Official)+",metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',"+lit(anp102Source)+",'$.official_course_title_verified',json('true'),'$.course_identity_review',"+lit(anp102Note)+"),updated_at=datetime('now') WHERE id="+lit(String(anp102a.id))+" AND course_code='ANP 102' AND title="+lit(anp102Legacy)+" AND status='inactive'");
  await db.execute({
    sql: "UPDATE courses SET title=?,metadata_json=json_set(COALESCE(metadata_json,'{}'),'$.official_title_source',?,'$.official_course_title_verified',json('true'),'$.course_identity_review',?),updated_at=datetime('now') WHERE id=? AND course_code='ANP 102' AND title=? AND status='inactive'",
    args: [anp102Official, anp102Source, anp102Note, String(anp102b.id), anp102Legacy]
  });
  const d1Anp102After = (await d1("SELECT id,course_code,title,status FROM courses WHERE id="+lit(String(anp102a.id)))).results || [];
  const tursoAnp102After = (await db.execute({sql:"SELECT id,course_code,title,status FROM courses WHERE id=?",args:[String(anp102b.id)]})).rows;
  if (d1Anp102After.length !== 1 || tursoAnp102After.length !== 1 ||
      String(d1Anp102After[0].title) !== anp102Official || String(tursoAnp102After[0].title) !== anp102Official ||
      String(d1Anp102After[0].status) !== "inactive" || String(tursoAnp102After[0].status) !== "inactive") {
    throw new Error("Post-update ANP 102 D1/Turso verification failed.");
  }
  console.log("ANP102_OFFICIAL_TITLE: " + anp102Official);
  console.log("ANP102_OFFICIAL_SOURCE: " + anp102Source);
  console.log("ANP102_D1_TURSO_TITLE_PARITY: verified");
  console.log("ANP102_COURSE_STATUS: inactive (unchanged)");
  console.log("ANP102_QUESTION_CONTENT_AND_MATERIALS: unchanged");
} finally {
  await db.close();
}
