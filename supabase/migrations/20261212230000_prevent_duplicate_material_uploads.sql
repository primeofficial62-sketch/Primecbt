create unique index if not exists materials_file_hash_unique
on public.materials (file_hash)
where file_hash is not null and btrim(file_hash) <> '';

comment on index public.materials_file_hash_unique is
'Prevents the same exact uploaded document bytes from being registered more than once on PRIME CBT.';
