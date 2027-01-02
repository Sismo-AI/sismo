# Sismo — Serviço Vendedor (`vendedor/`)

Serviço HTTP do vendedor compatível com **x402 v2** (rede `eip155:84532`, Base Sepolia, USDC de teste). Expõe catálogo de ofertas e cobrança de compras para o agente comprador, com entrega idempotente via extensão `payment-identifier` (ADR 0009) e troca de cenário de demonstração exclusivamente por invocação direta na AWS Lambda (ADR 0016).

## Rotas públicas (API Gateway HTTP API v2 / Function URL)

O gatilho HTTP público na AWS deve ser exclusivamente API Gateway HTTP API v2 ou Lambda Function URL (eventos com `requestContext.http`).

| Método | Rota                         | Descrição                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/saude`                     | Verificação de saúde do serviço (`{ "estado": "ok" }`).                                                                                                                                                                                                                                                                                                                       |
| `GET`  | `/ofertas`                   | Lista ofertas vigentes (filtros opcionais `tipo` e `codigoPeca`). Não expõe `payTo`.                                                                                                                                                                                                                                                                                          |
| `GET`  | `/ofertas/:ofertaId`         | Detalha uma oferta específica.                                                                                                                                                                                                                                                                                                                                                |
| `POST` | `/ofertas/:ofertaId/comprar` | Inicia ou conclui compra via x402 v2 (`402` com `PAYMENT-REQUIRED` sem pagamento válido; `200` com `PAYMENT-RESPONSE` e entrega válida em `entrega.schema.json`; `409` se o mesmo `payment-identifier` for reutilizado com oferta/envelope diferente; `410` se expirada; `503` se facilitadores indisponíveis; `504` na primeira tentativa de peça em `confirmacao_perdida`). |

> Não existem rotas públicas `GET /entregas/:id` nem `POST /simulacao/cenario`. O serviço também nunca recebe `chaveCompra`, `chamadoId` ou `empresaId`.

## Extensão `payment-identifier` (x402 v2)

As respostas `402` incluem a extensão obrigatória:

```json
"extensions": {
  "payment-identifier": {
    "info": { "required": true }
  }
}
```

O comprador envia o mesmo identificador (16 a 128 caracteres) em `payment-signature` nas repetições da mesma compra. O vendedor serializa compras com o mesmo identificador, grava pagamento e comprovante de forma atômica e devolve a mesma entrega e o mesmo `PAYMENT-RESPONSE` nas repetições idênticas.

## Invocação direta de cenário (`cenario-demonstracao`)

Conforme ADR 0016, a troca de cenário **não** é publicada como rota HTTP. Quando o handler Lambda (`src/handler.ts`) recebe um evento JSON sem `requestContext.http`:

- Requer `VENDEDOR_DEMONSTRACAO_ATIVA=true`. Caso contrário retorna `{ ok: false, erro: "demonstracao_desativada", ... }`.
- Valida o payload contra `contratos/schemas/cenario-demonstracao.schema.json` (`reparo_concluido` | `compra_bloqueada` | `confirmacao_perdida`).
- Persiste no repositório (DynamoDB quando `VENDEDOR_TABELA_DADOS` está configurada) e retorna `{ "cenario": "..." }`.

## Variáveis de ambiente (`.env.example`)

| Variável                             | Descrição                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `VENDEDOR_TABELA_DADOS`              | Nome da tabela DynamoDB. Se vazia, usa memória (apenas desenvolvimento local).                                                |
| `VENDEDOR_DEMONSTRACAO_ATIVA`        | `true` para habilitar troca direta de cenário; qualquer outro valor desativa.                                                 |
| `VENDEDOR_PORTA`                     | Porta do servidor local (`server.ts`, padrão `3001`).                                                                         |
| `VENDEDOR_PERFIL_LAUDO`              | Perfil do laudo de diagnóstico (`falha_5_dias`, `falha_1_dia`, `parafuso_solto`, `rampa_transitoria`, `diagnostico_incerto`). |
| `X402_FACILITADOR_MODO`              | `http` (produção/testnet) ou `memoria` (testes/dev local). Obrigatória.                                                       |
| `X402_FACILITADOR_URL`               | URL do facilitador x402 primário (obrigatória quando `modo=http`).                                                            |
| `X402_FACILITADOR_URL_SECUNDARIO`    | URL opcional de failover HTTP quando o primário sofre erro de rede, timeout ou `5xx`.                                         |
| `X402_FACILITADOR_TIMEOUT_MS`        | Timeout em milissegundos por tentativa ao facilitador HTTP.                                                                   |
| `VENDEDOR_RECEBEDOR_FORN_MANUTENCAO` | Endereço EVM (`0x...`) do fornecedor `forn-manutencao`. Obrigatória.                                                          |
| `VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS` | Endereço EVM (`0x...`) do fornecedor `forn-rolamentos`. Obrigatória.                                                          |

## Tabela DynamoDB (`infra/`)

Tabela única apontada por `VENDEDOR_TABELA_DADOS`, com partition key `pk` (`S`):

- `CONFIG#CENARIO_DEMONSTRACAO` — cenário ativo da demonstração compartilhado entre instâncias da Lambda.
- `PAGAMENTO#<identificadorPagamento>` — registro idempotente da compra (criado com `attribute_not_exists(pk)`).
- `COMP#<comprovanteId>` — item de comprovante gravado atomicamente junto ao pagamento via `TransactWriteCommand`.

## Execução local e verificações

```bash
cd vendedor
npm ci --ignore-scripts
npm run format:check
npm run lint
npm run typecheck
npm test
```

Para subir o servidor HTTP local (preencha as variáveis a partir de `.env.example`):

```bash
node src/server.ts
```
