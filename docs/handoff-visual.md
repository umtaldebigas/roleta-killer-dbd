# Handoff visual da Roleta de Killer

A Roleta de Killer ajuda um grupo de amigos a decidir quem joga de killer em Dead by Daylight. O grupo monta a lista, sorteia a ordem, acompanha a fila e registra as eliminações. A próxima etapa é dar identidade à Roleta e facilitar a leitura durante a partida, principalmente no celular.

## Ponto de partida antes do tema preto e vermelho

- A branch `codex/roleta-killer-mvp` no commit `c512621` é a referência anterior a este handoff.
- O MVP usa React, TypeScript e Vite. O Supabase autentica por Discord ou e-mail e senha, guarda o estado e atualiza os clientes conectados à mesma roleta. As regras estão no [DEFINE](define.md) e a arquitetura no [DESIGN](design.md).
- A interface usa fonte de sistema, fundo escuro, acento âmbar e painéis de tratamento semelhante. Em telas estreitas, preparação e sessão passam de duas colunas para uma. O nome do killer atual já tem destaque tipográfico na sessão.
- A [captura da sessão no celular](sessao-atual-celular.png) mostra a interface atual com dados do teste de navegador em viewport de 360 × 800. A fila aparece abaixo de todas as ações da vez e as três abas de consulta ocupam duas linhas.

## Direção visual proposta no handoff

A direção atual adota preto e vermelho com ícones de Dead by Daylight. Para os próximos ajustes, explorar contraste mais claro entre superfícies e uma tipografia de títulos mais expressiva. Usar neblina ou luz de fogueira como referência de atmosfera para uma composição original, concentrada no login e em áreas com pouco texto. Reservar o tratamento mais forte da sessão para o killer atual e manter rótulos legíveis nos controles.

| Prioridade | Tela ou estado | O que o design precisa resolver |
| --- | --- | --- |
| 1 | Sessão em andamento | Dar leitura imediata a **quem joga agora**, **quem vem a seguir** e **qual é a rodada**. Agrupar as cinco opções de eliminações e diferenciar pular, avançar e desfazer. |
| 1 | Rodada encerrada | Dar destaque a **Sortear próxima rodada** e manter o desfazer acessível quando estiver disponível. |
| 2 | Preparação | Organizar participantes, modo de sorteio e primeiro giro na ordem de uso. Deixar visível o que falta quando o giro estiver indisponível. |
| 3 | Login e recuperação | Apresentar a identidade visual e dar acesso claro a Discord, e-mail, cadastro e recuperação. |
| 3 | Histórico, placar e partida antiga | Facilitar a comparação de resultados e o lançamento manual. Revisar a leitura de nomes longos, a seleção das abas e os estados vazios. |

Começar com a sessão em **360 × 800** e **1440 × 900**, incluindo os estados em andamento e aguardando giro. Usar essas telas para definir tipografia, paleta, espaçamento, botões e feedback antes de aplicar o visual às demais áreas.

## Mapa do código

| Arquivo | Responsabilidade |
| --- | --- |
| [`src/styles.css`](../src/styles.css) | Estilos globais, variáveis de cor, componentes visuais e pontos de quebra. |
| [`src/App.tsx`](../src/App.tsx) | Marca, entrada, cadastro, recuperação de senha e cabeçalho autenticado. |
| [`src/GroupView.tsx`](../src/GroupView.tsx) | Preparação, sessão, fila, histórico, placar e lançamento manual. |
| [`src/useGroup.ts`](../src/useGroup.ts) e [`src/model.ts`](../src/model.ts) | Carregamento, sincronização, comandos compartilhados e dados da interface. |
| [`tests/roleta.spec.mjs`](../tests/roleta.spec.mjs) | Fluxo de navegador com dois clientes e captura da sessão em 360 × 800. |

## Escopo da próxima entrega

O trabalho visual pode reorganizar a marcação, a hierarquia e os estilos. Deve preservar os fluxos de autenticação, sorteio e registro e a sincronização da fila entre clientes. Resultados dos sobreviventes, rankings por função e escolha do personagem killer seguem no [backlog](brainstorm.md#melhorias-para-versões-futuras).

- Conferir no celular e no desktop a ordem de leitura e a ausência de rolagem horizontal, inclusive com nomes longos.
- Verificar contraste, foco de teclado e áreas de toque. Manter texto nos estados de vitória, empate, derrota e conexão.
- Conferir o visual de listas vazias, ações desabilitadas, carregamento, falha de conexão, confirmação de encerramento e desfazer.
- Executar `npm run build`, `npm run typecheck`, `npm test` e `npm run test:e2e`. O fluxo E2E padrão usa um backend de teste e grava `sessao-celular.png` em `test-results/`. O [README](../README.md#executar-localmente) descreve como abrir o app com Supabase local.
