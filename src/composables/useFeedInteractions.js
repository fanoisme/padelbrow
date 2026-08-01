import { supabase } from '../lib/supabase.js'
import { useModeration } from './useModeration.js'

export function useFeedInteractions() {
  const { listExcludedUserIds } = useModeration()

  async function listComments(postId, viewerId) {
    let q = supabase
      .from('feed_comments')
      .select('*, author:profiles!feed_comments_author_id_fkey(id, full_name, avatar_url)')
      .eq('post_id', postId)
    // Same block enforcement as the post list — comment RLS is open too.
    if (viewerId) {
      const excluded = await listExcludedUserIds(viewerId)
      if (excluded.length) q = q.not('author_id', 'in', `(${excluded.join(',')})`)
    }
    const { data, error } = await q.order('created_at', { ascending: true })
    if (error) throw error
    return data
  }

  async function addComment(postId, body, authorId) {
    const { data, error } = await supabase
      .from('feed_comments')
      .insert({ post_id: postId, body, author_id: authorId })
      // Embed author so the just-added comment shows a name without a remount.
      .select('*, author:profiles!feed_comments_author_id_fkey(id, full_name, avatar_url)')
      .single()
    if (error) throw error
    return data
  }

  async function deleteComment(commentId) {
    const { error } = await supabase
      .from('feed_comments')
      .delete()
      .eq('id', commentId)
    if (error) throw error
  }

  async function listLikes(postId) {
    // '*' — an empty column string goes out as `select=`, which PostgREST
    // rejects, killing every post card's likes+comments load.
    const { count, error } = await supabase
      .from('feed_likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId)
    if (error) throw error
    return count ?? 0
  }

  async function isLiked(postId, userId) {
    const { data, error } = await supabase
      .from('feed_likes')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw error
    return !!data
  }

  async function toggleLike(postId, userId, currentlyLiked) {
    if (currentlyLiked) {
      const { error } = await supabase
        .from('feed_likes')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId)
      if (error) throw error
      return false
    }
    const { error } = await supabase
      .from('feed_likes')
      .insert({ post_id: postId, user_id: userId })
    if (error) throw error
    return true
  }

  return { listComments, addComment, deleteComment, listLikes, isLiked, toggleLike }
}
