import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { asUser, createDatabase } from './postgres.mjs'

let db
const owner = randomUUID()
const friend = randomUUID()
const unconfirmed = randomUUID()

const as = (user, query, params) => asUser(db, user, query, params)

async function scalar(user, query, params) {
  return (await as(user, query, params))[0].value
}

async function fixture(mode = 'same', names = ['Haru', 'Joy', 'Wector'], start = true) {
  const id = randomUUID()
  await db.exec('update public.groups set shared = false where shared')
  await db.query("insert into groups (id, name, shared) values ($1, 'Roleta de teste', true)", [id])
  for (const name of names) await as(owner, "select edit_lineup($1, 'add', p_name => $2)", [id, name])
  if (mode) await as(owner, 'select choose_mode($1, $2)', [id, mode])
  if (start) await spinFirst(id)
  return id
}

const state = (id, user = owner) => scalar(user, 'select group_state($1) as value', [id])
const spinFirst = (id, user = owner) => scalar(user, 'select start_session($1) as value', [id])
const oldMatch = (id, player, kills, operation = randomUUID()) =>
  scalar(owner, 'select add_old_match($1, $2, $3, $4) as value', [id, player, kills, operation])

async function act(group, action, kills = null, session, user = owner) {
  const current = session ?? (await state(group, user)).session
  return as(user, 'select queue_action($1, $2, $3, $4, $5)', [group, current.id, current.version, action, kills])
}

async function chooseKiller(group, killer, session, user = owner) {
  const current = session ?? (await state(group, user)).session
  return as(user, "select queue_action($1, $2, $3, 'set_killer', p_killer_id => $4)", [
    group, current.id, current.version, killer,
  ])
}

function restored(session) {
  const { version, can_undo, ...fields } = session
  return fields
}

function samePlayers(queue, players) {
  assert.deepEqual([...queue].sort(), [...players].sort())
}

before(async () => {
  db = await createDatabase(process.env.ROULETTE_TEST_DATABASE_URL)
  for (const [user, email] of [[owner, 'owner'], [friend, 'friend']]) {
    await db.query("insert into auth.users values ($1, $2 || '@example.com', now())", [user, email])
  }
  await db.query("insert into auth.users values ($1, 'pending@example.com', null)", [unconfirmed])
})

after(() => db?.close())

test('killer da vez é compartilhado, registrado no histórico e restaurado ao desfazer', async () => {
  const id = await fixture()
  const { session: initial } = await state(id)
  await assert.rejects(chooseKiller(id, 'desconhecido'), /valid_killer_id/)
  await chooseKiller(id, 'huntress')
  const { session: selected } = await state(id, friend)
  assert.equal(selected.killer_id, 'huntress')
  await assert.rejects(act(id, 'record', 4, initial, friend), /QUEUE_CONFLICT/)

  await act(id, 'record', 2)
  const recorded = await state(id, friend)
  assert.equal(recorded.matches[0].player_id, initial.queue[0])
  assert.equal(recorded.matches[0].killer_id, 'huntress')
  assert.equal(recorded.session.killer_id, null)

  await chooseKiller(id, 'dredge', recorded.session, friend)
  await act(id, 'undo')
  const undone = await state(id, friend)
  assert.deepEqual(restored(undone.session), restored(selected))
  assert.deepEqual(undone.matches, [])
  await act(id, 'skip')
  assert.equal((await state(id)).session.killer_id, null)
})

test('nova tentativa de registrar partida antiga preserva o mesmo killer', async () => {
  const id = await fixture()
  const { players: [player] } = await state(id)
  const operation = randomUUID()
  const save = killer => scalar(owner, 'select add_old_match($1, $2, $3, $4, $5) as value', [
    id, player.id, 4, operation, killer,
  ])
  const match = await save('dredge')
  assert.equal(await save('dredge'), match)
  await assert.rejects(save('huntress'), /OPERATION_ALREADY_USED/)
  assert.deepEqual((await state(id, friend)).matches.map(({ id, killer_id }) => [id, killer_id]), [[match, 'dredge']])
})

test('edição do histórico valida dados, preserva a fila e evita sobrescrever outra edição', async () => {
  const id = await fixture()
  await act(id, 'record', 2)
  const before = await state(id)
  const [match] = before.matches
  const edit = (kills, killer, user = friend) =>
    as(user, 'select edit_match($1, $2, $3, $4, $5, $6)', [id, match.id, kills, killer, 2, null])
  await assert.rejects(edit(1, 'huntress', unconfirmed), /GROUP_ACCESS_DENIED/)
  await assert.rejects(edit(4.5, 'huntress'), /INVALID_KILLS/)
  await assert.rejects(edit(1, 'desconhecido'), /valid_killer_id/)
  assert.deepEqual(await state(id), before)
  await edit(3, 'huntress')
  await edit(3, 'huntress')
  await assert.rejects(edit(1, null), /MATCH_CONFLICT/)
  const updated = await state(id)
  assert.deepEqual(updated.matches, [{ ...match, kills: 3, killer_id: 'huntress', result: 'win' }])
  assert.deepEqual(updated.session, before.session)
  assert.equal(updated.group.revision, before.group.revision + 1)
  await act(id, 'undo')
  await assert.rejects(edit(1, null), /MATCH_NOT_FOUND/)
})

test('editar partida antiga preserva a deduplicação do registro original', async () => {
  const id = await fixture()
  const { players: [player] } = await state(id)
  const operation = randomUUID()
  const match = await oldMatch(id, player.id, 0, operation)
  await as(friend, 'select edit_match($1, $2, 2, $3, 0, null)', [id, match, 'dredge'])
  assert.equal(await oldMatch(id, player.id, 0, operation), match)
  await assert.rejects(oldMatch(id, player.id, 2, operation), /OPERATION_ALREADY_USED/)
  await as(friend, 'select edit_match($1, $2, 4, null, 2, $3)', [id, match, 'dredge'])
  assert.equal(await oldMatch(id, player.id, 0, operation), match)
  assert.deepEqual((await state(id)).matches.map(({ id, kills, killer_id, result }) => [id, kills, killer_id, result]), [
    [match, 4, null, 'win'],
  ])
})

test('01 · zero ou um participante impede o primeiro giro no banco', async () => {
  const id = await fixture('same', [], false)
  await assert.rejects(spinFirst(id), /NEED_TWO_PLAYERS/)
  await as(owner, "select edit_lineup($1, 'add', p_name => 'Haru')", [id])
  await assert.rejects(spinFirst(id), /NEED_TWO_PLAYERS/)
})

test('02 · primeiro giro fixa os quatro participantes e o modo', async () => {
  const id = await fixture(null, ['Haru', 'Joy', 'Wector', 'Lia'], false)
  await assert.rejects(spinFirst(id), /CHOOSE_MODE/)
  await as(owner, "select choose_mode($1, 'same')", [id])
  const sessionId = await spinFirst(id)
  const { session, players } = await state(id)
  assert.equal(session.id, sessionId)
  assert.equal(session.mode, 'same')
  assert.equal(session.round, 1)
  assert.equal(session.last_played, null)
  samePlayers(session.queue, players.map(player => player.id))
  assert.deepEqual(session.queue, session.original_order)
  await assert.rejects(as(friend, "select choose_mode($1, 'reshuffle')", [id]), /QUEUE_CONFLICT/)
  await assert.rejects(as(friend, "select edit_lineup($1, 'add', p_name => 'Outro')", [id]), /QUEUE_CONFLICT/)
})

test('03 · pular gira a fila e preserva histórico e último killer', async () => {
  const id = await fixture()
  const before = await state(id)
  await act(id, 'skip')
  const next = await state(id)
  const [first, ...rest] = before.session.queue
  assert.deepEqual(next.session.queue, [...rest, first])
  assert.equal(next.session.consecutive_skips, 1)
  assert.equal(next.session.last_played, before.session.last_played)
  assert.deepEqual(next.matches, before.matches)
})

test('04 · empate registra e conclui a vez do killer atual', async () => {
  const id = await fixture()
  const { session: { queue: [killer, next] } } = await state(id)
  await act(id, 'record', 2)
  const { matches, session } = await state(id)
  assert.deepEqual(matches.map(({ player_id, kills, result }) => [player_id, kills, result]), [[killer, 2, 'draw']])
  assert.equal(session.last_played, killer)
  assert.equal(session.queue[0], next)
})

test('05 · classifica todos os limites e rejeita valores inválidos sem alterar estado', async () => {
  const id = await fixture()
  const before = await state(id)
  for (const value of [-1, 5, 1.5, null]) await assert.rejects(act(id, 'record', value), /INVALID_KILLS/)
  assert.deepEqual(await state(id), before)
  for (const value of [0, 1, 3, 4]) await act(id, 'record', value)
  const { matches } = await state(id)
  assert.deepEqual(matches.map(match => [match.kills, match.result]), [[4, 'win'], [3, 'win'], [1, 'loss'], [0, 'loss']])
})

test('06 · avanço sem lançamento zera pulos e atualiza quem jogou', async () => {
  const id = await fixture()
  await act(id, 'skip')
  const before = await state(id)
  await act(id, 'advance')
  const { session, matches } = await state(id)
  assert.deepEqual(session.queue, before.session.queue.slice(1))
  assert.equal(session.last_played, before.session.queue[0])
  assert.equal(session.consecutive_skips, 0)
  assert.deepEqual(matches, before.matches)
})

test('07 · Mesma ordem repete a ordem original após pulos', async () => {
  const id = await fixture()
  const { session: initial } = await state(id)
  await act(id, 'skip')
  for (const _player of initial.queue) await act(id, 'advance')
  const { session } = await state(id)
  assert.equal(session.round, 2)
  assert.deepEqual(session.queue, initial.original_order)
})

test('08 · novo giro exclui quem jogou por último apenas da primeira posição', async () => {
  const id = await fixture('reshuffle')
  const { session: initial } = await state(id)
  await act(id, 'advance')
  await act(id, 'skip')
  await act(id, 'skip')
  const { session: waiting } = await state(id)
  assert.equal(waiting.phase, 'waiting')
  assert.equal(waiting.round, 1)
  assert.equal(waiting.last_played, initial.queue[0])
  await act(id, 'spin')
  const { session } = await state(id)
  samePlayers(session.queue, initial.queue)
  assert.notEqual(session.queue[0], waiting.last_played)
  assert.equal(session.round, 2)
  await db.query('select setseed(0.25)')
  const { rows } = await db.query(`
    select distinct permutation from (
      select roleta_private.shuffle($1::uuid[], $2) permutation from generate_series(1, 200)
    ) draws`, [initial.queue, waiting.last_played])
  assert.deepEqual([...new Set(rows.map(row => row.permutation.indexOf(waiting.last_played)))].sort(), [1, 2])
  assert.equal(rows.length, 4)
})

test('09 · sequência fecha a rodada só no último pulo, nos dois modos', async () => {
  for (const mode of ['same', 'reshuffle']) {
    const id = await fixture(mode)
    await act(id, 'advance')
    const { session: played } = await state(id)
    await act(id, 'skip')
    assert.equal((await state(id)).session.phase, 'playing')
    await act(id, 'skip')
    const { session } = await state(id)
    assert.equal(session.consecutive_skips, 0)
    assert.equal(session.last_played, played.last_played)
    assert.equal(session.phase, mode === 'same' ? 'playing' : 'waiting')
    assert.equal(session.round, mode === 'same' ? 2 : 1)
  }
})

test('10 · todos permanecem elegíveis para abrir quando ninguém jogou', async () => {
  const id = await fixture('reshuffle')
  const { session: initial } = await state(id)
  for (const _player of initial.queue) await act(id, 'skip')
  const { session: waiting } = await state(id)
  assert.equal(waiting.phase, 'waiting')
  assert.equal(waiting.last_played, null)
  await act(id, 'spin')
  samePlayers((await state(id)).session.queue, initial.queue)
  await db.query('select setseed(0.25)')
  const { rows } = await db.query(`
    select distinct (roleta_private.shuffle($1::uuid[]))[1] as first from generate_series(1, 100)
  `, [initial.queue])
  samePlayers(rows.map(row => row.first), initial.queue)
})

test('11 · lançamento antigo idempotente preserva a sessão integralmente', async () => {
  const id = await fixture()
  await act(id, 'skip')
  const { session: before } = await state(id)
  const operation = randomUUID()
  const player = before.queue[1]
  const matchId = await oldMatch(id, player, 2, operation)
  assert.equal(await oldMatch(id, player, 2, operation), matchId)
  await assert.rejects(oldMatch(id, player, 3, operation), /OPERATION_ALREADY_USED/)
  const { session, matches } = await state(id)
  assert.deepEqual(session, before)
  assert.deepEqual(matches.map(match => [match.id, match.player_id, match.result]), [[matchId, player, 'draw']])
})

test('12 · desfazer recupera os dois tipos de fechamento e preserva o manual', async () => {
  for (const mode of ['same', 'reshuffle']) {
    const id = await fixture(mode, ['Haru', 'Joy'])
    await act(id, 'advance')
    const { session: before } = await state(id)
    await act(id, 'record', 4)
    const { session: closed } = await state(id)
    assert.equal(closed.can_undo, true)
    const manual = await oldMatch(id, before.queue[0], 2)
    assert.deepEqual((await state(id)).session, closed)
    await act(id, 'undo')
    const { session, matches } = await state(id)
    assert.deepEqual(restored(session), restored(before))
    assert.equal(session.version, before.version + 2)
    assert.equal(session.can_undo, false)
    assert.deepEqual(matches.map(match => match.id), [manual])
  }
})

test('13 · pulo, avanço e giro invalidam o desfazer; registro substitui a opção', async () => {
  for (const action of ['skip', 'advance', 'spin']) {
    const id = await fixture('reshuffle', ['Haru', 'Joy'])
    if (action === 'spin') await act(id, 'advance')
    await act(id, 'record', 1)
    await act(id, action)
    assert.equal((await state(id)).session.can_undo, false)
    await assert.rejects(act(id, 'undo'), /UNDO_UNAVAILABLE/)
  }
  const id = await fixture()
  await act(id, 'record', 3)
  const { session: first, matches: [original] } = await state(id)
  await act(id, 'record', 4)
  await act(id, 'undo')
  const { session, matches } = await state(id)
  assert.deepEqual(restored(session), restored(first))
  assert.deepEqual(matches.map(match => match.id), [original.id])
})

test('14 · outro cliente recupera a sessão salva durante a rodada e aguardando giro', async () => {
  const id = await fixture('reshuffle', ['Haru', 'Joy'])
  await act(id, 'skip')
  const inProgress = await state(id)
  assert.deepEqual(await state(id, friend), inProgress)
  await act(id, 'record', 2)
  await act(id, 'record', 4)
  const waiting = await state(id)
  assert.equal(waiting.session.phase, 'waiting')
  assert.equal(waiting.session.can_undo, true)
  assert.deepEqual(await state(id, friend), waiting)
  await act(id, 'end', null, waiting.session, friend)
  assert.equal((await state(id)).session, null)
  await spinFirst(id, friend)
  const next = await state(id)
  assert.equal(next.session.last_played, null)
  assert.equal(next.matches.length, 2)
  assert.deepEqual(next.players, waiting.players)
})

test('15 · a mesma roleta para contas verificadas, sem acesso anônimo nem exposição de convites antigos', async () => {
  const id = await fixture()
  await db.query("insert into group_invites (group_id, email) values ($1, 'legacy@example.com')", [id])
  const { rows: [privateGroup] } = await db.query("insert into groups (name) values ('Grupo antigo') returning id")
  assert.deepEqual(await state(id, friend), await state(id))
  await act(id, 'record', 2, undefined, friend)
  assert.equal((await state(id)).matches.length, 1)
  assert.deepEqual((await state(id, friend)).invites, [])
  await assert.rejects(as(friend, 'select * from group_invites'), /permission denied/)
  await assert.rejects(as(friend, "select manage_invite($1, 'other@example.com', false)", [id]), /permission denied/)
  assert.equal(await state(privateGroup.id, friend), null)
  assert.equal(await state(id, unconfirmed), null)
  assert.deepEqual(await as(unconfirmed, 'select * from sessions where group_id = $1', [id]), [])
  await assert.rejects(spinFirst(id, unconfirmed), /GROUP_ACCESS_DENIED/)
  await assert.rejects(db.transaction(async tx => {
    await tx.exec('set local role anon')
    await tx.query('select * from public.groups')
  }), /permission denied/)
  await assert.rejects(as(friend, 'update groups set name = $2 where id = $1', [id, 'Escrita direta']), /permission denied/)
  await assert.rejects(db.query("insert into groups (name, shared) values ('Outra roleta', true)"), {
    code: '23505', constraint: 'one_shared_roulette',
  })
})

test('16 · duas solicitações de início resultam em uma sessão ativa', async () => {
  const id = await fixture('same', ['Haru', 'Joy'], false)
  const results = await Promise.allSettled([spinFirst(id), spinFirst(id, friend)])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.match(results.find(result => result.status === 'rejected').reason.message, /QUEUE_CONFLICT/)
  assert.equal((await as(friend, "select id from sessions where group_id = $1 and phase <> 'ended'", [id])).length, 1)
  assert.equal((await state(id)).session.id, (await state(id, friend)).session.id)
  await assert.rejects(db.query(`
    insert into public.sessions (group_id, mode, phase, participants, original_order, queue)
    select group_id, mode, phase, participants, original_order, queue from public.sessions where group_id = $1
  `, [id]), { code: '23505', constraint: 'one_active_session' })
})

test('17 · registro e pulo com a mesma versão aplicam uma única alteração', async () => {
  const id = await fixture()
  const { session: before } = await state(id)
  const results = await Promise.allSettled([
    act(id, 'record', 2, before), act(id, 'skip', null, before, friend),
  ])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
  assert.match(results.find(result => result.status === 'rejected').reason.message, /QUEUE_CONFLICT/)
  const { session, matches } = await state(id, friend)
  assert.equal(session.version, before.version + 1)
  if (results[0].status === 'fulfilled') {
    assert.equal(matches.length, 1)
    assert.deepEqual(session.queue, before.queue.slice(1))
  } else {
    assert.equal(matches.length, 0)
    assert.deepEqual(session.queue, [...before.queue.slice(1), before.queue[0]])
  }
})

test('18 · jogador fora da lista continua disponível no histórico', async () => {
  const id = await fixture('same', ['Haru', 'Joy', 'Wector'], false)
  const player = (await state(id)).players.find(player => player.name === 'Haru')
  await as(owner, "select edit_lineup($1, 'remove', $2)", [id, player.id])
  await spinFirst(id)
  const { session: before } = await state(id)
  const matchId = await oldMatch(id, player.id, 2)
  const { session, matches, players } = await state(id)
  assert.ok(!session.queue.includes(player.id))
  assert.deepEqual(session, before)
  assert.equal(players.find(candidate => candidate.id === player.id).in_lineup, false)
  assert.deepEqual(matches.map(match => [match.id, match.player_id, match.result]), [[matchId, player.id, 'draw']])
})
