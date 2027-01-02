# 03 — Sensor

Issue: #4

Estado: **proposta**. Os valores da detecção foram aprovados pelo responsável da frente em 2026-12-30.

## Problema

O rolamento do motor se desgasta e vibra mais por dias, mas a equipe de manutenção só percebe quando a linha para. O agente só pode agir antes disso se alguém avisar que a vibração saiu do normal, sem alarme a cada pico passageiro.

## Solução

Um sensor simulado informa a vibração do motor M-204 e percebe quando ela sai do normal. Na demonstração, um botão simula a falha e outro devolve a máquina ao normal. Cada falha gera um único alerta, que abre o chamado e acorda o agente.

## De onde vem cada valor

Regra da frente: usar o valor que o repositório já define. Quando não há um, a escolha é nossa e está marcada como tal.

| Valor | Escolha | Origem | Situação |
|---|---|---|---|
| Limite normal | 4,5 mm/s | `limiteNormal` nos exemplos de `contratos/` e início da Zona D na página 3 do manual | Definido no repositório |
| Vibração na falha | 7,8 mm/s | Exemplo de alerta em `contratos/` | Definido no repositório |
| Vibração normal | 2,1 mm/s | Exemplo de leitura em `contratos/`. Fica dentro dos 2,8 mm/s que a página 15 do manual pede para encerrar o chamado | Definido no repositório |
| Botões "simular falha" e "normalizar" | Os dois comandos do formato `comando-sensor` | `contratos/` e spec da frente 6 | Definido no repositório |
| Tempo acima do limite | 15 segundos | O número vem da página 8 do manual, que tolera picos menores que 15 s só na rampa de aceleração e até o limite C/D (4,5 mm/s). Esperar 15 s em qualquer situação, com qualquer valor acima de 4,5, é escolha nossa | Inspirado no manual |
| Leituras por alerta | 4, uma a cada 5 segundos | Cobre os 15 segundos do início ao fim | Escolha da frente |
| Alertas por falha | 1, até a máquina normalizar | Combina com a regra de não cobrar duas vezes | Escolha da frente |

**Limite da escolha dos 15 segundos:** um pico alto e curto não gera alerta. Aceitamos isso para evitar alarme falso, porque o desgaste simulado é contínuo.

O manual, a máquina e as leituras são **fictícios**. O manual cita a ISO 20816-3, mas os números não foram conferidos na norma.

**Alternativa recusada:** alertar já em 2,8 mm/s, início da Zona C. Avisaria antes, mas foge do limite combinado em `contratos/` e tende a gerar mais alarmes falsos.

## Histórias

1. Como equipe de manutenção, eu quero ser avisada quando a vibração continuar acima do normal, para agir antes de a linha parar.
2. Como equipe de manutenção, eu quero que um pico curto não gere alerta, para não perder tempo com alarme falso.
3. Como fábrica, eu quero um só chamado por falha, para não investigar nem comprar duas vezes.
4. Como agente, eu quero ler a vibração atual, para confirmar que o reparo funcionou, sem poder normalizar a máquina.
5. Como pessoa que apresenta, eu quero simular a falha e a volta ao normal na hora, para mostrar a jornada em poucos minutos.
6. Como fábrica, eu quero que um comando ou uma leitura para uma máquina de outra empresa seja recusado, para ninguém ver nem mexer nos meus dados.
7. Como equipe de manutenção, eu quero que um alerta que não chegou à fila possa ser reenviado enquanto a máquina estiver em falha, para ela não passar despercebida.

## Critérios de aceite

- [ ] A leitura atual segue o formato `leitura`, e o alerta segue o formato `alerta`, sem mudar `contratos/`.
- [ ] Exatamente 4,5 mm/s é normal. Acima disso, não é.
- [ ] Quatro leituras seguidas acima do limite, cobrindo 15 segundos ou mais, geram um alerta.
- [ ] Três leituras altas, uma leitura normal no meio ou um intervalo maior que 5 segundos não geram alerta.
- [ ] "Simular falha" gera as quatro leituras e o alerta na mesma chamada.
- [ ] Repetir "simular falha", mesmo com dois cliques ao mesmo tempo, não abre outro chamado nem envia outro alerta.
- [ ] Depois de "normalizar", a leitura é de 2,1 mm/s, e uma nova falha abre outro chamado.
- [ ] Repetir "normalizar" não causa erro.
- [ ] Se o envio à fila falhar, repetir "simular falha" envia o mesmo alerta, com os mesmos identificadores.
- [ ] Se o alerta ainda não foi enviado, "normalizar" o descarta e registra o descarte. O alerta antigo não é reenviado depois, para o agente não comprar com a máquina já normal. Se o envio já estiver em andamento, ele ainda pode chegar à fila, e isso fica registrado.
- [ ] O fim atrasado de um envio antigo não marca como enviado o alerta de uma falha mais nova.
- [ ] Abrir uma falha grava a etapa `alerta` no histórico, e normalizar grava `normalizacao`. Repetir não duplica a etapa.
- [ ] O estado da máquina e a etapa entram juntos. Se um não puder ser gravado, nenhum dos dois muda.
- [ ] Comando fora do formato, máquina desconhecida ou máquina de outra empresa é recusado, sem mudar o estado.
- [ ] A leitura de máquina desconhecida ou de outra empresa é recusada.
- [ ] A última hora segue `lista-leituras`, da mais antiga para a mais nova, com até 120 itens, e mostra as falhas abertas e encerradas nesse período.
- [ ] A leitura atual e a última hora recusam pedidos no formato `recusa-consulta`.
- [ ] Quem só pode ler não consegue simular falha nem normalizar.
- [ ] Os dados aparecem como simulados no README do pacote e nos registros do serviço.

## Decisões de implementação

- O pacote `sensor` usa TypeScript, com as mesmas ferramentas de `contratos`.
- A detecção recebe leituras e devolve uma decisão. Ela não sabe de onde as leituras vêm nem para onde o alerta vai.
- As quatro leituras da falha são simuladas de uma vez, com horários espaçados em 5 segundos e a última no instante do clique. A demonstração não espera os 15 segundos.
- O sensor cria os identificadores do alerta e do chamado. Eles não mudam até a máquina normalizar.
- O estado da máquina fica gravado antes do envio do alerta. A gravação tem condição, para dois cliques juntos não criarem dois chamados.
- Comando e leitura são funções separadas. Só a `api` chama a de comando. A `api` e o `agente` chamam a de leitura. Assim, o agente não consegue confirmar o próprio reparo.
- A leitura exige empresa e máquina, preenchidas pelo código de quem chama. A máquina da demonstração e a empresa dona dela ficam em uma lista na configuração do pacote.
- O envio é reservado por 30 segundos no estado da máquina, com condição. Só quem reserva envia, e só quem reservou libera. Cada reserva tem um identificador, para uma gravação repetida por falha de rede não travar o próprio clique. O tempo limite da Lambda de comando precisa ser menor que esses 30 segundos. Se o envio for interrompido, outro clique pode retomá-lo depois do prazo.
- A fila pode entregar o mesmo alerta mais de uma vez, com os mesmos identificadores. A chave da compra em `pagamentos` impede a segunda cobrança. Evitar a segunda investigação cabe a quem recebe.
- As respostas do comando seguem `resultado-comando`, e a leitura recebe `consulta-maquina`, os dois de `contratos/`. Um clique que encontra outro envio em andamento recebe `estado_mudou`.
- O estado e a etapa do histórico são gravados na mesma transação, para um chamado não ficar aberto na tela por falta da segunda gravação. Em troca, sem o histórico no ar o comando falha, e a pessoa repete o botão. Se dois comandos disputarem a gravação, o sensor tenta de novo até três vezes antes de responder `estado_mudou`.
- Se o alerta não teve o envio confirmado, a etapa `normalizacao` diz isso.
- As leituras da última hora não são gravadas uma a uma. O estado guarda o começo e o fim de cada falha recente, e o sensor monta a lista. Isso dispensa outra tabela e um relógio na AWS. Uma falha só é aberta se a lista de falhas ainda for a que foi lida, para dois comandos juntos não apagarem uma falha encerrada.
- A última hora fica em uma função própria, chamada só pela `api`.
- O sensor não compra, não consulta o mandato e não acessa a carteira.
- A fila de alertas é da frente 2, e o sensor recebe o endereço dela por configuração.

## Decisões de teste

- **Unitário:** limite, pico curto, sequência interrompida, falha repetida, volta ao normal e nova falha.
- **Contrato:** leitura, alerta e comando validados com os esquemas de `contratos/`.
- **Serviço:** cliques simultâneos, falha no envio à fila, normalizar com alerta não enviado, comando inválido e máquina de outra empresa, com banco e fila simulados.
- **Manual, com evidência:** botão até a chegada do alerta na fila, na AWS.

## Em aberto

| Ponto | Quem decide | Efeito |
|---|---|---|
| Usar o IoT Core | Responsável da frente 3 | A detecção e os formatos ficam iguais. Se chegar uma leitura por mensagem, será preciso guardar a sequência e tratar atraso e ordem. A escolha vira um ADR |
| Alerta repetido na fila | Frentes 2 e 4 | Reconhecer o mesmo `chamadoId` para não investigar duas vezes |
| Alerta que chega com a máquina já normal, por atraso na fila ou envio em andamento | Frente 4 | Proposta: o agente lê a vibração antes da primeira compra e não compra se ela estiver normal |
| "Normalizar" e simular de novo com um chamado em andamento | Frentes 4 e 6 | São dois chamados, e a chave `chamadoId:tipo` não impede comprar a mesma peça em cada um. Falta definir se o chamado anterior é encerrado antes de o novo comprar |
| Momento em que o agente relê a vibração | Frentes 4 e 6 | A máquina só normaliza pelo botão, depois da contratação do técnico |
| Aceite do ADR 0011, que define a tabela do histórico | Equipe | O código segue a proposta. Se ela mudar, só a gravação das etapas muda |

## Fora de escopo

Sensor físico, previsão validada em máquinas reais, diagnóstico da causa, mais de uma máquina por empresa e a criação de recursos na AWS, que fica com a frente 2.
