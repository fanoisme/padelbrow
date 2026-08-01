import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'

vi.mock('../composables/useAuth.js', () => ({
  useAuth: () => ({ user: ref({ id: 'u1' }) }),
}))

const channelOn = vi.fn(() => fakeChannel) // FIX: return channel so .channel().on().subscribe() chains (brief mock returned undefined)
const channelSubscribe = vi.fn(() => ({ unsubscribe: vi.fn() }))
const fakeChannel = { on: channelOn, subscribe: channelSubscribe }

vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: vi.fn(),
    channel: vi.fn(() => fakeChannel),
  },
}))

import { supabase } from '../lib/supabase.js'
import { useChat } from './useChat.js'

describe('useChat', () => {
  beforeEach(() => vi.clearAllMocks())

  it('subscribe loads history then opens a realtime channel on chat_messages', async () => {
    const order = vi.fn().mockResolvedValue({ data: [{ id: 'c1', body: 'hi', author_id: 'u1' }], error: null })
    const eq = vi.fn(() => ({ order }))
    const select = vi.fn(() => ({ eq }))
    supabase.from.mockReturnValue({ select })

    const { messages, subscribe } = useChat('m1')
    const unsubscribe = subscribe()
    // Flush the history load
    await new Promise((r) => setTimeout(r, 0))

    expect(supabase.from).toHaveBeenCalledWith('chat_messages')
    expect(eq).toHaveBeenCalledWith('meet_id', 'm1')
    expect(supabase.channel).toHaveBeenCalledWith('chat:m1')
    expect(channelOn).toHaveBeenCalledWith('postgres_changes', expect.objectContaining({ event: 'INSERT', table: 'chat_messages' }), expect.any(Function))
    expect(messages.value.map((m) => m.body)).toContain('hi')
    expect(typeof unsubscribe).toBe('function')
  })

  it('send inserts a message row as the current user and shows it locally right away', async () => {
    const row = { id: 'c5', author_id: 'u1', body: 'hello court 1', created_at: '2026-07-14T00:00:00Z' }
    const single = vi.fn().mockResolvedValue({ data: row, error: null })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    supabase.from.mockReturnValue({ insert })

    const { messages, send } = useChat('m1')
    await send('hello court 1')

    expect(insert).toHaveBeenCalledWith({ meet_id: 'm1', author_id: 'u1', body: 'hello court 1' })
    // The sender must not depend on the realtime echo to see their own message.
    expect(messages.value.map((m) => m.id)).toContain('c5')
  })

  it('deduplicates by id when the realtime echo repeats a locally-appended message', async () => {
    const row = { id: 'c5', author_id: 'u1', body: 'hi', created_at: '2026-07-14T00:00:00Z' }
    const single = vi.fn().mockResolvedValue({ data: row, error: null })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const order = vi.fn().mockResolvedValue({ data: [], error: null })
    const historyEq = vi.fn(() => ({ order }))
    const historySelect = vi.fn(() => ({ eq: historyEq }))
    supabase.from.mockReturnValue({ insert, select: historySelect })

    const { messages, subscribe, send } = useChat('m1')
    subscribe()
    await new Promise((r) => setTimeout(r, 0))
    await send('hi')

    const onChange = channelOn.mock.calls[0][2]
    onChange({ new: row }) // realtime echo of the same insert

    expect(messages.value.filter((m) => m.id === 'c5')).toHaveLength(1)
  })

  it('the realtime callback appends incoming INSERTs to messages', async () => {
    const order = vi.fn().mockResolvedValue({ data: [], error: null })
    const eq = vi.fn(() => ({ order }))
    const select = vi.fn(() => ({ eq }))
    supabase.from.mockReturnValue({ select })

    const { messages, subscribe } = useChat('m1')
    subscribe()
    await new Promise((r) => setTimeout(r, 0))

    // Grab the realtime callback (3rd arg of .on()) and fire it with a fake payload.
    const onChange = channelOn.mock.calls[0][2]
    onChange({ new: { id: 'c9', author_id: 'u2', body: 'live message', created_at: '2026-07-14T00:00:00Z' } })

    expect(messages.value.map((m) => m.id)).toContain('c9')
    expect(messages.value.map((m) => m.body)).toContain('live message')
  })
})
