# Sensor

Simula a vibração do motor M-204 e percebe quando ela sai do normal. **Todos os dados são simulados:** não há sensor físico, e a máquina e o manual são fictícios.

Estado: simulador e detecção prontos. Os botões, o estado gravado e o envio do alerta para a fila entram na próxima tarefa ([plano](../specs/03-sensor/plan.md)).

## Como funciona

1. `simulateLeituraNormal` cria uma leitura de máquina saudável. `simulateFalha` cria quatro leituras altas, uma a cada 5 segundos.
2. `detectFalha` procura leituras altas seguidas até a mais recente.
3. `registerLeituras` abre um alerta por falha. Outro só abre depois de `normalizeMaquina`.

O código não usa relógio nem sorteio: o horário e os identificadores vêm de quem chama.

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
