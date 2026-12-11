import { useCallback, useEffect, useState } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { GroupView } from './GroupView'
import type { Group } from './model'
import { describeError, supabase } from './supabase'

export function Wordmark() {
  return <div className="wordmark"><span className="brand-mark" aria-hidden="true">✦</span>
    <span>Roleta de Killer<small>Dead by Daylight</small></span></div>
}

function Gate({ client }: { client: SupabaseClient }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(() => {
    const url = new URL(window.location.href)
    const error = url.searchParams.get('error') ?? new URLSearchParams(url.hash.slice(1)).get('error')
    if (error === 'access_denied') return 'O acesso pelo Discord foi cancelado. Você pode tentar novamente.'
    return error || url.searchParams.has('code') ? 'Não foi possível concluir o login com o Discord. Tente novamente.' : ''
  })

  async function signIn() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'discord',
        options: { redirectTo: `${window.location.origin}/` },
      })
      if (error) throw error
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setBusy(false)
    }
  }

  return <div className="entry">
    <Wordmark />
    <main className="panel entry-panel">
      <h1>Entre no seu grupo</h1>
      <p>Use a conta do Discord com o e-mail verificado que recebeu o convite do grupo.</p>
      <button className="primary" type="button" disabled={busy} onClick={() => void signIn()}>
        {busy ? 'Abrindo o Discord…' : 'Entrar com Discord'}
      </button>
      <div role="status">{message}</div>
    </main>
  </div>
}

function Membership({ client, auth }: { client: SupabaseClient; auth: Session }) {
  const [groups, setGroups] = useState<Group[] | null>(null)
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(true)
  const storageKey = `roleta:group:${auth.user.id}`
  const load = useCallback(async () => {
    setChecking(true)
    setMessage('')
    try {
      const claim = await client.rpc('claim_invites')
      if (claim.error) throw claim.error
      const { data, error } = await client.from('groups').select('id,name,mode,revision').order('name')
      if (error) throw error
      setGroups(data as Group[])
      setSelected(previous => {
        const preferred = previous || localStorage.getItem(storageKey)
        return data.some(group => group.id === preferred) ? preferred! : data[0]?.id ?? ''
      })
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setChecking(false)
    }
  }, [client, storageKey])

  useEffect(() => { void load() }, [load])
  const signOut = async () => {
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) setMessage(describeError(error))
  }

  return <>
    <header className="site-header"><div className="header-content">
      <Wordmark />
      <div className="actions">
        {groups && groups.length > 1 && <select aria-label="Grupo" value={selected} onChange={event => {
          setSelected(event.target.value)
          localStorage.setItem(storageKey, event.target.value)
        }}>{groups.map(group => <option value={group.id} key={group.id}>{group.name}</option>)}</select>}
        <button className="quiet" type="button" onClick={() => void signOut()}>Sair</button>
      </div>
    </div></header>
    {message && selected && <p className="banner page" role="status">{message}</p>}
    {selected ? <GroupView key={selected} client={client} groupId={selected} userId={auth.user.id} />
      : <main className="page"><section className="panel">
        <h1>{checking ? 'Carregando grupos…' : groups?.length === 0 ? 'Convite necessário' : 'Acesso ao grupo'}</h1>
        <p>{message || (!checking && (auth.user.email
          ? `Peça a um membro do grupo um convite para ${auth.user.email} e confirme esse endereço no Discord.`
          : 'Confirme o e-mail na sua conta do Discord e entre novamente.'))}</p>
        {!checking && <button onClick={() => void load()}>Verificar convites</button>}
      </section></main>}
  </>
}

function AuthenticatedApp({ client }: { client: SupabaseClient }) {
  const [auth, setAuth] = useState<Session | null | undefined>()
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, session) => setAuth(session))
    return () => data.subscription.unsubscribe()
  }, [client])
  if (auth === undefined) return <main className="page" role="status">Verificando acesso…</main>
  return auth ? <Membership key={auth.user.id} client={client} auth={auth} /> : <Gate client={client} />
}

export function App() {
  if (!supabase) return <div className="entry"><Wordmark /><main className="panel entry-panel">
    <h1>Conecte o Supabase</h1>
    <p>Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no arquivo .env.local e reinicie o app.</p>
  </main></div>
  return <AuthenticatedApp client={supabase} />
}
