-- Step 4: Basic plan is limited to ten questions in each practice session.
-- Pro and Elite are unaffected; their access is resolved by is_pro().
UPDATE public.plan_limits
SET max_questions = 10
WHERE plan = 'free'
  AND feature IN ('general', 'quick', 'topic', 'timed', 'mock', 'past');

DO $$
DECLARE
  missing_count integer;
BEGIN
  SELECT count(*) INTO missing_count
  FROM public.plan_limits
  WHERE plan = 'free'
    AND feature IN ('general', 'quick', 'topic', 'timed', 'mock', 'past')
    AND max_questions = 10;
  IF missing_count <> 6 THEN
    RAISE EXCEPTION 'Expected six Basic practice limits of 10 questions; found %', missing_count;
  END IF;
END $$;
