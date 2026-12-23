-- Both archive tables already contain unique, non-null source IDs; enforce that invariant.
ALTER TABLE public.questions_latex_backup
  ADD CONSTRAINT questions_latex_backup_pkey PRIMARY KEY (id);

ALTER TABLE public.material_topics_orphan_archive
  ADD CONSTRAINT material_topics_orphan_archive_pkey PRIMARY KEY (id);
