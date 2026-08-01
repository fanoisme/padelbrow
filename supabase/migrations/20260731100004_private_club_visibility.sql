-- Enforce club visibility = 'private'.
--
-- Before this, the "Private" option was pure decoration: clubs_select was
-- using(true) so private clubs appeared in every user's list/search, and
-- club_members_insert_member let any authenticated user join any club.
--
-- Recursion note: clubs' select policy may reference club_members (whose
-- select policy is using(true) and references nothing), and club_members'
-- insert policies may reference clubs — each chain terminates, so no
-- "infinite recursion detected in policy" is possible.

-- 1. Private clubs are visible only to their owner and members.
drop policy if exists "clubs_select_authenticated" on public.clubs;

create policy "clubs_select_public_or_member" on public.clubs
  for select to authenticated using (
    visibility = 'public'
    or owner_id = auth.uid()
    or exists (
      select 1 from public.club_members cm
      where cm.club_id = clubs.id and cm.user_id = auth.uid()
    )
  );

-- 2. Self-service join is limited to public clubs. (The subquery runs under
--    clubs RLS, so a non-member can't satisfy it for a private club anyway;
--    the explicit visibility check keeps the intent readable.) Owners and
--    organizers can still add members to private clubs via the separate
--    club_members_insert_by_owner_organizer policy.
drop policy if exists "club_members_insert_member" on public.club_members;

create policy "club_members_insert_member" on public.club_members
  for insert to authenticated with check (
    user_id = auth.uid() and role = 'member'
    and exists (
      select 1 from public.clubs c
      where c.id = club_members.club_id and c.visibility = 'public'
    )
  );
