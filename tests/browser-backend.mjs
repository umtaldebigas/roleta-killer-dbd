import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { expect } from '@playwright/test'
import { asUser, createDatabase } from './postgres.mjs'

const commandArgs = {
  claim_invites: [],
  group_state: ['p_group'],
  manage_invite: ['p_group', 'p_email', 'p_cancel'],
  edit_lineup: ['p_group', 'p_action', 'p_player', 'p_name'],
  choose_mode: ['p_group', 'p_mode'],
  start_session: ['p_group'],
  queue_action: ['p_group', 'p_session', 'p_version', 'p_action', 'p_kills'],
  add_old_match: ['p_group', 'p_player', 'p_kills', 'p_operation'],
}

export async function createBrowserBackend() {
  const group = randomUUID()
  const emails = ['primeiro', 'segundo', 'sem-convite'].map(name => `${name}-${group.slice(0, 8)}@example.com`)
  const live = process.env.E2E_LIVE === '1'
  const connectionString = process.env.E2E_DATABASE_URL
  if (live && !connectionString) throw new Error('Defina E2E_DATABASE_URL para a instância local do Supabase.')
  const db = live ? new pg.Pool({ connectionString }) : await createDatabase()
  await db.query("insert into public.groups (id, name) values ($1, 'Grupo da Neblina')", [group])
  await db.query('insert into public.group_invites (group_id, email) values ($1, $2)', [group, emails[0]])

  const users = new Map(emails.map(email => [email, { id: randomUUID(), aud: 'authenticated', email, app_metadata: {}, user_metadata: {} }]))
  const codes = new Map()
  const tokens = new Map()
  const listeners = new Set()

  async function attach(context) {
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
      const path = new URL(request.url()).pathname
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
      if (path === '/auth/v1/otp') {
        codes.set(body.email, String(100000 + codes.size))
        return send(200, {})
      }
      if (path === '/auth/v1/verify') {
        const user = users.get(body.email)
        if (!user || codes.get(body.email) !== body.token) return send(403, { message: 'Código incorreto' })
        await db.query('insert into auth.users values ($1, $2, now()) on conflict (id) do nothing', [user.id, user.email])
        const access_token = `e2e.${Buffer.from(JSON.stringify({ sub: user.id })).toString('base64url')}.test`
        tokens.set(access_token, user.id)
        codes.delete(body.email)
        return send(200, { access_token, refresh_token: randomUUID(), expires_in: 3600, token_type: 'bearer', user })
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

  async function codeFor(email) {
    if (!live) return codes.get(email)
    const mailbox = process.env.E2E_MAIL_URL ?? 'http://127.0.0.1:54324'
    let code
    await expect.poll(async () => {
      const query = new URLSearchParams({ query: `to:${email}` })
      const search = await fetch(`${mailbox}/api/v1/search?${query}`)
      const [message] = (await search.json()).messages
      if (!message) return undefined
      const response = await fetch(`${mailbox}/api/v1/message/${message.ID}`)
      const { Text, HTML } = await response.json()
      code = `${Text ?? ''} ${HTML ?? ''}`.match(/\b\d{6}\b/)?.[0]
      return code
    }, { timeout: 15_000 }).toMatch(/^\d{6}$/)
    return code
  }

  return { emails, attach, codeFor, close: () => live ? db.end() : db.close() }
}
