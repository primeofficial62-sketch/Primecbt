-- Keep Premium plan information and checkout private until the explicit LIVE launch.
-- TEST allowlists continue to control feature testing through premium_access_status(),
-- but do not expose the plan catalogue, subscription screen or plan-management entry points.

DO $migration$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.pro_status()'::regprocedure);
  v_new := replace(v_def,
    '''can_subscribe'',((is_tester and m=''test'' and premium_mode=''test'') or premium_mode=''live'') and not paid_access and not unlimited_override,',
    '''can_subscribe'',premium_mode=''live'' and not paid_access and not unlimited_override,');
  v_new := replace(v_new,
    '''can_manage'',(is_tester or premium_mode=''live''),',
    '''can_manage'',(premium_mode=''live''),');
  v_new := replace(v_new,
    '''basic_benefits'',case when is_tester then coalesce((',
    '''basic_benefits'',case when premium_mode=''live'' then coalesce((');
  v_new := replace(v_new,
    '''plans'',case when (is_tester or premium_mode=''live'') then coalesce((',
    '''plans'',case when premium_mode=''live'' then coalesce((');

  IF v_new = v_def
     OR position('''can_subscribe'',premium_mode=''live'' and not paid_access' in v_new) = 0
     OR position('''can_manage'',(premium_mode=''live'')' in v_new) = 0
     OR position('''basic_benefits'',case when premium_mode=''live'' then' in v_new) = 0
     OR position('''plans'',case when premium_mode=''live'' then' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely lock pro_status plan management to LIVE mode.';
  END IF;
  EXECUTE v_new;

  v_def := pg_get_functiondef('public.premium_plan_catalog()'::regprocedure);
  v_new := replace(v_def,
    'public.premium_access_status()->>''launch_mode'' in (''test'',''live'')',
    'public.premium_access_status()->>''launch_mode'' = ''live''');
  IF v_new = v_def OR position('''launch_mode'' = ''live''' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely lock the Premium feature matrix to LIVE mode.';
  END IF;
  EXECUTE v_new;
END;
$migration$;

-- The old popup gate was based on an email allowlist and could expose plan entry
-- points before launch. Use the same central switch as pro_status().
CREATE OR REPLACE FUNCTION public.prime_pro_popup_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := 'off';
  v_enabled boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'enabled', false);
  END IF;
  SELECT coalesce(value #>> '{}', 'off') INTO v_mode
  FROM public.admin_settings WHERE key = 'premium_launch_mode';
  SELECT coalesce((value #>> '{}')::boolean, false) INTO v_enabled
  FROM public.admin_settings WHERE key = 'premium_popup_enabled';
  RETURN jsonb_build_object(
    'allowed', v_mode = 'live',
    'enabled', v_mode = 'live' AND v_enabled
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.prime_pro_popup_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.prime_pro_popup_status() TO authenticated;

-- Broaden topic selection to include valid lower-case and short academic titles.
-- Keep only the explicit extraction-noise exclusions.
DO $topics$
DECLARE
  v_def text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.get_course_topics(text)'::regprocedure);
  v_new := replace(v_def,
    '    AND topic !~* ''^(in|of|and|or|the|to|with|from|for|by|as|at|on|is|are|was|were|into|between|because|which|that|but|it|they|he|she|name must)([[:space:]]|$)''',
    '');
  v_new := replace(v_new,
    '    AND topic !~* ''[[:space:]](of|and|or|the|for|to|with|between|by|from|into|during|if|because|which|that|but|as|on|in|at|must|known|making|people|italicized|be)$''',
    '');
  v_new := replace(v_new,
    '    AND topic !~ ''^[a-z]''',
    '');
  v_new := replace(v_new, 'WHERE length(topic) >= 4', 'WHERE length(topic) >= 2');
  IF v_new = v_def
     OR position('topic !~ ''^[a-z]''' in v_new) > 0
     OR position('length(topic) >= 2' in v_new) = 0 THEN
    RAISE EXCEPTION 'Could not safely broaden the complete course topic catalogue.';
  END IF;
  EXECUTE v_new;
END;
$topics$;

-- Return the entire merged topic set as one JSON value so PostgREST's row cap
-- cannot silently truncate the Materials topic list.
CREATE OR REPLACE FUNCTION public.get_course_topics_catalog(p_code text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN auth.uid() IS NULL THEN '[]'::jsonb ELSE
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'topic_key', t.topic_key,
        'topic', t.topic,
        'question_count', t.question_count,
        'focused_count', t.focused_count,
        'material_count', t.material_count
      ) ORDER BY t.question_count DESC, t.topic)
      FROM public.get_course_topics(p_code) AS t
    ), '[]'::jsonb)
  END;
$function$;

REVOKE ALL ON FUNCTION public.get_course_topics_catalog(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_course_topics_catalog(text) TO authenticated;
