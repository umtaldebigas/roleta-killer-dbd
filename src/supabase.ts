import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const supabase = url && publicKey ? createClient(url, publicKey, {
  auth: { flowType: 'pkce' },
}) : null

export function describeError(error: unknown): string {
  const details = error && typeof error === 'object' ? error as { message?: string; code?: string; status?: number } : {}
  const messages: Record<string, string> = {
    GROUP_ACCESS_DENIED: 'Esta conta não tem acesso ao grupo.',
    NEED_TWO_PLAYERS: 'Adicione pelo menos dois participantes.',
    CHOOSE_MODE: 'Escolha um modo de sorteio.',
    INVALID_KILLS: 'Escolha um número inteiro de 0 a 4 eliminações.',
    invalid_credentials: 'Confira o e-mail e a senha.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    weak_password: 'Escolha uma senha mais forte.',
    same_password: 'Escolha uma senha diferente da atual.',
    otp_expired: 'Este link expirou. Solicite um novo.',
    PLAYER_NOT_FOUND: 'O jogador não está disponível neste grupo.',
    MATCH_NOT_FOUND: 'A partida não está mais no histórico.',
    MATCH_CONFLICT: 'A partida foi alterada em outro aparelho. Abra a edição novamente para conferir os dados atualizados.',
    '23505': 'Já existe um cadastro com esse nome.',
    '23514': 'Confira o nome ou e-mail informado.',
  }
  if (details.message && messages[details.message]) return messages[details.message]
  if (details.code && messages[details.code]) return messages[details.code]
  if (details.status === 429) return 'Aguarde um pouco antes de tentar novamente.'
  return 'Não foi possível confirmar a operação. Confira a conexão e tente novamente.'
}
