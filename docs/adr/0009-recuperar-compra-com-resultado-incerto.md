# 0009 — Recuperar a compra com resultado incerto

Status: proposta

Data: 2026-12-30

## Contexto

O enunciado exige verificar o estado antes de tentar pagar de novo quando a confirmação se perde. O `vendedor` não recebe a chave da compra, e o `comprovanteId` vem justamente na resposta que se perde.

## Decisão

- `pagamentos` envia em cada tentativa um identificador aleatório pela extensão `payment-identifier` do x402, guarda o pagamento assinado e o reenvia sem mudanças.
- O pagamento assinado vale no máximo 5 minutos.
- Com resultado incerto, a reserva continua presa. A verificação acontece quando o mesmo pedido é repetido.
- Depois do prazo, a rede decide: não usado libera a reserva; usado conta como gasto. Sem entrega, a compra fica `pendente` e uma pessoa é chamada.
- A `api` avisa o agente 6 minutos depois de uma compra ficar `pendente`, para ele repetir o pedido. Se a rede não responder em três avisos, uma pessoa é chamada (acrescentado em 2027-01-01, na #35).
- Se a assinatura vencer sem uso, tentar de novo exige outra aprovação (acrescentado em 2027-01-01, na #35).

## Alternativas consideradas

- **Buscar pela chave da compra:** o vendedor não a recebe, e ela é previsível.
- **Assinar um novo pagamento:** pode cobrar duas vezes.
- **Rotina agendada que verifica todas as compras:** mais infraestrutura. O aviso é por compra, e quem consulta a rede continua sendo `pagamentos`.

## Consequências

- O `vendedor` precisa declarar a extensão e devolver a mesma entrega ao mesmo pagamento assinado.
- O `agente` precisa repetir o pedido enquanto ele estiver `pendente`.
- Se o evento `pendente` não for gravado, o aviso não sai, e o valor continua reservado até alguém repetir o pedido.
