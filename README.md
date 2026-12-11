# Roleta de Killer para Dead by Daylight

Aplicação web para sortear a ordem dos killers de um grupo, compartilhar a fila entre aparelhos e registrar resultados. A primeira versão inclui histórico e placar acumulado por jogador. O ranking da sessão fica para uma versão futura.

## Executar localmente

Pré-requisitos: Node.js 22.12 ou mais recente, npm e Docker em execução. Use o [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) via `npx`. Na primeira execução, o CLI baixa as imagens da infraestrutura e aplica as migrações.

Antes de iniciar o Supabase local, configure as variáveis de ambiente do terminal `SUPABASE_AUTH_EXTERNAL_DISCORD_CLIENT_ID` e `SUPABASE_AUTH_EXTERNAL_DISCORD_SECRET` com as credenciais OAuth2 de um aplicativo de desenvolvimento no Discord. No Discord Developer Portal, adicione `http://127.0.0.1:54321/auth/v1/callback` aos redirecionamentos desse aplicativo.

```sh
npm ci
npx supabase start
npx supabase status
```

Crie `.env.local` a partir de `.env.example`. Copie a URL da API e a chave **Publishable** (ou **anon** em versões anteriores do CLI) exibidas no status.

| Variável | Uso |
| --- | --- |
| `VITE_SUPABASE_URL` | URL da API, normalmente `http://127.0.0.1:54321`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública do projeto Supabase. |

As variáveis `VITE_*` fazem parte do código entregue ao navegador. Guarde as credenciais do PostgreSQL e as chaves Secret e Service Role no ambiente administrativo.

```sh
npm run dev
```

Abra [o app local](http://127.0.0.1:5173) e selecione **Entrar com Discord**.

## Configurar Discord no Supabase hospedado

1. No [Discord Developer Portal](https://discord.com/developers/applications), abra o aplicativo da Roleta. Em **OAuth2 → Redirects**, adicione `https://<project-ref>.supabase.co/auth/v1/callback`.
2. No Supabase, em **Authentication → Sign In / Providers → Discord**, ative o provedor e informe o **Client ID** e o **Client Secret**. Guarde o secret no Supabase.
3. Em **Authentication → URL Configuration**, adicione à lista de redirecionamentos a URL exata do app com a barra final, por exemplo `https://roleta-killer-dbd.netlify.app/`. Para usar o mesmo Supabase no desenvolvimento local, adicione também `http://127.0.0.1:5173/`.
4. Valide um login pelo Discord antes de desativar o provedor **Email**. Mantenha novos cadastros habilitados para que convidados possam entrar pela primeira vez.

[Configuração do Discord no Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord) · [URLs permitidas pelo Auth](https://supabase.com/docs/guides/auth/redirect-urls)

## Criar o primeiro grupo e convite

A criação inicial é administrativa, em uma única instrução SQL. Depois de entrar, o primeiro membro tem as mesmas permissões dos demais. Execute a instrução no SQL Editor do [Supabase Studio local](http://127.0.0.1:54323), trocando o nome do grupo e o e-mail pelo endereço da primeira pessoa convidada.

```sql
with novo_grupo as (
  insert into public.groups (name)
  values ('Grupo da Neblina')
  returning id
)
insert into public.group_invites (group_id, email)
select id, lower(btrim('primeira.pessoa@example.com')) from novo_grupo;
```

Em **Entrar com Discord**, use uma conta cujo e-mail verificado seja o do convite. Na aba **Convites**, qualquer membro pode cadastrar esses e-mails e cancelar convites pendentes. Compartilhe o endereço do app com cada convidado. Quando a conta corresponde ao convite, a aplicação abre a preparação ou a sessão ativa.

## Build e testes

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

- `npm test` aplica a migração no PostgreSQL embarcado (PGlite) e executa os 18 cenários SQL. Para executar a mesma suíte com conexões PostgreSQL independentes, defina `ROULETTE_TEST_DATABASE_URL` com a URL administrativa de uma instância PostgreSQL vazia e descartável. A suíte cria as tabelas e os papéis de teste.
- `npm run test:e2e` usa viewport de 360 × 800, três perfis de navegador e um banco de teste. O fluxo OAuth com PKCE, REST e Realtime usa serviços simulados no navegador. Defina `E2E_BROWSER=msedge` para usar um Edge instalado.
- Para testar as operações com Supabase real, use uma instância descartável, preencha `.env.local` e libere a porta 5173. Defina `E2E_LIVE=1`, `E2E_DATABASE_URL` com a URL do PostgreSQL dessa instância e `E2E_DISCORD_ACCOUNTS` com um array JSON de três objetos `{ "email": "...", "storageState": "..." }`. Os arquivos de sessão devem ser capturados pelo Playwright após o login de três contas de teste no mesmo app local. Use arquivos ignorados pelo Git, como `.env.e2e-primeiro.json`, pois contêm sessões autenticadas. Os dois primeiros perfis entram no grupo criado pelo teste. O terceiro verifica o bloqueio sem convite.

As regras e a matriz dos 18 critérios estão no [DEFINE](docs/define.md). Os detalhes de arquitetura e os cenários estão no [DESIGN](docs/design.md).
