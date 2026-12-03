-- Let a task owner add accepted friends to a task they already created.
CREATE OR REPLACE FUNCTION public.invite_friends_to_task(_task uuid, _friends uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  friend_id uuid;
  invite_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.shared_tasks
  SET is_shared = true
  WHERE id = _task AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found or not owned by user';
  END IF;

  FOR friend_id IN
    SELECT DISTINCT unnest(coalesce(_friends, ARRAY[]::uuid[]))
  LOOP
    IF friend_id = auth.uid() OR NOT EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.requester_id = auth.uid() AND f.addressee_id = friend_id)
          OR (f.requester_id = friend_id AND f.addressee_id = auth.uid()))
    ) THEN
      RAISE EXCEPTION 'Selected user is not an accepted friend';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.shared_task_members m
      WHERE m.task_id = _task AND m.user_id = friend_id
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.task_invites(task_id, sender_id, recipient_id)
    VALUES (_task, auth.uid(), friend_id)
    ON CONFLICT (task_id, recipient_id)
    DO UPDATE SET
      status = CASE
        WHEN public.task_invites.status = 'accepted' THEN 'accepted'
        ELSE 'pending'
      END,
      responded_at = CASE
        WHEN public.task_invites.status = 'accepted' THEN public.task_invites.responded_at
        ELSE NULL
      END;
    invite_count := invite_count + 1;
  END LOOP;

  RETURN invite_count;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_friends_to_task(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_friends_to_task(uuid, uuid[]) TO authenticated;
