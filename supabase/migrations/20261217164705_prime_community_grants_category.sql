-- Add a dedicated Grant category to the Community announcement feed.
-- The category is available in filters immediately, before the first matching item arrives.
insert into public.community_categories (slug, name, content_type, sort_order, is_active)
values ('Grant', 'Grant', 'post', 75, true)
on conflict (slug) do update
set name = excluded.name,
    content_type = excluded.content_type,
    is_active = true,
    updated_at = now();
