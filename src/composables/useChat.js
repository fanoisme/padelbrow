import { ref } from 'vue'
import { supabase } from '../lib/supabase.js'
import { useAuth } from './useAuth.js'

export function useChat(meetId) {
  const { user } = useAuth()
  const messages = ref([])

  // Merge instead of overwrite/append-blindly: the history fetch can resolve
  // after a realtime insert already landed (and vice versa), and the sender
  // appends their own row locally before the realtime echo arrives. Dedupe by
  // id and keep chronological order.
  function mergeMessages(rows) {
    const byId = new Map(messages.value.map((m) => [m.id, m]))
    for (const row of rows) byId.set(row.id, row)
    messages.value = [...byId.values()].sort((a, b) =>
      a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0
    )
  }

  async function loadHistory() {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('id, author_id, body, created_at')
      .eq('meet_id', meetId)
      .order('created_at', { ascending: true })
    if (error) throw error
    mergeMessages(data || [])
  }

  function subscribe() {
    const channel = supabase
      .channel(`chat:${meetId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `meet_id=eq.${meetId}` },
        (payload) => {
          mergeMessages([payload.new])
        }
      )
      .subscribe((status) => {
        // Re-fetch once the channel is actually live: anything inserted
        // between the first history fetch and SUBSCRIBED would otherwise be
        // lost (not in the snapshot, not delivered as an event).
        if (status === 'SUBSCRIBED') loadHistory()
      })
    loadHistory()

    return () => {
      supabase.removeChannel(channel)
    }
  }

  async function send(body) {
    const { data, error } = await supabase
      .from('chat_messages')
      .insert({ meet_id: meetId, author_id: user.value.id, body })
      .select('id, author_id, body, created_at')
      .single()
    if (error) throw error
    // Show the sender their own message immediately — the realtime echo (if
    // any) dedupes by id.
    mergeMessages([data])
  }

  return { messages, send, subscribe }
}
