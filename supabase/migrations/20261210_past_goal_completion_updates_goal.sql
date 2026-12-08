-- A goal completed from a past statistics date must also appear completed
-- on the current goals page. Preserve other completed dates when unchecking.
UPDATE public.goals AS g
SET progress = coalesce(
  (
    SELECT p.progress
    FROM public.goal_progress_logs AS p
    WHERE p.goal_id = g.id AND p.progress = 100
    ORDER BY p.log_date DESC
    LIMIT 1
  ),
  (
    SELECT p.progress
    FROM public.goal_progress_logs AS p
    WHERE p.goal_id = g.id
    ORDER BY p.log_date DESC
    LIMIT 1
  ),
  g.progress,
  0
)
WHERE EXISTS (
  SELECT 1 FROM public.goal_progress_logs AS p WHERE p.goal_id = g.id
);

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
  IF NOT EXISTS (
    SELECT 1 FROM public.goals WHERE id = _goal AND user_id = actor
  ) THEN
    RAISE EXCEPTION 'Goal not found or not owned by user';
  END IF;

  INSERT INTO public.goal_progress_logs(goal_id, user_id, log_date, progress)
  VALUES (_goal, actor, _date, _progress)
  ON CONFLICT (goal_id, log_date)
  DO UPDATE SET progress = EXCLUDED.progress;

  -- Any completed history marks the goal completed overall. If the last
  -- completion is undone, restore the latest remaining progress snapshot.
  IF _update_current_goal
     OR _progress = 100
     OR EXISTS (
       SELECT 1 FROM public.goals
       WHERE id = _goal AND user_id = actor AND progress = 100
     ) THEN
    UPDATE public.goals AS g
    SET progress = coalesce(
      (
        SELECT p.progress
        FROM public.goal_progress_logs AS p
        WHERE p.goal_id = _goal AND p.progress = 100
        ORDER BY p.log_date DESC
        LIMIT 1
      ),
      (
        SELECT p.progress
        FROM public.goal_progress_logs AS p
        WHERE p.goal_id = _goal
        ORDER BY p.log_date DESC
        LIMIT 1
      ),
      0
    )
    WHERE g.id = _goal AND g.user_id = actor;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_goal_progress(uuid, integer, date, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_goal_progress(uuid, integer, date, boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
