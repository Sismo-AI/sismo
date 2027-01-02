---
name: pegar-tarefa
description: Escolhe uma tarefa livre, reserva os arquivos dela e conduz o trabalho até o merge na develop. Use sempre antes de alterar qualquer arquivo, quando pedirem para pegar, começar ou continuar uma tarefa, ou quando uma edição for bloqueada por falta de reserva.
---

Uma pasta de trabalho cuida de **uma tarefa por vez**. Para trabalhar em
duas, use duas worktrees.

## 1. Escolher

Rode `node scripts/tarefa.mjs listar`. Só as tarefas `LIVRE` podem ser
pegas. Se a pessoa pediu uma tarefa específica, use essa. Sem pedido
específico, prefira a da frente dela com o menor número.

`ARQUIVO EM USO` significa que outro agente está mexendo no mesmo arquivo.
Não espere nem contorne: diga qual tarefa ocupa o arquivo e escolha outra
livre. Se não houver nenhuma, avise a pessoa e pare.

## 2. Reservar

Rode `node scripts/tarefa.mjs pegar <número>`. Só continue se o comando
confirmar. Uma recusa é definitiva para aquela tentativa: volte ao passo 1.

## 3. Trabalhar

1. Com autorização da pessoa, atualize a `develop` e crie a branch
   `<tipo>/<número>-<descricao>`. A atualização vem **depois** da reserva,
   para incluir o que a tarefa anterior mudou.
2. Apresente o plano e espere a aprovação.
3. Implemente e teste, só nos arquivos reservados.
4. Se faltar um arquivo, rode `node scripts/tarefa.mjs ampliar <arquivo>`.
   Se ele estiver em uso, pare essa parte e avise a pessoa.

Nunca altere arquivo não reservado pelo terminal. A verificação do PR
compara todos os arquivos com a reserva e recusa a diferença.

## 4. Revisar, abrir o PR e fazer o merge

1. Rode os testes e a skill `pr-review`.
2. Se houver o que corrigir, corrija, rode os testes de novo, faça o commit
   e devolva a correção aos dois revisores. Repita até os dois liberarem o
   mesmo commit.
3. Envie a branch e abra o PR para a `develop`, com `Closes #<número>`. Se o
   PR já existe, só envie a branch. Nunca abra PR de tarefa para a `main`.
4. Se o PR mudar `mandatos` ou `pagamentos`, espere a aprovação de um
   colega pela página do GitHub.
5. Com todas as verificações passando e nenhum pedido de mudança aberto,
   faça o merge na `develop`, no commit que os dois liberaram.
   - Se algum arquivo precisar mudar, corrija e volte ao passo 1.
   - Se a branch estiver atrás da `develop`, atualize com
     `git merge origin/develop` e volte ao passo 1, mesmo sem conflito.
     Para não repetir à toa, atualize antes de pedir a revisão e faça o
     merge assim que puder.
   - Título do PR errado ou falha passageira do GitHub não muda arquivo:
     corrija ou rode de novo, sem outra revisão.
6. Conte à pessoa o que mudou, o resultado dos testes e os riscos.

Só faça merge de PR da sua tarefa. Você nunca aprova PR pelo GitHub, nem
faz merge na `main` ou publica na AWS sem o sim de uma pessoa.

## 5. Encerrar

O merge fecha a issue, e isso libera os arquivos. Se a tarefa for abandonada, peça
autorização e rode `node scripts/tarefa.mjs soltar <número>`. Nunca libere
a reserva de outra pessoa sem ordem da PO.
