// PURE match-format generators. No Supabase. Each generator returns a round =
// array of { court, team_a: string[], team_b: string[] }. playerIds are UUIDs.
// roundIndex is 0-based; generators are deterministic given
// (playerIds, roundIndex, history). history (previous rounds' matches) drives
// rest rotation (who sits out when the count doesn't divide evenly) and
// Mexicano rank-pairing. numCourts (optional) bounds court labels — matches
// beyond the court count share courts and are played back-to-back.

function rotate(arr, n) {
  if (arr.length === 0) return arr
  const k = ((n % arr.length) + arr.length) % arr.length
  return arr.slice(k).concat(arr.slice(0, k))
}

// Deterministic seeded PRNG so Mexicano generation is reproducible per round.
function mulberry32(seed) {
  let a = (seed >>> 0) || 1
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seededShuffle(arr, seed) {
  const rng = mulberry32(seed + 1)
  const out = arr.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// Circle method: pairs for round `roundIndex` of a round-robin over `ids`.
// Odd counts get a null "bye"; bye pairs are dropped from the result.
function circleMethodPairs(ids, roundIndex) {
  const arr = ids.slice()
  if (arr.length % 2 !== 0) arr.push(null)
  const rounds = arr.length - 1
  const r = rounds > 0 ? ((roundIndex % rounds) + rounds) % rounds : 0
  const fixed = arr[0]
  const rest = arr.slice(1)
  const rotated = rotate(rest, r)
  const lineup = [fixed, ...rotated]
  const pairs = []
  const half = lineup.length / 2
  for (let i = 0; i < half; i++) {
    const a = lineup[i]
    const b = lineup[lineup.length - 1 - i]
    if (a !== null && b !== null) pairs.push([a, b])
  }
  return pairs
}

// Times each player appears in `history` matches, regardless of status —
// a player slotted into a still-pending match has occupied a playing slot,
// which is what rest rotation needs to balance.
function countPlayed(history, playerIds) {
  const played = {}
  for (const id of playerIds) played[id] = 0
  for (const m of history) {
    for (const pid of [...(m.team_a || []), ...(m.team_b || [])]) {
      if (pid in played) played[pid]++
    }
  }
  return played
}

// Court labels never exceed the physical court count: extra matches cycle back
// onto the same courts (played back-to-back).
function courtFor(index, numCourts) {
  return numCourts > 0 ? (index % numCourts) + 1 : index + 1
}

export function generateAmericanoRound(playerIds, roundIndex, history = [], numCourts = null) {
  const n = playerIds.length
  if (n < 4) return []
  // Partnerships rotate via the circle method (the same round-robin used for
  // singles opponents below), so across N-1 rounds every player partners every
  // other player exactly once — not just player 0. An earlier version fixed
  // player 0 and rotated the rest as one flat list sliced into courts, which
  // only guaranteed fair rotation for court 1; players on court 2+ repeated
  // partners. Pairing court c's two partnerships against each other spreads
  // that same fairness across every court.
  const pairs = circleMethodPairs(playerIds, roundIndex)
  let active = pairs
  if (pairs.length % 2 !== 0) {
    // Odd pair count: one pair must rest. The circle method always puts the
    // fixed player (playerIds[0]) in pairs[0], so dropping a fixed index would
    // exempt them from resting forever — instead rest the pair whose members
    // have played the most so far, which balances rests across the session.
    const playedBy = countPlayed(history, playerIds)
    let restIdx = 0
    let highestLoad = -Infinity
    pairs.forEach((pair, i) => {
      const load = (playedBy[pair[0]] ?? 0) + (playedBy[pair[1]] ?? 0)
      if (load > highestLoad) {
        highestLoad = load
        restIdx = i
      }
    })
    active = pairs.filter((_, i) => i !== restIdx)
  }
  const half = active.length / 2
  const matches = []
  for (let c = 0; c < half; c++) {
    matches.push({ court: courtFor(c, numCourts), team_a: active[c], team_b: active[c + half] })
  }
  return matches
}

export function generateMexicanoRound(playerIds, roundIndex, history = [], criteria = 'points_won', numCourts = null) {
  const n = playerIds.length
  if (n < 4) return []
  let matchesPerRound = Math.floor(n / 4)
  if (numCourts > 0) matchesPerRound = Math.min(matchesPerRound, numCourts)

  // Rest rotation: when the pool doesn't divide into full courts, the players
  // who have played the most so far sit out this round. Ranking-based
  // selection alone starved benched players forever — a player who sat out
  // round 0 ranked last (0 points) and was benched again every round.
  let pool = playerIds
  const restCount = n - matchesPerRound * 4
  if (restCount > 0) {
    const playedBy = countPlayed(history, playerIds)
    const tieOrder = seededShuffle(playerIds, roundIndex * 7919 + 31)
    const byLoad = playerIds
      .slice()
      .sort((a, b) => playedBy[b] - playedBy[a] || tieOrder.indexOf(a) - tieOrder.indexOf(b))
    const resting = new Set(byLoad.slice(0, restCount))
    pool = playerIds.filter((id) => !resting.has(id))
  }

  // No completed results yet (round 0, or earlier rounds not finalized): seed
  // randomly. Once results exist, real Mexicano ranks players by their running
  // standings and regroups them into quartets by rank, pairing best+worst
  // against the middle two — this keeps every match competitive instead of
  // pairing at random every round.
  const completed = history.filter((m) => m.status === 'completed' && m.score_a != null && m.score_b != null)
  if (completed.length === 0) {
    const shuffled = seededShuffle(pool, roundIndex * 7919 + 31)
    const playing = shuffled.slice(0, matchesPerRound * 4)
    const matches = []
    for (let c = 0; c < matchesPerRound; c++) {
      const g = playing.slice(c * 4, c * 4 + 4)
      const split = seededShuffle(g, roundIndex * 100 + c + 7)
      matches.push({ court: courtFor(c, numCourts), team_a: [split[0], split[1]], team_b: [split[2], split[3]] })
    }
    return matches
  }
  const poolSet = new Set(pool)
  const ranked = computeStandings(completed, playerIds, criteria)
    .map((s) => s.player_id)
    .filter((id) => poolSet.has(id))
  const playing = ranked.slice(0, matchesPerRound * 4)
  const matches = []
  for (let c = 0; c < matchesPerRound; c++) {
    const [r1, r2, r3, r4] = playing.slice(c * 4, c * 4 + 4)
    matches.push({ court: courtFor(c, numCourts), team_a: [r1, r4], team_b: [r2, r3] })
  }
  return matches
}

export function generateTeamAmericanoRound(teams, roundIndex, history = [], numCourts = null) {
  if (teams.length < 2) return []
  const pairs = circleMethodPairs(teams.map((t) => t.id), roundIndex)
  return pairs.map((pair, c) => {
    const ta = teams.find((t) => t.id === pair[0])
    const tb = teams.find((t) => t.id === pair[1])
    return { court: courtFor(c, numCourts), team_a: ta.playerIds, team_b: tb.playerIds }
  })
}

// Team Mexicano: fixed teams (you keep your partner), but matchups are dynamic
// per round — a seeded shuffle of team order, paired adjacent. Same input shape
// as team_americano ({ id, playerIds }[]). Odd team count sits the last out.
export function generateTeamMexicanoRound(teams, roundIndex, history = [], numCourts = null) {
  if (teams.length < 2) return []
  const order = seededShuffle(teams.map((t) => t.id), roundIndex * 7919 + 31)
  const matches = []
  for (let c = 0; c + 1 < order.length; c += 2) {
    const ta = teams.find((t) => t.id === order[c])
    const tb = teams.find((t) => t.id === order[c + 1])
    matches.push({ court: courtFor(matches.length, numCourts), team_a: ta.playerIds, team_b: tb.playerIds })
  }
  return matches
}

export function generateSinglesRound(playerIds, roundIndex, history = [], numCourts = null) {
  if (playerIds.length < 2) return []
  const pairs = circleMethodPairs(playerIds, roundIndex)
  return pairs.map((pair, c) => ({ court: courtFor(c, numCourts), team_a: [pair[0]], team_b: [pair[1]] }))
}

export function computeStandings(matches, playerIds, criteria = 'matches_won') {
  const stats = {}
  for (const id of playerIds) {
    stats[id] = { player_id: id, played: 0, won: 0, lost: 0, tied: 0, points_for: 0, points_against: 0 }
  }
  for (const m of matches) {
    if (m.status !== 'completed') continue
    if (m.score_a == null || m.score_b == null) continue
    // Ties count as half a win for both sides (mirrors the DB-side
    // apply_match_result); an earlier version credited a tie to team B.
    const outcome = (side) =>
      m.score_a === m.score_b ? 'tied' : (side === 'a') === (m.score_a > m.score_b) ? 'won' : 'lost'
    for (const pid of m.team_a || []) {
      if (!stats[pid]) continue
      stats[pid].played++
      stats[pid].points_for += m.score_a
      stats[pid].points_against += m.score_b
      stats[pid][outcome('a')]++
    }
    for (const pid of m.team_b || []) {
      if (!stats[pid]) continue
      stats[pid].played++
      stats[pid].points_for += m.score_b
      stats[pid].points_against += m.score_a
      stats[pid][outcome('b')]++
    }
  }
  const wins = (r) => r.won + r.tied * 0.5
  const winPct = (r) => (r.played ? wins(r) / r.played : 0)
  const ptsPct = (r) => {
    const tot = r.points_for + r.points_against
    return tot ? r.points_for / tot : 0
  }
  const sortKey = (r) => {
    switch (criteria) {
      case 'points_won': return r.points_for
      case 'win_pct': return winPct(r)
      case 'points_pct': return ptsPct(r)
      default: return wins(r)
    }
  }
  return Object.values(stats).sort(
    (a, b) => sortKey(b) - sortKey(a) || b.points_for - a.points_for || a.player_id.localeCompare(b.player_id)
  )
}
