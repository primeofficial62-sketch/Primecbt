// Extracts conservative, evidence-backed topic outlines from existing R2 PDFs.
// All inserted records remain drafts; this module never publishes student-facing content.
const crypto = require('crypto');

function cleanLine(value) {
  return String(value || '').replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').replace(/\s+/g, ' ').replace(/[•·]+$/g, '').trim();
}

function extractOutline(text) {
  const topics = new Map();
  const subtopics = [];
  const lines = String(text || '').replace(/\r/g, '\n').split(/\n+/).map(cleanLine).filter(Boolean);
  const excluded = /^(contents|table of contents|references|bibliography|appendix|index|acknowledg?ments|preface|foreword|chapter summary|summary|review questions|references and further reading)\b/i;
  for (const line of lines) {
    if (line.length < 5 || line.length > 140 || excluded.test(line)) continue;
    if (/^\d{1,4}$/.test(line) || /^page\s+\d+/i.test(line)) continue;
    let match = line.match(/^(?:chapter|unit|module|part|topic)\s+([ivxlcdm]+|\d+)\s*[:.\-–)]\s*(.{3,100})$/i);
    if (match) {
      const title = cleanLine(match[2]);
      const key = String(match[1]).toLowerCase();
      if (title && title.length >= 4) topics.set(key, { title, evidence: line, order: topics.size + 1 });
      continue;
    }
    match = line.match(/^(\d{1,2})\.0\s*[.)\-:]?\s*(.{4,110})$/);
    if (match) {
      const title = cleanLine(match[2]);
      if (title) topics.set(match[1], { title, evidence: line, order: Number(match[1]) || topics.size + 1 });
      continue;
    }
    match = line.match(/^(\d{1,2})\.(\d{1,2})\s*[.)\-:]?\s*(.{4,110})$/);
    if (match) {
      const title = cleanLine(match[3]);
      if (title) subtopics.push({ parent: match[1], title, evidence: line, order: Number(match[2]) || subtopics.length + 1 });
    }
  }
  const output = [];
  for (const [key, topic] of topics) {
    const children = subtopics.filter(item => item.parent === key);
    output.push({ ...topic, key, subtopics: children });
  }
  return output;
}

// Approved incremental Phase 2 R2 draft-import pass: sanitize all extracted headings before insert.
module.exports = async function extractDraftTopics({ bucket, tursoUrl, tursoToken, offset = 0, limit = 3, dryRun = false }) {
  if (!bucket || typeof bucket.get !== 'function') throw new Error('Cloudflare R2 PDF storage is unavailable.');
  if (!String(tursoUrl || '').startsWith('libsql://') || !tursoToken) throw new Error('Turso academic database is not configured.');
  const { createClient } = await import('@libsql/client/web');
  const client = createClient({ url: tursoUrl, authToken: tursoToken });
  const summary = { processed: 0, created_topics: 0, created_subtopics: 0, would_create_topics: 0, would_create_subtopics: 0, dry_run: !!dryRun, preview: [], cleanup_preview: [], cleaned_subtopics: 0, would_clean_subtopics: 0, existing_skipped: 0, needs_ocr: 0, failed: [], next_offset: null, done: false };
  try {
    const materials = await client.execute({
      sql: "SELECT m.id,m.course_id,c.course_code,m.title,m.storage_key,m.source_etag FROM course_materials m JOIN courses c ON c.id=m.course_id WHERE m.status='pending_review' AND m.course_id IS NOT NULL AND m.storage_key LIKE 'course-materials/%.pdf' ORDER BY m.id LIMIT ? OFFSET ?",
      args: [Math.max(1, Math.min(Number(limit) || 3, 5)), Math.max(0, Number(offset) || 0)]
    });
    const rows = materials.rows.map(row => Object.fromEntries(Object.entries(row)));
    for (const material of rows) {
      summary.processed++;
      try {
        const object = await bucket.get(String(material.storage_key));
        if (!object) throw new Error('R2 object not found.');
        const bytes = Buffer.from(await object.arrayBuffer());
        let pdfParse;
        try { pdfParse = require('pdf-parse/lib/pdf-parse.js'); } catch (_) { pdfParse = require('pdf-parse'); }
        const parsed = await pdfParse(bytes);
        const text = String(parsed.text || '');
        if (text.replace(/\s/g, '').length < 200) {
          summary.needs_ocr++;
          continue;
        }
        const outline = extractOutline(text);
        if (!outline.length) {
          summary.failed.push({ material_id: String(material.id), title: String(material.title || ''), reason: 'No reliably numbered chapter/topic headings were found; manual outline or OCR review is needed.' });
          continue;
        }
        const existingTopics = await client.execute({ sql: 'SELECT id,title,metadata_json FROM course_topics WHERE course_id=?', args: [material.course_id] });
        const byTitle = new Map(existingTopics.rows.map(row => [cleanLine(row.title).toLowerCase(), Object.fromEntries(Object.entries(row))]));
        let topicOrder = Number((await client.execute({ sql: 'SELECT COALESCE(MAX(sort_order),0) AS n FROM course_topics WHERE course_id=?', args: [material.course_id] })).rows[0]?.n || 0);
        for (const candidate of outline) {
          let topic = byTitle.get(candidate.title.toLowerCase());
          if (!topic) {
            topicOrder++;
            if (dryRun) {
              topic = { id: null, title: candidate.title, preview: true };
              byTitle.set(candidate.title.toLowerCase(), topic);
              summary.would_create_topics++;
            } else {
              const id = crypto.randomUUID();
              const metadata = {
                source: 'r2_pdf_heading_extraction_v1',
                source_material_id: String(material.id),
                source_storage_key: String(material.storage_key),
                source_etag: String(material.source_etag || ''),
                evidence: candidate.evidence,
                extracted_at: new Date().toISOString()
              };
              await client.execute({
                sql: "INSERT INTO course_topics (id,course_id,title,description,sort_order,status,metadata_json) VALUES (?,?,?,?,?,'draft',?)",
                args: [id, material.course_id, candidate.title, 'Draft extracted from ' + String(material.title || material.storage_key), topicOrder, JSON.stringify(metadata)]
              });
              topic = { id, title: candidate.title };
              byTitle.set(candidate.title.toLowerCase(), topic);
              summary.created_topics++;
            }
          } else {
            summary.existing_skipped++;
          }
          if (dryRun && !topic.id) {
            summary.would_create_subtopics += candidate.subtopics.length;
            summary.preview.push({ course_code: String(material.course_code || ''), material_id: String(material.id), storage_key: String(material.storage_key), source_etag: String(material.source_etag || ''), topic_title: candidate.title, topic_evidence: candidate.evidence, subtopics: candidate.subtopics.map(sub => ({ title: sub.title, evidence: sub.evidence, order: sub.order })) });
            continue;
          }
          const existingSubs = await client.execute({ sql: 'SELECT id,title FROM topic_subtopics WHERE topic_id=?', args: [topic.id] });
          const subTitles = new Set();
          for (const row of existingSubs.rows) {
            const originalTitle = String(row.title || '');
            const cleanedTitle = cleanLine(originalTitle);
            if (cleanedTitle) subTitles.add(cleanedTitle.toLowerCase());
            if (cleanedTitle && cleanedTitle !== originalTitle) {
              if (dryRun) {
                summary.would_clean_subtopics++;
                summary.cleanup_preview.push({ id: String(row.id), topic_id: String(topic.id), old_title: originalTitle, cleaned_title: cleanedTitle });
              } else {
                await client.execute({ sql: 'UPDATE topic_subtopics SET title=? WHERE id=?', args: [cleanedTitle, row.id] });
                summary.cleaned_subtopics++;
              }
            }
          }
          let subOrder = Number((await client.execute({ sql: 'SELECT COALESCE(MAX(sort_order),0) AS n FROM topic_subtopics WHERE topic_id=?', args: [topic.id] })).rows[0]?.n || 0);
          for (const sub of candidate.subtopics) {
            if (subTitles.has(sub.title.toLowerCase())) { summary.existing_skipped++; continue; }
            subOrder++;
            if (dryRun) {
              summary.would_create_subtopics++;
              subTitles.add(sub.title.toLowerCase());
              let previewTopic = summary.preview.find(item => item.material_id === String(material.id) && item.topic_title.toLowerCase() === candidate.title.toLowerCase());
              if (!previewTopic) {
                previewTopic = { course_code: String(material.course_code || ''), material_id: String(material.id), storage_key: String(material.storage_key), source_etag: String(material.source_etag || ''), topic_title: candidate.title, topic_evidence: candidate.evidence, subtopics: [] };
                summary.preview.push(previewTopic);
              }
              previewTopic.subtopics.push({ title: sub.title, evidence: sub.evidence, order: sub.order });
              continue;
            }
            await client.execute({
              sql: "INSERT INTO topic_subtopics (id,topic_id,title,description,sort_order,status) VALUES (?,?,?,?,?,'draft')",
              args: [crypto.randomUUID(), topic.id, sub.title, 'Draft extracted from ' + String(material.title || material.storage_key) + '; heading: ' + sub.evidence, subOrder]
            });
            subTitles.add(sub.title.toLowerCase());
            summary.created_subtopics++;
          }
        }
      } catch (error) {
        summary.failed.push({ material_id: String(material.id), title: String(material.title || ''), reason: String(error?.message || error).slice(0, 240) });
      }
    }
    summary.next_offset = rows.length ? Math.max(0, Number(offset) || 0) + rows.length : null;
    summary.done = rows.length < Math.max(1, Math.min(Number(limit) || 3, 5));
    return summary;
  } finally {
    try { await client.close(); } catch (_) {}
  }
};

module.exports.extractOutline = extractOutline;
