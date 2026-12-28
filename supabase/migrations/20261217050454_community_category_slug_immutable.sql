-- Category keys are referenced by published posts/events and must remain stable.
create or replace function public.prevent_community_category_slug_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.slug is distinct from old.slug then
    raise exception 'Category key cannot be changed after creation. Create a new category instead.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_community_category_slug_immutable on public.community_categories;
create trigger trg_community_category_slug_immutable
before update of slug on public.community_categories
for each row execute function public.prevent_community_category_slug_change();
