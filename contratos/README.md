# Contratos

Formatos trocados entre os serviços, em JSON Schema (2020-12). Estado: **aceitos** ([ADR 0006](../docs/adr/0006-definir-formatos-e-dono-de-cada-dado.md)).

## Quem envia o quê

| Operação                    | De → para                 | Entrada              | Saída                   |
| --------------------------- | ------------------------- | -------------------- | ----------------------- |
| Criar autorização           | `api` → `mandatos`        | `pedido-autorizacao` | `autorizacao`           |
| Revogar autorização         | `api` → `mandatos`        | `pedido-revogacao`   | `autorizacao`           |
| Simular falha ou normalizar | `api` → `sensor`          | `comando-sensor`     |                         |
| Ler a medida atual          | `agente` → `sensor`       | `maquinaId`          | `leitura`               |
| Alerta (fila SQS)           | `sensor` → `agente`       | `alerta`             |                         |
| Listar ofertas              | `agente` → `vendedor`     | código da peça       | `lista-ofertas`         |
| Consultar uma oferta        | `pagamentos` → `vendedor` | `ofertaId`           | `oferta`                |
| Comprar                     | `agente` → `pagamentos`   | `pedido-compra`      | `resultado-compra`      |
| Verificar compra            | `pagamentos` → `mandatos` | `pedido-verificacao` | `decisao-verificacao`   |
| Pagar (x402)                | `pagamentos` → `vendedor` | `ofertaId`           | `402`, depois `entrega` |
| Listar aprovações           | `api` → `mandatos`        | `empresaId`          | `lista-aprovacoes`      |
| Aprovar ou recusar          | `api` → `mandatos`        | `decisao-aprovacao`  | `aprovacao`             |
| Retomar compra aprovada     | `api` → `pagamentos`      | `pedido-retomada`    | `resultado-compra`      |
| Registrar etapa             | todos → histórico         | `evento-chamado`     |                         |

O transporte entre os serviços (invocação direta ou HTTP) fica com a frente 2. O `vendedor` é sempre HTTP, por causa do x402.

## Regras que o esquema não cobre

Cada serviço precisa testar estas regras no próprio código:

- `empresaId`, `usuarioId`, `maquinaId` e `chamadoId` são preenchidos pelo código, nunca pelo modelo. Em rotas da `api`, `empresaId` e `usuarioId` vêm do token do Cognito.
- `pagamentos` busca o preço em `GET /ofertas/{ofertaId}`. O preço que o agente viu não é usado.
- O endereço que recebe o pagamento vem do cadastro de fornecedores em `pagamentos`, nunca da oferta nem do `402`.
- A chave da compra é `chamadoId:tipo`, montada por `pagamentos`. Com uma compra `confirmada`, `pendente` ou `aguardando_aprovacao`, repetir o pedido devolve o mesmo resultado. Depois de `recusada`, pode tentar de novo.
- `orcamentoTotalCentavos` é maior ou igual a `limitePorCompraCentavos`, e `validaAte` está no futuro.
- Dinheiro é inteiro, em centavos. Na escala da demonstração (R$ 1.000 = 0,10 USDC), `valorUsdcAtomico` é o mesmo número de `valorCentavos`.
- `mandatoFechado` não vai para log, histórico nem resposta ao agente.

## Exemplos

`exemplos/<formato>/valido-*.json` servem de resposta simulada para cada frente trabalhar sem esperar as outras. Os `invalido-*.json` mostram o que precisa ser recusado.

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```

## Mudar um formato

Avise a equipe, altere o esquema e os exemplos, atualize quem envia e quem recebe no mesmo PR e peça revisão de uma pessoa de cada lado.
