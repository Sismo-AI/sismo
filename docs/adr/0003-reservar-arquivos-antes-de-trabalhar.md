# 0003 — Reservar os arquivos antes de trabalhar em uma tarefa

Status: proposta

Data: 2026-12-28

## Contexto

Quatro pessoas vão trabalhar com agentes em computadores diferentes. Dois agentes no mesmo arquivo geram conflito e retrabalho. A reserva precisa funcionar entre computadores e resistir a dois pedidos simultâneos.

## Decisão

- Cada tarefa lista os arquivos que vai mudar. Pegar a tarefa reserva todos de uma vez, ou nenhum.
- As reservas ficam em `reservas.json`, na branch `coordenacao`. O GitHub só aceita a gravação de quem leu a versão mais recente; quem perde a disputa lê de novo e refaz a conferência.
- Uma guarda local bloqueia edições fora da reserva, e uma verificação obrigatória confere o PR.
- O merge libera os arquivos.

## Alternativas consideradas

- **Label ou responsável na issue:** dois agentes podem marcar ao mesmo tempo, e isso não mostra o conflito de arquivos.
- **Arquivo de trava no computador:** não alcança os outros computadores.
- **Só resolver conflitos no merge:** descobre o problema depois do trabalho feito.
- **Tabela no DynamoDB:** também evita a disputa, mas faz a organização da equipe depender da AWS.

## Consequências

- Tarefas precisam ser pequenas e listar arquivos específicos. Reservar uma pasta inteira bloqueia a equipe.
- Tarefas que mudam `contratos/`, `infra/` ou o arquivo de dependências do mesmo pacote entram em fila.
- A guarda local não vê toda edição feita por comandos do terminal. A barreira final é a verificação do PR.
- A reserva evita o mesmo arquivo, não decisões incompatíveis em arquivos diferentes. Para isso existem `contratos/` e a revisão.
