drop policy if exists "students can add validated material topics" on public.material_topics;
create policy "students can add validated material topics" on public.material_topics
for insert to authenticated
with check (
 course_key=upper(btrim(material_topics.course))
 and length(material_topics.topic)>=4 and length(material_topics.topic)<=80
 and material_topics.topic_key<>''
 and exists (
  select 1 from public.materials m
  where m.id=material_topics.material_id
    and upper(btrim(m.course))=upper(btrim(material_topics.course))
 )
);
