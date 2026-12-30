# Plano técnico — Autorização e pagamento

Ordem de construção. Cada passo é uma tarefa e um PR.

1. **Teste do KMS (#30):** assinar um mandato com uma chave `ECC_NIST_P256` real e verificar com o SDK. Se falhar, abrir ADR para o Secrets Manager.
2. **Autorização em `mandatos/`:** projeto Python com `uv`, assinador plugável (simulado nos testes, KMS depois), criar e substituir autorização, verificar compra. Armazenamento em memória. Incluir o pacote no Dependabot.
3. **Compra simples em `pagamentos/`:** projeto TypeScript, vendedor simulado a partir de `contratos/exemplos/`, reserva atômica em memória, conferências, assinatura com assinador simulado e resultado. Incluir o pacote no Dependabot.
4. **Aprovação acima do limite:** pedido de aprovação em `mandatos`, aprovar ou recusar, retomada em `pagamentos`.
5. **Recuperação de falhas:** identificador, reenvio, prazo de 5 minutos, consulta à rede (`authorizationState` do USDC) e liberação da reserva.
6. **AWS:** DynamoDB, KMS para mandatos e carteira, uma compra confirmada na Base Sepolia. Depende da frente de infraestrutura.

## Reaproveitar

Do repositório `raimundonetozk/agentic-x402-logistica`: a conta assinada pelo KMS (`kms-account.ts`) e a conferência antes de pagar (`payment-guard.ts`).

Não repetir: liberar a reserva quando o vendedor responde erro depois da assinatura, confirmar só porque veio `200` e controlar saldo sem proteção contra compras simultâneas.

## Cuidados do SDK do AP2

Ver as notas do ADR 0004: `agent_recurrence` precisa ser convertido para JSON, `Budget.max` é em reais e `AmountRange.max` em centavos, e o log do mandato assinado precisa ser desligado.

## Para liberar a reserva

Só liberar quando o horário do último bloco passar de `validBefore` e `authorizationState` for falso.
