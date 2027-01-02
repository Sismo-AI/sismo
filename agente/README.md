# Sismo — Agente de Manutenção (`agente/`)

Serviço em Python 3.12 (`uv`, `strands-agents`, `starlette` e `uvicorn`) empacotado em container `linux/arm64` para o **Bedrock AgentCore**.

## Arquitetura

- **RAG paginado (`sismo_agente.manual`):** consulta o manual técnico `manual-m204.json` via Bedrock Knowledge Bases (`RagBedrockKnowledgeBase`) com contingência local (`RagLocalPaginado`).
- **Motor determinístico (`sismo_agente.decisao`):** Python puro com aritmética inteira em centavos, conferência da peça no trecho do manual, janela de domingo no fuso `America/Sao_Paulo`, sequenciamento rígido `peça <= atendimento <= falha`, `contaDecisao` e proteção contra texto externo.
- **Orquestrador e estado (`sismo_agente.orquestrador`):** coordena `alerta`, os 6 motivos de `retomada-chamado` e `mensagem-chat` (cache idempotente por `(empresaId, chamadoId, mensagemId)`). O modelo Strands apenas redige respostas de chat e nunca decide dinheiro, limites, destinatários ou aprovações.
- **Clientes e validação (`sismo_agente.clientes`):** valida todos os payloads contra os 37 JSON Schemas embarcados em `src/sismo_agente/schemas/` (com `date-time` real e prefixo `chamadoId:`).
- **Entrypoint AgentCore (`sismo_agente.entrypoint`):**
  - `GET /ping` → `200 {"status": "Healthy"}`
  - `POST /invocations` → recebe `chamada-agente.schema.json`:
    - `tipo: "retomada"` → valida e responde `202 {"aceito": true}` imediatamente, processando em segundo plano e marcando `eventoId` como concluído apenas ao final.
    - `tipo: "alerta"` → executa leitura prévia no sensor, consulta o manual, compra diagnóstico e segue trava sequencial peça → técnico.
    - `tipo: "chat"` → responde de forma síncrona no formato `resposta-chat.schema.json`.

## Variáveis de ambiente

Veja [`agente/.env.example`](.env.example). Nenhuma chave privada ou segredo deve ser colocado em `.env`, código ou log.

| Variável | Descrição |
| --- | --- |
| `AWS_REGION` | Região AWS (`us-east-1`). |
| `BEDROCK_MODEL_ID` | Modelo Bedrock usado pelo Strands na redação do chat. |
| `BEDROCK_KNOWLEDGE_BASE_ID` | ID do Knowledge Base (opcional; se ausente usa o manual local). |
| `MANUAL_CAMINHO_LOCAL` | Caminho do `manual-m204.json` (`/app/dados/manual-m204.json` no container). |
| `RAG_CONFIANCA_MINIMA` | Pontuação mínima do RAG (`0.65`). |
| `VENDEDOR_URL` | URL base HTTP do serviço `vendedor`. |
| `PAGAMENTOS_FUNCAO_COMPRAR` | Nome/ARN da Lambda `pagamentos` (ADR 0016). |
| `SENSOR_FUNCAO_LER_MEDIDA` | Nome/ARN da Lambda `sensor` (ADR 0016). |
| `HISTORICO_TABELA` | Tabela DynamoDB única do histórico (ADR 0011). |
| `AGENTE_TABELA_ESTADO` | Tabela DynamoDB própria de estado e cache do chat. |
| `HOST` / `PORT` | Endereço e porta do servidor HTTP (`0.0.0.0:8080`). |

## Executar testes e verificações

```powershell
Set-Location agente
uv lock --check
uv sync --locked
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest
```

## Build do container ARM64

```powershell
docker build --platform linux/arm64 -t agente-sismo:ci agente
```
