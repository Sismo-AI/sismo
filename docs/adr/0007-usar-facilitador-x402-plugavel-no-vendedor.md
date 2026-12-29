# 0007 — Usar porta plugável de facilitador x402 no vendedor

Status: proposta

Data: 2026-12-29

## Contexto

O `vendedor` cobra em USDC de teste na Base Sepolia pelo protocolo x402 v2. Em testes anteriores da equipe, o facilitador HTTP público do x402 apresentou instabilidade e indisponibilidade intermitente, o que pode travar a demonstração ao vivo mesmo com o comprador e o vendedor funcionando. Além disso, os testes automatizados no CI não devem depender de rede externa, e as regras de segurança do repositório proíbem chaves privadas em variáveis de ambiente.

## Decisão

Isolar a verificação e a liquidação do pagamento no `vendedor` atrás da interface `FacilitadorX402`, selecionada por variável de ambiente (`X402_FACILITADOR_MODO`):

- `http`: delega `verify` e `settle` a um endpoint HTTP x402 v2 configurável (`X402_FACILITADOR_URL`), permitindo apontar para o facilitador oficial ou substituto compatível sem alterar código;
- `onchain-viem`: valida assinatura EIP-3009 / transação USDC diretamente via RPC público da Base Sepolia com `viem` (`publicClient`), sem usar chave privada local em variável de ambiente;
- `memoria`: stub determinístico para testes automatizados e execução offline.

## Alternativas consideradas

- **Acoplar direto ao facilitador público `x402.org`:** menos código, mas uma queda externa derruba toda a demonstração.
- **Relayer local com chave privada em variável de ambiente:** viola `AGENTS.md` e as regras de Semgrep (`.semgrep/chave-privada.yml`).

## Consequências

- O vendedor troca de provedor de liquidação apenas por configuração de ambiente.
- Todos os modos devolvem o mesmo contrato `entrega.schema.json` e cabeçalho `PAYMENT-RESPONSE` ao comprador.
