import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../lib/supabase.js', () => ({ supabase: { from: vi.fn() } }))

import { supabase } from '../lib/supabase.js'
import { useModeration } from './useModeration.js'

describe('useModeration', () => {
  beforeEach(() => vi.clearAllMocks())

  it('report inserts with reporter_id', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null })
    supabase.from.mockReturnValue({ insert })

    const { report } = useModeration()
    await report('feed_post', 'p1', 'spam', 'u1')

    expect(insert).toHaveBeenCalledWith({ target_type: 'feed_post', target_id: 'p1', reason: 'spam', reporter_id: 'u1' })
  })

  it('blockUser inserts blocker_id + blocked_id', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null })
    supabase.from.mockReturnValue({ insert })

    const { blockUser } = useModeration()
    await blockUser('u1', 'u2')

    expect(insert).toHaveBeenCalledWith({ blocker_id: 'u1', blocked_id: 'u2' })
  })

  it('unblockUser deletes by blocked_id', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn(() => ({ eq }))
    supabase.from.mockReturnValue({ delete: del })

    const { unblockUser } = useModeration()
    await unblockUser('u2')

    expect(supabase.from).toHaveBeenCalledWith('blocks')
    expect(eq).toHaveBeenCalledWith('blocked_id', 'u2')
  })

  it('listBlocked filters to my own blocks and selects the blocked profile via the constraint-qualified FK', async () => {
    const order = vi.fn().mockResolvedValue({
      data: [{ blocked_id: 'u2', created_at: '2026-07-13', blocked: { id: 'u2', full_name: 'Bob', avatar_url: null } }],
      error: null,
    })
    const eq = vi.fn(() => ({ order }))
    const select = vi.fn(() => ({ eq }))
    supabase.from.mockReturnValue({ select })

    const { listBlocked } = useModeration()
    const result = await listBlocked('u1')

    expect(supabase.from).toHaveBeenCalledWith('blocks')
    expect(select).toHaveBeenCalledWith('blocked_id, created_at, blocked:profiles!blocks_blocked_id_fkey(id, full_name, avatar_url)')
    // RLS now also exposes rows where I'm the blocked party, so the blocker
    // filter must be explicit.
    expect(eq).toHaveBeenCalledWith('blocker_id', 'u1')
    expect(result[0].blocked.full_name).toBe('Bob')
  })

  it('listExcludedUserIds unions people I blocked with people who blocked me', async () => {
    const eqMine = vi.fn().mockResolvedValue({ data: [{ blocked_id: 'u2' }], error: null })
    const eqTheirs = vi.fn().mockResolvedValue({ data: [{ blocker_id: 'u3' }], error: null })
    const select = vi.fn((cols) => ({ eq: cols === 'blocked_id' ? eqMine : eqTheirs }))
    supabase.from.mockReturnValue({ select })

    const { listExcludedUserIds } = useModeration()
    const result = await listExcludedUserIds('u1')

    expect(eqMine).toHaveBeenCalledWith('blocker_id', 'u1')
    expect(eqTheirs).toHaveBeenCalledWith('blocked_id', 'u1')
    expect(result.sort()).toEqual(['u2', 'u3'])
  })
})
