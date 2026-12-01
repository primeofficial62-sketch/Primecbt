'use strict';

const {
  validateCandidate,
  normalizeQuestionText,
  duplicateFingerprint
} = require('./question-engine-v2');

const BATCH_SIZE = 25;
const DIFFICULTIES = ['moderate', 'difficult', 'very_difficult', 'advanced'];
const COGNITIVE_LEVELS = ['foundational', 'interpretation_comparison', 'application_problem_solving', 'analysis_multistep', 'synthesis_evaluation'];

function text(value) { return String(value == null ? '' : value).replace(/\s+/g, ' ').trim(); }
function normSource(value) { return text(value).toLowerCase(); }
function samplePages(pages, limit) {
  if (pages.length <= limit) return pages;
  const out = [], seen = new Set();
  for (let i = 0; i < limit; i++) {
    const index = Math.round(i * (pages.length - 1) / Math.max(1, limit - 1));
    if (!seen.has(index)) { seen.add(index); out.push(pages[index]); }
  }
  return out;
}
function jsonBody(prompt, schema, temperature) {
  return {
    systemInstruction: { parts: [{ text: 'You are a rigorous university assessment specialist. Follow the supplied source material and output valid JSON only.' }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: temperature == null ? 0.2 : temperature,
      maxOutputTokens: 16000,
      responseMimeType: 'application/json',
      responseSchema: schema
    }
  };
}
function arraySchema(properties, required) {
  return { type: 'ARRAY', items: { type: 'OBJECT', properties: properties, required: required } };
}
function quoteExists(candidate, pages) {
  const quote = text(candidate && candidate.source_quote);
  if (quote.length < 15 || quote.length > 240) return false;
  const refs = Array.isArray(candidate.source_pages) ? candidate.source_pages : [];
  if (!refs.length || refs.some(function (pageNo) {
    return !Number.isInteger(pageNo) || pageNo < 1 || !pages.some(function (p) { return p.page === pageNo; });
  })) return false;
  return refs.some(function (pageNo) {
    const page = pages.find(function (p) { return p.page === pageNo; });
    return page && text(page.text).indexOf(quote) >= 0;
  });
}

module.exports = function createQuestionEngineV2(deps) {
  const sb = deps.sb;
  const askGemini = deps.askGemini;
  const parseJsonArray = deps.parseJsonArray;
  const loadMaterialPages = deps.loadMaterialPages;
  const shuffleOptions = deps.shuffleOptions;
  const cleanSvg = deps.cleanSvg;
  const modelName = deps.modelName || function () { return 'Gemini'; };

  async function rows(path) {
    const result = await sb(path);
    return result.data || [];
  }
  async function countQuestions(courseId) {
    const result = await sb('/rest/v1/questions?select=id&course_id=eq.' + encodeURIComponent(courseId) + '&limit=1', {
      headers: { Prefer: 'count=exact' }
    });
    return parseInt((result.res.headers.get('content-range') || '').split('/')[1], 10) || 0;
  }
  async function event(jobId, batchId, type, details) {
    try {
      await sb('/rest/v1/qgen_events', {
        method: 'POST',
        body: { job_id: jobId || null, batch_id: batchId || null, event_type: type, details: details || {} }
      });
    } catch (e) { /* event logging must not break a generation batch */ }
  }
  async function getBlueprint(course, material, pages) {
    const found = await rows('/rest/v1/qgen_course_blueprints?select=id,version,blueprint,source_material_ids&course_id=eq.' +
      encodeURIComponent(course.id) + '&status=eq.ready&order=version.desc&limit=1');
    const ids = [String(material.id)];
    if (found.length && Array.isArray(found[0].source_material_ids) &&
        found[0].source_material_ids.indexOf(String(material.id)) >= 0) return found[0];

    const source = samplePages(pages, 45).map(function (p) {
      return '[PAGE ' + p.page + ']\n' + p.text.slice(0, 2600);
    }).join('\n\n').slice(0, 85000);
    const schema = arraySchema({
      topic: { type: 'STRING' },
      learning_outcomes: { type: 'ARRAY', items: { type: 'STRING' } },
      key_concepts: { type: 'ARRAY', items: { type: 'STRING' } },
      source_pages: { type: 'ARRAY', items: { type: 'INTEGER' } }
    }, ['topic', 'learning_outcomes', 'key_concepts', 'source_pages']);
    const prompt = 'Build a concise course assessment blueprint for ' + course.title +
      (course.code ? ' (' + course.code + ')' : '') + ' using only the supplied PDF pages. Identify distinct syllabus topics, measurable learning outcomes, key concepts and relevant page numbers. Do not invent syllabus areas. Return 8 to 20 topic objects where the source supports them.\n\n' + source;
    const blueprint = parseJsonArray(await askGemini('', jsonBody(prompt, schema, 0.15)));
    if (!Array.isArray(blueprint) || !blueprint.length) throw new Error('Could not build a source-grounded course blueprint from this PDF.');
    const valid = blueprint.filter(function (x) {
      return x && text(x.topic) && Array.isArray(x.learning_outcomes) && Array.isArray(x.key_concepts) &&
        Array.isArray(x.source_pages) && x.source_pages.every(function (n) { return Number.isInteger(n) && n > 0; });
    }).slice(0, 20);
    if (!valid.length) throw new Error('The course blueprint did not pass structural validation.');
    const version = found.length ? Number(found[0].version || 1) + 1 : 1;
    const saved = await sb('/rest/v1/qgen_course_blueprints', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: {
        course_id: course.id, version: version, status: 'ready',
        blueprint: { topics: valid, generated_by: 'gemini', source_material_id: String(material.id) },
        source_material_ids: ids
      }
    });
    if (!saved.data || !saved.data[0]) throw new Error('The course blueprint could not be saved.');
    return saved.data[0];
  }

  async function generateCandidates(course, material, pages, blueprint, amount, batchNumber) {
    const usablePages = samplePages(pages.filter(function (p) { return text(p.text).length >= 80; }), 45);
    if (!usablePages.length) throw new Error('This PDF has no readable page text. No generic fallback will be used.');
    const source = usablePages.slice(0, 45).map(function (p) {
      return '[PAGE ' + p.page + ']\n' + p.text.slice(0, 3200);
    }).join('\n\n').slice(0, 105000);
    const blueprintText = JSON.stringify(blueprint.blueprint && blueprint.blueprint.topics || []);
    const schema = arraySchema({
      topic: { type: 'STRING' },
      cognitive_level: { type: 'STRING', enum: COGNITIVE_LEVELS },
      difficulty: { type: 'STRING', enum: DIFFICULTIES },
      question: { type: 'STRING' },
      options: { type: 'ARRAY', items: { type: 'STRING' } },
      correct_index: { type: 'INTEGER' },
      explanation: { type: 'STRING' },
      source_pages: { type: 'ARRAY', items: { type: 'INTEGER' } },
      source_quote: { type: 'STRING' }
    }, ['topic', 'cognitive_level', 'difficulty', 'question', 'options', 'correct_index', 'explanation', 'source_pages', 'source_quote']);
    const prompt = 'COURSE: ' + course.title + (course.code ? ' (' + course.code + ')' : '') +
      '\nPDF: ' + (material.title || 'Course material') + '\nBATCH: ' + batchNumber +
      '\n\nCOURSE BLUEPRINT:\n' + blueprintText +
      '\n\nCreate exactly ' + amount + ' challenging, original, university-level multiple-choice questions using ONLY the PDF pages below. Every item must cite its exact source page number(s) and include a verbatim 15–240 character source quote from one cited page.\n' +
      'QUALITY RULES:\n' +
      '- Exactly four plausible, mutually exclusive options and exactly one defensibly correct answer.\n' +
      '- Provide a detailed 2–5 sentence explanation showing the reasoning, not merely repeating the answer.\n' +
      '- Use calculations, applied scenarios, practical interpretation, data analysis, comparisons and multistep reasoning where the source supports them.\n' +
      '- Difficulty distribution across the course: 10% moderate, 55% difficult, 25% very_difficult, 10% advanced.\n' +
      '- Cognitive distribution across the course: 10% foundational, 25% interpretation_comparison, 35% application_problem_solving, 20% analysis_multistep, 10% synthesis_evaluation.\n' +
      '- Avoid recall-only items, vague wording, trick questions, unsupported facts and repeated testing of the same concept.\n' +
      '- Preserve scientific notation, units, equations and formulas accurately; use LaTeX for mathematical expressions.\n' +
      '- Do not refer to "the PDF", "the passage" or "the material" in the question itself.\n' +
      '- source_pages must be real page numbers shown below. source_quote must be copied exactly from one of those pages.\n' +
      'Return JSON only.\n\n' + source;
    const items = parseJsonArray(await askGemini('', jsonBody(prompt, schema, 0.35)));
    if (!Array.isArray(items)) throw new Error('Gemini returned an unreadable question batch.');
    return items.slice(0, amount).map(function (item, i) {
      const candidate = Object.assign({}, item, {
        source_type: 'PDF_GROUNDED',
        source_material_id: String(material.id),
        candidate_key: 'B' + batchNumber + '-Q' + String(i + 1).padStart(2, '0')
      });
      return candidate;
    });
  }

  async function reviewStage(stage, course, candidates, pages) {
    if (!candidates.length) return [];
    const stageOne = stage === 1;
    const schema = arraySchema({
      candidate_key: { type: 'STRING' },
      decision: { type: 'STRING', enum: ['pass', 'reject'] },
      score: { type: 'INTEGER' },
      findings: { type: 'ARRAY', items: { type: 'STRING' } }
    }, ['candidate_key', 'decision', 'score', 'findings']);
    const evidence = candidates.map(function (c) {
      const pageText = (c.source_pages || []).map(function (n) {
        const p = pages.find(function (x) { return x.page === n; });
        return p ? '[PAGE ' + n + '] ' + p.text.slice(0, 2400) : '[PAGE ' + n + '] unavailable';
      }).join('\n');
      return {
        candidate_key: c.candidate_key, topic: c.topic, cognitive_level: c.cognitive_level,
        difficulty: c.difficulty, question: c.question, options: c.options,
        correct_index: c.correct_index, explanation: c.explanation,
        source_pages: c.source_pages, source_quote: c.source_quote, source_excerpt: pageText
      };
    });
    const role = stageOne
      ? 'REVIEWER 1 — SUBJECT-MATTER ACCURACY. Independently solve each question. Check the keyed answer, scientific or numerical accuracy, source support, ambiguity and explanation. Reject any unsupported claim, wrong key, multiple correct options or weak evidence.'
      : 'REVIEWER 2 — ASSESSMENT QUALITY AUDITOR. Do not rely on reviewer 1. Independently challenge each item. Check depth, cognitive level, distractor plausibility, uniqueness, clarity, source-page traceability, difficulty fit and whether a well-prepared student could reasonably dispute the answer. Be stricter than reviewer 1.';
    const prompt = role + '\nCourse: ' + course.title +
      '\nScore each candidate from 0 to 100. Pass only if it is accurate, unambiguous, source-grounded and professionally written. Return exactly one decision per candidate_key; do not rewrite candidates.\n\nCANDIDATES:\n' + JSON.stringify(evidence);
    const result = parseJsonArray(await askGemini('', jsonBody(prompt, schema, 0.1)));
    if (!Array.isArray(result)) throw new Error('Independent AI reviewer ' + stage + ' returned an unreadable result.');
    const byKey = new Map(result.map(function (r) { return [String(r.candidate_key || ''), r]; }));
    return candidates.map(function (c) {
      const r = byKey.get(c.candidate_key);
      const threshold = stageOne ? 82 : 88;
      if (!r || !['pass', 'reject'].includes(r.decision) || !Number.isFinite(Number(r.score))) {
        throw new Error('AI reviewer ' + stage + ' did not return a complete, valid review for every candidate.');
      }
      return {
        candidate_key: c.candidate_key,
        decision: r.decision === 'pass' && Number(r.score) >= threshold ? 'pass' : 'reject',
        score: Math.max(0, Math.min(100, Number(r.score))),
        findings: Array.isArray(r.findings) ? r.findings.map(text).filter(Boolean).slice(0, 8) : []
      };
    });
  }

  async function persistReviews(batchId, stage, reviews) {
    if (!reviews.length) return;
    const existing = await rows('/rest/v1/qgen_reviews?select=candidate_key&batch_id=eq.' +
      encodeURIComponent(batchId) + '&reviewer_stage=eq.' + stage);
    const have = new Set(existing.map(function (r) { return String(r.candidate_key); }));
    const missing = reviews.filter(function (r) { return !have.has(r.candidate_key); });
    if (!missing.length) return;
    await sb('/rest/v1/qgen_reviews', {
      method: 'POST',
      body: missing.map(function (r) {
        return {
          batch_id: batchId, candidate_key: r.candidate_key, reviewer_stage: stage,
          model: modelName(), decision: r.decision, score: r.score, findings: r.findings
        };
      })
    });
  }

  async function setJobStage(job, stage) {
    await sb('/rest/v1/question_jobs?id=eq.' + encodeURIComponent(job.id), {
      method: 'PATCH',
      body: { stage: stage, heartbeat_at: new Date().toISOString(), updated_at: new Date().toISOString() }
    });
  }

  async function processBatch(job) {
    const courseRows = await rows('/rest/v1/courses?id=eq.' + encodeURIComponent(job.course_id) + '&select=id,title,code,description');
    const course = courseRows[0];
    if (!course) throw new Error('Course no longer exists.');
    const total = await countQuestions(course.id);
    const alreadyAdded = Math.max(0, total - (Number(job.total_before) || 0));
    if (alreadyAdded >= Number(job.target)) return { saved: 0, total: total, completed: true, batch_number: Number(job.batch_no) || 0 };

    await setJobStage(job, 'extracting_pdf');
    const materialIds = Array.isArray(job.material_ids) ? job.material_ids.map(String) : [];
    if (!materialIds.length) throw new Error('This job has no selected PDF materials.');
    const index = (Number(job.material_index) || 0) % materialIds.length;
    const materialRows = await rows('/rest/v1/materials?id=eq.' + encodeURIComponent(materialIds[index]) + '&select=id,title,file_url,file_type');
    const material = materialRows[0];
    if (!material || !/\.pdf(?:[?#]|$)/i.test(String(material.file_url || ''))) {
      throw new Error('Selected source is missing or is not a PDF. Attach a valid PDF and retry.');
    }

    const pages = await loadMaterialPages(material);
    await setJobStage(job, 'building_blueprint');
    const blueprint = await getBlueprint(course, material, pages);
    const unfinished = await rows('/rest/v1/qgen_batches?select=id,batch_number&job_id=eq.' +
      encodeURIComponent(job.id) + '&status=neq.completed&order=batch_number.asc&limit=1');
    let batchNumber;
    if (unfinished.length) batchNumber = Number(unfinished[0].batch_number);
    else {
      const previous = await rows('/rest/v1/qgen_batches?select=batch_number&course_id=eq.' +
        encodeURIComponent(course.id) + '&order=batch_number.desc&limit=1');
      batchNumber = previous.length ? Number(previous[0].batch_number) + 1 : 1;
    }
    const idempotencyKey = String(job.id) + ':' + batchNumber;
    let batchRows = await rows('/rest/v1/qgen_batches?select=*&idempotency_key=eq.' + encodeURIComponent(idempotencyKey) + '&limit=1');
    let batch = batchRows[0];
    if (!batch) {
      const created = await sb('/rest/v1/qgen_batches', {
        method: 'POST', headers: { Prefer: 'return=representation' },
        body: {
          job_id: job.id, course_id: course.id, batch_number: batchNumber,
          idempotency_key: idempotencyKey, status: 'generating',
          started_at: new Date().toISOString()
        }
      });
      batch = created.data && created.data[0];
      if (!batch) throw new Error('Could not create the durable batch record.');
    }

    const checkpoint = batch.checkpoint && typeof batch.checkpoint === 'object' ? batch.checkpoint : {};
    let candidates = Array.isArray(checkpoint.candidates) ? checkpoint.candidates : [];
    let invalidCount = Number(checkpoint.invalid_count) || 0;
    let duplicateCount = Number(checkpoint.duplicate_count) || 0;
    if (!candidates.length) {
      const persisted = await rows('/rest/v1/qgen_candidates?select=candidate&batch_id=eq.' +
        encodeURIComponent(batch.id) + '&order=created_at.asc');
      if (persisted.length) candidates = persisted.map(function (r) { return r.candidate; });
    }
    if (!candidates.length) {
      const requested = Math.min(BATCH_SIZE, Math.max(1, Number(job.target) - alreadyAdded));
      await setJobStage(job, 'generating_candidates');
      const generated = await generateCandidates(course, material, pages, blueprint, requested, batchNumber);
      const existingRows = await rows('/rest/v1/questions?select=question&course_id=eq.' + encodeURIComponent(course.id) + '&order=created_at.desc&limit=5000');
      const fingerprints = new Set(existingRows.map(function (r) { return normalizeQuestionText(r.question); }));
      const accepted = [];
      for (const candidate of generated) {
        const validation = validateCandidate(candidate);
        if (!validation.valid || !quoteExists(candidate, pages)) { invalidCount++; continue; }
        const fingerprint = duplicateFingerprint(candidate);
        if (!fingerprint || fingerprints.has(fingerprint)) { duplicateCount++; continue; }
        fingerprints.add(fingerprint);
        accepted.push(Object.assign({}, candidate, validation.normalized, {
          candidate_key: candidate.candidate_key,
          topic: text(candidate.topic),
          cognitive_level: text(candidate.cognitive_level),
          svg: cleanSvg(candidate.svg)
        }));
      }
      candidates = accepted.slice(0, BATCH_SIZE);
      if (!candidates.length) {
        await sb('/rest/v1/qgen_batches?id=eq.' + encodeURIComponent(batch.id), {
          method: 'PATCH', body: {
            status: 'needs_source', candidates_generated: generated.length,
            candidates_rejected: invalidCount, last_error: 'No candidates passed deterministic structure, source-quote and duplicate checks.',
            checkpoint: { candidates: [], invalid_count: invalidCount, duplicate_count: duplicateCount },
            updated_at: new Date().toISOString()
          }
        });
        throw new Error('This PDF did not produce any questions that passed source and quality validation. The engine will not invent replacement questions.');
      }
      await sb('/rest/v1/qgen_candidates', {
        method: 'POST',
        body: candidates.map(function (c) {
          return {
            batch_id: batch.id, candidate_key: c.candidate_key,
            candidate: c, normalized_question: normalizeQuestionText(c.question),
            status: 'pending', validation_errors: []
          };
        })
      });
      checkpoint.candidates = candidates;
      checkpoint.invalid_count = invalidCount;
      checkpoint.duplicate_count = duplicateCount;
      await sb('/rest/v1/qgen_batches?id=eq.' + encodeURIComponent(batch.id), {
        method: 'PATCH', body: {
          candidates_generated: generated.length, candidates_rejected: invalidCount + duplicateCount,
          checkpoint: checkpoint, status: 'reviewing', updated_at: new Date().toISOString()
        }
      });
      await event(job.id, batch.id, 'candidates_generated', { generated: generated.length, valid: candidates.length, invalid: invalidCount, duplicates: duplicateCount });
    }

    const storedReviews = await rows('/rest/v1/qgen_reviews?select=candidate_key,reviewer_stage,decision,score,findings&batch_id=eq.' +
      encodeURIComponent(batch.id));
    let stageOne = storedReviews.filter(function (r) { return Number(r.reviewer_stage) === 1; }).map(function (r) {
      return { candidate_key: r.candidate_key, decision: r.decision, score: Number(r.score), findings: r.findings || [] };
    });
    if (stageOne.length !== candidates.length) {
      await setJobStage(job, 'review_stage_1');
      stageOne = await reviewStage(1, course, candidates, pages);
      await persistReviews(batch.id, 1, stageOne);
      await sb('/rest/v1/qgen_candidates?batch_id=eq.' + encodeURIComponent(batch.id), {
        method: 'PATCH', body: { status: 'review_1_reject', updated_at: new Date().toISOString() }
      });
      for (const review of stageOne) {
        await sb('/rest/v1/qgen_candidates?batch_id=eq.' + encodeURIComponent(batch.id) + '&candidate_key=eq.' + encodeURIComponent(review.candidate_key), {
          method: 'PATCH', body: { status: review.decision === 'pass' ? 'review_1_pass' : 'review_1_reject', updated_at: new Date().toISOString() }
        });
      }
      checkpoint.review_1 = stageOne;
      await sb('/rest/v1/qgen_batches?id=eq.' + encodeURIComponent(batch.id), {
        method: 'PATCH', body: { checkpoint: checkpoint, status: 'reviewing', updated_at: new Date().toISOString() }
      });
      await event(job.id, batch.id, 'review_stage_1_completed', { passed: stageOne.filter(function (x) { return x.decision === 'pass'; }).length });
    }

    const stageOnePassed = candidates.filter(function (c) {
      const r = stageOne.find(function (x) { return x.candidate_key === c.candidate_key; });
      return r && r.decision === 'pass';
    });
    let stageTwo = storedReviews.filter(function (r) { return Number(r.reviewer_stage) === 2; }).map(function (r) {
      return { candidate_key: r.candidate_key, decision: r.decision, score: Number(r.score), findings: r.findings || [] };
    });
    if (stageTwo.length !== stageOnePassed.length) {
      await setJobStage(job, 'review_stage_2');
      stageTwo = await reviewStage(2, course, stageOnePassed, pages);
      await persistReviews(batch.id, 2, stageTwo);
      for (const review of stageTwo) {
        await sb('/rest/v1/qgen_candidates?batch_id=eq.' + encodeURIComponent(batch.id) + '&candidate_key=eq.' + encodeURIComponent(review.candidate_key), {
          method: 'PATCH', body: { status: review.decision === 'pass' ? 'review_2_pass' : 'rejected', updated_at: new Date().toISOString() }
        });
      }
      checkpoint.review_2 = stageTwo;
      await sb('/rest/v1/qgen_batches?id=eq.' + encodeURIComponent(batch.id), {
        method: 'PATCH', body: { checkpoint: checkpoint, status: 'saving', updated_at: new Date().toISOString() }
      });
      await event(job.id, batch.id, 'review_stage_2_completed', { passed: stageTwo.filter(function (x) { return x.decision === 'pass'; }).length });
    }

    await setJobStage(job, 'saving_approved_questions');
    const approved = candidates.filter(function (c) {
      const one = stageOne.find(function (x) { return x.candidate_key === c.candidate_key; });
      const two = stageTwo.find(function (x) { return x.candidate_key === c.candidate_key; });
      return one && two && one.decision === 'pass' && two.decision === 'pass';
    });
    const currentRows = await rows('/rest/v1/questions?select=question&course_id=eq.' + encodeURIComponent(course.id) + '&order=created_at.desc&limit=5000');
    const finalFingerprints = new Set(currentRows.map(function (r) { return normalizeQuestionText(r.question); }));
    const toSave = approved.filter(function (c) {
      const fp = normalizeQuestionText(c.question);
      if (!fp || finalFingerprints.has(fp)) return false;
      finalFingerprints.add(fp); return true;
    }).map(function (c) {
      const mixed = shuffleOptions(c.options, c.correct_index);
      return {
        course_id: course.id, question: c.question, options: mixed.options,
        correct_index: mixed.correct_index, explanation: c.explanation,
        difficulty: c.difficulty === 'moderate' ? 'medium' : 'hard',
        difficulty_v2: c.difficulty, source_type: 'PDF_GROUNDED',
        source_pages: c.source_pages, source_material_id: String(material.id),
        source_quote: c.source_quote, ai_generated: true, svg: c.svg || null,
        qgen_batch_id: batch.id
      };
    });
    if (toSave.length) {
      await sb('/rest/v1/questions', { method: 'POST', body: toSave });
    }
    for (const c of candidates) {
      const passed = approved.some(function (a) { return a.candidate_key === c.candidate_key; });
      await sb('/rest/v1/qgen_candidates?batch_id=eq.' + encodeURIComponent(batch.id) + '&candidate_key=eq.' + encodeURIComponent(c.candidate_key), {
        method: 'PATCH', body: { status: passed ? 'saved' : 'rejected', updated_at: new Date().toISOString() }
      });
    }
    const finalTotal = await countQuestions(course.id);
    await sb('/rest/v1/qgen_batches?id=eq.' + encodeURIComponent(batch.id), {
      method: 'PATCH', body: {
        status: 'completed', candidates_rejected: invalidCount + duplicateCount + candidates.length - approved.length,
        approved_count: approved.length, saved_count: toSave.length,
        checkpoint: Object.assign({}, checkpoint, { candidates: candidates, review_1: stageOne, review_2: stageTwo }),
        completed_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }
    });
    await event(job.id, batch.id, 'batch_saved', { approved: approved.length, saved: toSave.length, total: finalTotal });
    return {
      saved: toSave.length, total: finalTotal, completed: Math.max(0, finalTotal - (Number(job.total_before) || 0)) >= Number(job.target),
      batch_number: batchNumber, material_index: (index + 1) % materialIds.length,
      rejected: invalidCount + candidates.length - approved.length, duplicates: duplicateCount,
      reviewer_one_passed: stageOnePassed.length,
      reviewer_two_passed: approved.length
    };
  }


  // Isolated pilot: reads only the supplied course/material/pages and returns results in memory.
  // This path deliberately performs no Supabase writes and never saves questions.
  async function runDryRun(course, material, pages, amount) {
    if (!course || !material || !Array.isArray(pages) || !pages.length) throw new Error('Course, PDF material and extracted pages are required.');
    const readable = pages.filter(function (p) { return text(p.text).length >= 80; });
    if (!readable.length) throw new Error('The PDF has no readable text pages. No generic fallback is allowed.');
    const source = samplePages(readable, 45).map(function (p) {
      return '[PAGE ' + p.page + ']\n' + p.text.slice(0, 2600);
    }).join('\n\n').slice(0, 85000);
    const blueprintSchema = arraySchema({
      topic: { type: 'STRING' },
      learning_outcomes: { type: 'ARRAY', items: { type: 'STRING' } },
      key_concepts: { type: 'ARRAY', items: { type: 'STRING' } },
      source_pages: { type: 'ARRAY', items: { type: 'INTEGER' } }
    }, ['topic', 'learning_outcomes', 'key_concepts', 'source_pages']);
    const blueprintPrompt = 'Build a concise university course assessment blueprint for ' + course.title +
      (course.code ? ' (' + course.code + ')' : '') +
      ' using only these extracted PDF pages. Identify distinct topics, measurable learning outcomes, key concepts and relevant page numbers. Do not invent syllabus areas. Return 8 to 20 topic objects where supported.\n\n' + source;
    const blueprintRaw = parseJsonArray(await askGemini('', jsonBody(blueprintPrompt, blueprintSchema, 0.15)));
    if (!Array.isArray(blueprintRaw) || !blueprintRaw.length) throw new Error('Gemini could not build a source-grounded blueprint.');
    const blueprint = blueprintRaw.filter(function (x) {
      return x && text(x.topic) && Array.isArray(x.learning_outcomes) && Array.isArray(x.key_concepts) &&
        Array.isArray(x.source_pages) && x.source_pages.every(function (n) { return Number.isInteger(n) && n > 0; });
    }).slice(0, 20);
    if (!blueprint.length) throw new Error('The generated blueprint failed structural validation.');
    const draft = await generateCandidates(course, material, pages, { blueprint: { topics: blueprint } }, Math.min(5, Math.max(1, Number(amount) || 3)), 1);
    const seen = new Set();
    const valid = [], rejected = [];
    draft.forEach(function (candidate) {
      const check = validateCandidate(candidate);
      const fp = duplicateFingerprint(candidate);
      if (!check.valid) rejected.push({ candidate_key: candidate.candidate_key, errors: check.errors });
      else if (!quoteExists(candidate, pages)) rejected.push({ candidate_key: candidate.candidate_key, errors: ['source quote does not exactly match a cited page'] });
      else if (!fp || seen.has(fp)) rejected.push({ candidate_key: candidate.candidate_key, errors: ['duplicate question in pilot batch'] });
      else {
        seen.add(fp);
        valid.push(Object.assign({}, candidate, check.normalized));
      }
    });
    const reviewOne = await reviewStage(1, course, valid, pages);
    const passedOne = valid.filter(function (c) {
      const r = reviewOne.find(function (x) { return x.candidate_key === c.candidate_key; });
      return r && r.decision === 'pass';
    });
    const reviewTwo = await reviewStage(2, course, passedOne, pages);
    const passedTwo = new Set(reviewTwo.filter(function (r) { return r.decision === 'pass'; }).map(function (r) { return r.candidate_key; }));
    return {
      dry_run: true, persisted: false, saved_to_question_bank: 0,
      course: { id: course.id, title: course.title, code: course.code || null },
      material: { id: material.id, title: material.title || null },
      extraction: { pages_total: pages.length, readable_pages: readable.length, characters: pages.reduce(function (n, p) { return n + text(p.text).length; }, 0) },
      blueprint: blueprint,
      generated_count: draft.length, deterministic_pass_count: valid.length,
      deterministic_rejections: rejected,
      reviewer_1: { reviewed: reviewOne.length, passed: passedOne.length, results: reviewOne },
      reviewer_2: { reviewed: reviewTwo.length, passed: passedTwo.size, results: reviewTwo },
      approved_candidates: valid.filter(function (c) { return passedTwo.has(c.candidate_key); }),
      candidates: valid
    };
  }

  return { processBatch: processBatch, runDryRun: runDryRun, batchSize: BATCH_SIZE };
};
