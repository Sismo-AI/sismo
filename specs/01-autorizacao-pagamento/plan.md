# Plano técnico — Autorização e pagamento

Ordem de construção. Cada passo é uma tarefa e um PR. O teste do KMS (#30) já passou: ver [`docs/evidencias/kms-ap2.md`](../../docs/evidencias/kms-ap2.md).

| Passo | Entrega | Depende de |
|---|---|---|
| 1 | Emenda da spec (#111) | — |
| 2 | Autorização e verificação em `mandatos/`, com dados em memória e assinador simulado (#112) | 1 |
| 3 | Compra dentro do limite em `pagamentos/`, com vendedor, `mandatos` e assinador simulados (#114) | 2 |
| 4 | `mandatos` no DynamoDB, no KMS e no histórico (#116) | 2 |
| 5 | `pagamentos` na AWS e uma compra confirmada na Base Sepolia (#117) | 3, 4 e passo 5 da frente 2 |
| 6 | Aprovar, recusar e reabrir em `mandatos` (#113) | 2 |
| 7 | Retomada e consultas da tela em `pagamentos` (#115) | 3 e 6 |
| 8 | Recuperação de falhas e evidência da confirmação perdida (#118) | 5 e 7 |

A primeira compra na AWS sai antes da aprovação e das falhas. Os passos 4 e 6 mexem nos mesmos arquivos, e os passos 5 e 7 também: um de cada vez.

- **Passo 3:** já cria o identificador aleatório, limita a assinatura a 5 minutos e guarda o pagamento assinado antes de enviar. Sem isso, uma resposta perdida na primeira compra real não teria recuperação. O passo 8 acrescenta reenvio, consulta à rede e liberação.
- **Passo 5:** a frente 2 precisa do código desta tarefa para publicar, e a evidência precisa da publicação. Combinar a divisão com ela antes de começar.

## Reaproveitar

Do repositório `raimundonetozk/agentic-x402-logistica`: a conta assinada pelo KMS (`kms-account.ts`) e a conferência antes de pagar (`payment-guard.ts`).

Não repetir: liberar a reserva quando o vendedor responde erro depois da assinatura, confirmar só porque veio `200` e controlar saldo sem proteção contra compras simultâneas.

## Cuidados do SDK do AP2

Além das notas do ADR 0004 e da evidência do KMS, conferidos na tag `v0.2.0` com chaves simuladas:

- **Orçamento:** o SDK calcula `int(max * 100)` com ponto flutuante e pode perder 1 centavo: R$ 0,29 vira 28. Conferir em centavos inteiros e gravar em `Budget.max` um valor que volte ao mesmo número de centavos, com teste.
- **Validade:** com `clock_skew_seconds=0`, o SDK ainda aceita o instante exato do vencimento. O código recusa a partir dele.
- **Relógio:** com a mesma folga zero, um relógio 1 segundo atrasado recusa um mandato recém-criado (`iat` no futuro). Tratar sem dar folga ao vencimento.
- **Compra:** o SDK só confere a chave da compra se receber `expected_transaction_id`.
- **Pacote:** o `ap2` traz o `pytest` como dependência. Considerar isso ao empacotar para a Lambda.

## Para liberar a reserva

Só liberar quando o horário do último bloco passar de `validBefore` e `authorizationState` for falso.
