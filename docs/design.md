# DESIGN — Roleta de Killer

O [DEFINE](define.md) é a fonte das regras funcionais. Este documento descreve como a aplicação web vai cumpri-las na etapa BUILD.

## Decisões e justificativas

| Decisão | Justificativa |
| --- | --- |
| React, TypeScript e Vite para a interface web responsiva | A interface renderiza a fila e o placar a partir do estado recebido, com os mesmos fluxos no celular e no computador. |
| Supabase Auth e PostgreSQL | O login usa Discord OAuth com PKCE ou e-mail e senha. O banco valida as regras e grava as alterações compartilhadas em transações. |
| Uma roleta compartilhada com permissões iguais | Qualquer conta autenticada com e-mail confirmado pode acessar a roleta e operar, preparar ou encerrar a sessão. |
| Uma sessão ativa por grupo | Os membros entram na mesma roleta e retomam a fila sem escolher entre sessões paralelas. |
| Preparação e sessão como telas do grupo | Durante a partida, a fila fica em destaque. Consultas e lançamentos antigos podem ser feitos na própria tela. |
| Estado atual da sessão e cópia anterior ao último registro pela fila | A retomada lê o estado salvo diretamente. O desfazer restaura a fila e remove uma partida identificada, sem reconstruir toda a sessão. |
| Cadastro de jogadores separado da lista atual e das contas | Uma conta define acesso ao grupo. Um jogador representa alguém que pode aparecer no histórico, inclusive depois de sair da lista atual. |

## Navegação

1. **Entrar.** Usar **Entrar com Discord** ou fornecer e-mail e senha. Novas contas por e-mail precisam confirmar o endereço. O banco valida a conta autenticada e abre a roleta compartilhada.
2. **Preparação.** Sem sessão ativa, editar a lista de participantes, escolher o modo e iniciar com o primeiro giro. O giro exige dois ou mais participantes e um modo selecionado. A tela também oferece acesso ao histórico e ao placar.
3. **Sessão.** Mostrar a rodada, quem joga agora, quem vem a seguir e a fila pendente. Disponibilizar **Registrar resultado**, **Avançar sem registrar** e **Pular a vez** durante a rodada. O formulário de resultado aceita de 0 a 4 eliminações inteiras. Mostrar **Desfazer último registro** quando disponível.
4. **Sessão aguardando giro.** Na mesma tela, mostrar que a rodada fechou e oferecer **Sortear próxima rodada**. Ações que exigem um killer atual ficam indisponíveis. O desfazer pode continuar disponível até o próximo giro.
5. **Consultas e lançamento antigo.** Abrir histórico, placar e formulário na própria tela da sessão. O formulário consulta todos os jogadores cadastrados do grupo e preserva o contexto da fila.
6. **Encerrar.** Qualquer membro pode encerrar a sessão. O grupo volta à preparação e mantém os nomes, as partidas e o placar. Ao reabrir o grupo, o estado salvo determina a tela inicial.

## Estados e transições

| Estado | Transições |
| --- | --- |
| Preparação | O primeiro giro cria a sessão em andamento na rodada 1, fixa os participantes e o modo, salva a ordem sorteada e inicia sem último jogador ou desfazer. |
| Rodada em andamento | Registro e avanço concluem a vez. Pulo move a vez para o fim. Ao fechar a rodada, o modo determina se a próxima abre automaticamente ou aguarda giro. |
| Aguardando novo giro | O giro abre a rodada seguinte. Se o registro que fechou a rodada ainda puder ser desfeito, o desfazer também retorna à rodada anterior. |
| Sessão encerrada | A sessão sai da posição de ativa e o grupo volta à preparação. Uma nova sessão começa com estado próprio. |

O killer atual e o próximo são os dois primeiros itens da fila pendente, quando existirem. Registrar ou avançar sem registrar retira o atual da fila, registra seu ID como o de quem jogou por último e zera os pulos consecutivos. Pular gira a primeira posição para o fim e incrementa o contador, preservando quem jogou por último. A rodada fecha quando a fila fica vazia ou quando o contador de pulos alcança o tamanho da fila pendente. A próxima rodada começa com o contador zerado.

No primeiro giro, todas as posições são sorteadas entre os participantes. Em **Mesma ordem**, o fechamento incrementa a rodada e copia a ordem original para a fila. Em **Sortear a cada rodada**, o fechamento mantém o número da rodada concluída e deixa a sessão aguardando giro, com a fila vazia. O próximo giro incrementa o número, sorteia a primeira posição entre os elegíveis e embaralha os demais. Se alguém já jogou, seu ID fica fora apenas do conjunto de candidatos à primeira posição. Se ninguém jogou, todos podem abrir a rodada. O sorteio ocorre no servidor.

Um registro pela fila salva a cópia do estado anterior antes de mover a fila ou fechar a rodada. Se houver desfazer, a operação remove exclusivamente a partida apontada, restaura a fase, o número da rodada, a fila, os pulos e quem jogou por último, e consome a opção. O próximo registro pela fila substitui a opção. Pular, avançar sem registrar, girar ou encerrar a sessão invalida a opção anterior. Um lançamento antigo modifica apenas o histórico e o placar, inclusive quando é feito entre o registro pela fila e o desfazer.

## Modelo de dados

| Entidade | Dados e relações |
| --- | --- |
| Grupo e acesso | Uma linha em `groups` pode ser marcada como compartilhada. RLS e RPCs consultam essa marcação e o status de verificação do e-mail na conta autenticada. E-mails de convites antigos ficam restritos ao banco administrativo. |
| Jogador | ID estável, grupo, nome e presença na lista atual de preparação. Retirar da lista preserva o cadastro para partidas antigas e referências históricas. |
| Sessão | ID, grupo, fase, modo, participantes fixados no primeiro giro, ordem original, número da rodada, fila pendente ordenada, pulos consecutivos, último jogador a jogar, killer escolhido para a vez atual e versão da fila. O banco garante no máximo uma sessão ativa por grupo, contando as fases em andamento e aguardando giro. |
| Partida | ID, grupo, jogador, killer escolhido, eliminações inteiras de 0 a 4, origem pela fila ou lançamento antigo e instante de lançamento. A origem pela fila identifica também a sessão e a rodada. |
| Desfazer | Até uma opção por sessão ativa, contendo o ID da partida e a cópia da fase, rodada, fila pendente, pulos, último jogador e killer escolhido anteriores ao registro. A versão da fila continua crescente ao desfazer. |

O resultado é derivado das eliminações. De 0 a 1 é derrota, 2 é empate e de 3 a 4 é vitória. O placar agrega as partidas persistidas por grupo, jogador e resultado.

## Assassino jogado

O cadastro de jogadores identifica quem joga. O catálogo em [`src/killers.ts`](../src/killers.ts) associa o identificador do personagem ao nome de exibição em português do Brasil e ao arquivo em [`public/dbd/killers`](../public/dbd/killers). Os retratos WebP vêm do [catálogo oficial](https://deadbydaylight.com/game/characters/). O Cenobita, o Cara Legal e o Vulto mantêm os arquivos PNG da coleção fornecida. Partidas salvas usam os mesmos identificadores e passam a exibir os retratos e nomes atualizados.

A alteração `queue_action('set_killer')` grava `sessions.killer_id` durante uma vez ativa. A operação verifica a versão da sessão, incrementa a revisão do grupo e os clientes recarregam o estado via Realtime. Escolher novamente o mesmo killer dispensa uma nova revisão. A escolha preserva a opção de desfazer o último resultado.

Ao registrar o resultado, o banco copia o identificador para `matches.killer_id` na mesma transação que avança a fila. A nova vez começa com a escolha vazia. O avanço ou o pulo também limpam a escolha. Desfazer restaura o killer da vez reaberta a partir da cópia do estado.

Ao adicionar uma partida antiga, `add_old_match` recebe o killer opcional e inclui esse valor na verificação de reenvio da operação. O banco valida os IDs pelo domínio `roleta_private.killer_id`. Registros anteriores à migração têm valor nulo e aparecem no histórico com os dados já cadastrados.

## Persistência e concorrência

O PostgreSQL guarda o estado compartilhado. A interface mantém uma cópia para exibição e carrega novamente os dados autorizados ao abrir o grupo ou reconectar. Notificações do Supabase Realtime sinalizam alterações confirmadas, inclusive lançamentos antigos, e os clientes atualizam sua leitura. A interface indica falhas de conexão e confirma ações após resposta do servidor.

As políticas de acesso por linha limitam a leitura ao grupo do membro autenticado. As alterações passam por operações no banco que verificam o vínculo do usuário e as regras do comando. O navegador usa a chave pública do Supabase. Nenhuma chave privilegiada fica no cliente.

Os comandos sobre a fila incluem o ID da sessão e a versão exibida. A operação bloqueia a linha da sessão, verifica a versão e grava as mudanças na mesma transação. O registro pela fila inclui a partida, a cópia para desfazer e o novo estado. O desfazer inclui a exclusão da partida e a restauração da sessão. Cada alteração aceita sobre a fila incrementa sua versão. Um comando atrasado recebe um conflito, e a interface atualiza a sessão e avisa o membro. O primeiro giro usa a restrição de sessão ativa do banco para proteger também a preparação contra inícios simultâneos.

O lançamento antigo valida o jogador do grupo e grava a partida sem alterar a versão da fila. O BUILD deve usar um identificador de operação para que o reenvio do mesmo lançamento após uma falha de rede não duplique a partida.

## Verificação no BUILD

Os cenários abaixo cobrem os critérios do DEFINE na ordem em que aparecem. Os testes de integração exercitam as operações reais do banco com autenticação. Os testes de navegador verificam o fluxo visível em viewport de celular, com dois contextos autenticados nos cenários compartilhados.

| Critério do DEFINE | Verificação planejada |
| --- | --- |
| 1. Mínimo de participantes | Verificar primeiro giro indisponível com zero ou um participante e rejeição da operação no banco. |
| 2. Primeiro giro | Iniciar com quatro jogadores. Conferir cada ID uma vez, atual e próximo na tela, e lista e modo fixados na sessão. |
| 3. Pulo | Pular Haru em Haru → Joy → Wector. Conferir Joy → Wector → Haru, contador incrementado e ausência de alterações no histórico, placar e último jogador. |
| 4. Registro de empate | Registrar 2 para Haru. Conferir partida, empate no placar, Haru como última a jogar e Joy como atual. |
| 5. Limites e classificação | Exercitar 0, 1, 3 e 4, além de valores fora do intervalo e valores fracionários. Conferir a classificação e a rejeição de valores inválidos sem gravar partida ou avançar a fila. |
| 6. Avanço sem registro | Avançar com Haru na vez. Conferir Joy como atual, Haru como última a jogar, contador zerado e histórico e placar intactos. |
| 7. Mesma ordem | Alterar a sequência com pulos e concluir a última vez. Conferir a reabertura imediata com a ordem original. |
| 8. Sorteio por rodada | Fechar a rodada após Haru jogar e Wector pular. Conferir a espera pelo novo giro e uma permutação completa com Haru fora da primeira posição. Com sorteio controlado, verificar que Haru continua elegível para as demais posições. |
| 9. Pulos consecutivos após partida | Fixar Joy como última a jogar e pular todos os pendentes. Conferir que a rodada só fecha no último pulo consecutivo, em ambos os modos, e preserva Joy. |
| 10. Pulos sem partida jogada | Pular todos na primeira rodada e girar novamente. Exercitar o sorteio com entradas controladas para verificar que cada participante pode abrir. |
| 11. Partida antiga durante a rodada | Registrar 2 para o jogador escolhido. Comparar antes e depois a fila, a rodada, os pulos, quem jogou por último e o desfazer. Conferir o empate no histórico e no placar. |
| 12. Desfazer fechamento | Em ambos os modos, registrar a última vez, adicionar uma partida antiga e desfazer. Conferir a restauração integral da rodada anterior e a remoção exclusiva da partida da fila. |
| 13. Invalidação do desfazer | Simular pulo, avanço sem registro e novo giro após um registro. Conferir a opção indisponível. Confirmar também que um novo registro substitui a opção disponível. |
| 14. Retomada | Reabrir a aplicação com rodada em andamento e aguardando giro. Conferir nomes, histórico, placar, modo, ordem original, fila, pulos, último jogador e disponibilidade de desfazer. |
| 15. Acesso compartilhado | Abrir a mesma roleta em dois aparelhos, um com Discord e outro com e-mail e senha. Verificar a mesma sessão e permissões de operação. Confirmar pelo banco o bloqueio de contas sem e-mail confirmado e de acessos sem login. |
| 16. Inícios simultâneos | Enviar dois primeiros giros para o mesmo grupo. Conferir no banco uma única sessão ativa e a mesma sessão nas duas telas atualizadas. |
| 17. Ações concorrentes na mesma vez | Enviar registro e pulo com a mesma versão. Conferir uma única alteração, conflito na segunda solicitação, aviso e atualização do outro cliente. |
| 18. Partida antiga de jogador fora da lista | Remover um jogador da lista de preparação e lançar uma partida para ele durante uma sessão. Conferir histórico e placar atualizados e lista e fila preservadas. |

Os testes do killer jogado verificam rejeição de ID inválido, sincronização entre contas, conflito por versão desatualizada, persistência no histórico, restauração ao desfazer e reenvio idempotente de partida antiga. No navegador, o teste de dois clientes também confere o carregamento do retrato, a retomada após recarregar e os dois tipos de registro.
