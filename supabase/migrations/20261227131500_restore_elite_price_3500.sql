-- Restore the agreed PRIME CBT Elite price.
-- This updates the active package catalogue only; historical payment records remain unchanged.
update public.pro_packages
set price_kobo = 350000
where code = 'premium_3m';
