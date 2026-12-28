-- Consolidate duplicate Community/Profile policies without widening access.
DROP POLICY IF EXISTS "Unlike own comments" ON public.connect_campus_post_comment_likes;
DROP POLICY IF EXISTS "prime_community_comment_likes_insert" ON public.connect_campus_post_comment_likes;
DROP POLICY IF EXISTS "prime_community_comment_likes_read" ON public.connect_campus_post_comment_likes;

DROP POLICY IF EXISTS "Delete own comments" ON public.connect_campus_post_comments;
DROP POLICY IF EXISTS "Comment on visible posts" ON public.connect_campus_post_comments;
DROP POLICY IF EXISTS "Read comments for visible posts" ON public.connect_campus_post_comments;
DROP POLICY IF EXISTS "Edit own comments" ON public.connect_campus_post_comments;

DROP POLICY IF EXISTS "Students can remove their own likes" ON public.connect_campus_post_likes;
DROP POLICY IF EXISTS "Students can like accessible published posts" ON public.connect_campus_post_likes;
DROP POLICY IF EXISTS "Students can view likes on accessible published posts" ON public.connect_campus_post_likes;

DROP POLICY IF EXISTS "Delete own reshares" ON public.connect_campus_post_reshares;
DROP POLICY IF EXISTS "Create reshares for visible posts" ON public.connect_campus_post_reshares;
DROP POLICY IF EXISTS "Read reshares for visible posts" ON public.connect_campus_post_reshares;

ALTER POLICY connect_groups_admin_update
ON public.connect_groups
USING (connect_can_access() AND (connect_is_super_admin() OR connect_is_group_admin(id)))
WITH CHECK (connect_can_access() AND (connect_is_super_admin() OR connect_is_group_admin(id)));
DROP POLICY IF EXISTS connect_groups_admin_update_group ON public.connect_groups;

DROP POLICY IF EXISTS "Students can update their own course completion status" ON public.profiles;
