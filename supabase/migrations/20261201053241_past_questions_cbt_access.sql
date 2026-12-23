-- Enable past-question papers to launch real CBT sessions without exposing answer keys.
CREATE OR REPLACE FUNCTION public.get_past_question_papers(p_course_ids uuid[])
RETURNS TABLE (
  material_id uuid,
  title text,
  course text,
  file_url text,
  file_type text,
  pages integer,
  size_bytes bigint,
  created_at timestamptz,
  question_ids uuid[],
  question_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  IF p_course_ids IS NULL OR cardinality(p_course_ids) = 0 OR cardinality(p_course_ids) > 20 THEN
    RAISE EXCEPTION 'A valid course id list is required';
  END IF;

  RETURN QUERY
  WITH target_courses AS (
    SELECT c.id, c.code, c.title
    FROM public.courses c
    WHERE c.id = ANY(p_course_ids)
  ),
  matched_materials AS (
    SELECT DISTINCT
      m.id, m.title, m.course, m.file_url, m.file_type, m.pages, m.size_bytes, m.created_at
    FROM public.materials m
    WHERE m.category ILIKE 'past%question%'
      AND EXISTS (
        SELECT 1
        FROM target_courses c
        WHERE
          regexp_replace(lower(coalesce(m.course, '')), '[^a-z0-9]', '', 'g') IN (
            regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g'),
            regexp_replace(lower(coalesce(c.title, '')), '[^a-z0-9]', '', 'g')
          )
          OR (
            length(regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')) >= 4
            AND (
              position(
                regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')
                IN regexp_replace(lower(coalesce(m.course, '')), '[^a-z0-9]', '', 'g')
              ) > 0
              OR position(
                regexp_replace(lower(coalesce(c.code, '')), '[^a-z0-9]', '', 'g')
                IN regexp_replace(lower(coalesce(m.title, '')), '[^a-z0-9]', '', 'g')
              ) > 0
            )
          )
      )
  )
  SELECT
    m.id,
    m.title,
    m.course,
    m.file_url,
    m.file_type,
    m.pages,
    m.size_bytes,
    m.created_at,
    coalesce(
      array_agg(q.id ORDER BY q.created_at, q.id) FILTER (WHERE q.id IS NOT NULL),
      ARRAY[]::uuid[]
    ),
    count(q.id)::integer
  FROM matched_materials m
  LEFT JOIN public.questions q
    ON q.source_material_id = m.id::text
   AND q.course_id = ANY(p_course_ids)
  GROUP BY m.id, m.title, m.course, m.file_url, m.file_type, m.pages, m.size_bytes, m.created_at
  ORDER BY m.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_past_question_papers(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_past_question_papers(uuid[]) TO authenticated;

-- This invoker function exposes only aggregate counts and respects the questions RLS policy.
GRANT EXECUTE ON FUNCTION public.question_counts() TO authenticated;
