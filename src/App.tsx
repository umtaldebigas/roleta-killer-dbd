import { useCallback, useEffect, useState } from 'react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { GroupView } from './GroupView'
import type { Group } from './model'
import { describeError, supabase } from './supabase'

export function Wordmark() {
  return <div className="wordmark"><span className="brand-mark"><img src="/dbd/tally.png" alt="" /></span>
    <span>Roleta de Killer<small>Dead by Daylight</small></span></div>
}

function Gate({ client }: { client: SupabaseClient }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'recovery'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'email' | 'discord' | null>(null)
  const [message, setMessage] = useState(() => {
    const url = new URL(window.location.href)
    const error = url.searchParams.get('error') ?? new URLSearchParams(url.hash.slice(1)).get('error')
    if (error === 'access_denied') return 'O acesso foi cancelado ou o link expirou. Tente novamente.'
    return error || url.searchParams.has('code') ? 'Não foi possível concluir o acesso. Tente novamente no mesmo navegador.' : ''
  })

  async function signInWithDiscord() {
    setBusy('discord')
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
      setBusy(null)
    }
  }

  async function submitEmail() {
    setBusy('email')
    setMessage('')
    const redirectTo = `${window.location.origin}/`
    const address = email.trim()
    try {
      if (mode === 'recovery') {
        const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo })
        if (error) throw error
        setMessage('Se existir uma conta com esse e-mail, você receberá um link para redefinir a senha.')
      } else if (mode === 'signup') {
        const { data, error } = await client.auth.signUp({
          email: address, password, options: { emailRedirectTo: redirectTo },
        })
        if (error) throw error
        if (!data.session) setMessage('Abra o link de confirmação no e-mail neste mesmo navegador para concluir o cadastro.')
      } else {
        const { error } = await client.auth.signInWithPassword({ email: address, password })
        if (error) throw error
      }
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setBusy(null)
    }
  }

  function changeMode(next: typeof mode) {
    setMode(next)
    setPassword('')
    setMessage('')
  }

  return <div className="entry">
    <Wordmark />
    <main className="panel entry-panel">
      <h1>{mode === 'signup' ? 'Criar conta' : mode === 'recovery' ? 'Redefinir senha' : 'Entrar na Roleta'}</h1>
      <form className="auth-form" onSubmit={event => { event.preventDefault(); void submitEmail() }}>
        <label>E-mail<input type="email" autoComplete="email" required value={email}
          onChange={event => setEmail(event.target.value)} /></label>
        {mode !== 'recovery' && <label>Senha<input type="password" required value={password}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          onChange={event => setPassword(event.target.value)} /></label>}
        <button className="primary" disabled={busy !== null}>
          {busy === 'email' ? 'Aguarde…' : mode === 'signup' ? 'Criar conta' : mode === 'recovery' ? 'Enviar link' : 'Entrar com e-mail'}
        </button>
      </form>
      {mode === 'login' ? <>
        <button type="button" disabled={busy !== null} onClick={() => void signInWithDiscord()}>
          {busy === 'discord' ? 'Abrindo o Discord…' : 'Entrar com Discord'}
        </button>
        <div className="actions">
          <button className="quiet" type="button" disabled={busy !== null} onClick={() => changeMode('signup')}>Criar conta</button>
          <button className="quiet" type="button" disabled={busy !== null} onClick={() => changeMode('recovery')}>Esqueci a senha</button>
        </div>
      </> : <button className="quiet" type="button" disabled={busy !== null} onClick={() => changeMode('login')}>Voltar para entrar</button>}
      <div role="status">{message}</div>
    </main>
  </div>
}

function SharedRoulette({ client, auth }: { client: SupabaseClient; auth: Session }) {
  const [group, setGroup] = useState<Group | null>(null)
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(true)
  const load = useCallback(async () => {
    setChecking(true)
    setMessage('')
    try {
      const { data, error } = await client.from('groups').select('id,name,mode,revision').maybeSingle()
      if (error) throw error
      setGroup(data as Group | null)
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setChecking(false)
    }
  }, [client])

  useEffect(() => { void load() }, [load])
  const signOut = async () => {
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) setMessage(describeError(error))
  }

  return <>
    <header className="site-header"><div className="header-content">
      <Wordmark />
      <button className="quiet" type="button" onClick={() => void signOut()}>Sair</button>
    </div></header>
    {message && group && <p className="banner page" role="status">{message}</p>}
    {group ? <GroupView key={group.id} client={client} groupId={group.id} userId={auth.user.id} />
      : <main className="page"><section className="panel">
        <h1>{checking ? 'Carregando a Roleta…' : 'Roleta indisponível'}</h1>
        {!checking && <p role="status">{message || 'Confirme o e-mail da sua conta para acessar a Roleta.'}</p>}
        {!checking && <button onClick={() => void load()}>Tentar novamente</button>}
      </section></main>}
  </>
}

function ResetPassword({ client, finish }: { client: SupabaseClient; finish: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function savePassword() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await client.auth.updateUser({ password })
      if (error) throw error
      finish()
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setBusy(false)
    }
  }
  return <div className="entry">
    <Wordmark />
    <main className="panel entry-panel">
      <h1>Escolha uma nova senha</h1>
      <form className="auth-form" onSubmit={event => { event.preventDefault(); void savePassword() }}>
        <label>Nova senha<input type="password" autoComplete="new-password" required value={password}
          onChange={event => setPassword(event.target.value)} /></label>
        <button className="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar nova senha'}</button>
      </form>
      <div role="status">{message}</div>
    </main>
  </div>
}

function AuthenticatedApp({ client }: { client: SupabaseClient }) {
  const [auth, setAuth] = useState<Session | null | undefined>()
  const [recovering, setRecovering] = useState(false)
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (!session) setRecovering(false)
      setAuth(session)
    })
    return () => data.subscription.unsubscribe()
  }, [client])
  if (auth === undefined) return <main className="page" role="status">Verificando acesso…</main>
  if (!auth) return <Gate client={client} />
  if (recovering) return <ResetPassword client={client} finish={() => setRecovering(false)} />
  return <SharedRoulette key={auth.user.id} client={client} auth={auth} />
}

export function App() {
  if (!supabase) return <div className="entry"><Wordmark /><main className="panel entry-panel">
    <h1>Conecte o Supabase</h1>
    <p>Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no arquivo .env.local e reinicie o app.</p>
  </main></div>
  return <AuthenticatedApp client={supabase} />
}
