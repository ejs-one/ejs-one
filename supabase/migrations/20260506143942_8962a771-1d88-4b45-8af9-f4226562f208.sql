
-- Learner groups (teacher-defined, can span classes)
CREATE TABLE public.learner_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.learner_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access learner_groups"
ON public.learner_groups FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers manage own learner_groups"
ON public.learner_groups FOR ALL TO authenticated
USING (teacher_id = auth.uid())
WITH CHECK (teacher_id = auth.uid());

CREATE TRIGGER update_learner_groups_updated_at
BEFORE UPDATE ON public.learner_groups
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.learner_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.learner_groups(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, student_id)
);

ALTER TABLE public.learner_group_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins full access learner_group_members"
ON public.learner_group_members FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers manage own learner_group_members"
ON public.learner_group_members FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.learner_groups g WHERE g.id = group_id AND g.teacher_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.learner_groups g WHERE g.id = group_id AND g.teacher_id = auth.uid()));

CREATE INDEX idx_learner_group_members_group ON public.learner_group_members(group_id);
CREATE INDEX idx_learner_group_members_student ON public.learner_group_members(student_id);
