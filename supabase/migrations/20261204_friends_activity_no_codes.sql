-- Replace invite-code flows with nickname search, friend requests and presence.
-- Existing profiles, friendships, tasks and task invitations are preserved.

DROP FUNCTION IF EXISTS public.join_shared_task(uuid);
DROP FUNCTION IF EXISTS public.send_friend_request_by_code(uuid);

DROP INDEX IF EXISTS public.profiles_invite_code_unique;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS invite_code;
ALTER TABLE public.shared_tasks DROP COLUMN IF EXISTS invite_code;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;

CREATE OR REPLACE FUNCTION public.touch_presence()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.profiles
  SET last_seen_at = now()
  WHERE id = auth.uid()
    AND (last_seen_at IS NULL OR last_seen_at < now() - interval '1 minute');
$$;
REVOKE ALL ON FUNCTION public.touch_presence() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_presence() TO authenticated;

DROP FUNCTION IF EXISTS public.get_social_profiles(uuid[]);
CREATE FUNCTION public.get_social_profiles(_ids uuid[])
RETURNS TABLE (id uuid, display_name text, avatar_url text, last_seen_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.display_name, p.avatar_url, p.last_seen_at
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.id <> auth.uid()
    AND p.id = ANY(coalesce(_ids, ARRAY[]::uuid[]))
    AND (
      EXISTS (
        SELECT 1 FROM public.friendships f
        WHERE ((f.requester_id = auth.uid() AND f.addressee_id = p.id)
            OR (f.addressee_id = auth.uid() AND f.requester_id = p.id))
          AND f.status IN ('pending', 'accepted')
      )
      OR EXISTS (
        SELECT 1 FROM public.task_invites i
        WHERE ((i.sender_id = auth.uid() AND i.recipient_id = p.id)
           OR (i.recipient_id = auth.uid() AND i.sender_id = p.id))
          AND i.status IN ('pending', 'accepted')
      )
      OR EXISTS (
        SELECT 1 FROM public.shared_task_members mine
        JOIN public.shared_task_members theirs ON theirs.task_id = mine.task_id
        WHERE mine.user_id = auth.uid() AND theirs.user_id = p.id
      )
      OR EXISTS (
        SELECT 1 FROM public.shared_tasks t
        WHERE t.user_id = auth.uid()
          AND EXISTS (SELECT 1 FROM public.shared_task_members m WHERE m.task_id = t.id AND m.user_id = p.id)
      )
    );
$$;
REVOKE ALL ON FUNCTION public.get_social_profiles(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_social_profiles(uuid[]) TO authenticated;
