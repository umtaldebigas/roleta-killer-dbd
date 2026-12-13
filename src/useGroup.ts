import { useCallback, useEffect, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { GroupState } from './model'
import { describeError } from './supabase'

export type Run = (
  command: string, args: Record<string, unknown>, success?: string, onSuccess?: (data: unknown) => void
) => Promise<boolean>

export function useGroup(client: SupabaseClient, groupId: string) {
  const [state, setState] = useState<GroupState | null>(null)
  const [notice, setNotice] = useState('')
  const [readError, setReadError] = useState('')
  const [connection, setConnection] = useState('Conectando')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const nextRead = useRef(0)
  const appliedRead = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++nextRead.current
    const { data, error } = await client.rpc('group_state', { p_group: groupId })
    if (request < appliedRead.current) return
    appliedRead.current = request
    if (error || !data) {
      setReadError(error ? 'Falha ao carregar os dados do grupo.' : 'O grupo está indisponível para esta conta.')
      return
    }
    setReadError('')
    setState(previous => previous && previous.group.revision > data.group.revision ? previous : data as GroupState)
  }, [client, groupId])

  useEffect(() => {
    let active = true
    void refresh()
    const channel = client.channel(`group:${groupId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'groups', filter: `id=eq.${groupId}` },
        () => { if (active) void refresh() })
      .subscribe(status => {
        if (!active) return
        setConnection(status === 'SUBSCRIBED' ? 'Ao vivo' : 'Reconectando')
        if (status === 'SUBSCRIBED') void refresh()
      })
    const reconnect = () => { void refresh() }
    const offline = () => setConnection('Sem conexão')
    window.addEventListener('online', reconnect)
    window.addEventListener('focus', reconnect)
    window.addEventListener('offline', offline)
    return () => {
      active = false
      window.removeEventListener('online', reconnect)
      window.removeEventListener('focus', reconnect)
      window.removeEventListener('offline', offline)
      void client.removeChannel(channel)
    }
  }, [client, groupId, refresh])

  const run: Run = async (command, args, success = '', onSuccess) => {
    if (inFlight.current) return false
    inFlight.current = true
    setBusy(true)
    setNotice('')
    try {
      const { data, error } = await client.rpc(command, { p_group: groupId, ...args })
      if (error) {
        if (error.message === 'QUEUE_CONFLICT') {
          setNotice('A vez ou o estado da sessão mudou em outro aparelho. Confira a fila atualizada.')
          await refresh()
        } else if (error.message === 'MATCH_CONFLICT' || error.message === 'MATCH_NOT_FOUND') {
          setNotice(describeError(error))
          await refresh()
        } else setNotice(describeError(error))
        return false
      }
      setNotice(success)
      await refresh()
      onSuccess?.(data)
      return true
    } catch (error) {
      setNotice(describeError(error))
      return false
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  return { state, busy, notice, readError, connection, refresh, run }
}
