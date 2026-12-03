-- A semester does not have a fixed three-month length, so do not advertise a discount
-- against three monthly Pro renewals on the semester-based Elite package.
update public.pro_packages
set original_price_kobo = null
where code = 'premium_3m' and price_kobo = 500000;
