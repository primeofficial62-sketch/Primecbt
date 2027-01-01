-- Production D1 already contains both semester and avatar_url.
-- Fresh databases receive both columns from the canonical 0001 base schema.
-- This no-op migration records the historical completion step without re-adding columns.
SELECT 1;
