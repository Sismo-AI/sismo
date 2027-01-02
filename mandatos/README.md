# Sismo — Serviço de mandatos (`mandatos/`)

Registra o que a fábrica autorizou em um mandato AP2 assinado e decide se cada compra cabe nele. Não paga nada e não tem acesso à carteira.

Hoje os dados ficam em memória, e quem chama entrega as chaves. O DynamoDB, o KMS e o histórico entram na #116. Aprovar, recusar e reabrir entram na #113.

## Funções

Uma por operação ([ADR 0016](../docs/adr/0016-chamar-servicos-internos-direto.md)). Cada uma recebe o formato do contrato direto.

| Função em `handlers.py` | Quem chama | Entrada | Saída |
|---|---|---|---|
| `create_handler_criar_autorizacao` | `api` | `pedido-autorizacao` | `autorizacao` |
| `create_handler_ver_autorizacao` | `api` | `consulta-maquina` | `autorizacao-da-maquina` |
| `create_handler_verificar_compra` | `pagamentos` | `pedido-verificacao` | `decisao-verificacao` |

Cada uma recebe as `Dependencias` e devolve a função de entrada `(evento, contexto)`.

Uma recusa sem formato no contrato termina com `OperacaoRecusada`. O log guarda só o motivo: `pedido_invalido`, `orcamento_menor_que_limite`, `validade_passada` ou `mandato_invalido`.

## Como uma compra é decidida

1. Sem autorização, revogada ou vencida: `negada`.
2. A assinatura do mandato é conferida. Mandato alterado, ou diferente da autorização registrada, termina com erro.
3. Fornecedor fora da lista: `negada`.
4. Aprovação pendente para a mesma compra: devolve a mesma.
5. Acima do limite ou do orçamento: `precisa_aprovacao`, válida por 30 minutos. Se passar dos dois, o motivo é o limite.
6. Dentro de tudo: fecha o mandato da compra e o confere pelo SDK. Só responde `autorizada` se a autorização não venceu nem foi trocada durante a assinatura.

Até a #113, um pedido que cite uma aprovação é `negada`, com `aprovacao_invalida`.

## SDK do AP2

Vem do Git, na tag `v0.2.0`. O pacote `ap2` do PyPI não é o oficial ([ADR 0002](../docs/adr/0002-usar-ap2-para-autorizar-e-x402-para-pagar.md)). `configure_sdk.py` e `mandato_ap2.py` tratam os cuidados listados no [plano da frente 1](../specs/01-autorizacao-pagamento/plan.md#cuidados-do-sdk-do-ap2).

O mandato leva em `risk_data` a autorização, a empresa, a máquina e o usuário. Assim, o mandato de uma empresa não serve para outra.

`chave_externa.py` recebe a chave pública e um `Assinador`, e a chave privada nunca entra no processo. O assinador simulado existe só em `tests/`.

## Verificar

```bash
uv sync --locked
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest
```
