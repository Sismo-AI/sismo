# 0011 — Gravar o histórico do chamado em uma tabela única

Status: proposta

Data: 2026-12-30

## Contexto

A linha do tempo junta etapas de vários serviços. O formato `evento-chamado` existe, mas faltava definir onde gravar, quem lê e de onde vêm os números atuais, como saldo e vibração.

## Decisão

- `sensor`, `agente`, `mandatos`, `pagamentos` e `api` gravam as próprias etapas em uma tabela única do DynamoDB. Fora a `api`, só têm permissão para gravar.
- `vendedor` não grava, porque não pode acessar dados da fábrica. `pagamentos` registra a entrega.
- Só a `api` lê a tabela para mostrar o chamado, sempre pela empresa do token.
- O histórico serve para mostrar e auditar. Saldo, estado de cada compra, autorização e vibração atuais vêm do serviço dono de cada dado.

## Alternativas consideradas

- **Enviar tudo pela `api`:** com a `api` fora do ar, a etapa poderia se perder.
- **Cada serviço guardar o seu:** a tela dependeria de todos os serviços no ar.
- **Calcular o saldo pelo histórico:** uma etapa não gravada mostraria um saldo errado.

## Consequências

- O histórico não para se a `api` cair.
- Todos precisam gravar igual: o formato fica em `contratos/`, com teste em cada serviço.
- Repetir uma gravação não pode duplicar nem sobrescrever a etapa. A permissão não garante isso: cada serviço grava com condição e testa.
- Um serviço com defeito pode gravar em nome de outra empresa ou de outro serviço. Por isso o histórico nunca decide dinheiro.
- Se a gravação falhar depois do pagamento, a linha do tempo fica incompleta, mas o saldo e o estado da compra continuam certos.
