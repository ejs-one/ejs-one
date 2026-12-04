ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

UPDATE public.classes
SET sort_order = (
  COALESCE(NULLIF(regexp_replace(name, '\D', '', 'g'), ''), '0')::int * 100
  + COALESCE(ascii(upper(substring(regexp_replace(name, '[^A-Za-z]', '', 'g') FROM 1 FOR 1))) - 64, 0)
);

CREATE INDEX IF NOT EXISTS classes_sort_order_idx ON public.classes (sort_order);