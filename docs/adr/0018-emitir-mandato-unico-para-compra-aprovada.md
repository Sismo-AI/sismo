# 0018 — Emitir um mandato único para a compra aprovada

Status: proposta

Data: 2027-01-02

## Contexto

O ADR 0005 diz que aprovar uma compra acima do limite não muda o limite permanente. Faltava dizer qual mandato AP2 sustenta essa compra: o da autorização ativa a recusa, porque ela passa do limite ou do orçamento.

## Decisão

- Aprovar gera um mandato aberto só para aquela compra, com fornecedor e valor exatos. Ele vence junto com a aprovação. A autorização ativa não é substituída nem alterada.
- Ele é assinado com a chave do usuário (ADR 0004), em nome do administrador que aprovou. A chave do agente fecha a compra, como nas outras.
- `mandatos` só libera a compra se a chave da compra, a oferta, o fornecedor e o valor forem os da aprovação. A autorização que originou a aprovação ainda precisa ser a ativa, estar no prazo e ter o fornecedor na lista.
- A compra aprovada pode passar do limite e do orçamento. O valor entra no gasto da autorização em que foi reservado.

## Alternativas consideradas

- **Trocar a autorização por uma com limite maior:** mudaria o limite permanente e zeraria o gasto.
- **Liberar a compra só com o registro da aprovação:** ela seria a única sem um mandato que provasse o que foi autorizado.

## Consequências

- Toda compra paga tem um mandato que a autoriza.
- O SDK confere fornecedor e valor, mas não liga o mandato à compra e à oferta. Essa conferência fica no código de `mandatos`, com teste.
- `pagamentos` não aplica o teto do orçamento quando o motivo é `aprovada_pelo_usuario`. A reserva continua atômica, confere a autorização ativa e aceita uma só por compra.
- Depois de uma compra aprovada, o gasto pode ser maior que o orçamento. O saldo disponível fica em zero, e as próximas compras pedem aprovação.
