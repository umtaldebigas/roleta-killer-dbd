import { useState } from 'react'
import type { Player } from './model'

export function Draw({ players, winner, drawing, disabled, nextRound, onDraw, onContinue }: {
  players: Player[]
  winner?: Player
  drawing?: boolean
  disabled?: boolean
  nextRound?: boolean
  onDraw?: () => void
  onContinue?: () => void
}) {
  const [animationFinished, setAnimationFinished] = useState(false)
  const revealed = Boolean(winner && animationFinished)
  const aroundDial = winner
    ? players.filter(player => player.id !== winner.id).slice(0, 3)
    : players.slice(0, 4)

  return <section className="panel draw-panel" aria-label="Sorteio da rodada">
    <h2>
      {revealed ? 'Jogador sorteado' : nextRound ? 'Próxima rodada' : 'Sorteio da rodada'}
    </h2>
    <div className="draw-board">
      {aroundDial.map((player, index) => <span key={player.id}
        title={player.name} className={`draw-name draw-name-${index}`}>
        {player.name}
      </span>)}
      <div className="draw-dial">
        <span className={winner ? 'draw-pointer landed' : 'draw-pointer'} aria-hidden="true"
          onAnimationEnd={() => setAnimationFinished(true)} />
        <button type="button" className="draw-button primary"
          aria-label={nextRound && !winner && !drawing ? 'Sortear próxima rodada' : undefined}
          disabled={winner ? !revealed : drawing || disabled}
          onClick={winner ? onContinue : onDraw}>
          {revealed ? 'Ver a rodada' : drawing || winner ? 'Sorteando…' : 'Sortear'}
        </button>
      </div>
    </div>
    {winner && <p className="draw-status" role="status">{revealed ? winner.name : ''}</p>}
    {players.length > 4 && <p className="hint">O sorteio inclui todos os {players.length} participantes.</p>}
  </section>
}

export function HookMeter({ kills }: { kills: number }) {
  return <span className="hook-meter" aria-hidden="true">
    {[1, 2, 3, 4].map(hook => <span key={hook} className={hook <= kills ? 'hook lit' : 'hook'} />)}
  </span>
}
