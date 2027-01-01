# Sensor

Simula a vibração do motor M-204 e percebe quando ela sai do normal. **Todos os dados são simulados:** não há sensor físico, e a máquina e o manual são fictícios.

Estado: simulador, detecção, comandos e leitura prontos no código. A tabela, as Lambdas e as permissões na AWS ficam com a frente 2 ([plano](../specs/03-sensor/plan.md)).

## Como funciona

1. `simulateLeituraNormal` cria uma leitura de máquina saudável. `simulateFalha` cria quatro leituras altas, uma a cada 5 segundos.
2. `detectFalha` procura leituras altas seguidas até a mais recente.
3. `registerLeituras` abre um alerta por falha. Outro só abre depois de `normalizeMaquina`.

O código não usa relógio nem sorteio: o horário e os identificadores vêm de quem chama.

## Lambdas

| Lambda  | Arquivo                  | Quem chama       | Entrada                           | Resposta                                  |
| ------- | ------------------------ | ---------------- | --------------------------------- | ----------------------------------------- |
| Comando | `src/handler-comando.ts` | `api`            | `comando-sensor`, de `contratos/` | `{ resultado, chamadoId? }` ou `{ erro }` |
| Leitura | `src/handler-leitura.ts` | `api` e `agente` | `{ empresaId, maquinaId }`        | `leitura`, de `contratos/`, ou `{ erro }` |

Os formatos de resposta do comando e de erro são provisórios até a tarefa #46.

| Resposta do comando                       | Significa                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `alerta_enviado`                          | O alerta chegou à fila                                                                         |
| `alerta_ja_enviado`                       | A falha já estava aberta, e nada foi enviado de novo                                           |
| `envio_em_andamento`                      | Outro clique está enviando este alerta. Nada foi enviado de novo                               |
| `normalizada`, `ja_normal`                | A máquina está normal                                                                          |
| `envio_falhou`                            | A falha está gravada, mas a fila não confirmou o alerta. Repetir "simular falha" envia o mesmo |
| `estado_mudou`                            | Outro comando chegou no meio. Pode repetir                                                     |
| `pedido_invalido`, `maquina_desconhecida` | Nada mudou. Máquina de outra empresa também recebe `maquina_desconhecida`                      |

| Variável             | Lambda  | O que é                                                             |
| -------------------- | ------- | ------------------------------------------------------------------- |
| `ESTADO_TABELA_NOME` | As duas | Tabela do DynamoDB com partição `empresaId` e ordenação `maquinaId` |
| `ALERTAS_FILA_URL`   | Comando | Endereço da fila de alertas                                         |

Permissões mínimas na tabela: comando usa `GetItem`, `PutItem` e `UpdateItem`; leitura usa só `GetItem`. O comando também precisa de `sqs:SendMessage` na fila.

Antes de enviar, o comando reserva o envio por 30 segundos no banco. Por isso, cliques simultâneos enviam um só alerta. **O tempo limite da Lambda de comando precisa ser menor que 30 segundos.** Se o envio for interrompido, "simular falha" pode tentar de novo depois do prazo.

A fila ainda pode entregar o mesmo alerta mais de uma vez, sempre com os mesmos identificadores. Quem recebe reconhece a repetição pelo `chamadoId`. Se alguém normalizar a máquina durante um envio em andamento, o alerta ainda pode chegar, e "simular falha" responde `estado_mudou`. Por isso, a spec propõe que o agente leia a vibração antes da primeira compra.

## De onde vem cada valor

| Valor                 | Escolha                  | Origem                                                                    |
| --------------------- | ------------------------ | ------------------------------------------------------------------------- |
| Limite normal         | 4,5 mm/s                 | Exemplos de `contratos/` e página 3 do manual                             |
| Vibração na falha     | 7,8 mm/s                 | Exemplo de alerta em `contratos/`                                         |
| Vibração normal       | 2,1 mm/s                 | Exemplo de leitura em `contratos/`, dentro dos 2,8 da página 15 do manual |
| Tempo acima do limite | 15 segundos              | Inspirado na página 8 do manual, que trata só da rampa de aceleração      |
| Leituras por alerta   | 4, uma a cada 5 segundos | Escolha da frente                                                         |
| Alertas por falha     | 1, até normalizar        | Escolha da frente                                                         |

Os valores ficam em `src/configuracao.ts`. O motivo de cada um está na [spec](../specs/03-sensor/spec.md).

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```
