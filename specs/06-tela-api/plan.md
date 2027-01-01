# Plano técnico — Tela e API

Ordem de construção. Cada passo é uma tarefa e um PR. Os passos 2 e 3 podem andar em paralelo, com os exemplos de `contratos/` como respostas simuladas.

| Passo | Entrega | Arquivos | Depende de |
|---|---|---|---|
| 1 | Formatos que faltam | `contratos/` | #35, que precisa ser ampliada ou dividida |
| 2 | Base da `api`: token, empresa, papéis, erros e clientes simulados dos outros serviços | `api/`, `.github/dependabot.yml` | — |
| 3 | Base da `web`: projeto, login, primeira senha, navegação e painel | `web/`, `.github/dependabot.yml` | Design ajustado |
| 4 | Chamado: leitura do histórico e linha do tempo | `api/src/chamados/`, `web/src/chamados/` | 1, 2 e 3 |
| 5 | Limites e aprovações, com pedir de novo e reabrir | `api/src/autorizacoes/`, `api/src/aprovacoes/`, `web/src/limites/`, `web/src/aprovacoes/` | 1, 2 e 3 |
| 6 | Equipe | `api/src/equipe/`, `web/src/equipe/` | 2 e 3 |
| 7 | Avisos por e-mail | `api/src/avisos/` | 1 e 2 |
| 8 | Chat | `api/src/chat/`, `web/src/chat/` | 1 e 4 |
| 9 | Barra de demonstração | `api/src/demonstracao/`, `web/src/demonstracao/` | 1, 2 e 3 |
| 10 | Ligação com os serviços reais e os três cenários na AWS | `api/`, `web/`, `docs/evidencias/` | Frentes 1 a 5 |

Os passos 2 e 3 mexem no mesmo `dependabot.yml`. Quem começar primeiro reserva o arquivo, e o outro acrescenta a pasta depois do merge. Os passos 4 a 9 também precisam registrar rotas e menu: reservar esses arquivos só na hora de ligar cada parte.

## Rotas

| Rota | Papel | Origem do dado |
|---|---|---|
| `GET /conta` | Todos | Tabela `contas`, para a tela montar o menu |
| `GET /painel` | Todos | `sensor` e histórico, para todas as máquinas da empresa |
| `GET /chamados`, `GET /chamados/{id}` | Todos | Histórico, `pagamentos` e `mandatos` |
| `GET /autorizacao?maquinaId={id}` | Todos | `mandatos` e `pagamentos`, para uma máquina da empresa |
| `GET /fornecedores` | Todos | `pagamentos` |
| `POST /autorizacao`, com `maquinaId` | Administrador | `mandatos` |
| `GET /aprovacoes` | Todos | `mandatos` |
| `POST /aprovacoes/{id}/decisao` | Administrador | `mandatos`, retomada em `pagamentos` e aviso ao agente |
| `POST /aprovacoes/{id}/pedir-de-novo` | Todos | Agente |
| `POST /aprovacoes/{id}/reabrir` | Administrador | `mandatos`, depois agente |
| `GET` e `POST /chamados/{id}/mensagens` | Todos | Conversa e agente |
| `GET` e `POST /equipe`, `PATCH /equipe/{id}` | Administrador | Tabela `contas` e Cognito |
| `POST /demonstracao/cenario`, `POST /demonstracao/maquina` | Desenvolvedor | `vendedor` e `sensor` |

## Tabela do histórico

- Chave de partição `empresaId`. Chave de ordenação `chamadoId#instante#eventoId`.
- O `eventoId` vem do próprio fato, como chave da compra, etapa, estado e tentativa. Ele e o `instante` são guardados juntos e repetidos iguais em nova tentativa.
- Toda gravação usa a condição de item inexistente, com teste em cada serviço.
- `sensor`, `agente`, `mandatos` e `pagamentos` recebem só `dynamodb:PutItem`. A `api` recebe só leitura e a gravação das próprias etapas.
- A conversa fica em tabela separada, usada só pela `api`.
- Relógios diferentes podem trocar a ordem de etapas próximas. No empate, vale a ordem das etapas no formato.

## Aprovar e continuar

1. `mandatos` muda a aprovação só se ela estiver `pendente`. A `api` age pelo estado devolvido, não pelo botão clicado.
2. Com `aprovada` ou `usada`, a `api` chama a retomada, que pode ser repetida sem cobrar de novo. A aprovação vira `usada` quando `mandatos` libera a compra, antes de o pagamento terminar. Se ela vencer antes da assinatura, é preciso pedir de novo.
3. A `api` avisa o agente que a compra foi retomada, sem levar o resultado. O agente repete o pedido e segue conforme a resposta de `pagamentos`.
4. Se o passo 2 falhar, a próxima leitura da aprovação mostra a compra não concluída, e aprovar de novo continua dali. A `api` não guarda se o aviso do passo 3 chegou: a tela deixa o administrador avisar o agente de novo, repetindo a mesma decisão.

## Contas

- Tabela `contas`, por empresa, com nome, e-mail e papel. É a fonte do papel e da lista de quem recebe avisos.
- Um contador de administradores muda na mesma transação do papel e nunca chega a zero.
- Papel de desenvolvedor é gravado por um comando da equipe. As rotas recusam esse valor, com teste.
- A `api` aceita o ID token, que traz `custom:empresaId`, e confere `token_use`.
- `custom:empresaId` é gravado pela `api` na criação e não pode ser alterado pelo cliente da tela.
- Cadastro público desligado.

## Avisos

- O DynamoDB Streams chama uma Lambda, que escolhe o momento, busca as contas da empresa e envia pelo SES.
- Cada aviso tem uma marca por `eventoId`, ou por `aprovacaoId` no pedido de aprovação, e pessoa. Ela passa de `enviando`, com prazo, para `enviado` ou `falhou`. Só `enviado` impede novo envio.
- Depois das tentativas, o que falhou vai para uma fila de erros.
- O e-mail usa textos fixos, valor e link. Texto do vendedor, do manual ou do chat não entra nele.

## Chat

- `POST` grava a mensagem com o identificador criado pela tela e chama a segunda Lambda de forma assíncrona.
- Ela chama o agente e grava a resposta. Estados: `processando`, `respondida` e `falhou`.

## Design

O protótipo está no Claude Design e ainda precisa dos ajustes combinados: um chamado por peça, gasto que inclui a compra aprovada, trecho real do manual, "Precisa de uma pessoa", Equipe, primeira senha e versão sem administração. O código do protótipo serve de referência visual e não é copiado para `web/`.
