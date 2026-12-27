-- Keep the production package catalogue aligned with the agreed PRIME CBT prices.
-- Admin edits to these rows are the source of truth for future Paystack transaction amounts.
-- Existing payment rows and subscriptions are deliberately left unchanged.
update public.pro_packages
set price_kobo = 150000
where code = 'pro_1m';

update public.pro_packages
set price_kobo = 350000
where code = 'premium_3m';
