# Sensor

Simula a vibração do motor M-204 e percebe quando ela sai do normal. **Todos os dados são simulados:** não há sensor físico, e a máquina e o manual são fictícios.

Estado: simulador, detecção, comandos, leitura, histórico e última hora prontos no código. As tabelas, as Lambdas e as permissões na AWS ficam com a frente 2 ([plano](../specs/03-sensor/plan.md)).

## Como funciona

1. `simulateLeituraNormal` cria uma leitura de máquina saudável. `simulateFalha` cria quatro leituras altas, uma a cada 5 segundos.
2. `detectFalha` procura leituras altas seguidas até a mais recente.
3. `registerLeituras` abre um alerta por falha. Outro só abre depois de `normalizeMaquina`.

O código não usa relógio nem sorteio: o horário e os identificadores vêm de quem chama.

## Lambdas

| Lambda      | Arquivo                      | Quem chama       | Entrada                             | Resposta                                               |
| ----------- | ---------------------------- | ---------------- | ----------------------------------- | ------------------------------------------------------ |
| Comando     | `src/handler-comando.ts`     | `api`            | `comando-sensor`, de `contratos/`   | `resultado-comando`, de `contratos/`                   |
| Leitura     | `src/handler-leitura.ts`     | `api` e `agente` | `consulta-maquina`, de `contratos/` | `leitura` ou `recusa-consulta`, de `contratos/`        |
| Última hora | `src/handler-ultima-hora.ts` | `api`            | `consulta-maquina`, de `contratos/` | `lista-leituras` ou `recusa-consulta`, de `contratos/` |

| Resposta do comando                       | Significa                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `alerta_enviado`                          | O alerta chegou à fila                                                                         |
| `alerta_ja_enviado`                       | A falha já estava aberta, e nada foi enviado de novo                                           |
| `normalizada`, `ja_normal`                | A máquina está normal                                                                          |
| `envio_falhou`                            | A falha está gravada, mas a fila não confirmou o alerta. Repetir "simular falha" envia o mesmo |
| `estado_mudou`                            | Outro comando chegou junto, ou outro clique ainda está enviando este alerta. Pode repetir      |
| `pedido_invalido`, `maquina_desconhecida` | Nada mudou. Máquina de outra empresa também recebe `maquina_desconhecida`                      |

| Variável                | Lambda  | O que é                                                             |
| ----------------------- | ------- | ------------------------------------------------------------------- |
| `ESTADO_TABELA_NOME`    | As três | Tabela do DynamoDB com partição `empresaId` e ordenação `maquinaId` |
| `ALERTAS_FILA_URL`      | Comando | Endereço da fila de alertas                                         |
| `HISTORICO_TABELA_NOME` | Comando | Tabela do histórico do chamado                                      |

Permissões mínimas na tabela de estado: comando usa `GetItem`, `PutItem` e `UpdateItem`; leitura e última hora usam só `GetItem`. O comando também precisa de `PutItem` na tabela do histórico e de `sqs:SendMessage` na fila.

Antes de enviar, o comando reserva o envio por 30 segundos no banco. Por isso, cliques simultâneos enviam um só alerta. **O tempo limite da Lambda de comando precisa ser menor que 30 segundos.** Cada reserva tem um identificador: só quem reservou libera, e uma gravação repetida por falha de rede não trava o próprio clique. Se o envio for interrompido, "simular falha" pode tentar de novo depois do prazo.

A fila ainda pode entregar o mesmo alerta mais de uma vez, sempre com os mesmos identificadores. Quem recebe reconhece a repetição pelo `chamadoId`. Se alguém normalizar a máquina durante um envio em andamento, o alerta ainda pode chegar, e "simular falha" responde `estado_mudou`. Por isso, a spec propõe que o agente leia a vibração antes da primeira compra.

## Histórico do chamado

Abrir uma falha grava a etapa `alerta`, e normalizar grava `normalizacao`, no formato `evento-chamado`. O estado e a etapa entram na mesma transação: ou os dois são gravados, ou nenhum. Se o histórico estiver fora do ar, o comando dá erro, nada muda e dá para repetir. Se a rede cair e a resposta do banco se perder, o comando também dá erro, mas pode ter sido gravado. Repetir continua seguro.

Dois comandos ao mesmo tempo podem disputar a mesma gravação. O sensor tenta de novo até três vezes, em menos de meio segundo. Se a disputa continuar, responde `estado_mudou`.

A tabela tem partição `empresaId` e ordenação `ordem`, com `chamadoId#instante#eventoId`.

## Última hora

Nenhuma leitura é gravada uma a uma. O estado da máquina guarda quando cada falha foi detectada e quando terminou, e o sensor monta a lista a partir disso:

- uma leitura a cada 30 segundos, alta durante uma falha e normal fora dela;
- as quatro leituras que abriram cada falha, com 5 segundos entre elas;
- uma leitura normal no instante em que a máquina foi normalizada;
- a leitura de agora, igual à da função de leitura, sempre no fim da lista.

Se uma falha começar menos de 15 segundos depois de outra terminar, as leituras dela anteriores a esse fim não aparecem. Assim, um período não invade o outro. Acima de 120 itens, saem primeiro as leituras normais mais antigas, e a de agora sempre fica.

## De onde vem cada valor

| Valor                 | Escolha                        | Origem                                                                    |
| --------------------- | ------------------------------ | ------------------------------------------------------------------------- |
| Limite normal         | 4,5 mm/s                       | Exemplos de `contratos/` e página 3 do manual                             |
| Vibração na falha     | 7,8 mm/s                       | Exemplo de alerta em `contratos/`                                         |
| Vibração normal       | 2,1 mm/s                       | Exemplo de leitura em `contratos/`, dentro dos 2,8 da página 15 do manual |
| Tempo acima do limite | 15 segundos                    | Inspirado na página 8 do manual, que trata só da rampa de aceleração      |
| Leituras por alerta   | 4, uma a cada 5 segundos       | Escolha da frente                                                         |
| Alertas por falha     | 1, até normalizar              | Escolha da frente                                                         |
| Última hora           | Uma leitura a cada 30 segundos | 1 hora dividida pelos 120 itens de `lista-leituras`                       |

Os valores ficam em `src/configuracao.ts`. O motivo de cada um está na [spec](../specs/03-sensor/spec.md).

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```
