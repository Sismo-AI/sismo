# Evidência — Prova Real do Bedrock Knowledge Bases com S3 Vectors (#32)

Data: `2026-12-30`
Região: `us-east-1`
Modelo de embedding: `amazon.titan-embed-text-v2:0` (`dim=1024`, distância `cosine`)
Estratégia de ingestão: **1 arquivo por página** (`chunkingStrategy: NONE`) com sidecar `.metadata.json`, conforme proposto no ADR `0008`.

## Resumo

A prova **passou em 3/3 consultas**. O Bedrock Knowledge Bases com **S3 Vectors** indexou as três páginas fictícias do `manual-m204.pdf` com seus arquivos de metadados (`numberOfDocumentsScanned: 3`, `numberOfMetadataDocumentsScanned: 3`, `numberOfNewDocumentsIndexed: 3`, `numberOfDocumentsFailed: 0`), retornou o trecho esperado no topo (`retrievalResults[0]`) com `score >= 0.80` e preservou `documento`, `maquinaId` e `pagina` exatos.

## Descobertas relevantes para o adaptador da #23

1. **`x-amz-bedrock-kb-document-page-number` veio `null`** e **`x-amz-bedrock-kb-source-uri` não foi retornado** em `metadata` para arquivos Markdown com `chunkingStrategy: NONE` (`chaves_metadata`: `documento`, `maquinaId`, `pagina`, `x-amz-bedrock-kb-chunk-id`, `x-amz-bedrock-kb-data-source-id`, `x-amz-bedrock-kb-source-file-modality`).
2. **Os campos do sidecar `.metadata.json` são preservados** (`documento`, `maquinaId` e `pagina`). O número inteiro `pagina` é devolvido pelo serviço como **float** (`3.0`, `8.0`, `12.0`).
3. O adaptador `RagBedrockKnowledgeBase` implementado na `#23` já cobre esse comportamento: faz fallback para `metadata["documento"]` e `metadata["pagina"]`, converte floats inteiros (`12.0` → `12`) e filtra por `metadata["maquinaId"]`.
4. Ao criar o índice no S3 Vectors, foi configurado `metadataConfiguration.nonFilterableMetadataKeys = ["AMAZON_BEDROCK_TEXT", "AMAZON_BEDROCK_METADATA"]`, permitindo a ingestão sem estourar o limite de metadados filtráveis.

## Resultados das 3 consultas (`bedrock-agent-runtime:Retrieve`)

| Página esperada | Pergunta | Status | `documento` | `maquinaId` | `pagina` (metadata) | `x-amz-bedrock-kb-document-page-number` | `score` | Início do trecho retornado |
|---:|---|---:|---|---|---:|---|---:|---|
| 3 | Qual é o limite normal de vibração em mm/s RMS da Zona C e Zona D na ISO 20816-3 para o motor M-204? | OK | `manual-m204.pdf` | `maq-m204` | `3.0` | `null` | `0.9081` | `# Zonas de Severidade de Vibração — ISO 20816-3 Grupo 2 (Motor M-204) ...` |
| 8 | O que fazer quando há parafuso de fixação da base solto em 1x RPM ou pico na rampa do inversor? | OK | `manual-m204.pdf` | `maq-m204` | `8.0` | `null` | `0.8558` | `# Causas Não-Rolantes: Folga de Fixação e Rampa Transitória de Inversor (Motor M-204) ...` |
| 12 | Qual kit de rolamento homologado deve ser usado em fadiga BPFO ou BPFI com picos acima de 1 kHz? | OK | `manual-m204.pdf` | `maq-m204` | `12.0` | `null` | `0.8038` | `# Fadiga por Contato Rolante BPFO/BPFI e Lubrificação do Mancal (Motor M-204) ...` |

## Recursos temporários e limpeza

Todos os recursos temporários foram criados com identificadores mascarados neste documento (`<CONTA_AWS>`, `<KB_ID>`, `<DS_ID>`, `<BUCKET_ORIGEM>`, `<BUCKET_VETORES>`, `<INDICE_VETORES>`, `<ROLE_IAM>`).

Na primeira execução, o script encerrou a limpeza antes da exclusão assíncrona da Knowledge Base terminar (`DELETE_UNSUCCESSFUL` por ausência de `dataDeletionPolicy: RETAIN` antes da remoção do índice vetorial e da role IAM). O achado foi corrigido:

- A fonte de dados órfã foi atualizada para `dataDeletionPolicy: RETAIN`, a Knowledge Base foi removida e uma nova listagem na conta confirmou **0 recursos `sismo-prova-rag-*` restantes** em Bedrock Knowledge Bases, S3 Vectors, S3 e IAM.
- O script `run_prova_rag.py` passou a criar o Data Source com `dataDeletionPolicy: RETAIN`, aguardar `ResourceNotFoundException` em `get_knowledge_base` antes de remover índice/bucket/role e retornar código de saída diferente de zero se qualquer remoção falhar (ignorando apenas códigos de recurso já inexistente).

## Como reproduzir

```powershell
$script = "agente/provas/rag/run_prova_rag.py"
$estado = "<caminho-fora-do-repo>/estado-prova-rag.json"

uv run --with boto3 python $script criar --perfil <PERFIL_AWS> --regiao us-east-1 --estado $estado
uv run --with boto3 python $script consultar --perfil <PERFIL_AWS> --regiao us-east-1 --estado $estado
uv run --with boto3 python $script limpar --perfil <PERFIL_AWS> --regiao us-east-1 --estado $estado
```

Os arquivos de entrada e seus sidecars estão em `agente/provas/rag/`:
- `pagina-03.md` e `pagina-03.md.metadata.json`
- `pagina-08.md` e `pagina-08.md.metadata.json`
- `pagina-12.md` e `pagina-12.md.metadata.json`

## Conclusão

Nas 3 perguntas testadas (todas próximas ao texto das páginas 3, 8 e 12), o **Bedrock Knowledge Bases + S3 Vectors** com **1 arquivo por página + sidecar `.metadata.json`** preservou `documento`, `maquinaId` e `pagina` exatos para auditoria no contrato `evento-chamado.schema.json`. Como a prova não incluiu perguntas fora do assunto, a calibração do limiar `0.65` ainda precisa ser validada em um teste complementar. Recomenda-se manter a regra da `#23` de indexar `documento`, `maquinaId` e `pagina` explicitamente nos sidecars em vez de depender de `x-amz-bedrock-kb-document-page-number`.
