-- Keep the relocatable postgres_fdw extension out of the exposed public schema.
-- The existing foreign server is preserved; no foreign tables are configured.
ALTER EXTENSION postgres_fdw SET SCHEMA extensions;
