ALTER TABLE public.class_subject_teachers
ADD COLUMN IF NOT EXISTS roster_configured boolean NOT NULL DEFAULT false;