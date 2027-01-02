# Plano técnico — Sensor

Cada tarefa vira um PR para a `develop`. O sensor não muda `contratos/` nem `infra/`.

| # | Tarefa | Arquivos | Depende de |
|---|---|---|---|
| 1 | Spec e plano | `specs/03-sensor/` | — |
| 2 | Simulador e detecção | `sensor/`, `.github/dependabot.yml` | — |
| 3 | Comandos, estado e envio do alerta | `sensor/` | 2 |
| 4 | Etapas no histórico (#98) | `sensor/` | 3 e #35 |
| 5 | Última hora e resposta de erro das consultas (#99) | `sensor/`, `contratos/` | 4 e #46 |

## Tarefa 2 — Simulador e detecção

Código sem AWS, testado no computador e no GitHub Actions.

| Arquivo | O que faz |
|---|---|
| `sensor/package.json` e configurações | Mesmos comandos e versões de `contratos/`: `format:check`, `lint`, `typecheck` e `test` |
| `sensor/src/configuracao.ts` | Os valores da tabela da spec, em um só lugar |
| `sensor/src/tipos.ts` | Leitura, alerta e estado da máquina |
| `sensor/src/simulate-leituras.ts` | Cria uma leitura normal, uma de falha ou a sequência de quatro |
| `sensor/src/detect-falha.ts` | Diz se a sequência indica falha |
| `sensor/src/create-alerta.ts` | Monta o alerta a partir da última leitura |
| `sensor/test/` | Regras, bordas e formatos de `contratos/` |
| `sensor/README.md` | Como rodar e de onde vem cada valor, com aviso de dados simulados |
| `.github/dependabot.yml` | Acrescenta a pasta `sensor` |

O relógio e os identificadores chegam como parâmetros, para os testes serem repetíveis. Os testes leem os esquemas JSON de `contratos/`; o código do pacote não importa nada de lá.

## Tarefa 3 — Comandos, estado e envio do alerta

Duas Lambdas internas, com permissões separadas: `comando` (simular falha e normalizar, chamada só pela `api`) e `leitura` (medida atual, chamada pela `api` e pelo `agente`).

- **Estado:** uma linha por máquina no DynamoDB, com situação, chamado, alerta e se o envio terminou.
- **Simular falha:** grava o estado só se a máquina estiver normal, envia o alerta e marca o envio, com a condição de o `chamadoId` ainda ser o mesmo. Se já houver falha sem envio concluído, repete o mesmo alerta. O envio é reservado por 30 segundos, para cliques simultâneos enviarem um só alerta. Por isso, o tempo limite da Lambda de comando precisa ser menor que 30 segundos.
- **Normalizar:** volta a máquina ao normal e libera uma nova falha. Se o alerta ainda não foi enviado, descarta e registra o motivo. A mudança só vale se o `chamadoId` ainda for o mesmo.
- **Ler:** monta a leitura a partir do estado.
- **Fila:** endereço em `ALERTAS_FILA_URL`, combinado com a frente 2.

A tabela, as Lambdas e as permissões são criadas pela frente 2 em `infra/`.

## Tarefa 4 — Etapas no histórico

- Abrir uma falha grava a etapa `alerta`. Normalizar grava a etapa `normalizacao`.
- O estado da máquina e a etapa entram em uma única transação do DynamoDB. Se o histórico estiver fora do ar, o comando falha e nada muda.
- Cada etapa é gravada com a condição de ainda não existir, na tabela descrita no plano da frente 6. A coluna de ordenação se chama `ordem`, nome a confirmar com as frentes 2 e 6.

## Tarefa 5 — Última hora e resposta de erro

- O estado guarda quando cada falha começou e terminou na última hora. O sensor monta as leituras a partir disso, uma a cada 30 segundos.
- As leituras de uma falha anteriores ao fim da falha passada não aparecem, para não misturar os dois períodos.
- Uma terceira Lambda, só para a `api`, responde `lista-leituras`.
- `recusa-consulta` entra em `contratos/` como resposta de erro das duas consultas.

## IoT Core

Se for escolhido, as leituras chegam por ele e passam pela mesma detecção. A tarefa 2 não muda. A tarefa 3 ganha a janela das últimas leituras, se cada mensagem trouxer só uma.
