# 0005 — Definir limites, aprovação e revogação da autorização

Status: proposta

Data: 2026-12-29

## Contexto

O enunciado do projeto final pede regras de gasto, destinatários permitidos e situações de aprovação humana aplicadas em código, sem cobrança duplicada. O README fixa R$ 5.000 por chamado, cita orçamento e diz que compra acima do limite pede aprovação.

## Decisão

- Cada autorização tem limite por compra, orçamento total, fornecedores permitidos e validade. Na demonstração: R$ 5.000 e R$ 8.000.
- Há uma autorização ativa por empresa e máquina. Para mudar, revoga-se e cria-se outra.
- Acima do limite por compra ou do orçamento: nada é pago e a compra vira pedido de aprovação, com valor, fornecedor e oferta exatos, uso único e validade de 30 minutos. Aprovar não muda o limite permanente, e o valor aprovado entra no gasto.
- Fornecedor fora da lista, autorização vencida ou revogada: compra negada, sem pedido de aprovação.
- A aprovação e a revogação só existem na tela, com login. Chat e agente não têm acesso a elas.
- Revogação é opcional, porque o enunciado não a exige: entra depois dos três cenários. Quando existir, vale para toda reserva feita depois dela e não desfaz um pagamento já assinado.

## Alternativas consideradas

- **Só limite por compra:** várias compras pequenas passariam sem teto.
- **Negar tudo acima do limite:** o enunciado permite, mas o usuário não teria como liberar um reparo urgente.

## Consequências

- `pagamentos` confere a autorização ativa e o saldo na mesma transação do DynamoDB que cria a reserva.
- No cenário "operação bloqueada", o resultado é `aguardando_aprovacao`, sem pagamento. O enunciado aceita exigir aprovação ou bloquear. O README diz "recusada" e precisa ser ajustado se esta proposta for aceita.
