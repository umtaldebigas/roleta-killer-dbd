export type Mode = 'same' | 'reshuffle'
export type Outcome = 'win' | 'draw' | 'loss'
export type QueueAction = 'record' | 'advance' | 'skip' | 'undo' | 'spin' | 'end' | 'set_killer'

export interface Group {
  id: string
  name: string
  mode: Mode | null
  revision: number
}

export interface Player {
  id: string
  name: string
  in_lineup: boolean
}

export interface RoundSession {
  id: string
  mode: Mode
  phase: 'playing' | 'waiting'
  participants: string[]
  original_order: string[]
  queue: string[]
  round: number
  consecutive_skips: number
  last_played: string | null
  killer_id: string | null
  can_undo: boolean
  version: number
}

export interface Match {
  session_id: string | null
  id: string
  player_id: string
  killer_id: string | null
  kills: number
  result: Outcome
  source: 'queue' | 'manual'
  round: number | null
  created_at: string
}

export interface GroupState {
  group: Group
  players: Player[]
  session: RoundSession | null
  matches: Match[]
}

export const modeLabels = { same: 'Mesma ordem', reshuffle: 'Sortear a cada rodada' }
export const outcomeLabels = { win: 'Vitória', draw: 'Empate', loss: 'Derrota' }
export const killsOptions = [0, 1, 2, 3, 4]

export function scoreboard({ players, matches }: GroupState) {
  const scores = new Map(players.map(player => [player.id, { ...player, win: 0, draw: 0, loss: 0 }]))
  for (const match of matches) {
    const score = scores.get(match.player_id)
    if (score) score[match.result]++
  }
  return [...scores.values()]
}
