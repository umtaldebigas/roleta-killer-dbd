# Roleta de Killer para Dead by Daylight

Aplicação web para sortear a ordem dos killers de um grupo, compartilhar a fila entre aparelhos e registrar resultados. A primeira versão inclui histórico e placar acumulado por jogador. O ranking da sessão fica para uma versão futura.

## Executar localmente

Pré-requisitos: Node.js 22.12 ou mais recente, npm e Docker em execução. Use o [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) via `npx`. Na primeira execução, o CLI baixa as imagens da infraestrutura e aplica as migrações.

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

Abra [o app local](http://127.0.0.1:5173). Solicite um código e consulte-o na caixa de e-mails local, normalmente [Mailpit](http://127.0.0.1:54324). Para um projeto Supabase já existente, aplique a migração e use o conteúdo de `supabase/templates/codigo.html` nos modelos **Confirm signup** e **Magic Link** do Auth. Use um serviço SMTP configurado para os destinatários reais e a URL HTTPS do app para acesso entre aparelhos. [Modelos de e-mail do Supabase](https://supabase.com/docs/guides/auth/auth-email-templates)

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

Entre com esse endereço e confirme o código. Na aba **Convites**, qualquer membro pode cadastrar e-mails e cancelar convites pendentes. Compartilhe o endereço do app com cada convidado. O Supabase entrega o código de acesso quando a pessoa o solicita. A confirmação vincula a conta ao convite, e a aplicação abre diretamente a preparação ou a sessão ativa.

## Build e testes

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

- `npm test` aplica a migração no PostgreSQL embarcado (PGlite) e executa os 18 cenários SQL. Para executar a mesma suíte com conexões PostgreSQL independentes, defina `ROULETTE_TEST_DATABASE_URL` com a URL administrativa de uma instância PostgreSQL vazia e descartável. A suíte cria as tabelas e os papéis de teste.
- `npm run test:e2e` usa viewport de 360 × 800, contextos separados de navegador e o banco de teste com as interfaces de Auth, REST e Realtime simuladas. Defina `E2E_BROWSER=msedge` para usar um Edge instalado.
- Para usar Auth, REST e Realtime reais no mesmo teste de navegador, inicie o Supabase local, preencha `.env.local`, libere a porta 5173 para o Playwright e defina `E2E_LIVE=1` e `E2E_DATABASE_URL` com a **Database URL local** impressa pelo CLI. A caixa Mailpit padrão é `http://127.0.0.1:54324`. Defina `E2E_MAIL_URL` se a porta for diferente. Use uma instância de teste, pois o fluxo cria um grupo e contas de teste.

As regras e a matriz dos 18 critérios estão no [DEFINE](docs/define.md). Os detalhes de arquitetura e os cenários estão no [DESIGN](docs/design.md).
