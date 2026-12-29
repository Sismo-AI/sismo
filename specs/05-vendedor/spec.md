# 05 — Vendedor

Issue: #6

## Problema

Para provar uma jornada de compra autônoma ponta a ponta na AWS sem depender de fornecedores externos reais, o comprador (`agente` e `pagamentos`) precisa consultar ofertas realistas de diagnóstico remoto, peças e técnicos, receber cobrança padronizada por HTTP (`402 Payment Required`) na Base Sepolia e só receber o laudo, a previsão de entrega ou o agendamento com comprovante depois que o pagamento em USDC de teste estiver confirmado — inclusive podendo reconsultar o comprovante sem dupla cobrança caso a resposta de rede se perca.

## Solução

Um serviço HTTP independente (`vendedor`) que publica o catálogo de ofertas dos fornecedores fictícios de referência (`forn-manutencao` e `forn-rolamentos`), informa os detalhes de cada oferta sem expor endereço de carteira no catálogo, exige pagamento via protocolo x402 v2 na rota de compra e devolve a entrega acompanhada de um identificador de comprovante verificável e reconsultável de forma idempotente.

## Histórias

1. Como agente de manutenção, eu quero listar as ofertas disponíveis filtrando por tipo ou código da peça, para comparar preços e prazos antes de propor o reparo.
2. Como serviço de pagamentos, eu quero consultar uma oferta específica pelo `ofertaId`, para conferir o preço e a validade diretamente na fonte antes de reservar saldo.
3. Como serviço de pagamentos, eu quero receber `402 Payment Required` com os requisitos x402 v2 ao tentar comprar sem pagamento assinado, para validar rede, ativo, valor e destinatário antes de assinar.
4. Como serviço de pagamentos, eu quero enviar o pagamento assinado por x402 v2 e receber a entrega e o comprovante somente após a confirmação da liquidação, para garantir que nenhum item seja entregue sem pagamento válido.
5. Como serviço de pagamentos, eu quero rejeição explícita quando a oferta não existir, estiver expirada ou quando o pagamento x402 for inválido ou insuficiente, para liberar a reserva com motivo claro.
6. Como serviço de pagamentos, eu quero reconsultar uma entrega já paga pela chave da compra ou pelo `comprovanteId` sem sofrer nova cobrança, para recuperar o comprovante quando a confirmação HTTP se perder (Cenário 3).

## Critérios de aceite

- [ ] `GET /ofertas` e `GET /ofertas/{ofertaId}` devolvem JSON compatível com `lista-ofertas.schema.json` e `oferta.schema.json` (sem `payTo` nem campos extras).
- [ ] `POST /ofertas/{ofertaId}/comprar` sem `PAYMENT-SIGNATURE` responde `402` com cabeçalho `PAYMENT-REQUIRED` no formato x402 v2 (`eip155:84532`, USDC de teste, `amount` igual a `String(precoCentavos)`).
- [ ] Com `PAYMENT-SIGNATURE` válido e liquidado pelo facilitador configurado, responde `200` com `PAYMENT-RESPONSE` e corpo válido segundo `entrega.schema.json`.
- [ ] Pagamento inválido, recusado pelo facilitador ou para oferta expirada/inexistente não gera entrega nem comprovante.
- [ ] Repetir a chamada para compra já liquidada (mesma chave de compra) ou consultar `GET /entregas/{identificador}` devolve a mesma entrega sem cobrar duas vezes.
- [ ] A verificação do pagamento suporta troca de facilitador por configuração (`http`, `onchain-viem` e `memoria` para testes).

## Decisões de implementação

- O serviço é construído em TypeScript sobre HTTP padrão, executável tanto localmente quanto em AWS Lambda (Function URL / API Gateway HTTP API).
- Um único serviço de referência representa os fornecedores fictícios do catálogo (`forn-manutencao` e `forn-rolamentos`), resolvendo o endereço recebedor de cada fornecedor por configuração de ambiente ao montar o requisito `402`.
- Para permitir demonstrar e testar os cinco comportamentos do agente na tabela do README sem alterar contratos, o vendedor mantém um cenário ativo de simulação para o laudo de diagnóstico (padrão: desgaste do rolamento `ROL-6205` com falha em 5 dias), além de ofertas de peça com frete comum, frete expresso e valor acima do limite.
- A verificação/liquidação x402 é isolada atrás de uma porta plugável para contornar indisponibilidade do facilitador público durante a demonstração.
- Entregas confirmadas são guardadas em repositório com implementação em memória (local/testes) e DynamoDB (AWS).

## Decisões de teste

- Testes unitários cobrindo catálogo, filtros, expiração de oferta, construção do `402`, recusa de pagamento inválido, liquidação nos modos de facilitador e idempotência de entrega.
- Testes de contrato validando todas as respostas (`oferta`, `lista-ofertas`, `entrega`) contra os esquemas e exemplos de `contratos/`.
- Verificação manual documentada na AWS com uma cobrança real em USDC de teste na Base Sepolia.

## Fora de escopo

Verificação de mandatos AP2, controle de orçamento da fábrica, assinatura com a carteira do comprador e autenticação Cognito de usuários da fábrica (responsabilidades de `mandatos`, `pagamentos` e `api`).
