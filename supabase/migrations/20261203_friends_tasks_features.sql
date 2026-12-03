-- Extra fields and secure operations for friend tasks.
-- This migration is additive and keeps existing profiles/tasks intact.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS invite_code uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS avatar_url text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_invite_code_unique
  ON public.profiles(invite_code);

UPDATE public.profiles p
SET display_name = coalesce(
      nullif(trim(p.display_name), ''),
      nullif(trim(u.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(u.raw_user_meta_data->>'name'), ''),
      split_part(u.email, '@', 1)
    ),
    avatar_url = coalesce(
      p.avatar_url,
      nullif(u.raw_user_meta_data->>'avatar_url', ''),
      nullif(u.raw_user_meta_data->>'picture', '')
    )
FROM auth.users u
WHERE u.id = p.id
  AND (nullif(trim(p.display_name), '') IS NULL OR p.avatar_url IS NULL);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles(id, display_name, avatar_url)
  VALUES (
    NEW.id,
    coalesce(
      nullif(trim(NEW.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(NEW.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(NEW.raw_user_meta_data->>'name'), ''),
      split_part(NEW.email, '@', 1)
    ),
    coalesce(nullif(NEW.raw_user_meta_data->>'avatar_url', ''), nullif(NEW.raw_user_meta_data->>'picture', ''))
  );
  INSERT INTO public.user_roles(user_id, role) VALUES (NEW.id, 'user');
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.join_shared_task(_code uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE task_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT id INTO task_id FROM public.shared_tasks
    WHERE invite_code = _code AND is_shared = true;
  IF task_id IS NULL THEN RAISE EXCEPTION 'Шақыру коды табылмады'; END IF;
  INSERT INTO public.shared_task_members(task_id, user_id)
    VALUES (task_id, auth.uid())
    ON CONFLICT (task_id, user_id) DO NOTHING;
  RETURN task_id;
END $$;
REVOKE ALL ON FUNCTION public.join_shared_task(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_shared_task(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_friend_to_task(_task uuid, _friend uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE invitation_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.shared_tasks
    WHERE id = _task AND user_id = auth.uid() AND is_shared = true
  ) THEN RAISE EXCEPTION 'Ортақ тапсырма табылмады'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE status = 'accepted'
      AND ((requester_id = auth.uid() AND addressee_id = _friend)
        OR (requester_id = _friend AND addressee_id = auth.uid()))
  ) THEN RAISE EXCEPTION 'Бұл қолданушы дос емес'; END IF;
  INSERT INTO public.task_invites(task_id, sender_id, recipient_id)
    VALUES (_task, auth.uid(), _friend)
    ON CONFLICT (task_id, recipient_id)
    DO UPDATE SET status = CASE
      WHEN public.task_invites.status = 'accepted' THEN 'accepted'
      ELSE 'pending'
    END, responded_at = CASE
      WHEN public.task_invites.status = 'accepted' THEN public.task_invites.responded_at
      ELSE NULL
    END
    RETURNING id INTO invitation_id;
  RETURN invitation_id;
END $$;
REVOKE ALL ON FUNCTION public.invite_friend_to_task(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_friend_to_task(uuid, uuid) TO authenticated;

ALTER TABLE public.shared_tasks
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS due_date date;

CREATE OR REPLACE FUNCTION public.get_task_invites()
RETURNS TABLE (
  id uuid,
  task_id uuid,
  title text,
  description text,
  due_date date,
  sender_id uuid,
  recipient_id uuid,
  status text,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT i.id, i.task_id, t.title, t.description, t.due_date,
         i.sender_id, i.recipient_id, i.status, i.created_at
  FROM public.task_invites i
  JOIN public.shared_tasks t ON t.id = i.task_id
  WHERE auth.uid() IS NOT NULL
    AND (i.sender_id = auth.uid() OR i.recipient_id = auth.uid())
$$;
REVOKE ALL ON FUNCTION public.get_task_invites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_task_invites() TO authenticated;

DROP FUNCTION IF EXISTS public.search_friends(text);
CREATE FUNCTION public.search_friends(_query text)
RETURNS TABLE (id uuid, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.display_name, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND p.id <> auth.uid()
    AND coalesce(p.display_name, '') ILIKE '%' || left(trim(_query), 80) || '%'
  ORDER BY p.display_name
  LIMIT 20
$$;
REVOKE ALL ON FUNCTION public.search_friends(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_friends(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_social_profiles(_ids uuid[])
RETURNS TABLE (id uuid, display_name text, avatar_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.display_name, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.id <> auth.uid()
    AND p.id = ANY(coalesce(_ids, ARRAY[]::uuid[]))
    AND (
      EXISTS (
        SELECT 1 FROM public.friendships f
        WHERE ((f.requester_id = auth.uid() AND f.addressee_id = p.id)
            OR (f.addressee_id = auth.uid() AND f.requester_id = p.id))
      )
      OR EXISTS (
        SELECT 1 FROM public.task_invites i
        WHERE (i.sender_id = auth.uid() AND i.recipient_id = p.id)
           OR (i.recipient_id = auth.uid() AND i.sender_id = p.id)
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
    )
$$;
REVOKE ALL ON FUNCTION public.get_social_profiles(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_social_profiles(uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_friend_request_by_code(_code uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE target_id uuid; request_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT id INTO target_id FROM public.profiles
  WHERE invite_code = _code AND id <> auth.uid();
  IF target_id IS NULL THEN RAISE EXCEPTION 'Шақыру коды табылмады'; END IF;

  SELECT id INTO request_id FROM public.friendships
  WHERE requester_id = target_id AND addressee_id = auth.uid() AND status = 'pending';
  IF request_id IS NOT NULL THEN
    UPDATE public.friendships
      SET status = 'accepted', updated_at = now()
      WHERE id = request_id;
    RETURN request_id;
  END IF;

  INSERT INTO public.friendships(requester_id, addressee_id)
  VALUES (auth.uid(), target_id)
  ON CONFLICT (requester_id, addressee_id)
  DO UPDATE SET status = CASE
    WHEN public.friendships.status = 'accepted' THEN 'accepted'
    ELSE 'pending'
  END, updated_at = now()
  RETURNING id INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION public.send_friend_request_by_code(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_friend_request_by_code(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_friend_request(_recipient uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE request_id uuid;
BEGIN
  IF auth.uid() IS NULL OR _recipient = auth.uid() THEN
    RAISE EXCEPTION 'Invalid friend request';
  END IF;

  SELECT id INTO request_id FROM public.friendships
  WHERE requester_id = _recipient
    AND addressee_id = auth.uid()
    AND status = 'pending';
  IF request_id IS NOT NULL THEN
    UPDATE public.friendships SET status = 'accepted', updated_at = now()
      WHERE id = request_id;
    RETURN request_id;
  END IF;

  INSERT INTO public.friendships(requester_id, addressee_id)
    VALUES (auth.uid(), _recipient)
    ON CONFLICT (requester_id, addressee_id)
    DO UPDATE SET status = CASE
      WHEN public.friendships.status = 'accepted' THEN 'accepted'
      ELSE 'pending'
    END, updated_at = now()
    RETURNING id INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_shared_task_with_invites(
  _title text,
  _description text,
  _due_date date,
  _recipients uuid[]
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_task uuid; recipient uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF nullif(trim(_title), '') IS NULL THEN RAISE EXCEPTION 'Тапсырма атауын енгіз'; END IF;

  INSERT INTO public.shared_tasks(user_id, title, description, due_date, is_shared)
  VALUES (auth.uid(), left(trim(_title), 200), left(coalesce(_description, ''), 3000), _due_date, true)
  RETURNING id INTO new_task;

  FOR recipient IN SELECT DISTINCT unnest(coalesce(_recipients, ARRAY[]::uuid[]))
  LOOP
    IF recipient = auth.uid() OR NOT EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.requester_id = auth.uid() AND f.addressee_id = recipient)
          OR (f.requester_id = recipient AND f.addressee_id = auth.uid()))
    ) THEN
      RAISE EXCEPTION 'Таңдалған қолданушы дос емес';
    END IF;
    INSERT INTO public.task_invites(task_id, sender_id, recipient_id)
      VALUES (new_task, auth.uid(), recipient)
      ON CONFLICT (task_id, recipient_id) DO NOTHING;
  END LOOP;
  RETURN new_task;
END $$;
REVOKE ALL ON FUNCTION public.create_shared_task_with_invites(text, text, date, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_shared_task_with_invites(text, text, date, uuid[]) TO authenticated;
