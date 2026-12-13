<h1 align="center">🎲 Roleta de Killer</h1>

<p align="center"><strong>Quem vai ser o próximo killer do grupo em Dead by Daylight?</strong></p>

<p align="center">
  <a href="https://giphy.com/gifs/deadbydaylight-ring-sadako-ringu-AQPoWecHvBGcGgm1KU">
    <img src="https://media2.giphy.com/media/AQPoWecHvBGcGgm1KU/giphy.gif" alt="Sadako saindo do poço em Dead by Daylight" width="560">
  </a>
  <br>
  <sub><a href="https://giphy.com/gifs/deadbydaylight-ring-sadako-ringu-AQPoWecHvBGcGgm1KU">Sadako Rising · GIF oficial de Dead by Daylight no GIPHY</a></sub>
</p>

<p align="center">
  <a href="#como-jogar">Como jogar</a> ·
  <a href="#executar-localmente">Executar localmente</a> ·
  <a href="#build-e-testes">Build e testes</a> ·
  <a href="#publicação">Publicação</a>
</p>

---

## Como jogar

1. **Monte a lista.** Entre com Discord ou e-mail e adicione pelo menos dois participantes.
2. **Gire a roleta.** Escolha entre **Mesma ordem** e **Sortear a cada rodada**. A fila compartilhada mostra quem joga agora e quem vem a seguir.
3. **Escolha o killer jogado.** Na vez atual, selecione o personagem usado pelo jogador. A escolha e o retrato aparecem para o grupo e continuam disponíveis após recarregar a página.
4. **Registre a partida.** Informe de 0 a 4 eliminações. O histórico mostra o jogador, o killer escolhido, o retrato e o resultado. O placar reúne vitórias, empates e derrotas por jogador.

O campo **Assassino jogado** é opcional e também aparece em **Adicionar partida**. Ao pular a vez ou avançar sem registrar, a escolha é limpa. Ao desfazer um resultado, a roleta volta à vez anterior e recupera a escolha daquele jogador.

**Tecnologias** · React, TypeScript, Vite e Supabase

O seletor exibe os 45 assassinos do patch 10.3.2 em português do Brasil. Os retratos vêm do [catálogo oficial de Dead by Daylight](https://deadbydaylight.com/game/characters/). Os ícones e os retratos do Cenobita, do Cara Legal e do Vulto vêm da coleção *Ultimate Dead by Daylight Assets Collection (v10.3.2)*. Os três assassinos não aparecem no catálogo oficial atual.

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

- `npm test` aplica as migrações no PostgreSQL embarcado (PGlite) e executa os 20 cenários SQL. Para executar a mesma suíte com conexões PostgreSQL independentes, defina `ROULETTE_TEST_DATABASE_URL` com a URL administrativa de uma instância PostgreSQL vazia e descartável. A suíte cria as tabelas e os papéis de teste.
- `npm run test:e2e` usa viewport de 360 × 800, dois perfis de navegador e um banco de teste. Cadastro e login com senha, Discord OAuth com PKCE, REST e Realtime usam serviços simulados. Defina `E2E_BROWSER=msedge` para usar um Edge instalado.
- Para testar as operações com Supabase real, use uma instância descartável migrada e com a roleta inicial vazia. Preencha `.env.local` e libere a porta 5173. Defina `E2E_LIVE=1`, `E2E_DATABASE_URL` com a URL do PostgreSQL dessa instância e `E2E_DISCORD_ACCOUNTS` com um array JSON de dois objetos `{ "email": "...", "storageState": "..." }`. Capture os arquivos de sessão pelo Playwright após o login de duas contas confirmadas no mesmo app local. Use arquivos ignorados pelo Git, como `.env.e2e-primeiro.json`, pois contêm sessões autenticadas.

## Publicação

1. Aplique a [migração de killers](supabase/migrations/20261213015500_match_killers.sql) no projeto Supabase usado pelo site. O histórico hospedado inclui versões geradas pelo Supabase para migrações aplicadas diretamente. Compare os nomes e as versões antes de usar `npx supabase db push` para evitar reaplicar uma migração. Em produção, confira que `sessions.killer_id` e `matches.killer_id` estão disponíveis antes de publicar o frontend.
2. Publique o build no Netlify com `npm run build` e diretório de publicação `dist`. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` no ambiente de build.
3. Confira a versão publicada em [Roleta de Killer](https://roleta-killer-dbd.netlify.app/). Em um ambiente de teste, valide a seleção, a sincronização entre dois clientes e o histórico após registrar o resultado.

## Documentação do projeto

- Próxima etapa de design em [Handoff visual](docs/handoff-visual.md).
- Regras da roleta e matriz dos 18 critérios em [DEFINE](docs/define.md).
- Arquitetura e cenários de teste em [DESIGN](docs/design.md).
- Ideias para a interface, o registro de partidas e os rankings em [Melhorias para versões futuras](docs/brainstorm.md#melhorias-para-versões-futuras).
