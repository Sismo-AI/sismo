# 0010 — Definir o uso da aprovação e a troca da autorização ativa

Status: proposta

Data: 2026-12-30

## Contexto

O ADR 0005 define aprovação de uso único e uma autorização ativa por máquina, e deixa a revogação para depois. Faltava dizer o que acontece quando a compra aprovada falha e como mudar os limites sem a tela de revogação.

## Decisão

- Uma aprovação continua valendo, até os 30 minutos, se nenhum pagamento foi assinado. Depois de assinado, não vale para outra assinatura.
- Criar uma autorização revoga a ativa na mesma operação. O ADR 0005 continua valendo no restante.

## Alternativas consideradas

- **Gastar a aprovação em qualquer falha:** obrigaria a pessoa a aprovar de novo porque o vendedor ficou fora do ar.
- **Recusar a nova autorização enquanto houver uma ativa:** não daria para mudar os limites na demonstração.

## Consequências

- A revogação da anterior passa a existir antes da tela de revogação.
- Compra esperando aprovação da autorização antiga é negada. Na troca, as aprovações `pendente` e `aprovada` passam a `expirada`. A `usada` mantém o estado, mas não libera outra verificação. Nada disso conta como recusa de uma pessoa nem bloqueia a compra: o pedido seguinte passa pelas regras da autorização nova (esclarecido em 2027-01-02, na #111).
- Pagamento já assinado não é desfeito.
