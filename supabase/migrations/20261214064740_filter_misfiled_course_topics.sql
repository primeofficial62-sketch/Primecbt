-- Keep clearly misfiled PDFs from contaminating another course's topic feed.
CREATE OR REPLACE FUNCTION public.get_course_topics(p_code text)
RETURNS TABLE(topic_key text, topic text, question_count integer, focused_count integer, material_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
WITH raw_topics AS (
  SELECT regexp_replace(lower(trim(mt.topic)), '[^a-z0-9]', '', 'g') AS topic_key,
         trim(mt.topic) AS topic, mt.material_id::text AS material_id
  FROM public.material_topics mt
  JOIN public.materials m ON m.id = mt.material_id
  JOIN public.courses c ON regexp_replace(lower(c.code), '[^a-z0-9]', '', 'g') = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g')
  WHERE regexp_replace(lower(mt.course_key), '[^a-z0-9]', '', 'g') = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g')
    AND coalesce(m.category, '') NOT ILIKE 'past%'
    AND (
      regexp_replace(lower(m.title), '[^a-z0-9]', '', 'g') LIKE '%' || regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g') || '%'
      OR lower(m.title) ~* '(lecture[[:space:]_-]*note|lecture[[:space:]_-]*material|course[[:space:]_-]*material|course[[:space:]_-]*notes|past[[:space:]_-]*questions)'
      OR EXISTS (
        SELECT 1 FROM regexp_split_to_table(lower(c.title), '[^a-z0-9]+') AS course_word
        WHERE length(course_word) > 3
          AND course_word NOT IN ('introductory', 'introduction', 'course')
          AND lower(m.title) ~* ('(^|[^a-z0-9])' || course_word || '([^a-z0-9]|$)')
      )
    )
  UNION ALL
  SELECT regexp_replace(lower(trim(st.title)), '[^a-z0-9]', '', 'g'),
         trim(st.title), NULL::text
  FROM public.course_syllabus_topics st
  JOIN public.courses c ON c.id = st.course_id
  WHERE regexp_replace(lower(c.code), '[^a-z0-9]', '', 'g') = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g')
    AND st.status = 'published'
  UNION ALL
  SELECT regexp_replace(lower(trim(lt.title)), '[^a-z0-9]', '', 'g'),
         trim(lt.title), NULL::text
  FROM public.learning_topics lt
  JOIN public.department_courses dc ON dc.id = lt.department_course_id
  WHERE regexp_replace(lower(dc.course_code), '[^a-z0-9]', '', 'g') = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g')
    AND lt.status = 'published'
), source_topics AS (
  SELECT topic_key, min(topic) AS topic,
         array_remove(array_agg(DISTINCT material_id), NULL) AS mats
  FROM raw_topics WHERE topic_key <> '' AND topic <> '' GROUP BY topic_key
), quality_topics AS (
  SELECT * FROM source_topics
  WHERE length(topic) >= 4
    AND topic !~* '^(in|of|and|or|the|to|with|from|for|by|as|at|on|is|are|was|were|into|between|because|which|that|but|it|they|he|she|name must)([[:space:]]|$)'
    AND topic !~* '[[:space:]](of|and|or|the|for|to|with|between|by|from|into|during|if|because|which|that|but|as|on|in|at|must|known|making|people|italicized|be)$'
    AND topic !~* '^(godspeed|poseidon|presido|midzzy|study tip|likely examination areas|learning objectives?|course contents?|chapter (one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)|module|section|ikenweiwe bolatito|nafisat)([[:space:]]|$)'
    AND topic !~* '^(at the end of this class|students should be able to|and you.?re capable of achieving|common types and examples|importance|how it is studied|concise course summary)$'
    AND topic !~ '^[a-z]'
), counts AS (
  SELECT q.topic_key, q.topic, q.mats,
    (SELECT count(*) FROM public.questions qu WHERE qu.source_material_id = ANY(q.mats))::int AS pool,
    (SELECT count(DISTINCT qt.question_id) FROM public.question_topics qt
      WHERE qt.topic_key = q.topic_key AND qt.material_id::text = ANY(q.mats))::int AS focused
  FROM quality_topics q
)
SELECT c.topic_key, c.topic, c.pool, c.focused, cardinality(c.mats)::int
FROM counts c ORDER BY c.focused DESC, c.pool DESC, c.topic;
$function$;
