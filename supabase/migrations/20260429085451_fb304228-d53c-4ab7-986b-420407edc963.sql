-- Add gender to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS gender text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_gender_check CHECK (gender IS NULL OR gender IN ('male','female'));

-- Seed gender from prefect_title where obvious
UPDATE public.profiles SET gender = 'male'
  WHERE gender IS NULL AND prefect_title IN ('head_boy','deputy_head_boy');
UPDATE public.profiles SET gender = 'female'
  WHERE gender IS NULL AND prefect_title IN ('head_girl','deputy_head_girl');

-- Add gender restriction to duty points
ALTER TABLE public.duty_points ADD COLUMN IF NOT EXISTS gender_restriction text;
ALTER TABLE public.duty_points ADD CONSTRAINT duty_points_gender_check CHECK (gender_restriction IS NULL OR gender_restriction IN ('male','female'));

-- Seed restrictions for the obvious toilets
UPDATE public.duty_points SET gender_restriction = 'female'
  WHERE gender_restriction IS NULL AND name ILIKE '%girls toilet%';
UPDATE public.duty_points SET gender_restriction = 'male'
  WHERE gender_restriction IS NULL AND name ILIKE '%boys toilet%';