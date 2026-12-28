-- Remove only redundant standalone indexes; preserve indexes owned by UNIQUE constraints.
DROP INDEX IF EXISTS public.connect_campus_post_comment_likes_comment_user_uidx;
DROP INDEX IF EXISTS public.connect_campus_post_likes_post_user_uidx;
DROP INDEX IF EXISTS public.external_exam_updates_type_idx;
