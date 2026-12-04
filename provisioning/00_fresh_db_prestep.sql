-- Fresh-database pre-step for a new school.
--
-- Run this FIRST on the brand-new empty Supabase project, before any
-- migration file:
--
--   psql -v ON_ERROR_STOP=1 -f 00_fresh_db_prestep.sql
--
-- Why this file exists
-- --------------------
-- Live Sunnydale's app_role enum was grown by hand in the SQL editor. The
-- values admin, teacher, user, clerk and parent have no migration that
-- creates them, so a clean replay of the two migration sets would die the
-- first time a migration writes role = 'clerk' or 'parent'.
--
-- user_roles was also created twice on live in two different shapes (the
-- register set has a created_at column, the admissions set does not).
-- Creating the register shape here means both early migration files fail
-- only on their CREATE line, in the controlled way described below, instead
-- of one shape silently winning.
--
-- What the replay does with this file
-- -----------------------------------
-- Two migration files are EXPECTED to complain after this pre-step. Run
-- them with ON_ERROR_STOP=0 and check that the output contains nothing but
-- the expected errors:
--
--   20260209082519 (register) - exactly 2 errors:
--     ERROR: type "app_role" already exists
--     ERROR: relation "user_roles" already exists
--
--   20260403154807 (admissions) - exactly 3 errors:
--     ERROR: type "app_role" already exists
--     ERROR: relation "user_roles" already exists
--     ERROR: trigger "on_auth_user_created" for relation "auth.users"
--            already exists
--
-- Any other error in those two files means STOP and investigate.
--
-- The three later ALTER TYPE ... ADD VALUE files (prefect, ces,
-- super_admin) all use IF NOT EXISTS, so pre-creating every value here is
-- safe: they simply no-op.
--
-- Enum value order matches live Sunnydale, which affects nothing today but
-- keeps the two databases comparable.

CREATE TYPE public.app_role AS ENUM (
  'admin', 'user', 'clerk', 'ces', 'teacher', 'prefect', 'parent', 'super_admin'
);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL DEFAULT 'teacher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
