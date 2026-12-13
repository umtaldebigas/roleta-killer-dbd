import { createHash, randomUUID } from 'node:crypto'
import pg from 'pg'
import { asUser, createDatabase } from './postgres.mjs'

const commandArgs = {
  group_state: ['p_group'],
  edit_lineup: ['p_group', 'p_action', 'p_player', 'p_name'],
  choose_mode: ['p_group', 'p_mode'],
  start_session: ['p_group'],
  queue_action: ['p_group', 'p_session', 'p_version', 'p_action', 'p_kills', 'p_killer_id'],
  add_old_match: ['p_group', 'p_player', 'p_kills', 'p_operation', 'p_killer_id'],
  edit_match: ['p_group', 'p_match', 'p_kills', 'p_killer_id', 'p_previous_kills', 'p_previous_killer_id'],
}

export async function createBrowserBackend() {
  const live = process.env.E2E_LIVE === '1'
  const connectionString = process.env.E2E_DATABASE_URL
  if (live && !connectionString) throw new Error('Defina E2E_DATABASE_URL para a instância local do Supabase.')
  const accounts = live ? JSON.parse(process.env.E2E_DISCORD_ACCOUNTS ?? 'null') : null
  if (live && (!Array.isArray(accounts) || accounts.length !== 2
    || accounts.some(account => !account?.email || !account?.storageState)
    || new Set(accounts.map(account => account.email)).size !== 2)) {
    throw new Error('Defina E2E_DISCORD_ACCOUNTS com duas contas distintas e seus arquivos de sessão.')
  }
  const emails = live ? accounts.map(account => account.email)
    : ['discord@example.com', 'senha@example.com']
  const db = live ? new pg.Pool({ connectionString }) : await createDatabase()
  const { rows: [roulette] } = await db.query(`
    select id from public.groups g where shared and mode is null
      and not exists (select 1 from public.players p where p.group_id = g.id)
  `)
  if (!roulette) {
    await (live ? db.end() : db.close())
    throw new Error('Use uma instância de teste descartável com a roleta inicial vazia.')
  }
  const group = roulette.id

  const users = new Map(emails.map((email, index) => [email, {
    id: randomUUID(), aud: 'authenticated', email,
    app_metadata: { provider: index === 0 ? 'discord' : 'email' }, user_metadata: {},
  }]))
  const passwords = new Map()
  const codes = new Map()
  const tokens = new Map()
  const listeners = new Set()

  async function attach(context, email) {
    if (live) return
    await context.routeWebSocket('ws://127.0.0.1:54321/realtime/v1/websocket**', ws => {
      let listener
      ws.onMessage(raw => {
        const [joinRef, ref, topic, event, payload] = JSON.parse(raw.toString())
        const reply = response => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]))
        if (event === 'phx_join') {
          listeners.delete(listener)
          const filter = payload.config.postgres_changes[0]
          listener = changedGroup => {
            if (filter.filter !== `id=eq.${changedGroup}`) return
            const update = { ids: [1], data: { schema: 'public', table: 'groups', type: 'UPDATE', columns: [], record: {} } }
            ws.send(JSON.stringify([joinRef, null, topic, 'postgres_changes', update]))
          }
          listeners.add(listener)
          reply({ postgres_changes: [{ ...filter, id: 1 }] })
        } else if (event === 'phx_leave' || event === 'heartbeat') {
          if (event === 'phx_leave') listeners.delete(listener)
          reply({})
        }
      })
      ws.onClose(() => listeners.delete(listener))
    })

    await context.route('http://127.0.0.1:54321/**', async route => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': '*',
      }
      const send = (status, json) => route.fulfill(json === undefined ? { status, headers } : {
        status, headers, contentType: 'application/json', body: JSON.stringify(json),
      })
      if (request.method() === 'OPTIONS') return send(204)
      const body = request.postDataJSON() ?? {}
      async function issueSession(user) {
        await db.query('insert into auth.users values ($1, $2, now()) on conflict (id) do nothing', [user.id, user.email])
        const access_token = `e2e.${Buffer.from(JSON.stringify({ sub: user.id })).toString('base64url')}.test`
        tokens.set(access_token, user.id)
        return send(200, { access_token, refresh_token: randomUUID(), expires_in: 3600, token_type: 'bearer', user })
      }
      if (path === '/auth/v1/signup' && body.email === email && users.has(email) && body.password) {
        passwords.set(email, body.password)
        return send(200, users.get(email))
      }
      if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        if (body.email !== email || !passwords.has(email) || passwords.get(email) !== body.password) {
          return send(400, { code: 'invalid_credentials', message: 'Invalid login credentials' })
        }
        return issueSession(users.get(email))
      }
      if (path === '/auth/v1/authorize') {
        const redirect = url.searchParams.get('redirect_to')
        const challenge = url.searchParams.get('code_challenge')
        if (url.searchParams.get('provider') !== 'discord' || redirect !== 'http://127.0.0.1:5173/'
          || url.searchParams.get('code_challenge_method') !== 's256' || !challenge || !users.has(email)) {
          return send(400, { message: 'Solicitação Discord inválida' })
        }
        const code = randomUUID()
        codes.set(code, { email, challenge })
        return route.fulfill({ status: 302, headers: { ...headers, location: `${redirect}?code=${code}` } })
      }
      if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
        const authorization = codes.get(body.auth_code)
        const challenge = createHash('sha256').update(body.code_verifier ?? '').digest('base64url')
        if (!authorization || authorization.challenge !== challenge) return send(403, { message: 'Código OAuth incorreto' })
        codes.delete(body.auth_code)
        return issueSession(users.get(authorization.email))
      }
      const user = tokens.get(request.headers().authorization?.replace('Bearer ', ''))
      if (!user) return send(401, { message: 'Sessão necessária' })
      if (path === '/rest/v1/groups') return send(200, await asUser(db, user, 'select * from public.groups order by name'))
      const command = path.split('/').at(-1)
      const keys = Object.hasOwn(commandArgs, command) ? commandArgs[command] : null
      if (!keys) return send(404, { message: 'Operação desconhecida' })
      try {
        const placeholders = keys.map((_, index) => `$${index + 1}`).join(', ')
        const [{ value }] = await asUser(db, user, `select public.${command}(${placeholders}) as value`, keys.map(key => body[key] ?? null))
        if (command !== 'group_state') for (const notify of listeners) notify(body.p_group ?? group)
        return send(200, value ?? null)
      } catch (error) {
        return send(400, { code: error.code, message: error.message })
      }
    })
  }

  return { emails, accounts, attach, close: () => live ? db.end() : db.close() }
}
