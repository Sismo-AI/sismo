# 05 — Vendedor

Issue: #6

## Problema

Para provar uma jornada de compra autônoma ponta a ponta na AWS sem depender de fornecedores externos reais, o comprador (`agente` e `pagamentos`) precisa consultar ofertas realistas de diagnóstico remoto, peças e técnicos, receber cobrança padronizada por HTTP (`402 Payment Required`) na Base Sepolia e só receber o laudo, a previsão de entrega ou o agendamento com comprovante depois que o pagamento em USDC de teste estiver confirmado — inclusive recuperando a mesma entrega sem dupla cobrança caso a resposta de rede se perca.

## Solução

Um serviço HTTP independente (`vendedor`, construído em TypeScript com Hono no Node 24) que publica o catálogo de ofertas dos fornecedores fictícios de referência (`forn-manutencao` e `forn-rolamentos`), informa os detalhes de cada oferta sem expor endereço de carteira no catálogo, exige pagamento via protocolo x402 v2 com a extensão `payment-identifier` na rota de compra e devolve a entrega acompanhada de um identificador de comprovante verificável e recuperável pelo reenvio do mesmo pagamento assinado.

## Histórias

1. Como agente de manutenção, eu quero listar as ofertas disponíveis filtrando por tipo ou código da peça, para comparar preços e prazos antes de propor o reparo.
2. Como serviço de pagamentos, eu quero consultar uma oferta específica pelo `ofertaId`, para conferir o preço e a validade diretamente na fonte antes de reservar saldo.
3. Como serviço de pagamentos, eu quero receber `402 Payment Required` com os requisitos x402 v2 e a extensão `payment-identifier` ao tentar comprar sem pagamento assinado, para validar rede, ativo, valor e destinatário antes de assinar.
4. Como serviço de pagamentos, eu quero enviar o pagamento assinado por x402 v2 e receber a entrega e o comprovante somente após a confirmação da liquidação, para garantir que nenhum item seja entregue sem pagamento válido.
5. Como serviço de pagamentos, eu quero rejeição explícita quando a oferta não existir, estiver expirada ou quando o pagamento x402 for inválido ou insuficiente, para liberar a reserva com motivo claro.
6. Como serviço de pagamentos, eu quero reenviar exatamente o mesmo pagamento assinado (mesmo `payment-identifier`) quando a confirmação HTTP se perder e receber a mesma entrega e o mesmo `PAYMENT-RESPONSE` sem nova cobrança (ADR 0009).

## Critérios de aceite

- [x] `GET /ofertas` e `GET /ofertas/{ofertaId}` devolvem JSON compatível com `lista-ofertas.schema.json` e `oferta.schema.json` (sem `payTo` nem campos extras).
- [ ] `POST /ofertas/{ofertaId}/comprar` sem `PAYMENT-SIGNATURE` responde `402` com cabeçalho `PAYMENT-REQUIRED` no formato x402 v2 (`eip155:84532`, USDC de teste, `amount` igual a `String(precoCentavos)` e extensão `payment-identifier` obrigatória).
- [ ] Com `PAYMENT-SIGNATURE` válido e liquidado pelo facilitador configurado, responde `200` com `PAYMENT-RESPONSE` e corpo válido segundo `entrega.schema.json` (`agendadoPara === oferta.atendimentoEm` para `tecnico`, e `codigoPeca` coerente com `precisaPeca` para `diagnostico`).
- [ ] Pagamento inválido, recusado pelo facilitador ou para oferta expirada/inexistente não gera entrega nem comprovante.
- [ ] Reenviar o mesmo pagamento assinado (mesmo `payment-identifier` e mesmo hash SHA-256 canônico) devolve a mesma entrega e `PAYMENT-RESPONSE` mesmo após vencimento da assinatura, sem cobrar duas vezes. Reutilizar o mesmo `payment-identifier` com conteúdo ou oferta diferente responde `409`.
- [ ] O cenário `confirmacao_perdida` liquida a peça na primeira tentativa, salva a entrega e responde `504`; o reenvio do mesmo pagamento devolve `200` com apenas uma cobrança.
- [ ] A verificação e a liquidação suportam troca de facilitador por configuração (`http` com failover primário/secundário e `memoria` para testes).

## Decisões de implementação

- O serviço é construído em TypeScript com Hono (mesmo padrão de `api/`), executável tanto localmente quanto em AWS Lambda.
- Um único serviço de referência representa os fornecedores fictícios do catálogo (`forn-manutencao` e `forn-rolamentos`), resolvendo o endereço recebedor de cada fornecedor por configuração de ambiente ao montar o requisito `402`.
- A troca de cenário da demonstração (`reparo_concluido`, `compra_bloqueada`, `confirmacao_perdida`) é feita por invocação direta (`changeCenarioDemonstracao`), sem rota HTTP pública (ADR 0016).
- O `vendedor` nunca recebe `chaveCompra`, `chamadoId` nem `empresaId`, e não expõe `GET /entregas/{identificador}` (ADR 0009).
- A verificação/liquidação x402 é isolada atrás da porta `FacilitadorX402` com failover entre facilitadores HTTP (`X402_FACILITADOR_URL` e `X402_FACILITADOR_URL_SECUNDARIO`) ou modo `memoria` (ADR 0007).
- Entregas confirmadas são guardadas em repositório indexado por `payment-identifier` com implementação em memória (local/testes) e DynamoDB (AWS).

## Decisões de teste

- Testes unitários cobrindo catálogo, filtros, expiração de oferta, construção do `402`, recusa de pagamento inválido, failover HTTP, modo `memoria`, idempotência por `payment-identifier`, conflito `409` e simulação do cenário `confirmacao_perdida`.
- Testes de contrato validando todas as respostas (`oferta`, `lista-ofertas`, `entrega`, `cenario-demonstracao`) contra os esquemas e exemplos de `contratos/`.
- Verificação manual documentada na AWS com uma cobrança real em USDC de teste na Base Sepolia.

## Fora de escopo

Verificação de mandatos AP2, controle de orçamento da fábrica, assinatura com a carteira do comprador e autenticação Cognito de usuários da fábrica (responsabilidades de `mandatos`, `pagamentos` e `api`).
