# 0003 — Reservar os arquivos antes de trabalhar em uma tarefa

Status: proposta

Data: 2026-12-28

## Contexto

Quatro pessoas vão trabalhar com agentes em computadores diferentes. Dois agentes no mesmo arquivo geram conflito e retrabalho. A reserva precisa funcionar entre computadores e resistir a dois pedidos simultâneos.

## Decisão

- Cada tarefa lista os arquivos que vai mudar. Pegar a tarefa reserva todos de uma vez, ou nenhum.
- A própria issue mostra a reserva: o agente vira responsável e deixa um comentário de "em andamento". Os arquivos em uso são os da seção `Arquivos` das tarefas em andamento.
- Se dois agentes tentarem juntos, vale o comentário mais antigo. O outro desfaz a própria reserva.
- Uma guarda local bloqueia edições fora da reserva, e uma verificação obrigatória confere o PR.
- O merge na `develop` fecha a issue, e isso libera os arquivos.

## Alternativas consideradas

- **Só o responsável na issue:** dois agentes podem marcar ao mesmo tempo, sem saber quem chegou primeiro.
- **Lista de reservas em um arquivo separado:** funciona, mas cria um segundo lugar para consultar além das issues.
- **Arquivo de trava no computador:** não alcança os outros computadores.
- **Só resolver conflitos no merge:** descobre o problema depois do trabalho feito.
- **Tabela no DynamoDB:** também evita a disputa, mas faz a organização da equipe depender da AWS.

## Consequências

- Tarefas precisam ser pequenas e listar arquivos específicos. Reservar uma pasta inteira bloqueia a equipe.
- Tarefas que mudam `contratos/`, `infra/` ou o arquivo de dependências do mesmo pacote entram em fila.
- A guarda local não vê toda edição feita por comandos do terminal. A barreira final é a verificação do PR.
- A reserva evita o mesmo arquivo, não decisões incompatíveis em arquivos diferentes. Para isso existem `contratos/` e a revisão.
