ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS prefect_title text;

CREATE UNIQUE INDEX IF NOT EXISTS unique_prefect_title_idx
  ON public.profiles (prefect_title)
  WHERE prefect_title IN ('head_girl','head_boy','deputy_head_girl','deputy_head_boy');