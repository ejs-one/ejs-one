ALTER TABLE public.school_geofence
ADD COLUMN IF NOT EXISTS allow_multiple_checkins boolean NOT NULL DEFAULT false;