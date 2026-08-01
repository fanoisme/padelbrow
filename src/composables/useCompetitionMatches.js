import { supabase } from '../lib/supabase.js'
import { computeStandings } from '../lib/tournamentGenerators.js'

export function useCompetitionMatches() {
  async function listMatches(competitionId) {
    // Chained .order() calls — postgrest-js takes one column per call; passing
    // an array serialized to "[object Object]" and every fetch 400'd.
    const { data, error } = await supabase
      .from('competition_matches')
      .select('*')
      .eq('competition_id', competitionId)
      .order('round_name', { ascending: true })
      .order('bracket_position', { ascending: true })
    if (error) throw error
    return data
  }

  async function enterScore(matchId, scoreA, scoreB) {
    const { data, error } = await supabase
      .from('competition_matches')
      .update({ score_a: scoreA, score_b: scoreB, status: 'completed' })
      .eq('id', matchId)
      .select()
      .single()
    if (error) throw error
    return data
  }

  // Write a winner into one side of a later-round bracket match.
  async function setMatchTeam(matchId, slot, teamId) {
    if (slot !== 'team_a_id' && slot !== 'team_b_id') {
      throw new Error(`invalid bracket slot: ${slot}`)
    }
    const { data, error } = await supabase
      .from('competition_matches')
      .update({ [slot]: teamId })
      .eq('id', matchId)
      .select()
      .single()
    if (error) throw error
    return data
  }

  function computeStandingsFor(matches, teamIds) {
    return computeStandings(matches, teamIds)
  }

  return { listMatches, enterScore, setMatchTeam, computeStandingsFor }
}
