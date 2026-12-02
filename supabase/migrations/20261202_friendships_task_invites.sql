-- Friend requests and task invitations. Existing shared task rows are preserved.
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_id <> addressee_id),
  UNIQUE (requester_id, addressee_id)
);
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.friendships TO authenticated;
CREATE POLICY friendships_read ON public.friendships FOR SELECT TO authenticated
  USING (requester_id = auth.uid() OR addressee_id = auth.uid());
CREATE POLICY friendships_request ON public.friendships FOR INSERT TO authenticated
  WITH CHECK (requester_id = auth.uid() AND status = 'pending');
CREATE POLICY friendships_respond ON public.friendships FOR UPDATE TO authenticated
  USING (addressee_id = auth.uid() AND status = 'pending')
  WITH CHECK (addressee_id = auth.uid() AND status IN ('accepted', 'rejected'));

CREATE TABLE IF NOT EXISTS public.task_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.shared_tasks(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  UNIQUE (task_id, recipient_id)
);
ALTER TABLE public.task_invites ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.task_invites TO authenticated;
CREATE POLICY task_invites_read ON public.task_invites FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR recipient_id = auth.uid());

ALTER TABLE public.shared_tasks ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT true;
ALTER TABLE public.shared_tasks ADD COLUMN IF NOT EXISTS completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.shared_tasks ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE public.shared_task_members ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE OR REPLACE FUNCTION public.send_friend_request(_recipient uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result_id uuid;
BEGIN
  IF auth.uid() IS NULL OR _recipient = auth.uid() THEN RAISE EXCEPTION 'Invalid friend request'; END IF;
  INSERT INTO public.friendships(requester_id, addressee_id)
  VALUES (auth.uid(), _recipient) RETURNING id INTO result_id;
  RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.send_friend_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_friend_request(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_friend_request(_id uuid, _accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.friendships SET status = CASE WHEN _accept THEN 'accepted' ELSE 'rejected' END, updated_at = now()
  WHERE id = _id AND addressee_id = auth.uid() AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Friend request not found'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.respond_friend_request(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_friend_request(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_friend_to_task(_task uuid, _friend uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.shared_tasks WHERE id = _task AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Task not owned'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.friendships WHERE status = 'accepted' AND ((requester_id = auth.uid() AND addressee_id = _friend) OR (requester_id = _friend AND addressee_id = auth.uid()))) THEN RAISE EXCEPTION 'Not friends'; END IF;
  INSERT INTO public.task_invites(task_id, sender_id, recipient_id) VALUES (_task, auth.uid(), _friend)
  RETURNING id INTO result_id;
  RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.invite_friend_to_task(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_friend_to_task(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_task_invite(_id uuid, _accept boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t uuid;
BEGIN
  UPDATE public.task_invites SET status = CASE WHEN _accept THEN 'accepted' ELSE 'rejected' END, responded_at = now()
  WHERE id = _id AND recipient_id = auth.uid() AND status = 'pending' RETURNING task_id INTO t;
  IF t IS NULL THEN RAISE EXCEPTION 'Invite not found'; END IF;
  IF _accept THEN INSERT INTO public.shared_task_members(task_id, user_id) VALUES (t, auth.uid()) ON CONFLICT (task_id, user_id) DO NOTHING; END IF;
END $$;
REVOKE ALL ON FUNCTION public.respond_task_invite(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_task_invite(uuid, boolean) TO authenticated;

CREATE INDEX IF NOT EXISTS friendships_addressee_status ON public.friendships(addressee_id, status);
CREATE INDEX IF NOT EXISTS task_invites_recipient_status ON public.task_invites(recipient_id, status);
