# PRIME-CBT Academic Question Quality Standard

**Status:** Effective for newly authored and regenerated FUNAAB course questions  
**Purpose:** Build demanding, fair, source-grounded university-level practice.

## 1. Non-negotiable source rule
- Use the course's uploaded lecture PDFs, approved course outline, and relevant practical manuals as the primary source.
- Do not invent facts, equations, definitions, examples, or lecturer expectations that are not supported by the supplied material.
- Keep a traceable source for every item: material identifier/title and exact PDF page(s). The current questions table stores `source_material_id` and `source_quote`; page-level provenance still needs to be added to the data model before it can be enforced automatically. A legacy difficulty column may remain for backward compatibility, but it is not used for student-facing selection, display, or question-set composition.
- If the PDF does not support a defensible answer, reject the draft rather than guessing.
- Do not copy long passages from a PDF. Transform the underlying concept into an original assessment item.

## 2. Cognitive-demand blueprint
There are no student-facing or generation-facing difficulty categories. Every course uses one unified question pool, with the cognitive demand mixed naturally across each practice set.

Across a sufficiently large course bank, target:
- 10% precise foundational understanding;
- 25% conceptual interpretation and comparison;
- 35% application and problem-solving;
- 20% analysis, data/diagram interpretation, and multi-step reasoning;
- 10% synthesis and evaluation.

Rigour comes from the thinking required, not obscure wording or trick phrasing. Never make an item artificially challenging by hiding assumptions, using ambiguous language, or relying on material outside the course.

## 3. Item-writing rules
Each question must:
1. Assess one clear learning outcome or a deliberately integrated set of outcomes.
2. Use precise university-level language and define any necessary assumptions.
3. Be answerable from the referenced course material.
4. Have exactly one best answer unless the item is explicitly designed otherwise.
5. Use four plausible, mutually exclusive options of comparable length and grammatical form.
6. Avoid giveaway wording, grammatical clues, “all/none of the above”, and unnecessary negative stems.
7. Use realistic academic, laboratory, field, clinical, engineering, business, or data scenarios where relevant to the course.
8. Include correct units, significant figures, diagrams and sufficient data for numerical questions.
9. Avoid duplicate questions and superficial paraphrases of existing items.
10. Be reviewed by a subject-matter reviewer before being marked approved.

## 4. Cognitive mix
Across a sufficiently large course bank, aim for:
- 10% precise foundational understanding;
- 25% conceptual interpretation and comparison;
- 35% application and problem-solving;
- 20% analysis, data/diagram interpretation, and multi-step reasoning;
- 10% synthesis and evaluation.

The cognitive mix is a bank-wide target, not a rigid quota for every small topic set.

## 5. Required item record
- Course code and exact course title
- Topic/subtopic
- Question stem
- Four answer options
- Correct option index (0-based)
- Explanation that teaches the reasoning, not merely repeats the answer
- Source material ID/title
- Exact source page(s) and short supporting source excerpt
- Reviewer and review status

The current application/database question record already supports course, question, options, answer, explanation, difficulty, AI-generated flag, source quote, source material ID, image URL and SVG. Page-level provenance, topic-level tagging and reviewer approval are identified as schema/application enhancements, not assumed to exist yet.

## 6. Explanation standard
A good explanation should:
- State the governing principle or method.
- Show the essential reasoning or calculation steps.
- Explain why the correct option follows.
- Where useful, identify the misconception behind the strongest distractor.
- Point the student back to the source topic/page.

## 7. Quality assurance before publishing
Reject any item with:
- No verifiable source;
- More than one defensible answer;
- Incorrect answer key or calculation;
- Missing/contradictory data;
- A distractor that is obviously absurd or accidentally correct;
- Content outside the supplied course material;
- Duplicate or near-duplicate wording;

For generated batches, validate answer indices, exactly four options, non-empty explanations, course ownership, source references, duplicates, and topic coverage before insertion. Sample-review every batch and require human academic approval before it is used as a formal mock examination. Never assign or display difficulty labels.

## 8. Legacy bank policy
Do not bulk-rewrite existing questions automatically. Review the legacy bank by course and topic, retain sound items, rewrite weak or shallow items, correct answer keys, and retire duplicates or unsupported items. Preserve history and never silently alter past student results.

## 9. Suggested generation instruction
> Create original, rigorous university-level multiple-choice questions for the specified course using only the supplied course PDF(s). Mix precise understanding, conceptual interpretation, application, calculations, data interpretation, multi-step reasoning, and synthesis across related topics. Do not assign difficulty categories. Every item must be unambiguous, have exactly four plausible options and one defensible correct answer, and include a step-by-step teaching explanation. Record the source file and exact page(s) for each item. Do not invent facts or use material outside the PDFs. Reject any question whose answer cannot be verified from the source. Return structured records and do not publish them until validation and academic review are complete.
