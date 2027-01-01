# Método de trabalho

O **AI-PDLC** orienta o que construir e por quê. O **AI-DLC** orienta como construir. Nos dois, **a IA conduz o trabalho e as pessoas decidem**.

## 1. Do problema à entrega

| Etapa | Método | O que acontece | Onde fica |
|---|---|---|---|
| Descobrir | AI-PDLC | Entender o cliente, o problema e as alternativas | `README.md` |
| Definir | AI-PDLC | Escolher KPI, escopo e cenários | `README.md` |
| Inception | AI-DLC | Resolver dúvidas e escrever a spec de cada frente | `specs/`, `docs/adr/` e issues |
| Construction | AI-DLC | Implementar, testar e revisar | Código e PRs |
| Operations | AI-DLC | Publicar, observar e reunir evidências | `infra/` e `docs/evidencias/` |
| Medir | AI-PDLC | Comparar o KPI e decidir o próximo passo | `kpi/` e `README.md` |

## 2. Organização

| Termo | O que é | No GitHub |
|---|---|---|
| **Frente** | Parte que pode ser entregue de forma independente (a unidade de trabalho do AI-DLC) | Issue com a label `unidade-de-trabalho` |
| **Tarefa** | Passo concreto, entregue em um PR | Sub-issue com a label `tarefa` |
| **Bolt** | Ciclo curto, de um a dois dias | Campo `Bolt` no quadro |

Frentes, divisão e calendário estão no [`README.md`](../README.md#10-como-trabalhamos).

## 3. Ciclo de uma frente

1. **`grilling`:** a IA pergunta, com uma recomendação para cada dúvida, até não sobrar decisão escondida.
2. **`to-spec`:** as respostas viram `specs/<NN>-<slug>/spec.md` e `plan.md`; as tarefas viram sub-issues.
3. **Aprovação:** a pessoa responsável e a PO aprovam a spec.
4. **`pegar-tarefa`:** o agente reserva a tarefa e os arquivos dela.
5. **Implementação:** uma tarefa por vez, com plano aprovado e testes.
6. **`pr-review`:** convenções, arquitetura, segurança e fidelidade à spec. Toda correção volta aos dois revisores, quantas rodadas forem preciso.
7. **PR:** com os dois revisores liberando a mesma versão, o agente abre o PR. Se ele mudar depois de aberto, por correção ou por atualização com a `develop`, os dois revisam de novo antes do merge.
8. **Merge na `develop`:** o agente do dono faz o merge quando as verificações passam. Em `mandatos` e `pagamentos`, um colega também revisa.
9. **Merge na `main`:** a `develop` aprovada vai para a `main` em outro PR.

## 4. Esteira dos agentes

```mermaid
flowchart TD
  L["Lista as tarefas"] --> E{"Arquivos livres?"}
  E -- não --> L
  E -- sim --> R["Reserva a tarefa e os arquivos"]
  R --> T["Planeja, implementa e testa"]
  T --> D{"Os dois revisores liberam?"}
  D -- "não: corrige e revisa de novo" --> T
  D -- sim --> P["Abre o PR"]
  P --> C{"Verificações passam?<br/>Colega aprova, se for pagamento"}
  C -- não --> T
  C -- sim --> M["Merge na develop"]
  M --> S["Arquivos liberados"]
  M --> V{"Develop aprovada?"}
  V -- sim --> N["Merge na main"]
```

### Quem aprova

| Ação | Quem aprova |
|---|---|
| Enviar a branch e abrir o PR | **Os dois revisores**, sem nenhum bloqueio na versão final |
| Merge na `develop` | **Agente do dono**, no commit que os dois revisores liberaram e com as verificações passando |
| Merge na `develop` de `mandatos` ou `pagamentos` | O mesmo, mais **outra pessoa da equipe**, pela página do GitHub |
| Levar a `develop` para a `main` | **Outra pessoa da equipe**, em um PR aberto quando a PO decidir |
| Publicar na AWS | **PO** (será configurado na frente 2) |

A guarda do Claude Code continua pedindo confirmação nos comandos de envio, de abertura e de merge de PR.

A PO tirou a aprovação obrigatória da `develop` em 2027-01-01, para cumprir o prazo da entrega. O risco aceito: um erro que os dois revisores e os testes não virem chega à `develop`. Ele ainda precisa passar por uma pessoa para chegar à `main`.

### Como a issue mostra o que está em uso

- A tarefa lista os arquivos na seção `Arquivos`.
- Quem pega vira responsável, e o agente comenta "Em andamento".
- Antes de pegar outra, o agente compara os arquivos dela com os das tarefas em andamento.
- Se dois tentarem juntos, vale o comentário mais antigo.
- O merge na `develop` fecha a issue e libera os arquivos.

### Comandos

| Comando | O que faz |
|---|---|
| `node scripts/tarefa.mjs listar` | Mostra o que está livre, em uso ou esperando |
| `node scripts/tarefa.mjs pegar 12` | Reserva a tarefa #12 |
| `node scripts/tarefa.mjs ampliar web/a.tsx` | Acrescenta um arquivo, se estiver livre |
| `node scripts/tarefa.mjs soltar 12` | Desiste da tarefa; pede aprovação |

A PO pode liberar uma tarefa abandonada com `soltar 12 --forcar`.

### Preparar o repositório, uma única vez

Com a `develop` criada e definida como branch padrão, nesta ordem:

1. `scripts/apply-ruleset.sh Sismo-AI/sismo` protege a `develop` e a `main`.
2. Cada pessoa instala Node 24 e `gh`, entra com a própria conta e aceita as configurações do projeto ao abrir o Claude Code.

### O que cada barreira cobre

| Barreira | Onde | Limite |
|---|---|---|
| Reserva única | GitHub | Depende de a tarefa listar os arquivos certos |
| Guarda de edição e publicação | Claude Code | Não reconhece toda forma de comando no terminal |
| Verificação `reserva` | PR | Obrigatória só depois do passo 1 |
| Revisão de um colega em `mandatos` e `pagamentos` | Combinado da equipe | O GitHub não obriga. Só funciona se ninguém compartilhar a conta |
| Aprovação para a `main` | GitHub | Só funciona se ninguém compartilhar a conta |

### Branches

| Branch | Recebe | Como entra |
|---|---|---|
| `<tipo>/<número>-<descricao>` | O trabalho de uma tarefa | Commits do agente |
| `develop` | Branches de tarefa | PR liberado pelos dois revisores, com *Squash and merge* |
| `main` | Só a `develop` | PR aprovado, com *Create a merge commit* |

A `develop` é a branch padrão porque o GitHub só fecha a issue quando o merge entra na branch padrão. O PR para a `main` usa merge commit para as duas não divergirem.

### Verificações de cada PR

| Verificação | O que confere |
|---|---|
| `reserva` | O PR só mexe nos arquivos da própria tarefa |
| `testes` | As regras da esteira continuam funcionando |
| `quality` | Formato, lint, tipos e testes de cada pacote, imagem do agente e CDK |
| `semgrep` | Código inseguro, chave privada no código e assinatura em log |
| `secrets` | Senhas e chaves em todo o histórico |
| `workflows` | Segurança das próprias esteiras |
| `dependency-review` | Dependências com falha grave conhecida |
| `pr-title` | Título no formato `tipo(escopo): descrição` |

Todas são obrigatórias. `codeql` e `pr-size` também rodam, mas não impedem o merge.

Um pacote entra na verificação quando ganha `package.json` ou `pyproject.toml`. Pacotes Node precisam dos comandos `format:check`, `lint`, `typecheck` e `test`; os de Python usam `ruff`, `mypy` e `pytest`. Ao criar um pacote, inclua a pasta em `.github/dependabot.yml`.

## 5. Quadro

| Estado | Significa |
|---|---|
| `Todo` | Ainda não começou |
| `In Progress` | Plano aprovado e branch criada |
| `In Review` | PR aberto |
| `Done` | Merge na `develop`, com testes e documentação |

## 6. O que sempre passa por uma pessoa

- Problema, KPI, escopo e cenários.
- Spec de cada frente e plano de cada tarefa.
- Decisões de arquitetura.
- Revisão de PR que muda `mandatos` ou `pagamentos`.
- PR da `develop` para a `main`.
- Publicação e comandos que mudam a AWS.

## 7. Mudança de formato entre serviços

1. Avise a equipe e altere o arquivo em `contratos/`.
2. Atualize quem envia e quem recebe no mesmo PR.
3. Marque como revisora uma pessoa de cada lado. O merge não espera por ela: se alguém discordar depois, o ajuste vai em outro PR.

## Referências

- [AWS, AI-DLC](https://aws.amazon.com/blogs/devops/ai-driven-development-life-cycle/)
- [AWS, AI-PDLC](https://aws.amazon.com/blogs/machine-learning/accelerating-product-development-with-ai-driven-lifecycle-management-ai-pdlc-in-aws-quick/)
