-- Add covering indexes for public-schema foreign keys that currently have no usable leading index.
-- Existing primary/unique indexes and indexes already covering the FK columns are preserved.
DO $$
DECLARE
  r record;
  idx_name text;
BEGIN
  FOR r IN
    SELECT
      c.conrelid,
      c.conname,
      n.nspname,
      t.relname,
      string_agg(format('%I', a.attname), ', ' ORDER BY k.ord) AS columns_sql
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
    WHERE c.contype = 'f'
      AND n.nspname = 'public'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND i.indisvalid
          AND i.indpred IS NULL
          AND i.indexprs IS NULL
          AND i.indnkeyatts >= cardinality(c.conkey)
          AND (
            SELECT array_agg(i.indkey[s] ORDER BY s)
            FROM generate_series(0, cardinality(c.conkey) - 1) AS s
          ) = c.conkey
      )
    GROUP BY c.conrelid, c.conname, n.nspname, t.relname
  LOOP
    idx_name := left('idx_fk_' || r.relname || '_' || r.conname, 54)
      || '_' || substr(md5(r.conname), 1, 8);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I.%I (%s)',
      idx_name, r.nspname, r.relname, r.columns_sql);
  END LOOP;
END $$;
