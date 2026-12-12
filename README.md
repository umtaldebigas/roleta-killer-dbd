# Roleta de Killer para Dead by Daylight

Aplicação web para sortear a ordem dos killers de um grupo, compartilhar a fila entre aparelhos e registrar resultados. A primeira versão inclui histórico e placar acumulado por jogador. As propostas para a interface, o registro de partidas e os rankings estão nas [melhorias para versões futuras](docs/brainstorm.md#melhorias-para-versões-futuras).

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

Abra [o app local](http://127.0.0.1:5173). Entre com Discord ou crie uma conta com e-mail e senha. Na pilha local do Supabase, abra o [Mailpit](http://127.0.0.1:54324) para acessar os links de confirmação e redefinição. Abra o link no mesmo navegador em que o solicitou.

## Configurar o login no Supabase hospedado

1. No [Discord Developer Portal](https://discord.com/developers/applications), abra o aplicativo da Roleta. Em **OAuth2 → Redirects**, adicione `https://<project-ref>.supabase.co/auth/v1/callback`.
2. No Supabase, em **Authentication → Sign In / Providers → Discord**, ative o provedor e informe o **Client ID** e o **Client Secret**. Guarde o secret no Supabase.
3. Em **Authentication → URL Configuration**, adicione à lista de redirecionamentos a URL exata do app com a barra final, por exemplo `https://roleta-killer-dbd.netlify.app/`. Para usar o mesmo Supabase no desenvolvimento local, adicione também `http://127.0.0.1:5173/`.
4. Mantenha os novos cadastros e o provedor **Email** habilitados, com confirmação de endereço. Os modelos **Confirm signup** e **Reset password** precisam usar o link `{{ .ConfirmationURL }}`. Configure um SMTP capaz de entregar esses links a todos os usuários.

[Configuração do Discord no Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord) · [URLs permitidas pelo Auth](https://supabase.com/docs/guides/auth/redirect-urls)

## Roleta compartilhada

A migração cria uma roleta quando a instalação está vazia. Se já existe uma roleta, a migração libera o acesso a ela preservando a fila, as partidas e o placar. Se existirem vários grupos, a migração interrompe a execução para que a escolha seja feita explicitamente.

Compartilhe o endereço do app. Qualquer conta com e-mail confirmado acessa a mesma roleta e tem as mesmas permissões. Quem usava código por e-mail pode definir uma senha pela opção **Esqueci a senha**.

## Build e testes

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

- `npm test` aplica as migrações no PostgreSQL embarcado (PGlite) e executa os 18 cenários SQL. Para executar a mesma suíte com conexões PostgreSQL independentes, defina `ROULETTE_TEST_DATABASE_URL` com a URL administrativa de uma instância PostgreSQL vazia e descartável. A suíte cria as tabelas e os papéis de teste.
- `npm run test:e2e` usa viewport de 360 × 800, dois perfis de navegador e um banco de teste. Cadastro e login com senha, Discord OAuth com PKCE, REST e Realtime usam serviços simulados. Defina `E2E_BROWSER=msedge` para usar um Edge instalado.
- Para testar as operações com Supabase real, use uma instância descartável migrada e com a roleta inicial vazia. Preencha `.env.local` e libere a porta 5173. Defina `E2E_LIVE=1`, `E2E_DATABASE_URL` com a URL do PostgreSQL dessa instância e `E2E_DISCORD_ACCOUNTS` com um array JSON de dois objetos `{ "email": "...", "storageState": "..." }`. Capture os arquivos de sessão pelo Playwright após o login de duas contas confirmadas no mesmo app local. Use arquivos ignorados pelo Git, como `.env.e2e-primeiro.json`, pois contêm sessões autenticadas.

As regras e a matriz dos 18 critérios estão no [DEFINE](docs/define.md). Os detalhes de arquitetura e os cenários estão no [DESIGN](docs/design.md).
