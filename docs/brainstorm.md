# Brainstorm — Roleta de Killer para Dead by Daylight

A ideia é criar um software simples para um grupo de amigos decidir, no início de uma sessão de Dead by Daylight, quem joga de killer e em que ordem. O projeto também serve para praticar Spec-Driven Development (SDD). Este registro reúne as decisões, propostas e perguntas da conversa para embasar a primeira especificação.

## Roleta e fila

O grupo adiciona ou remove os nomes antes de começar. Um giro sorteia a fila inteira, com cada participante exatamente uma vez. A interface pode animar o giro, revelar o primeiro killer e mostrar a ordem completa, destacando quem joga agora e quem vem depois.

O grupo quer escolher entre dois modos antes do primeiro giro. Uma **rodada** é uma volta pela fila dentro de uma sessão.

- **Mesma ordem** repete a fila sorteada no começo da sessão quando a rodada termina.
- **Sortear a cada rodada** oferece um novo giro ao fim da rodada. Havendo pelo menos dois participantes, quem realmente jogou a última partida como killer fica fora da primeira posição do novo sorteio e continua elegível para as demais posições. Se Wector pulou e Haru jogou por último, é Haru quem fica fora da primeira posição.

## Passar ou pular a vez

O grupo gostou da ideia de **Pular a vez** quando alguém precisa se ausentar por alguns minutos. A proposta é mover essa pessoa para o fim da rodada atual, como em Haru → Joy → Wector, que vira Joy → Wector → Haru se Haru pular. No modo **Mesma ordem**, a próxima rodada retomaria a ordem do sorteio original.

**Avançar sem registrar** foi sugerido para quando a partida aconteceu sem anotação de resultado. A ação passa a vez e atualiza quem jogou por último, sem alterar o placar. **Pular a vez** acontece antes de jogar e deixa a referência da última partida como está.

## Histórico manual e placar

O grupo quer registrar partidas manualmente, sem importar arquivos de histórico nem depender de integração com o jogo. O resultado é sempre da perspectiva de quem jogou de killer.

A regra confirmada pelo grupo é **2 eliminações = empate**. A classificação completa proposta para a spec é:

| Eliminações | Resultado do killer |
| --- | --- |
| 0 ou 1 | Derrota, a confirmar |
| 2 | Empate, confirmado |
| 3 ou 4 | Vitória, a confirmar |

Ao terminar uma partida da fila, a proposta é clicar em uma das opções de **0 a 4 eliminações**. O app já sabe quem jogou de killer, calcula o resultado, registra a partida, atualiza o placar e passa a vez.

O histórico pode mostrar **Últimas partidas**, com entradas como “Haru · 2 eliminações · Empate”, e um **Placar por jogador**, com os totais de vitórias, empates e derrotas como killer. Para partidas antigas, **Adicionar partida** permitiria escolher o killer e informar as eliminações. Esse lançamento atualizaria o histórico e o placar, com a fila seguindo de onde estava.

## Ideias e decisões em aberto

- Confirmar se pular envia o jogador ao fim da rodada atual e definir o que acontece se todo mundo pular.
- Confirmar as faixas de vitória e derrota.
- Salvar o histórico no navegador para consultar depois. Salvar também os nomes do grupo pouparia digitação na sessão seguinte.
- Decidir se **Desfazer última ação** entra na primeira versão. Ao desfazer um registro de eliminações feito durante a rodada, a proposta é corrigir o histórico e o placar e devolver a vez a quem fez a partida.

## Melhorias para versões futuras

1. **Interface temática.** Melhorar a apresentação da Roleta com uma identidade visual inspirada na atmosfera de Dead by Daylight, tanto no celular quanto no computador.
2. **Resultados dos sobreviventes.** Ampliar o registro de partida para informar, além das eliminações do killer, quais jogadores participaram como sobreviventes e quais escaparam. Usar esses resultados no ranking de sobreviventes.
3. **Rankings por função.** Criar duas classificações de jogadores, uma como sobrevivente e outra como killer. Definir a pontuação, os desempates e o período dos rankings na próxima especificação.
4. **Personagem killer usado.** Permitir selecionar, ao registrar a partida, qual personagem killer foi usado. Salvar essa escolha no histórico junto ao jogador que o controlou.

Os registros atuais já trazem as eliminações do killer. O tratamento das partidas antigas que não identificam os sobreviventes nem o personagem usado será definido junto com as regras dos rankings.

## Exemplos para a primeira spec

| Dado | Quando | Então |
| --- | --- | --- |
| Quatro jogadores estão na lista | O grupo sorteia a ordem | A fila contém os quatro nomes, cada um uma vez, e o primeiro aparece como killer atual |
| Wector jogou a última partida como killer e há pelo menos dois participantes | O grupo gira no modo **Sortear a cada rodada** | Outra pessoa abre a rodada, e cada participante aparece exatamente uma vez |
| A fila é Haru → Joy → Wector e Haru é a killer atual | Haru usa **Pular a vez** | Na regra proposta, Joy assume e Haru vai para depois de Wector na rodada atual |
| Haru acabou de jogar de killer e Joy vem a seguir | O grupo registra 2 eliminações | O histórico ganha uma partida de Haru, o placar soma um empate para ela e Joy assume a vez |
| Há uma rodada em andamento | O grupo lança uma partida antiga com 2 eliminações | O histórico e o placar registram o empate para o killer escolhido e a rodada continua na mesma posição |
