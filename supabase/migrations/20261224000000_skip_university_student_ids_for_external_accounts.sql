-- Prevent the Auth-created student ID trigger from issuing University IDs
-- to accounts registering for External Examinations.
-- This is a transitional guard; the immutable account-pathway registry must
-- become the final authorization source in the unified-auth migration.
CREATE OR REPLACE FUNCTION public.issue_student_id_for_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
  candidate text;
BEGIN
  IF coalesce(NEW.raw_user_meta_data->>'prime_experience', '') = 'external_exams'
     OR coalesce(NEW.raw_user_meta_data->>'pathway', '') = 'exam_preparation' THEN
    RETURN NEW;
  END IF;

  SELECT student_id INTO candidate
  FROM private.student_id_registry
  WHERE user_id = NEW.id;

  IF candidate IS NULL THEN
    LOOP
      candidate := (100000 + floor(random() * 900000)::integer)::text;
      BEGIN
        INSERT INTO private.student_id_registry(user_id, student_id)
        VALUES (NEW.id, candidate);
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        candidate := NULL;
      END;
      EXIT WHEN candidate IS NOT NULL;
    END LOOP;
  END IF;

  UPDATE auth.users
  SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
                          || jsonb_build_object('student_id', candidate)
  WHERE id = NEW.id;

  UPDATE public.profiles
  SET student_id = candidate
  WHERE id = NEW.id;

  RETURN NEW;
END;
$function$;
