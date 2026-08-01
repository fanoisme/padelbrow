import { supabase } from '../lib/supabase.js'

export function useModeration() {
  async function report(targetType, targetId, reason, reporterId) {
    const { error } = await supabase
      .from('reports')
      .insert({ target_type: targetType, target_id: targetId, reason, reporter_id: reporterId })
    if (error) throw error
  }

  async function blockUser(blockerId, blockedId) {
    const { error } = await supabase
      .from('blocks')
      .insert({ blocker_id: blockerId, blocked_id: blockedId })
    if (error) throw error
  }

  async function unblockUser(blockedId) {
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocked_id', blockedId)
    if (error) throw error
  }

  async function listBlocked(blockerId) {
    // Explicit blocker filter: RLS also exposes rows where I'm the *blocked*
    // party (needed for symmetric discovery exclusion), so "my block list"
    // can't rely on RLS alone anymore.
    const { data, error } = await supabase
      .from('blocks')
      .select('blocked_id, created_at, blocked:profiles!blocks_blocked_id_fkey(id, full_name, avatar_url)')
      .eq('blocker_id', blockerId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data
  }

  // Everyone whose content should be hidden from `userId`, in both
  // directions: people they blocked and people who blocked them.
  async function listExcludedUserIds(userId) {
    const [mine, theirs] = await Promise.all([
      supabase.from('blocks').select('blocked_id').eq('blocker_id', userId),
      supabase.from('blocks').select('blocker_id').eq('blocked_id', userId),
    ])
    if (mine.error) throw mine.error
    if (theirs.error) throw theirs.error
    return [
      ...(mine.data || []).map((r) => r.blocked_id),
      ...(theirs.data || []).map((r) => r.blocker_id),
    ]
  }

  return { report, blockUser, unblockUser, listBlocked, listExcludedUserIds }
}
