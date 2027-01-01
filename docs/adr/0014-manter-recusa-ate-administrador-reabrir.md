# 0014 — Manter a recusa até um administrador reabrir

Status: proposta

Data: 2026-12-30

## Contexto

`contratos/README.md` permite tentar de novo depois de uma compra `recusada`. Isso serve para falhas técnicas, mas deixaria o agente, ou alguém pelo chat, insistir em uma compra que um administrador recusou. Também faltava dizer o que acontece quando a aprovação vence.

## Decisão

- A recusa feita por uma pessoa bloqueia a chave da compra (`chamadoId:tipo`), mesmo para outra oferta, até um administrador reabrir.
- `mandatos` guarda o bloqueio e nega a verificação com `aprovacao_recusada`. Reabrir remove o bloqueio, mas não aprova nada: o agente pede de novo, e a compra passa por todas as regras.
- Falha técnica, como `vendedor_indisponivel`, não bloqueia. O contrato atual continua valendo.
- Com a aprovação vencida, a mesma chave aceita nova verificação e gera outra aprovação. Dois pedidos ao mesmo tempo geram uma só.
- Ao repetir uma compra `aguardando_aprovacao`, `pagamentos` consulta `mandatos` de novo, em vez de devolver o resultado guardado:

| Aprovação | Resultado |
| --- | --- |
| `pendente` | Continua `aguardando_aprovacao`, sem criar outro pedido |
| `aprovada` ou `usada`, dentro do prazo | A compra continua, sem segunda assinatura |
| `recusada` | Fica `recusada`, até um administrador reabrir |
| `recusada` com `reabertaEm` | Passa por todas as regras de novo |
| `expirada`, ou `usada` fora do prazo sem assinatura | Gera outra aprovação, com a oferta e o preço atuais |

## Alternativas consideradas

- **Bloquear só a oferta recusada:** o agente poderia contornar a recusa com outra oferta da mesma peça.
- **Bloquear em `pagamentos`:** a decisão da pessoa ficaria longe das aprovações, que são de `mandatos`.
- **Permitir insistir:** alguém poderia repetir o pedido até o administrador ceder.

## Consequências

- `contratos/README.md` e a frente 1 precisam refletir estas regras. `contratos/README.md` foi atualizado na #35.
- O chamado recusado fica em "Precisa de uma pessoa", e o motor pode continuar com defeito até alguém agir.
