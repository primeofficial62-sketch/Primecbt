-- Make the two remaining admin-report policies use a statement-level JWT scalar subquery.
ALTER POLICY connect_reports_admin_update
ON public.connect_message_reports
USING (
  lower(coalesce((select auth.jwt())->>'email', '')) = 'imodumicheal519@gmail.com'
)
WITH CHECK (
  lower(coalesce((select auth.jwt())->>'email', '')) = 'imodumicheal519@gmail.com'
  AND status = ANY (ARRAY['open'::text, 'reviewing'::text, 'resolved'::text, 'dismissed'::text])
);

ALTER POLICY connect_reports_read
ON public.connect_message_reports
USING (
  reporter_id = (select auth.uid())
  OR lower(coalesce((select auth.jwt())->>'email', '')) = 'imodumicheal519@gmail.com'
);
