-- Allow short but valid academic labels such as DNA, RNA, GDP and pH
-- to be stored when extracted from course PDFs.
DROP POLICY IF EXISTS "students can add validated material topics" ON public.material_topics;
CREATE POLICY "students can add validated material topics"
ON public.material_topics
FOR INSERT
TO authenticated
WITH CHECK (
  course_key = regexp_replace(lower(btrim(course)), '[^a-z0-9]'::text, ''::text, 'g'::text)
  AND length(btrim(topic)) >= 2
  AND length(btrim(topic)) <= 80
  AND topic_key <> ''
  AND EXISTS (
    SELECT 1
    FROM public.materials m
    WHERE m.id = material_topics.material_id
      AND regexp_replace(lower(btrim(m.course)), '[^a-z0-9]'::text, ''::text, 'g'::text)
          = regexp_replace(lower(btrim(material_topics.course)), '[^a-z0-9]'::text, ''::text, 'g'::text)
  )
);
