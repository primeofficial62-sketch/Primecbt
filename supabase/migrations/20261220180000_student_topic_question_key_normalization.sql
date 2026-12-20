-- Keep student topic-practice lookup keys consistent with the normalized keys
-- returned by get_course_topics. Stored topic keys retain hyphens.
CREATE OR REPLACE FUNCTION public.get_topic_questions(p_code text, p_topic_key text)
RETURNS TABLE(id uuid, difficulty text, matched boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH normalized AS (
    SELECT regexp_replace(lower(coalesce(p_topic_key,'')), '[^a-z0-9]', '', 'g') AS topic_key,
           regexp_replace(lower(coalesce(p_code,'')), '[^a-z0-9]', '', 'g') AS course_key
  ), mats AS (
    SELECT DISTINCT mt.material_id::text AS mid
    FROM public.material_topics mt
    JOIN public.materials m ON m.id = mt.material_id
    CROSS JOIN normalized n
    WHERE regexp_replace(lower(mt.topic_key), '[^a-z0-9]', '', 'g') = n.topic_key
      AND regexp_replace(lower(mt.course_key), '[^a-z0-9]', '', 'g') = n.course_key
      AND coalesce(m.category, '') NOT ILIKE 'past%'
  )
  SELECT q.id, q.difficulty,
    EXISTS (
      SELECT 1 FROM public.question_topics qt
      CROSS JOIN normalized n
      WHERE qt.question_id = q.id
        AND qt.material_id::text = mats.mid
        AND regexp_replace(lower(qt.topic_key), '[^a-z0-9]', '', 'g') = n.topic_key
    ) AS matched
  FROM public.questions q
  JOIN mats ON q.source_material_id = mats.mid;
$function$;

-- Report topic question counts using the same normalized comparison.
CREATE OR REPLACE FUNCTION public.get_course_topics(p_code text)
RETURNS TABLE(topic_key text, topic text, question_count integer, focused_count integer, material_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
WITH raw_topics AS (
  SELECT regexp_replace(lower(trim(mt.topic)), '[^a-z0-9]', '', 'g') AS topic_key,
         trim(mt.topic) AS topic, mt.material_id::text AS material_id
  FROM public.material_topics mt
  JOIN public.materials m ON m.id = mt.material_id
  WHERE regexp_replace(lower(mt.course_key), '[^a-z0-9]', '', 'g') = regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g')
    AND coalesce(m.category, '') NOT ILIKE 'past%'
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
  FROM raw_topics WHERE topic_key <> '' AND topic <> ''
  GROUP BY topic_key
), quality_topics AS (
  SELECT * FROM source_topics
  WHERE length(topic) >= 4
    AND topic !~* '^(in|of|and|or|the|to|with|from|for|by|as|at|on|is|are|was|were|into|between|because|which|that|but|it|they|he|she|name must)([[:space:]]|$)'
    AND topic !~* '[[:space:]](of|and|or|the|for|to|with|between|by|from|into|during|if|because|which|that|but|as|on|in|at|must|known|making|people|italicized|be)$'
    AND topic !~* '^(godspeed|poseidon|presido|midzzy|study tip|likely examination areas|learning objectives?|course contents?|chapter (one|two|three|four|five|six|seven|eight|nine|ten|[0-9]+)|module|section|ikenweiwe bolatito|nafisat)$'
    AND topic !~* '^(at the end of this class|students should be able to|and you.?re capable of achieving)'
    AND topic !~ '^[a-z]'
), counts AS (
  SELECT q.topic_key, q.topic, q.mats,
    (SELECT count(DISTINCT qt.question_id)
       FROM public.question_topics qt
       JOIN public.questions qu ON qu.id = qt.question_id
       JOIN public.courses c ON c.id = qu.course_id
      WHERE regexp_replace(lower(qt.topic_key), '[^a-z0-9]', '', 'g') = q.topic_key
        AND regexp_replace(lower(c.code), '[^a-z0-9]', '', 'g') =
            regexp_replace(lower(p_code), '[^a-z0-9]', '', 'g'))::int AS generated,
    (SELECT count(DISTINCT qt.question_id)
       FROM public.question_topics qt
      WHERE regexp_replace(lower(qt.topic_key), '[^a-z0-9]', '', 'g') = q.topic_key
        AND qt.material_id::text = ANY(q.mats))::int AS focused,
    cardinality(q.mats)::int AS material_total
  FROM quality_topics q
)
SELECT c.topic_key, c.topic, c.generated, c.focused, c.material_total
FROM counts c
ORDER BY c.generated DESC, c.topic;
$function$;
