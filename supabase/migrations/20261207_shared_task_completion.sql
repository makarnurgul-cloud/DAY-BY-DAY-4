-- Store who completed each shared task and when, and expose the atomic completion RPC.
ALTER TABLE public.shared_tasks
  ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.shared_task_members
  ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE OR REPLACE FUNCTION public.complete_shared_task(_task uuid, _completed boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.shared_tasks
  SET completed = _completed,
      completed_by = CASE WHEN _completed THEN auth.uid() ELSE NULL END,
      completed_at = CASE WHEN _completed THEN now() ELSE NULL END
  WHERE id = _task AND user_id = auth.uid();

  IF FOUND THEN
    RETURN;
  END IF;

  UPDATE public.shared_task_members
  SET completed = _completed,
      completed_by = CASE WHEN _completed THEN auth.uid() ELSE NULL END,
      completed_at = CASE WHEN _completed THEN now() ELSE NULL END
  WHERE task_id = _task AND user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found or user is not a participant';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_shared_task(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_shared_task(uuid, boolean) TO authenticated;
