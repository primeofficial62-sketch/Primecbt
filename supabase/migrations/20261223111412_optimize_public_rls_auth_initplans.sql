-- Wrap direct auth helper calls in scalar subqueries so Postgres evaluates them once per statement.
-- Existing SELECT-wrapped calls are left unchanged. Policy predicates remain logically identical.
CREATE OR REPLACE FUNCTION pg_temp._prime_wrap_auth_calls(expr text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $function$
DECLARE
  v text := expr;
  target text;
  lower_v text;
  cursor_pos integer;
  found_at integer;
  context_before text;
  out_text text;
BEGIN
  FOREACH target IN ARRAY ARRAY['auth.uid()', 'auth.jwt()', 'auth.role()'] LOOP
    cursor_pos := 1;
    out_text := '';
    LOOP
      lower_v := lower(v);
      found_at := strpos(substring(lower_v FROM cursor_pos), target);
      EXIT WHEN found_at = 0;
      found_at := cursor_pos + found_at - 1;
      context_before := lower(substring(v FROM greatest(1, found_at - 12) FOR least(12, found_at - 1)));
      out_text := out_text || substring(v FROM cursor_pos FOR found_at - cursor_pos);
      IF context_before ~ 'select[[:space:]]*[()]?[[:space:]]*$' THEN
        out_text := out_text || substring(v FROM found_at FOR length(target));
      ELSE
        out_text := out_text || '(select ' || substring(v FROM found_at FOR length(target)) || ')';
      END IF;
      cursor_pos := found_at + length(target);
    END LOOP;
    out_text := out_text || substring(v FROM cursor_pos);
    v := out_text;
  END LOOP;
  RETURN v;
END;
$function$;

DO $$
DECLARE
  p record;
  new_using text;
  new_check text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    IF p.qual IS NOT NULL THEN
      new_using := pg_temp._prime_wrap_auth_calls(p.qual);
      IF new_using IS DISTINCT FROM p.qual THEN
        EXECUTE format('ALTER POLICY %I ON %I.%I USING (%s)',
          p.policyname, p.schemaname, p.tablename, new_using);
      END IF;
    END IF;
    IF p.with_check IS NOT NULL THEN
      new_check := pg_temp._prime_wrap_auth_calls(p.with_check);
      IF new_check IS DISTINCT FROM p.with_check THEN
        EXECUTE format('ALTER POLICY %I ON %I.%I WITH CHECK (%s)',
          p.policyname, p.schemaname, p.tablename, new_check);
      END IF;
    END IF;
  END LOOP;
END;
$$;

DROP FUNCTION pg_temp._prime_wrap_auth_calls(text);
