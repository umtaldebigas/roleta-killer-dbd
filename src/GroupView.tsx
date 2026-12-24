import { useState, useEffect } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { killsOptions, modeLabels, outcomeLabels, scoreboard } from './model'
import type { GroupState, Match, Mode, Player, QueueAction, RoundSession } from './model'
import { killerById, killers } from './killers'
import { useGroup } from './useGroup'
import type { Run } from './useGroup'
import { Wordmark } from './Wordmark'
import { Draw, HookMeter } from './Draw'

function Preparation({ state, busy, run, drawing, onDraw }: {
  state: GroupState; busy: boolean; run: Run; drawing: boolean; onDraw: () => void
}) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Player | null>(null)
  const lineup = state.players.filter(player => player.in_lineup)
  return <>
    <div>
      <Draw players={lineup} drawing={drawing} disabled={busy || lineup.length < 2 || !state.group.mode} onDraw={onDraw} />
      {lineup.length < 2 && <p className="hint">Adicione pelo menos dois participantes para girar.</p>}
      {lineup.length >= 2 && !state.group.mode && <p className="hint">Escolha um modo de sorteio para girar.</p>}
    </div>
    <div className="lobby-stack">
    <section className="panel lineup-panel">
      <div className="section-heading"><h2 className="with-icon"><img className="dbd-icon" src="/dbd/cooperation.png" alt="" />
        Participantes</h2><span className="count">{lineup.length}</span></div>
      <form className="row-form" onSubmit={async event => {
        event.preventDefault()
        if (await run('edit_lineup', { p_action: 'add', p_name: name })) setName('')
      }}>
        <label className="grow">Nome do participante<input required maxLength={60} value={name}
          placeholder="Adicionar à lista" onChange={event => setName(event.target.value)} /></label>
        <button disabled={busy || !name.trim()}>Adicionar</button>
      </form>
      <ul className="lobby-list">
        {lineup.map(player => <li key={player.id}>{editing?.id === player.id ?
          <form className="row-form grow" onSubmit={async event => {
            event.preventDefault()
            if (await run('edit_lineup', { p_action: 'rename', p_player: player.id, p_name: editing.name })) setEditing(null)
          }}>
            <input className="grow" aria-label={`Novo nome de ${player.name}`} required maxLength={60} value={editing.name}
              onChange={event => setEditing({ ...editing, name: event.target.value })} />
            <button disabled={busy || !editing.name.trim()}>Salvar</button>
            <button type="button" className="quiet" onClick={() => setEditing(null)}>Cancelar</button>
          </form> : <>
            <span className="lobby-initial" aria-hidden="true">{Array.from(player.name)[0]}</span>
            <strong>{player.name}</strong><div className="actions">
              <button className="quiet" aria-label={`Editar ${player.name}`} disabled={busy} onClick={() => setEditing(player)}>Editar</button>
              <button className="quiet" aria-label={`Remover ${player.name}`} disabled={busy}
                onClick={() => void run('edit_lineup', { p_action: 'remove', p_player: player.id })}>Remover</button>
            </div>
          </>}</li>)}
      </ul>
      {lineup.length === 0 && <p className="empty">A lista está vazia.</p>}
    </section>
    <section className="panel mode-panel">
      <div className="section-heading"><h2>Modo de sorteio</h2></div>
      <fieldset className="mode-options" disabled={busy}>
        <legend className="sr-only">Modo de sorteio</legend>
        {(Object.entries(modeLabels) as [Mode, string][]).map(([mode, label]) =>
          <label key={mode} className="mode-option">
            <input type="radio" name="mode" checked={state.group.mode === mode}
              onChange={() => void run('choose_mode', { p_mode: mode })} />
            <span><strong>{label}</strong><small>{mode === 'same' ? 'Repete a fila do primeiro giro.' : 'Faz um novo giro ao fim de cada rodada.'}</small></span>
          </label>)}
      </fieldset>
    </section>
    </div>
  </>
}

function KillerSelect({ value, disabled, onChange, autoFocus }: {
  value: string | null; disabled: boolean; onChange: (id: string | null) => void; autoFocus?: boolean
}) {
  return <label>Assassino jogado
    <select value={value ?? ''} disabled={disabled} autoFocus={autoFocus} onChange={event => onChange(event.target.value || null)}>
      <option value="">Não informado</option>
      {killers.map(killer => <option key={killer.id} value={killer.id}>{killer.name}</option>)}
    </select>
  </label>
}

function TurnArtwork({ killer }: { killer?: typeof killers[number] }) {
  const [failed, setFailed] = useState(false)
  const [compact, setCompact] = useState(false)
  const fallback = killer && killer.id !== 'huntress' ? killer.portrait : '/dbd/cover.webp'
  const src = killer && !failed ? `/dbd/artes/${killer.id}.webp` : fallback
  return <img className={compact ? 'turn-portrait compact' : 'turn-portrait'} src={src}
    alt={killer?.name ?? ''}
    onLoad={({ currentTarget }) => setCompact(currentTarget.naturalWidth <= currentTarget.naturalHeight)}
    onError={() => setFailed(true)} />
}

function Turn({ session, matches, playerName, players, busy, run, drawing, onDraw }: {
  session: RoundSession; matches: Match[]; playerName: (id: string) => string; busy: boolean; run: Run
  players: Player[]; drawing: boolean; onDraw: () => void
}) {
  const [ending, setEnding] = useState(false)
  const act = (action: QueueAction, args: { p_kills?: number; p_killer_id?: string | null } = {}) => run('queue_action', {
    p_action: action, p_session: session.id, p_version: session.version, ...args,
  })
  const playing = session.phase === 'playing'
  const killer = playing && session.killer_id ? killerById.get(session.killer_id) : undefined
  const name = session.queue[0] ? playerName(session.queue[0]) : 'Rodada encerrada'
  const size = !playing || name.length < 6 ? '' : name.length > 7 ? 'long' : 'medium'
  const previous = matches.find(match => match.session_id === session.id)
  const lastKiller = previous?.killer_id && killerById.get(previous.killer_id)
  const undo = session.can_undo && <button className="quiet undo" disabled={busy}
    aria-label="Desfazer último registro" onClick={() => void act('undo')}>Desfazer<span> último registro</span></button>
  const end = ending ? <div className="end-box">
    <p>Encerrar a sessão atual?</p>
    <div className="actions">
      <button className="danger" disabled={busy} onClick={async () => { await act('end'); setEnding(false) }}>Confirmar encerramento</button>
      <button className="quiet" onClick={() => setEnding(false)}>Cancelar</button>
    </div>
  </div> : <button className="danger end-button" disabled={busy} onClick={() => setEnding(true)}>Encerrar sessão</button>
  const cover = <section className={playing ? 'turn-panel' : 'turn-panel waiting'}>
    <TurnArtwork key={killer?.id ?? 'default'} killer={killer} />
    <div className="round-info">
      <h1 aria-label={`Rodada ${session.round}`}>Rodada {String(session.round).padStart(2, '0')}</h1>
      <p>{modeLabels[session.mode]}</p>
    </div>
    <div className="turn-identity">
      {playing && <p className="eyebrow">Jogador da vez</p>}
      <h2 className={`killer ${size}`} aria-live="polite">{name}</h2>
      {playing ? <p className="next">A seguir <strong>{session.queue[1] ? playerName(session.queue[1]) : 'Última vez da rodada'}</strong></p>
        : <p className="next">A fila será definida no próximo sorteio.</p>}
    </div>
    {playing && <div className="turn-killer-field">
      <KillerSelect value={session.killer_id} disabled={busy}
        onChange={id => void act('set_killer', { p_killer_id: id })} />
    </div>}
  </section>

  if (!playing) {
    const results = matches.filter(m => m.session_id === session.id && m.round === session.round).reverse()
    return <>
      {cover}
      <Draw players={players} drawing={drawing} disabled={busy} nextRound onDraw={onDraw} />
      <section className="recap">
        <div className="section-heading">
          <h2>Resultados da rodada</h2>
          <span>{results.length} {results.length === 1 ? 'partida' : 'partidas'}</span>
        </div>
        {results.length ? <div className="results">{results.map(m => <div key={m.id}>
          <strong>{playerName(m.player_id)}</strong>
          <span className={m.result}>{m.kills}<span className="short">K</span><span className="detail"> {m.kills === 1 ? 'eliminação' : 'eliminações'} · {outcomeLabels[m.result]}</span></span>
        </div>)}</div> : <p className="empty">Nenhum resultado registrado nesta rodada.</p>}
        <div className="actions">{undo}{end}</div>
      </section>
    </>
  }
  return <>
    <div className="turn-stack">
      {cover}
      <section className="turn-controls" aria-label="Ações da rodada">
        <fieldset className="result-form" disabled={busy}>
          <legend><span>Registrar resultado</span><small>Eliminações</small></legend>
          <div className="kills-grid">{killsOptions.map(kills => {
            const outcome = kills < 2 ? 'loss' : kills === 2 ? 'draw' : 'win'
            return <button key={kills} className={kills === 4 ? 'win four-k' : outcome} type="button"
              aria-label={`Registrar ${kills} ${kills === 1 ? 'eliminação' : 'eliminações'}`} onClick={() => void act('record', { p_kills: kills })}>
              <strong>{kills}</strong><HookMeter kills={kills} /><small>{outcomeLabels[outcome]}</small>
            </button>
          })}</div>
        </fieldset>
        <div className="actions turn-actions">
          <button disabled={busy} onClick={() => void act('advance')}>Avançar sem registrar</button>
          <button disabled={busy} onClick={() => void act('skip')}>Pular a vez</button>
          {undo}
        </div>
      </section>
    </div>
    <section className="queue-panel">
      <div className="section-heading"><h2>Fila pendente</h2><span className="count">{String(session.queue.length).padStart(2, '0')}</span></div>
      <ol className="queue" aria-label="Fila pendente">
        {session.queue.map((id, index) => <li key={id} className={index === 0 ? 'current' : ''}>
          <span className="queue-number">{String(index + 1).padStart(2, '0')}</span><strong>{playerName(id)}</strong>
          {index <= 1 && <small>{index === 0 ? 'Agora' : 'A seguir'}</small>}
        </li>)}
      </ol>
      {session.last_played && <p className="hint">Último<span> a jogar</span> <strong>{playerName(session.last_played)}</strong></p>}
      {previous && <div className="last-match">
        <p>Última partida</p>
        <div className="section-heading"><strong>{lastKiller ? lastKiller.name : playerName(previous.player_id)}</strong>
          <span>{previous.kills} {previous.kills === 1 ? 'eliminação' : 'eliminações'}</span></div>
      </div>}
      {end}
    </section>
  </>
}

type ManualDraft = { player: string; kills: string; killer: string | null; operation: string }
const blankDraft: ManualDraft = { player: '', kills: '', killer: null, operation: '' }

function OldMatch({ players, busy, run, draftKey }: { players: Player[]; busy: boolean; run: Run; draftKey: string }) {
  const [draft, setDraft] = useState<ManualDraft>(() => {
    try { return { ...blankDraft, ...JSON.parse(localStorage.getItem(draftKey) ?? 'null') } } catch { return blankDraft }
  })
  const edit = (fields: Partial<ManualDraft>) => setDraft(previous => ({ ...previous, ...fields, operation: '' }))
  const killer = draft.killer ? killerById.get(draft.killer) : undefined
  return <section className="tab-content"><h2>Adicionar partida antiga</h2>
    {players.length === 0 ? <p className="empty">Cadastre um participante para adicionar partidas.</p> :
      <form className="manual-form" onSubmit={async event => {
        event.preventDefault()
        const pending = { ...draft, operation: draft.operation || crypto.randomUUID() }
        setDraft(pending)
        localStorage.setItem(draftKey, JSON.stringify(pending))
        if (await run('add_old_match', {
          p_player: pending.player, p_kills: Number(pending.kills), p_operation: pending.operation, p_killer_id: pending.killer,
        },
          'Partida antiga adicionada.')) {
          localStorage.removeItem(draftKey)
          setDraft(blankDraft)
        }
      }}>
        <div className="manual-field"><label htmlFor="manual-player">Jogador</label>
          <select id="manual-player" value={draft.player} required disabled={busy} onChange={event => edit({ player: event.target.value })}>
          <option value="">Selecione um jogador</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.name}{player.in_lineup ? '' : ' (fora da lista)'}</option>)}
        </select></div>
        <div className="manual-killer-field">
          {killer && <img className="match-portrait" src={killer.portrait} alt="" />}
          <KillerSelect value={draft.killer} disabled={busy} onChange={id => edit({ killer: id })} />
        </div>
        <div className="manual-field"><label htmlFor="manual-kills">Eliminações</label>
          <select id="manual-kills" value={draft.kills} required disabled={busy} onChange={event => edit({ kills: event.target.value })}>
          <option value="">Selecione</option>
          {killsOptions.map(kills => <option key={kills}>{kills}</option>)}
        </select></div>
        <button className="primary" disabled={busy || !draft.player || draft.kills === ''}>Salvar partida antiga</button>
      </form>}
  </section>
}

function MatchEditor({ match, busy, run, onClose }: { match: Match; busy: boolean; run: Run; onClose: () => void }) {
  const [original] = useState(match)
  const [kills, setKills] = useState(original.kills)
  const [killerId, setKillerId] = useState(original.killer_id)
  const changed = kills !== original.kills || killerId !== original.killer_id
  return <form className="manual-form match-editor" onSubmit={async event => {
    event.preventDefault()
    if (await run('edit_match', {
      p_match: original.id, p_kills: kills, p_killer_id: killerId,
      p_previous_kills: original.kills, p_previous_killer_id: original.killer_id,
    }, 'Partida atualizada.')) onClose()
  }}>
    <div className="manual-killer-field">
      <KillerSelect value={killerId} disabled={busy} onChange={setKillerId} autoFocus />
    </div>
    <label className="manual-field">Eliminações
      <select value={kills} disabled={busy} onChange={event => setKills(Number(event.target.value))}>
        {killsOptions.map(option => <option key={option}>{option}</option>)}
      </select>
    </label>
    <div className="actions">
      <button className="primary" disabled={busy || !changed}>Salvar alterações</button>
      <button type="button" className="quiet" disabled={busy} onClick={onClose}>Cancelar</button>
    </div>
  </form>
}

function Consultations({ state, playerName, busy, run, draftKey, panel }: {
  panel: string
  state: GroupState; playerName: (id: string) => string; busy: boolean; run: Run; draftKey: string
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  return <section className="panel consultations" id="consultas" aria-label="Consultas">
    {panel === 'Histórico' && <section className="tab-content"><h2>Julgamentos anteriores</h2>
      {state.matches.length === 0 ? <p className="empty">Nenhuma partida registrada.</p> : <ul className="plain-list history">
        {state.matches.map(match => {
          const killer = match.killer_id ? killerById.get(match.killer_id) : undefined
          const name = playerName(match.player_id)
          const editing = editingId === match.id
          return <li key={match.id} className={match.kills === 4 ? 'four-k' : undefined}>
            <div className="match-summary">
              <div className="match-identity">
                {killer && <img className="match-portrait" src={killer.portrait} alt="" loading="lazy" />}
                <div><strong>{name}</strong>
                  {killer && <span className="match-killer">{killer.name}</span>}
                  <small>{match.source === 'manual' ? 'Partida antiga' : `Rodada ${match.round}`} · {new Intl.DateTimeFormat('pt-BR', {
                    dateStyle: 'short', timeStyle: 'short',
                  }).format(new Date(match.created_at))}</small></div>
              </div>
              <div className="match-result"><div className="match-eliminations"><HookMeter kills={match.kills} />
                <span>{match.kills} {match.kills === 1 ? 'eliminação' : 'eliminações'}</span></div>
                <strong className={`outcome ${match.result}`}>{outcomeLabels[match.result]}</strong>
                <button type="button" className="quiet" aria-label={`Editar partida de ${name}`} aria-expanded={editing}
                  disabled={busy} onClick={() => setEditingId(editing ? null : match.id)}>Editar</button>
              </div>
            </div>
            {editing && <MatchEditor match={match} busy={busy} run={run} onClose={() => setEditingId(null)} />}
          </li>
        })}
      </ul>}
    </section>}
    {panel === 'Placar' && <section className="tab-content"><h2>Placar por jogador</h2>
      {state.players.length === 0 ? <p className="empty">Nenhum jogador cadastrado.</p> : <table>
        <thead><tr><th scope="col">Jogador</th><th scope="col">Vitórias</th><th scope="col">Empates</th><th scope="col">Derrotas</th></tr></thead>
        <tbody>{scoreboard(state).map(score => <tr key={score.id}><th scope="row">{score.name}</th>
          <td>{score.win}</td><td>{score.draw}</td><td>{score.loss}</td></tr>)}</tbody>
      </table>}
    </section>}
    {panel === 'Adicionar partida' && <OldMatch players={state.players} busy={busy} run={run} draftKey={draftKey} />}
  </section>
}

export function GroupView({ client, groupId, userId, onSignOut }: { onSignOut: () => void; client: SupabaseClient; groupId: string; userId: string }) {
  const { state, busy, notice, readError, connection, refresh, run } = useGroup(client, groupId)
  const [draw, setDraw] = useState<{ round: number; version: number; sessionId: string } | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [panel, setPanel] = useState('Histórico')
  const [inConsultations, setInConsultations] = useState(false)
  useEffect(() => {
    const onScroll = () => {
      const top = document.getElementById('consultas')?.getBoundingClientRect().top
      setInConsultations(top !== undefined && window.scrollY > 0 && top < window.innerHeight * .67)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  if (!state) return <main className="page" role="status">{readError || 'Carregando o grupo…'}
    {readError && <div className="actions">
      <button onClick={() => void refresh()}>Tentar novamente</button>
      <button className="quiet" onClick={onSignOut}>Sair</button>
    </div>}
  </main>
  const byId = new Map(state.players.map(player => [player.id, player.name]))
  const playerName = (id: string) => byId.get(id) ?? 'Jogador'
  const session = state.session
  const lineup = state.players.filter(player => session ? session.participants.includes(player.id) : player.in_lineup)
  // Reveal only the round started by this command. If a peer has already taken
  // an action, continue straight to the current server state.
  const reveal = draw && session?.phase === 'playing' && session.round === draw.round
    && session.version === draw.version && draw.sessionId === session.id
  const winner = reveal ? lineup.find(player => player.id === session?.queue[0]) : undefined
  async function drawRound() {
    setDrawing(true)
    if (session) {
      await run('queue_action', { p_action: 'spin', p_session: session.id, p_version: session.version }, '', () => {
        setDraw({ round: session.round + 1, version: session.version + 1, sessionId: session.id })
      })
    } else {
      await run('start_session', {}, '', id => {
        if (typeof id === 'string') setDraw({ round: 1, version: 1, sessionId: id })
      })
    }
    setDrawing(false)
  }
  function navigate(target: string) {
    if (target === 'Sessão') {
      window.scrollTo(0, 0)
      setInConsultations(false)
      return
    }
    setPanel(target)
    setInConsultations(true)
    requestAnimationFrame(() => document.getElementById('consultas')?.scrollIntoView())
  }
  return <>
    <header className="site-header"><div className="header-content">
      <Wordmark />
      <nav className="tabs" aria-label="Consultas">
        {['Sessão', 'Histórico', 'Placar', 'Adicionar partida'].map(label =>
          <button key={label} aria-label={label} aria-pressed={(inConsultations ? panel : 'Sessão') === label}
            onClick={() => navigate(label)}>
            {label === 'Adicionar partida' ? <>+ <span>Adicionar </span>partida</> : label}
          </button>)}
      </nav>
      <div className="account">
        <span className={`connection ${connection === 'Ao vivo' ? 'live' : ''}`} role="status">{connection}</span>
        <button className="quiet" type="button" onClick={onSignOut}>Sair</button>
      </div>
    </div></header>
    <main className="page roulette-page">
    {state.group.name !== 'Roleta de Killer' && <p className="eyebrow group-name">{state.group.name}</p>}
    {(!session || winner) && <div className="page-heading">
      <h1>{session ? `Rodada ${session.round}` : 'Ao redor da fogueira'}</h1>
      <p className="subtitle">{session ? modeLabels[session.mode] : 'Preparação da sessão'}</p>
    </div>}
    {readError && <p className="banner" role="status">{readError} <button className="quiet" onClick={() => void refresh()}>Tentar novamente</button></p>}
    <div className={notice ? 'banner' : 'sr-only'} role="status">{notice}</div>
    <div className={`sheet ${winner ? 'reveal-sheet' : session ? 'session-sheet ' + session.phase : 'preparation-sheet'}`}>
      {winner ? <>
        <Draw key={`draw-${session?.id}-${draw?.round}`} players={lineup} winner={winner}
          onContinue={() => setDraw(null)} />
        <section className="panel">
          <h2>Participantes</h2>
          <ul className="lobby-list">{lineup.map(player => <li key={player.id} className={player.id === winner.id ? 'selected' : undefined}>
            <span className="lobby-initial" aria-hidden="true">{Array.from(player.name)[0]}</span>
            <strong>{player.name}</strong>
          </li>)}</ul>
        </section>
      </> : session ? <Turn key={session.id} session={session} matches={state.matches} playerName={playerName} players={lineup}
        busy={busy} run={run} drawing={drawing} onDraw={() => void drawRound()} />
        : <Preparation state={state} busy={busy} run={run} drawing={drawing} onDraw={() => void drawRound()} />}
    </div>
    <Consultations panel={panel} key={panel} state={state} playerName={playerName} busy={busy} run={run} draftKey={`roleta:manual:${userId}:${groupId}`} />
    </main>
  </>
}
