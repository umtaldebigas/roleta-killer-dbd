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
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function requestCode() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client.auth.signInWithOtp({ email: email.trim().toLowerCase() })
      if (error) throw error
      setSent(true)
      setMessage('Código enviado. Confira seu e-mail.')
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email' })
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
      <h1>{sent ? 'Confirme o código' : 'Entre no seu grupo'}</h1>
      <p>{sent ? email : 'Use o e-mail que recebeu o convite do grupo.'}</p>
      <form className="stack" onSubmit={event => { event.preventDefault(); void (sent ? verify() : requestCode()) }}>
        {sent ? <label>Código de acesso<input autoComplete="one-time-code" inputMode="numeric"
          required pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value)} /></label>
          : <label>E-mail<input type="email" autoComplete="email" required maxLength={254}
            value={email} onChange={event => setEmail(event.target.value)} /></label>}
        <button className="primary" disabled={busy}>{sent ? 'Entrar' : 'Enviar código'}</button>
      </form>
      {sent && <div className="actions entry-actions">
        <button type="button" className="quiet" disabled={busy} onClick={() => { setSent(false); setCode(''); setMessage('') }}>Alterar e-mail</button>
        <button type="button" className="quiet" disabled={busy} onClick={() => void requestCode()}>Reenviar código</button>
      </div>}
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
        <p>{message || (!checking && `Peça um convite para ${auth.user.email} a um membro do grupo.`)}</p>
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
