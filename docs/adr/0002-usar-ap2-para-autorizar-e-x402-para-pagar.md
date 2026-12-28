# 0002 — Usar AP2 para autorizar e x402 para pagar

Status: proposta

Data: 2026-12-28

## Contexto

O agente compra quando a máquina dá sinais de falha, sem ninguém na frente da tela. É preciso provar depois o que a fábrica autorizou e impedir compras fora disso. O desafio exige um protocolo aberto e incentiva o AP2.

Fatos conferidos em 2026-12-28 no repositório oficial:

- a versão mais recente é a v0.2.0, e o SDK existe em Python; o PR com o SDK em TypeScript (#305) foi fechado sem merge;
- os mandatos abertos aceitam limite de valor, orçamento, destinatários permitidos e validade;
- há um exemplo oficial de compra com x402 sem a pessoa presente;
- as funções de assinatura recebem uma chave JWK em memória;
- o pacote `ap2` do PyPI é de outro autor e não é o SDK oficial.

## Decisão

- **AP2** registra e verifica a autorização, no serviço `mandatos`, em Python, com o SDK oficial fixado na tag `v0.2.0`.
- **x402** cobra e paga, no serviço `pagamentos`, em TypeScript, reaproveitando a assinatura com KMS do desafio anterior.
- `pagamentos` só assina depois que `mandatos` confirma que o pedido cabe na autorização.

## Alternativas consideradas

- **Só x402:** resolve o pagamento, mas não registra a delegação.
- **UCP:** voltado ao checkout de lojas, que não faz parte da nossa jornada.
- **Tudo em Python:** uma linguagem a menos, mas perde a assinatura com KMS já validada.
- **Implementar o AP2 em TypeScript:** exigiria escrever a parte de assinatura e verificação por conta própria, com mais risco de erro.

## Consequências

- Há uma chamada a mais entre serviços, que precisa de teste de integração.
- A chave que assina mandatos precisa de proteção própria. O KMS deve ser testado no Bolt 1; se não couber no prazo, a alternativa é o Secrets Manager com acesso restrito, registrada em um novo ADR.
- O AP2 está na versão 0.x: a versão fica fixada e só muda por PR.
