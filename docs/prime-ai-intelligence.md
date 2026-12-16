# PRIME AI Intelligence

This release adds a protected intelligence workspace to PRIME CBT.

## Included in this rollout

- Private, owner-scoped course-note indexing with overlapping chunks, including one-click indexing of existing PRIME materials (PDF, DOCX, PPTX, TXT, Markdown and CSV).
- Gemini Embedding 001 (768 dimensions) for semantic retrieval; document and query vectors always use the same model. The main AI Tutor automatically retrieves matching indexed chunks for notes/material questions.
- pgvector cosine search through a SECURITY INVOKER RPC, with row-level security enforced for each learner.
- Private semantic academic memory, kept separate from course-material chunks.
- Multi-step academic tasks: retrieval, independent lecturer/examiner/reviewer analyses, synthesis, evidence-gap reporting, and persisted task history. Research briefs can use the Groq browser-search tool and return source links.
- Scanned-PDF/image OCR and handwriting extraction, plus transcription of supported audio files and analysis of short MP4/WebM video clips, including tables, equations, diagrams and timestamps where possible.
- A restricted mathematical expression parser and descriptive statistics calculator. It does not evaluate arbitrary JavaScript or Python.
- Integration with the existing exam-outcome calibration events, which remain available to the readiness estimator.

## Security and access

The new /api/ai-intelligence endpoint is included in the same primeAiAccessResponse gate as the existing AI routes. The server authenticates the Supabase bearer token, and all records are scoped to the authenticated user. The new public-schema tables have RLS enabled and explicit authenticated grants because Supabase Data API exposure is grant-controlled.

## Configuration

Semantic indexing and retrieval require an active Gemini embedding key. The handler checks the existing enabled Gemini key pool using the Worker service-role credential, then the GEMINI_API_KEY Worker secret as a fallback. The embedding model is fixed to gemini-embedding-001 with 768 output dimensions; do not mix embeddings from a different model or dimension in this table.

## Current boundaries

- The multi-step task is persisted and recoverable from task history, but runs synchronously in the request; it is not a background queue.
- The maths engine supports a restricted set of arithmetic, constants, common functions, and descriptive statistics. It is not a Python execution sandbox.
- The workspace indexes existing materials on demand, or extracts/transcribes a selected PDF, image, supported audio file or short MP4/WebM clip. It does not automatically index every material in the background.
- The existing browser speech recognition and Groq TTS remain in place, with a device speech-synthesis fallback if Groq voice fails. This is not native real-time multimodal voice.
- Exam readiness remains an estimate and requires more real exam outcomes before calibration can be considered validated.