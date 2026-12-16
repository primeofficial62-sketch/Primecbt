-- Remove default PostgREST grants from private control-plane tables.
-- Server-side admin actions and SECURITY DEFINER RPCs continue to use owner/service_role access.
revoke all on public.admin_config from public,anon,authenticated;
revoke all on public.admin_settings from public,anon,authenticated;
revoke all on public.admin_subadmins from public,anon,authenticated;
revoke all on public.admin_subadmin_invites from public,anon,authenticated;
revoke all on public.admin_subadmin_activity from public,anon,authenticated;
revoke all on public.app_flags from public,anon,authenticated;
revoke all on public.premium_unlimited_users from public,anon,authenticated;
