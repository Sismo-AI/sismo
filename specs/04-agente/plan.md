# Plano técnico — Agente e manual

1. **Bootstrap Python/`uv`, manual paginado `M-204` e RAG (#23):** estrutura `agente/` com `pyproject.toml`, `uv.lock`, `ruff`, `mypy`, `pytest`, base paginada do `manual-m204.pdf`, porta `RepositorioManual` com adaptadores `RagLocal` e `RagBedrockKnowledgeBase`, e inclusão de `/agente` em `.github/dependabot.yml`.
2. **Motor de decisão determinístico e explicação (#24):** módulo puro `sismo_agente.decisao` com parâmetros econômicos da máquina (`R$ 8.000/h` de parada, janela de domingo, limiares de confiança), avaliação das 5 situações e blindagem contra escalada via chat/conteúdo externo.
3. **Orquestrador Strands, clientes HTTP e máquina de compras com trava (#25):** portas e adaptadores para `vendedor`, `pagamentos`, `sensor` e `evento-chamado`, integração com `strands-agents` (`BEDROCK_MODEL_ID` por env + stub de testes) e encadeamento `diagnostico` → `peca` → `tecnico` → `leitura` validado contra `contratos/`.
4. **Entrypoint AgentCore, `Dockerfile` ARM64 e documentação (#26):** servidor HTTP (`POST /invocations` para `alerta` e `chat`, `GET /ping`), `agente/Dockerfile` (`linux/arm64`) validado pelo CI e `agente/README.md`.
