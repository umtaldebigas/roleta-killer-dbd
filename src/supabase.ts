import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && publicKey ? createClient(url, publicKey) : null

export function describeError(error: unknown): string {
  const details = error && typeof error === 'object' ? error as { message?: string; code?: string; status?: number } : {}
  const messages: Record<string, string> = {
    GROUP_ACCESS_DENIED: 'Esta conta não tem acesso ao grupo.',
    NEED_TWO_PLAYERS: 'Adicione pelo menos dois participantes.',
    CHOOSE_MODE: 'Escolha um modo de sorteio.',
    INVALID_KILLS: 'Escolha um número inteiro de 0 a 4 eliminações.',
    INVITE_NOT_PENDING: 'O convite já foi aceito ou removido.',
    PLAYER_NOT_FOUND: 'O jogador não está disponível neste grupo.',
    otp_expired: 'O código expirou ou está incorreto. Confira o e-mail ou peça outro código.',
    over_email_send_rate_limit: 'Aguarde um pouco antes de pedir outro código.',
    '23505': 'Já existe um cadastro com esse nome.',
    '23514': 'Confira o nome ou e-mail informado.',
  }
  if (details.message && messages[details.message]) return messages[details.message]
  if (details.code && messages[details.code]) return messages[details.code]
  if (details.status === 429) return 'Aguarde um pouco antes de tentar novamente.'
  return 'Não foi possível confirmar a operação. Confira a conexão e tente novamente.'
}
