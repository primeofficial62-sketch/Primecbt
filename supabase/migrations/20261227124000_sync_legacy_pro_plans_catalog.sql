-- Keep the legacy admin plan catalogue aligned with the authoritative package table.
-- Checkout amounts are always read from public.pro_packages by paystack-init.
update public.admin_settings
set value = '[
  {"code":"pro_1m","name":"Pro","price":1500,"months":1},
  {"code":"premium_3m","name":"Elite","price":3500,"months":3}
]'::jsonb,
updated_at = now()
where key = 'pro_plans';
