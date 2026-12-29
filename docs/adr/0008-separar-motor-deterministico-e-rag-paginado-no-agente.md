# 0008 — Separar motor determinístico de decisão e RAG paginado da orquestração Strands

Status: proposta

Data: 2026-12-29

## Contexto

O agente usa `strands-agents` no Bedrock AgentCore para investigar alertas, consultar o manual e explicar decisões, mas precisa obedecer a duas exigências rígidas: a decisão econômica deve mudar de forma previsível conforme os cinco cenários do projeto sem permitir escalada de permissão via prompt, e toda consulta ao manual deve registrar documento e número da página (`evento-chamado.schema.json`).

## Decisão

- Toda escolha de compra (comparação entre custo de parada e frete expresso, aproveitamento da parada de domingo, descarte por parafuso solto, bloqueio por confiança insuficiente do RAG ou do diagnóstico e montagem dos IDs de `pedido-compra`) é calculada por uma função determinística em Python puro. O modelo Strands orquestra a investigação e redige o resumo contextual, mas não pode sobrescrever a decisão nem injetar valor ou destinatário.
- O manual fictício do motor `M-204` é armazenado pré-dividido por página com metadado explícito (`documento`, `pagina`), acessado pela porta `RepositorioManual` com adaptador local paginado (testes/fallback) e adaptador para Bedrock Knowledge Bases.

## Alternativas consideradas

- **Deixar o cálculo econômico e a escolha de oferta apenas no prompt do LLM:** sujeito a variação não determinística e vulnerável a prompt injection no chat ou em textos externos.
- **Indexar o PDF inteiro sem metadado por página:** pode omitir o número exato da página exigido pelo contrato `evento-chamado`.

## Consequências

- Os cinco cenários de decisão e a resistência a prompt injection são 100% testáveis em CI sem chamadas ao Bedrock.
- Mesmo se o Knowledge Bases não retornar metadado nativo de página do PDF, a indexação de um documento/chunk por página preserva a página exata.
