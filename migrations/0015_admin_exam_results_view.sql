-- Read-only Admin compatibility view over the canonical D1 exam ledger.
-- It exposes only submitted/graded attempts and preserves the Admin API's historical result shape.
CREATE VIEW IF NOT EXISTS test_results AS
SELECT
  ea.id,
  ea.auth_user_id AS user_id,
  c.course_code,
  c.title AS course_title,
  ea.correct_count AS score,
  ea.total_questions,
  ea.started_at AS created_at
FROM exam_attempts ea
JOIN courses c ON c.id = ea.course_id
WHERE ea.status IN ('submitted','graded');
