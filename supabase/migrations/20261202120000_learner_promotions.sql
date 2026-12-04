-- Learner promotions: admin can promote learners to the next grade/year.
-- "Bump once, assign later": promotion can set class_id to null (unassigned)
-- while advancing status/history. Grade 12 / highest grade can be graduated.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS promoted_at timestamptz,
  ADD COLUMN IF NOT EXISTS graduated_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'students_status_check' AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_status_check CHECK (status IN ('active', 'graduated', 'archived'));
  END IF;
END $$;

ALTER TABLE public.students ALTER COLUMN class_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.student_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  from_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  to_class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  from_status text NOT NULL DEFAULT 'active',
  to_status text NOT NULL DEFAULT 'active',
  academic_year text,
  notes text,
  promoted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  promoted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_promotions_student_id_idx ON public.student_promotions(student_id);
CREATE INDEX IF NOT EXISTS student_promotions_promoted_at_idx ON public.student_promotions(promoted_at DESC);
CREATE INDEX IF NOT EXISTS students_status_idx ON public.students(status);

ALTER TABLE public.student_promotions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='student_promotions' AND policyname='Admins manage student promotions'
  ) THEN
    CREATE POLICY "Admins manage student promotions"
      ON public.student_promotions
      FOR ALL
      TO authenticated
      USING (public.is_admin(auth.uid()))
      WITH CHECK (public.is_admin(auth.uid()));
  END IF;
END $$;

-- Bulk promotion RPC. Admin-only. Applies promotions in one transaction.
-- p_promotions items: {student_id, to_class_id?, to_status?, notes?}
-- to_status defaults to 'active'. Use 'graduated' for Grade 12.
CREATE OR REPLACE FUNCTION public.promote_students(
  p_promotions jsonb,
  p_academic_year text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_student public.students%ROWTYPE;
  v_to_class_id uuid;
  v_to_status text;
  v_notes text;
  v_count int := 0;
  v_graduated int := 0;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can promote students';
  END IF;

  IF p_promotions IS NULL OR jsonb_typeof(p_promotions) <> 'array' THEN
    RAISE EXCEPTION 'p_promotions must be a JSON array';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_promotions)
  LOOP
    SELECT * INTO v_student
    FROM public.students
    WHERE id = (v_item->>'student_id')::uuid
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Student not found: %', v_item->>'student_id';
    END IF;

    v_to_class_id := NULLIF(v_item->>'to_class_id', '')::uuid;
    v_to_status := COALESCE(NULLIF(v_item->>'to_status', ''), 'active');
    v_notes := NULLIF(v_item->>'notes', '');

    IF v_to_status NOT IN ('active', 'graduated', 'archived') THEN
      RAISE EXCEPTION 'Invalid to_status: %', v_to_status;
    END IF;

    INSERT INTO public.student_promotions (
      student_id, from_class_id, to_class_id, from_status, to_status,
      academic_year, notes, promoted_by
    ) VALUES (
      v_student.id, v_student.class_id, v_to_class_id, v_student.status, v_to_status,
      p_academic_year, v_notes, auth.uid()
    );

    UPDATE public.students
    SET
      class_id = v_to_class_id,
      status = v_to_status,
      promoted_at = now(),
      graduated_at = CASE WHEN v_to_status = 'graduated' THEN now() ELSE graduated_at END,
      updated_at = now()
    WHERE id = v_student.id;

    v_count := v_count + 1;
    IF v_to_status = 'graduated' THEN
      v_graduated := v_graduated + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'promoted', v_count,
    'graduated', v_graduated,
    'academic_year', p_academic_year
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.promote_students(jsonb, text) TO authenticated;
