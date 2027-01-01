# 0007 — Usar porta plugável de facilitador x402 no vendedor

Status: proposta

Data: 2026-12-29 (atualizada em 2027-01-01)

## Contexto

O `vendedor` cobra em USDC de teste na Base Sepolia pelo protocolo x402 v2. Em testes da equipe, um único facilitador HTTP público apresentou instabilidade intermitente, o que pode travar a demonstração ao vivo mesmo com comprador e vendedor funcionando. Além disso, os testes automatizados no CI não devem depender de rede externa, e as regras de segurança proíbem chaves privadas em variáveis de ambiente — impedindo um relayer local que pague o gás de liquidação on-chain.

## Decisão

Isolar a verificação e a liquidação do pagamento no `vendedor` atrás da interface `FacilitadorX402`, selecionada por variável de ambiente (`X402_FACILITADOR_MODO`):

- `http`: delega `verify` e `settle` a uma lista ordenada de endpoints HTTP x402 v2 (`X402_FACILITADOR_URL` primário e `X402_FACILITADOR_URL_SECUNDARIO` opcional). Recusa de pagamento (`4xx` ou `isValid: false`) é definitiva e não aciona failover. Apenas erro de rede, timeout ou resposta `5xx` no primário aciona tentativa automática no secundário;
- `memoria`: stub determinístico para testes automatizados e execução offline.

A idempotência e a recuperação após perda de confirmação usam a extensão `payment-identifier` do x402 v2 conforme o [ADR 0009](0009-recuperar-compra-com-resultado-incerto.md), sem expor `GET /entregas/:identificador` e sem receber `chaveCompra`, `chamadoId` ou `empresaId`.

## Alternativas consideradas

- **Acoplar direto a um único facilitador público:** menos código, mas uma queda externa derruba a demonstração.
- **Modo `onchain-viem` sem pagador de gás:** não liquida a autorização EIP-3009 sozinho porque `settle` exige uma carteira que submeta a transação e pague o gás na Base Sepolia.
- **Relayer local com chave privada em variável de ambiente:** viola `AGENTS.md` e as regras de Semgrep (`.semgrep/chave-privada.yml`).

## Consequências

- O vendedor troca de provedor ou ativa redundância apenas por configuração de ambiente.
- Todos os modos devolvem o mesmo contrato `entrega.schema.json` e cabeçalho `PAYMENT-RESPONSE` ao comprador.
- O reenvio do mesmo pagamento assinado com o mesmo `payment-identifier` retorna a entrega já salva sem nova chamada ao facilitador.
