-- Keep actor and timestamp data for personal entries and completion events.
-- Restore the goal history table if it was accidentally removed. This recreates
-- only the missing table and never drops goals or other user data.
CREATE TABLE IF NOT EXISTS public.goal_progress_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  progress integer NOT NULL CHECK (progress BETWEEN 0 AND 100),
  completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (goal_id, log_date)
);
GRANT SELECT, INSERT, UPDATE ON public.goal_progress_logs TO authenticated;
GRANT ALL ON public.goal_progress_logs TO service_role;
ALTER TABLE public.goal_progress_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS goal_progress_read ON public.goal_progress_logs;
CREATE POLICY goal_progress_read ON public.goal_progress_logs FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS goal_progress_insert ON public.goal_progress_logs;
CREATE POLICY goal_progress_insert ON public.goal_progress_logs FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.goals WHERE id = goal_id AND user_id = auth.uid()
  ));
DROP POLICY IF EXISTS goal_progress_update ON public.goal_progress_logs;
CREATE POLICY goal_progress_update ON public.goal_progress_logs FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.goals WHERE id = goal_id AND user_id = auth.uid()
  ));
CREATE INDEX IF NOT EXISTS goal_progress_owner_date
  ON public.goal_progress_logs(user_id, log_date);

ALTER TABLE public.diary_entries
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.habits
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.goals
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.mood_logs
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.habit_logs
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.goal_progress_logs
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Existing rows keep their owner as the actor. Exact historic completion times
-- were not collected before these columns existed, so leave those unknown.
UPDATE public.diary_entries SET updated_at = created_at, updated_by = user_id WHERE updated_at IS NULL OR updated_by IS NULL;
UPDATE public.habits SET updated_at = created_at, updated_by = user_id WHERE updated_at IS NULL OR updated_by IS NULL;
UPDATE public.goals SET updated_at = created_at, updated_by = user_id WHERE updated_at IS NULL OR updated_by IS NULL;
UPDATE public.mood_logs SET updated_at = created_at, updated_by = user_id WHERE updated_at IS NULL OR updated_by IS NULL;
UPDATE public.habit_logs SET completed_by = user_id WHERE completed_by IS NULL;
UPDATE public.goal_progress_logs
SET updated_at = log_date::timestamp AT TIME ZONE 'Asia/Almaty',
    updated_by = user_id,
    completed_by = CASE WHEN progress = 100 THEN user_id ELSE NULL END
WHERE updated_at IS NULL OR updated_by IS NULL OR (progress = 100 AND completed_by IS NULL);

ALTER TABLE public.diary_entries ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.habits ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.goals ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.mood_logs ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;
ALTER TABLE public.goal_progress_logs ALTER COLUMN updated_at SET DEFAULT now(), ALTER COLUMN updated_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.stamp_personal_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
    NEW.user_id := OLD.user_id;
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := coalesce(auth.uid(), NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS diary_entries_stamp ON public.diary_entries;
CREATE TRIGGER diary_entries_stamp BEFORE INSERT OR UPDATE ON public.diary_entries
FOR EACH ROW EXECUTE FUNCTION public.stamp_personal_record();
DROP TRIGGER IF EXISTS habits_stamp ON public.habits;
CREATE TRIGGER habits_stamp BEFORE INSERT OR UPDATE ON public.habits
FOR EACH ROW EXECUTE FUNCTION public.stamp_personal_record();
DROP TRIGGER IF EXISTS goals_stamp ON public.goals;
CREATE TRIGGER goals_stamp BEFORE INSERT OR UPDATE ON public.goals
FOR EACH ROW EXECUTE FUNCTION public.stamp_personal_record();
DROP TRIGGER IF EXISTS mood_logs_stamp ON public.mood_logs;
CREATE TRIGGER mood_logs_stamp BEFORE INSERT OR UPDATE ON public.mood_logs
FOR EACH ROW EXECUTE FUNCTION public.stamp_personal_record();

CREATE OR REPLACE FUNCTION public.stamp_habit_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Habit completion must belong to the signed-in user';
  END IF;
  NEW.completed_by := coalesce(auth.uid(), NEW.user_id);
  NEW.completed_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS habit_logs_stamp_completion ON public.habit_logs;
CREATE TRIGGER habit_logs_stamp_completion BEFORE INSERT ON public.habit_logs
FOR EACH ROW EXECUTE FUNCTION public.stamp_habit_completion();

CREATE OR REPLACE FUNCTION public.stamp_goal_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE actor uuid;
BEGIN
  actor := coalesce(auth.uid(), NEW.user_id);
  IF auth.uid() IS NOT NULL AND NEW.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Goal progress must belong to the signed-in user';
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := actor;
  IF NEW.progress = 100 THEN
    IF TG_OP = 'INSERT' THEN
      NEW.completed_by := actor;
      NEW.completed_at := now();
    ELSE
      IF OLD.progress IS DISTINCT FROM NEW.progress THEN
        NEW.completed_by := actor;
        NEW.completed_at := now();
      ELSE
        NEW.completed_by := coalesce(OLD.completed_by, actor);
        NEW.completed_at := OLD.completed_at;
      END IF;
    END IF;
  ELSE
    NEW.completed_by := NULL;
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS goal_progress_stamp ON public.goal_progress_logs;
CREATE TRIGGER goal_progress_stamp BEFORE INSERT OR UPDATE ON public.goal_progress_logs
FOR EACH ROW EXECUTE FUNCTION public.stamp_goal_progress();

CREATE OR REPLACE FUNCTION public.save_goal_progress(
  _goal uuid,
  _progress integer,
  _date date,
  _update_current_goal boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF _progress < 0 OR _progress > 100 THEN
    RAISE EXCEPTION 'Progress must be between 0 and 100';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.goals WHERE id = _goal AND user_id = actor) THEN
    RAISE EXCEPTION 'Goal not found or not owned by user';
  END IF;

  INSERT INTO public.goal_progress_logs(goal_id, user_id, log_date, progress)
  VALUES (_goal, actor, _date, _progress)
  ON CONFLICT (goal_id, log_date)
  DO UPDATE SET progress = EXCLUDED.progress;

  IF _update_current_goal THEN
    UPDATE public.goals SET progress = _progress WHERE id = _goal AND user_id = actor;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_personal_record() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stamp_habit_completion() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stamp_goal_progress() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_goal_progress(uuid, integer, date, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_goal_progress(uuid, integer, date, boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
