import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { killsOptions, modeLabels, outcomeLabels, scoreboard } from './model'
import type { GroupState, Mode, Player, QueueAction, RoundSession } from './model'
import { useGroup } from './useGroup'
import type { Run } from './useGroup'

function Preparation({ state, busy, run }: { state: GroupState; busy: boolean; run: Run }) {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<Player | null>(null)
  const lineup = state.players.filter(player => player.in_lineup)
  return <div className="board">
    <section className="panel">
      <div className="section-heading"><h2>Participantes</h2><span className="count">{lineup.length}</span></div>
      <form className="row-form" onSubmit={async event => {
        event.preventDefault()
        if (await run('edit_lineup', { p_action: 'add', p_name: name })) setName('')
      }}>
        <label className="grow">Nome do participante<input required maxLength={60} value={name}
          placeholder="Adicionar à lista" onChange={event => setName(event.target.value)} /></label>
        <button disabled={busy || !name.trim()}>Adicionar</button>
      </form>
      <ul className="plain-list">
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
            <strong>{player.name}</strong><div className="actions">
              <button className="quiet" aria-label={`Editar ${player.name}`} disabled={busy} onClick={() => setEditing(player)}>Editar</button>
              <button className="quiet" aria-label={`Remover ${player.name}`} disabled={busy}
                onClick={() => void run('edit_lineup', { p_action: 'remove', p_player: player.id })}>Remover</button>
            </div>
          </>}</li>)}
      </ul>
      {lineup.length === 0 && <p className="empty">A lista está vazia.</p>}
    </section>
    <section className="panel">
      <h2>Modo de sorteio</h2>
      <fieldset className="mode-options" disabled={busy}>
        <legend className="sr-only">Modo de sorteio</legend>
        {(Object.entries(modeLabels) as [Mode, string][]).map(([mode, label]) =>
          <label key={mode} className="mode-option">
            <input type="radio" name="mode" checked={state.group.mode === mode}
              onChange={() => void run('choose_mode', { p_mode: mode })} />
            <span><strong>{label}</strong><small>{mode === 'same' ? 'Repete a fila do primeiro giro.' : 'Faz um novo giro ao fim de cada rodada.'}</small></span>
          </label>)}
      </fieldset>
      <button className="primary wide" disabled={busy || lineup.length < 2 || !state.group.mode}
        onClick={() => void run('start_session', {})}>Fazer primeiro giro</button>
      {lineup.length < 2 && <p className="hint">Adicione pelo menos dois participantes para girar.</p>}
      {lineup.length >= 2 && !state.group.mode && <p className="hint">Escolha um modo de sorteio para girar.</p>}
    </section>
  </div>
}

function Turn({ session, playerName, busy, run }: {
  session: RoundSession; playerName: (id: string) => string; busy: boolean; run: Run
}) {
  const [ending, setEnding] = useState(false)
  const act = (action: QueueAction, kills?: number) => run('queue_action', {
    p_action: action, p_session: session.id, p_version: session.version,
    ...(kills === undefined ? {} : { p_kills: kills }),
  })
  return <div className="board">
    <section className="panel turn-panel">
      <p className="eyebrow">{session.phase === 'playing' ? 'Killer atual' : 'Próximo giro'}</p>
      <h2 className="killer" aria-live="polite">{session.queue[0] ? playerName(session.queue[0]) : 'Rodada encerrada'}</h2>
      {session.phase === 'playing' ? <>
        <p className="next">A seguir <strong>{session.queue[1] ? playerName(session.queue[1]) : 'Última vez da rodada'}</strong></p>
        <fieldset className="result-form" disabled={busy}>
          <legend>Registrar resultado</legend>
          <div className="kills-grid">{killsOptions.map(kills => <button key={kills} type="button"
            aria-label={`Registrar ${kills} ${kills === 1 ? 'eliminação' : 'eliminações'}`} onClick={() => void act('record', kills)}>
            <strong>{kills}</strong><small>{outcomeLabels[kills < 2 ? 'loss' : kills === 2 ? 'draw' : 'win']}</small>
          </button>)}</div>
        </fieldset>
        <div className="actions turn-actions">
          <button disabled={busy} onClick={() => void act('advance')}>Avançar sem registrar</button>
          <button disabled={busy} onClick={() => void act('skip')}>Pular a vez</button>
        </div>
      </> : <button className="primary" disabled={busy} onClick={() => void act('spin')}>Sortear próxima rodada</button>}
      {session.can_undo && <button className="quiet undo" disabled={busy}
        onClick={() => void act('undo')}>Desfazer último registro</button>}
    </section>
    <section className="panel">
      <div className="section-heading"><h2>Fila pendente</h2><span className="count">{session.queue.length}</span></div>
      {session.queue.length ? <ol className="queue" aria-label="Fila pendente">
        {session.queue.map((id, index) => <li key={id} className={index === 0 ? 'current' : ''}>
          <span className="queue-number">{index + 1}</span><strong>{playerName(id)}</strong>
          {index <= 1 && <small>{index === 0 ? 'Agora' : 'A seguir'}</small>}
        </li>)}
      </ol> : <p className="empty">Aguardando sorteio.</p>}
      {session.last_played && <p className="hint">Último a jogar <strong>{playerName(session.last_played)}</strong></p>}
      {ending ? <div className="end-box">
        <p>Encerrar a sessão atual?</p>
        <div className="actions">
          <button className="danger" disabled={busy} onClick={async () => { await act('end'); setEnding(false) }}>Confirmar encerramento</button>
          <button className="quiet" onClick={() => setEnding(false)}>Cancelar</button>
        </div>
      </div> : <button className="quiet end-button" disabled={busy} onClick={() => setEnding(true)}>Encerrar sessão</button>}
    </section>
  </div>
}

type ManualDraft = { player: string; kills: string; operation: string }
const blankDraft: ManualDraft = { player: '', kills: '', operation: '' }

function OldMatch({ players, busy, run, draftKey }: { players: Player[]; busy: boolean; run: Run; draftKey: string }) {
  const [draft, setDraft] = useState<ManualDraft>(() => {
    try { return JSON.parse(localStorage.getItem(draftKey) ?? 'null') ?? blankDraft } catch { return blankDraft }
  })
  const edit = (fields: Partial<ManualDraft>) => setDraft(previous => ({ ...previous, ...fields, operation: '' }))
  return <section className="tab-content"><h2>Adicionar partida antiga</h2>
    {players.length === 0 ? <p className="empty">Cadastre um participante para adicionar partidas.</p> :
      <form className="manual-form" onSubmit={async event => {
        event.preventDefault()
        const pending = { ...draft, operation: draft.operation || crypto.randomUUID() }
        setDraft(pending)
        localStorage.setItem(draftKey, JSON.stringify(pending))
        if (await run('add_old_match', { p_player: pending.player, p_kills: Number(pending.kills), p_operation: pending.operation },
          'Partida antiga adicionada.')) {
          localStorage.removeItem(draftKey)
          setDraft(blankDraft)
        }
      }}>
        <div className="manual-field"><label htmlFor="manual-player">Killer</label>
          <select id="manual-player" value={draft.player} required disabled={busy} onChange={event => edit({ player: event.target.value })}>
          <option value="">Selecione um jogador</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.name}{player.in_lineup ? '' : ' (fora da lista)'}</option>)}
        </select></div>
        <div className="manual-field"><label htmlFor="manual-kills">Eliminações</label>
          <select id="manual-kills" value={draft.kills} required disabled={busy} onChange={event => edit({ kills: event.target.value })}>
          <option value="">Selecione</option>
          {killsOptions.map(kills => <option key={kills}>{kills}</option>)}
        </select></div>
        <button className="primary" disabled={busy || !draft.player || draft.kills === ''}>Salvar partida antiga</button>
      </form>}
  </section>
}

function Invites({ invites, busy, run }: { invites: GroupState['invites']; busy: boolean; run: Run }) {
  const [email, setEmail] = useState('')
  return <section className="tab-content"><h2>Convites do grupo</h2>
    <p className="hint">Adicione o e-mail e compartilhe o endereço do app com a pessoa convidada.</p>
    <form className="row-form" onSubmit={async event => {
      event.preventDefault()
      if (await run('manage_invite', { p_email: email, p_cancel: false }, 'Convite cadastrado.')) setEmail('')
    }}>
      <label className="grow">E-mail do Discord<input type="email" maxLength={254} required value={email}
        onChange={event => setEmail(event.target.value)} /></label>
      <button disabled={busy}>Cadastrar convite</button>
    </form>
    <ul className="plain-list invites">{invites.map(invite => <li key={invite.email}>
      <span><strong>{invite.email}</strong><small>{invite.accepted ? 'Membro' : 'Convite pendente'}</small></span>
      {!invite.accepted && <button className="quiet" disabled={busy} onClick={() => void run('manage_invite',
        { p_email: invite.email, p_cancel: true }, 'Convite cancelado.')}>Cancelar convite</button>}
    </li>)}</ul>
  </section>
}

function Consultations({ state, playerName, busy, run, draftKey }: {
  state: GroupState; playerName: (id: string) => string; busy: boolean; run: Run; draftKey: string
}) {
  const [panel, setPanel] = useState('Histórico')
  return <section className="panel consultations" aria-label="Consultas e convites">
    <nav className="tabs" aria-label="Consultas">{['Histórico', 'Placar', 'Adicionar partida', 'Convites'].map(label =>
      <button key={label} aria-pressed={panel === label} onClick={() => setPanel(label)}>{label}</button>)}</nav>
    {panel === 'Histórico' && <section className="tab-content"><h2>Histórico de partidas</h2>
      {state.matches.length === 0 ? <p className="empty">Nenhuma partida registrada.</p> : <ul className="plain-list history">
        {state.matches.map(match => <li key={match.id}><span><strong>{playerName(match.player_id)}</strong>
          <small>{match.source === 'manual' ? 'Partida antiga' : `Rodada ${match.round}`} · {new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'short', timeStyle: 'short',
          }).format(new Date(match.created_at))}</small></span>
          <span className="match-result"><span>{match.kills} {match.kills === 1 ? 'eliminação' : 'eliminações'}</span>
            <strong className={`outcome ${match.result}`}>{outcomeLabels[match.result]}</strong></span>
        </li>)}
      </ul>}
    </section>}
    {panel === 'Placar' && <section className="tab-content"><h2>Placar por jogador</h2>
      {state.players.length === 0 ? <p className="empty">Nenhum jogador cadastrado.</p> : <table>
        <thead><tr><th scope="col">Killer</th><th scope="col">Vitórias</th><th scope="col">Empates</th><th scope="col">Derrotas</th></tr></thead>
        <tbody>{scoreboard(state).map(score => <tr key={score.id}><th scope="row">{score.name}</th>
          <td>{score.win}</td><td>{score.draw}</td><td>{score.loss}</td></tr>)}</tbody>
      </table>}
    </section>}
    {panel === 'Adicionar partida' && <OldMatch players={state.players} busy={busy} run={run} draftKey={draftKey} />}
    {panel === 'Convites' && <Invites invites={state.invites} busy={busy} run={run} />}
  </section>
}

export function GroupView({ client, groupId, userId }: { client: SupabaseClient; groupId: string; userId: string }) {
  const { state, busy, notice, readError, connection, refresh, run } = useGroup(client, groupId)
  if (!state) return <main className="page" role="status">{readError || 'Carregando o grupo…'}
    {readError && <button onClick={() => void refresh()}>Tentar novamente</button>}
  </main>
  const byId = new Map(state.players.map(player => [player.id, player.name]))
  const playerName = (id: string) => byId.get(id) ?? 'Jogador'
  return <main className="page">
    <div className="page-heading">
      <div><p className="eyebrow">{state.group.name}</p>
        <h1>{state.session ? `Rodada ${state.session.round}` : 'Preparar sessão'}</h1>
        {state.session && <p className="subtitle">{modeLabels[state.session.mode]}</p>}
      </div>
      <span className={`connection ${connection === 'Ao vivo' ? 'live' : ''}`} role="status">{connection}</span>
    </div>
    {readError && <p className="banner" role="status">{readError} <button className="quiet" onClick={() => void refresh()}>Tentar novamente</button></p>}
    <div className={notice ? 'banner' : 'sr-only'} role="status">{notice}</div>
    {state.session ? <Turn key={state.session.id} session={state.session} playerName={playerName} busy={busy} run={run} />
      : <Preparation state={state} busy={busy} run={run} />}
    <Consultations state={state} playerName={playerName} busy={busy} run={run} draftKey={`roleta:manual:${userId}:${groupId}`} />
  </main>
}
