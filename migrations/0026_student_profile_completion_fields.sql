-- The production student_profiles table already contains semester.
-- Add only the missing D1-owned avatar URL field; do not re-add semester.
ALTER TABLE student_profiles ADD COLUMN avatar_url TEXT;
