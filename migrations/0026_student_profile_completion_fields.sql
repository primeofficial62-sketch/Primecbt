-- Student profile completion fields for the D1-owned profile record.
-- Additive only; existing student rows and authentication identities are preserved.
ALTER TABLE student_profiles ADD COLUMN semester TEXT;
ALTER TABLE student_profiles ADD COLUMN avatar_url TEXT;
