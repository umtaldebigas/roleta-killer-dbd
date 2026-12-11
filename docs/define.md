# DEFINE — Roleta de Killer

## Objetivo

Ajudar um grupo de amigos a decidir quem joga de killer e em que ordem nas sessões de Dead by Daylight. A roleta organiza as rodadas, e o grupo registra os resultados manualmente para consultar o histórico e o placar.

## Escopo da primeira versão

- Acessar a aplicação web pelo celular ou computador com login pelo Discord e convite para o grupo.
- Compartilhar uma única sessão ativa por grupo, com as mesmas permissões para todos os membros.
- Preparar a lista de participantes, escolher um modo de sorteio e iniciar uma sessão.
- Mostrar a fila da rodada, quem joga agora e quem vem a seguir.
- Registrar o resultado da partida atual, avançar sem registrar ou pular a vez.
- Adicionar partidas antigas manualmente e consultar o histórico e o placar por jogador.
- Desfazer o último registro feito pela fila, enquanto nenhuma ação posterior tiver alterado a fila ou iniciado outra sessão.
- Recuperar os nomes, o histórico, o placar e a sessão em andamento ao reabrir o app ou acessar o grupo em outro aparelho.

A integração com o jogo, a importação automática de partidas, a escolha de tecnologias, a arquitetura e a implementação ficam para etapas posteriores.

## Fluxo de uso

1. O grupo adiciona ou remove nomes, reúne pelo menos dois participantes e escolhe **Mesma ordem** ou **Sortear a cada rodada**.
2. O primeiro giro sorteia a fila completa e identifica o killer atual. A lista e o modo ficam fixos até o fim da sessão.
3. A cada vez, o grupo registra de 0 a 4 eliminações depois da partida, usa **Avançar sem registrar** se a partida aconteceu sem lançamento ou usa **Pular a vez** antes de jogar.
4. Ao fechar a rodada, o app abre outra com a ordem original ou oferece um novo giro, conforme o modo.
5. Durante a sessão, o grupo pode consultar o placar, adicionar uma partida antiga ou corrigir o último registro da fila com **Desfazer último registro**, quando disponível.
6. Ao reabrir o app, o grupo pode retomar a sessão do ponto salvo. Também pode encerrar a sessão e preparar outra, mantendo os nomes e o histórico.

## Regras de negócio

### Acesso e sessão compartilhada

- O acesso aos dados do grupo exige login com o Discord e um e-mail verificado que corresponda ao convite. Todos os membros têm as mesmas permissões para gerenciar convites, preparar e encerrar sessões, operar a fila e lançar ou desfazer partidas conforme as regras da sessão.
- Cada grupo tem no máximo uma sessão ativa. Ao acessar o grupo, os membros veem a sessão compartilhada ou a preparação, quando não há sessão ativa.
- Se duas ações tentarem alterar a mesma versão da fila, só a primeira aceita é aplicada. Quem enviou a outra ação recebe o estado atualizado e um aviso de que a vez ou o estado da sessão mudou.

### Fila e rodadas

- Uma sessão contém uma ou mais rodadas. Cada rodada começa com todos os participantes da sessão exatamente uma vez. A primeira pessoa da fila é o killer atual.
- Registrar o resultado ou avançar sem registrar conclui a vez do killer atual, retira essa pessoa da fila pendente e atualiza quem realmente jogou por último na sessão.
- **Pular a vez** move o killer atual para o fim da fila pendente, preserva a referência à última partida jogada e deixa histórico e placar intactos.
- A rodada termina quando a fila pendente se esgota ou quando todas as pessoas ainda na fila pulam consecutivamente. Registrar ou avançar sem registrar interrompe a sequência de pulos. A nova rodada começa com a sequência zerada.
- Em **Mesma ordem**, a rodada seguinte começa automaticamente com a ordem do primeiro giro da sessão, inclusive se houve pulos.
- Em **Sortear a cada rodada**, o app aguarda um novo giro para iniciar a rodada seguinte. Se alguém já jogou na sessão, a última pessoa que realmente jogou fica fora da primeira posição e continua elegível para todas as demais. Sem uma partida jogada na sessão, qualquer participante pode abrir a rodada.
- Uma nova sessão começa sem referência a uma partida anterior. O histórico de outras sessões continua disponível.

### Histórico e placar

O grupo informa um número inteiro de 0 a 4 eliminações. O app classifica o resultado da perspectiva do killer.

| Eliminações | Resultado |
| --- | --- |
| 0 ou 1 | Derrota |
| 2 | Empate |
| 3 ou 4 | Vitória |

- O registro pela fila usa o killer atual, adiciona uma partida ao histórico, soma o resultado ao placar e conclui a vez.
- **Avançar sem registrar** conclui a vez e atualiza quem jogou por último. Histórico e placar ficam intactos.
- **Adicionar partida** permite selecionar qualquer jogador já cadastrado no grupo, inclusive quem saiu da lista atual, e informar as eliminações de uma partida antiga. O lançamento atualiza o histórico e o placar. A fila, a rodada, a sequência de pulos, a referência à última partida jogada na sessão e a disponibilidade de desfazer permanecem como estavam.
- O histórico identifica o killer, as eliminações e o resultado de cada partida. O placar apresenta os totais de vitórias, empates e derrotas por jogador.

### Desfazer e retomar

- **Desfazer último registro** remove a última partida registrada pela fila e reverte seu efeito no placar. A rodada, a fila, a sequência de pulos e a referência ao último killer que realmente jogou voltam ao estado anterior ao registro. Isso devolve a vez a quem jogou, inclusive quando o registro fechou a rodada.
- A opção fica indisponível após outra ação sobre a fila, como pular, avançar sem registrar ou fazer um novo giro. Um novo registro pela fila passa a ser o registro que pode ser desfeito. Partidas antigas adicionadas manualmente permanecem no histórico quando um registro da fila é desfeito.
- Ao reabrir o app, a sessão recupera o modo, a ordem original, a rodada, a fila pendente, a sequência de pulos, o último killer que jogou e a possibilidade de desfazer, quando disponível. Se a sessão estava aguardando um novo giro, retoma nesse ponto.

## Critérios de aceitação

| Dado | Quando | Então |
| --- | --- | --- |
| A lista contém zero ou uma pessoa | O grupo tenta iniciar a sessão | O primeiro giro fica indisponível. |
| A lista contém quatro participantes e um modo foi escolhido | O grupo faz o primeiro giro | A fila contém os quatro exatamente uma vez, mostra quem joga agora e quem joga depois, e a lista e o modo ficam fixos na sessão. |
| A fila pendente é Haru → Joy → Wector | Haru pula | A fila vira Joy → Wector → Haru, e o histórico, o placar e a última partida jogada permanecem iguais. |
| Haru é a killer atual e Joy é a próxima | O grupo registra 2 eliminações | O histórico ganha um empate de Haru, seu placar soma um empate, Haru passa a ser a última killer que jogou e Joy assume a vez. |
| O grupo está registrando uma partida | Informa 0 ou 1, 3 ou 4, ou um valor fora dos inteiros de 0 a 4 | O app registra derrota para 0 ou 1 e vitória para 3 ou 4. Um valor inválido deixa a partida sem registro e preserva o estado da fila. |
| Haru é a killer atual e Joy é a próxima | O grupo avança sem registrar | Joy assume, Haru passa a ser a última killer que jogou e o histórico e o placar permanecem iguais. |
| A sessão está no modo Mesma ordem e houve pulos na rodada | A última vez pendente é concluída | A rodada seguinte começa pela primeira pessoa da ordem sorteada no início da sessão. |
| A sessão está no modo Sortear a cada rodada e Haru jogou por último, mesmo que Wector tenha pulado depois | O grupo fecha a rodada e faz um novo giro | O app aguarda o giro para abrir a rodada, inclui todos exatamente uma vez e coloca outra pessoa na primeira posição. |
| Joy jogou e as demais pessoas ainda estão na fila | Todas as pessoas pendentes pulam consecutivamente | A rodada termina conforme o modo e Joy continua sendo a última pessoa que jogou. |
| Ninguém jogou na sessão e o modo é Sortear a cada rodada | Todos pulam consecutivamente e o grupo faz o próximo giro | A rodada anterior termina e qualquer participante pode abrir a nova rodada. |
| Uma rodada está em andamento | O grupo adiciona uma partida antiga com 2 eliminações | O histórico e o placar ganham um empate para o killer escolhido, e a fila, a sequência de pulos e o último killer que jogou na sessão permanecem iguais. |
| O último registro pela fila fechou uma rodada e nenhuma ação posterior alterou a fila | O grupo desfaz o registro | O lançamento sai do histórico, o placar é corrigido e a rodada anterior volta com a vez de quem jogou e com a referência anterior ao último killer. |
| Um registro pela fila foi seguido por um pulo ou um novo giro | O grupo consulta a opção de desfazer | O registro anterior já não pode ser desfeito pela ação. |
| O app foi fechado com uma rodada em andamento ou aguardando um novo giro | O grupo reabre o app | Os nomes, o histórico e o placar aparecem, e a sessão retoma a fila salva ou continua aguardando o giro. |
| Um amigo foi convidado pelo e-mail cadastrado no Discord | Faz login pelo Discord em outro aparelho e seu e-mail verificado corresponde ao convite | Vê a mesma sessão, o histórico e o placar e pode executar as mesmas ações que os demais membros. Uma conta sem convite não acessa o grupo. |
| Dois membros estão na preparação do mesmo grupo | Tentam iniciar sessões simultaneamente | O grupo tem uma única sessão ativa, compartilhada pelos dois aparelhos. |
| Dois aparelhos mostram a mesma vez | Um registra e o outro tenta pular com o estado anterior | Só a primeira ação aceita altera a fila. O segundo aparelho exibe o estado atualizado e informa a mudança. |
| Um jogador já cadastrado saiu da lista atual | Um membro lança uma partida antiga desse jogador | O histórico e o placar incluem o resultado e a lista atual e a fila são preservadas. |
