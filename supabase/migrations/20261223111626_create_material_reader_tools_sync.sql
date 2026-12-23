-- Cross-device personal PDF study tools. This feature is available to every signed-in student.
CREATE TABLE IF NOT EXISTS public.material_reader_tools (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  material_id text NOT NULL,
  bookmarks integer[] NOT NULL DEFAULT '{}'::integer[],
  notes jsonb NOT NULL DEFAULT '{}'::jsonb,
  highlights integer[] NOT NULL DEFAULT '{}'::integer[],
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT material_reader_tools_pkey PRIMARY KEY (user_id, material_id),
  CONSTRAINT material_reader_tools_notes_object CHECK (jsonb_typeof(notes) = 'object')
);

ALTER TABLE public.material_reader_tools ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.material_reader_tools FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.material_reader_tools TO authenticated;
GRANT ALL ON TABLE public.material_reader_tools TO service_role;

CREATE POLICY material_reader_tools_select_own
ON public.material_reader_tools FOR SELECT TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE POLICY material_reader_tools_insert_own
ON public.material_reader_tools FOR INSERT TO authenticated
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY material_reader_tools_update_own
ON public.material_reader_tools FOR UPDATE TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY material_reader_tools_delete_own
ON public.material_reader_tools FOR DELETE TO authenticated
USING ((SELECT auth.uid()) = user_id);

CREATE INDEX material_reader_tools_updated_at_idx
ON public.material_reader_tools (updated_at DESC);
