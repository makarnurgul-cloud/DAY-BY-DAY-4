-- Allow either side of an accepted friendship to remove the relationship.
CREATE OR REPLACE FUNCTION public.remove_friend(_friend uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR _friend = auth.uid() THEN
    RAISE EXCEPTION 'Invalid friend';
  END IF;

  DELETE FROM public.friendships f
  WHERE f.status = 'accepted'
    AND ((f.requester_id = auth.uid() AND f.addressee_id = _friend)
      OR (f.addressee_id = auth.uid() AND f.requester_id = _friend));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Accepted friendship not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_friend(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_friend(uuid) TO authenticated;
