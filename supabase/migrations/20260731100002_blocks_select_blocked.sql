-- Symmetric block visibility for player discovery.
--
-- usePlayerDiscovery excludes "people I blocked" AND "people who blocked me"
-- by querying blocks where blocked_id = auth.uid() — but the only SELECT
-- policy (blocks_select_own) exposes rows where blocker_id = auth.uid(), so
-- that second query silently returned nothing and blockers kept appearing in
-- their blockee's search results.
--
-- Tradeoff: a user can now see *that* someone blocked them (row visibility),
-- which is inherent to enforcing symmetric exclusion client-side and exposes
-- only ids, no content.
create policy "blocks_select_blocked_me" on public.blocks
  for select to authenticated using (blocked_id = auth.uid());
