---
name: pegar-tarefa
description: Escolhe uma tarefa livre, reserva os arquivos dela e conduz o trabalho até o pedido de publicação. Use sempre antes de alterar qualquer arquivo, quando pedirem para pegar, começar ou continuar uma tarefa, ou quando uma edição for bloqueada por falta de reserva.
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

## 4. Pedir a publicação

1. Rode os testes e a skill `pr-review`.
2. Mostre à pessoa: o que mudou, os arquivos, o resultado dos testes e os
   riscos.
3. Pergunte se pode publicar e **espere um sim claro**. Aprovação do plano
   não é aprovação para publicar, e um sim vale só para o que foi mostrado.
4. Depois do sim, envie a branch e abra o PR para a `develop`, com
   `Closes #<número>`. Nunca abra PR de tarefa para a `main`.

Você nunca aprova PR. O merge exige a aprovação de outra pessoa da equipe,
pela página do GitHub.

## 5. Encerrar

O merge fecha a issue, e isso libera os arquivos. Se a tarefa for abandonada, peça
autorização e rode `node scripts/tarefa.mjs soltar <número>`. Nunca libere
a reserva de outra pessoa sem ordem da PO.
