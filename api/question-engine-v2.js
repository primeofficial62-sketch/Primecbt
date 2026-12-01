'use strict';

const SOURCE_TYPES = new Set(['PDF_GROUNDED', 'ACADEMIC_REFERENCE', 'SUPPLEMENTAL_KNOWLEDGE']);
const DIFFICULTIES = new Set(['moderate', 'difficult', 'very_difficult', 'advanced']);

function cleanText(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

function normalizeQuestionText(value) {
  return cleanText(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function validateCandidate(candidate) {
  const errors = [];
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { valid: false, errors: ['candidate must be an object'] };
  }

  const question = cleanText(candidate.question);
  const explanation = cleanText(candidate.explanation);
  const options = Array.isArray(candidate.options) ? candidate.options.map(cleanText) : [];
  const correctIndex = candidate.correct_index;
  const sourceType = String(candidate.source_type || '');
  const difficulty = String(candidate.difficulty || '');

  if (typeof candidate.question !== 'string' || question.length < 20) errors.push('question must be a string containing at least 20 characters');
  if (options.length !== 4) errors.push('exactly four answer options are required');
  if (!Array.isArray(candidate.options) || candidate.options.some(option => typeof option !== 'string' || !cleanText(option))) errors.push('all four answer options must be non-empty strings');
  if (new Set(options.map(normalizeQuestionText)).size !== 4) errors.push('answer options must be distinct');
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) errors.push('correct_index must be an integer from 0 to 3');
  if (typeof candidate.explanation !== 'string' || explanation.length < 40) errors.push('a detailed explanation of at least 40 characters is required');
  if (!DIFFICULTIES.has(difficulty)) errors.push('difficulty must be moderate, difficult, very_difficult or advanced');
  if (!SOURCE_TYPES.has(sourceType)) errors.push('source_type is invalid');

  if (sourceType === 'PDF_GROUNDED') {
    if (!cleanText(candidate.source_material_id)) errors.push('PDF-grounded questions require source_material_id');
    if (!Array.isArray(candidate.source_pages) || candidate.source_pages.length === 0 ||
        candidate.source_pages.some(page => !Number.isInteger(page) || page < 1) ||
        new Set(candidate.source_pages).size !== candidate.source_pages.length) {
      errors.push('PDF-grounded questions require unique positive integer source_pages');
    }
    if (cleanText(candidate.source_quote).length < 15 || cleanText(candidate.source_quote).length > 240) errors.push('PDF-grounded questions require a 15–240 character supporting source_quote');
  }

  if (sourceType === 'ACADEMIC_REFERENCE') {
    if (!cleanText(candidate.source_title)) errors.push('academic references require source_title');
    if (!cleanText(candidate.source_url)) errors.push('academic references require source_url');
  }

  if (sourceType === 'SUPPLEMENTAL_KNOWLEDGE' && candidate.human_approval_required !== true) {
    errors.push('supplemental knowledge must require human academic approval');
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: errors.length === 0 ? {
      question,
      options,
      correct_index: correctIndex,
      explanation,
      difficulty,
      source_type: sourceType,
      source_material_id: cleanText(candidate.source_material_id) || null,
      source_pages: Array.isArray(candidate.source_pages) ? candidate.source_pages : [],
      source_quote: cleanText(candidate.source_quote) || null
    } : null
  };
}

function duplicateFingerprint(candidate) {
  return normalizeQuestionText(candidate && candidate.question);
}

function validateBatch(candidates, existingFingerprints) {
  const errors = [];
  const accepted = [];
  const seen = new Set(existingFingerprints || []);
  if (!Array.isArray(candidates)) {
    return { accepted, rejected: [{ index: -1, errors: ['batch must be an array'] }] };
  }
  const rejected = [];
  candidates.forEach((candidate, index) => {
    const result = validateCandidate(candidate);
    if (!result.valid) {
      rejected.push({ index, errors: result.errors });
      return;
    }
    const fingerprint = duplicateFingerprint(candidate);
    if (!fingerprint || seen.has(fingerprint)) {
      rejected.push({ index, errors: ['duplicate or empty question fingerprint'] });
      return;
    }
    seen.add(fingerprint);
    accepted.push({ index, candidate: result.normalized, fingerprint });
  });
  return { accepted, rejected };
}

module.exports = {
  SOURCE_TYPES,
  DIFFICULTIES,
  normalizeQuestionText,
  validateCandidate,
  duplicateFingerprint,
  validateBatch
};
