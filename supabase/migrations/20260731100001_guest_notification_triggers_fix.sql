-- Guest players vs notification triggers.
--
-- 20260716120000_meet_guest_players.sql made meet_participants.user_id
-- nullable, but notify_participant_on_promote still inserts
-- notifications(user_id = new.user_id) unconditionally — and
-- notifications.user_id is NOT NULL. When the head of the waitlist is a
-- guest, promote_next_meet_participant blows up with 23502, which breaks the
-- whole leave/remove flow: the promotion never happens and the client shows
-- "Could not leave the meet." even though the delete committed.
create or replace function public.notify_participant_on_promote()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_meet_title text;
begin
  -- Guests have no account, so there is nobody to notify.
  if new.user_id is null then
    return new;
  end if;

  select m.title into v_meet_title
  from public.meets m where m.id = new.meet_id;

  insert into public.notifications (user_id, type, payload)
  values (
    new.user_id,
    'waitlist_promoted',
    jsonb_build_object(
      'meet_id', new.meet_id,
      'meet_title', coalesce(v_meet_title, '')
    )
  );
  return new;
end;
$$;

-- While here: the join notification showed an empty participant name for
-- guests — fall back to the guest's display name.
create or replace function public.notify_meet_creator_on_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_creator_id uuid;
  v_meet_title text;
  v_participant_name text;
begin
  select m.creator_id, m.title into v_creator_id, v_meet_title
  from public.meets m where m.id = new.meet_id;

  select p.full_name into v_participant_name
  from public.profiles p where p.id = new.user_id;

  insert into public.notifications (user_id, type, payload)
  values (
    v_creator_id,
    'meet_join',
    jsonb_build_object(
      'meet_id', new.meet_id,
      'meet_title', coalesce(v_meet_title, ''),
      'participant_id', new.user_id,
      'participant_name', coalesce(v_participant_name, new.guest_name, '')
    )
  );
  return new;
end;
$$;
