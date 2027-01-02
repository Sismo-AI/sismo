# Contratos

Formatos trocados entre os serviços, em JSON Schema (2020-12). Estado: **aceitos** ([ADR 0006](../docs/adr/0006-definir-formatos-e-dono-de-cada-dado.md)).

## Quem envia o quê

| Operação                         | De → para                           | Entrada                | Saída                                 |
| -------------------------------- | ----------------------------------- | ---------------------- | ------------------------------------- |
| Criar autorização                | `api` → `mandatos`                  | `pedido-autorizacao`   | `autorizacao`                         |
| Revogar autorização              | `api` → `mandatos`                  | `pedido-revogacao`     | `autorizacao`                         |
| Simular falha ou normalizar      | `api` → `sensor`                    | `comando-sensor`       | `resultado-comando`                   |
| Ler a medida atual               | `agente` e `api` → `sensor`         | `consulta-maquina`     | `leitura` ou `recusa-consulta`        |
| Ver a última hora                | `api` → `sensor`                    | `consulta-maquina`     | `lista-leituras` ou `recusa-consulta` |
| Alerta (fila SQS)                | `sensor` → `agente`                 | `alerta`               |                                       |
| Listar ofertas                   | `agente` → `vendedor`               | código da peça         | `lista-ofertas`                       |
| Consultar uma oferta             | `pagamentos` → `vendedor`           | `ofertaId`             | `oferta`                              |
| Comprar                          | `agente` → `pagamentos`             | `pedido-compra`        | `resultado-compra`                    |
| Verificar compra                 | `pagamentos` → `mandatos`           | `pedido-verificacao`   | `decisao-verificacao`                 |
| Pagar (x402)                     | `pagamentos` → `vendedor`           | `ofertaId`             | `402`, depois `entrega`               |
| Listar aprovações                | `api` → `mandatos`                  | `consulta-empresa`     | `lista-aprovacoes`                    |
| Aprovar ou recusar               | `api` → `mandatos`                  | `decisao-aprovacao`    | `aprovacao`                           |
| Retomar compra aprovada          | `api` → `pagamentos`                | `pedido-retomada`      | `resultado-compra`                    |
| Reabrir compra recusada          | `api` → `mandatos`                  | `pedido-reabertura`    | `aprovacao`                           |
| Continuar o chamado              | `api` → `agente`                    | `retomada-chamado`     |                                       |
| Conversar sobre o chamado        | `api` → `agente`                    | `mensagem-chat`        | `resposta-chat`                       |
| Ver a autorização da máquina     | `api` → `mandatos`                  | `consulta-maquina`     | `autorizacao-da-maquina`              |
| Ver o saldo da autorização       | `api` → `pagamentos`                | `consulta-saldo`       | `saldo`                               |
| Ver as compras do chamado        | `api` → `pagamentos`                | `consulta-chamado`     | `lista-compras`                       |
| Ver os fornecedores              | `api` → `pagamentos`                | `consulta-empresa`     | `lista-fornecedores`                  |
| Trocar o cenário da demonstração | `api` → `vendedor`                  | `cenario-demonstracao` | `cenario-demonstracao`                |
| Mostrar o chamado aberto         | `api` → `web`                       |                        | `chamado-aberto` ou `null`            |
| Registrar etapa                  | todos, menos `vendedor` → histórico | `evento-chamado`       |                                       |

O transporte entre os serviços (invocação direta ou HTTP) fica com a frente 2. O `vendedor` é sempre HTTP, por causa do x402, menos na troca de cenário, que a `api` faz por chamada direta ([ADR 0016](../docs/adr/0016-chamar-servicos-internos-direto.md)). Ele não precisa de `GET /entregas/{identificador}`: a entrega é recuperada com o reenvio do mesmo pagamento (ver "Pagamento repetido").

## Continuar o chamado

A `api` manda `retomada-chamado` ao agente quando algo muda fora da conversa dele. O aviso diz só o que aconteceu e com qual compra. Ele não leva resultado nem valor: o agente repete o `pedido-compra` ou lê o sensor, e a resposta vem do dono do dado.

| Motivo                | Quando a `api` envia                                                    | O que o agente faz                                           |
| --------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------ |
| `compra_retomada`     | Depois de chamar a retomada, com qualquer resultado, inclusive falha    | Repete o pedido e segue conforme o resultado                 |
| `aprovacao_recusada`  | Um administrador recusou                                                | Registra `precisa_de_uma_pessoa` e para                      |
| `aprovacao_vencida`   | Alguém pediu de novo uma aprovação vencida                              | Confere oferta e preço atuais e faz o pedido outra vez       |
| `compra_reaberta`     | Um administrador reabriu a compra                                       | Confere oferta e preço atuais e faz o pedido outra vez       |
| `pagamento_pendente`  | A compra continua `pendente` depois do prazo de 5 minutos da assinatura | Repete o mesmo pedido, sem trocar a oferta                   |
| `maquina_normalizada` | Depois do comando `normalizar`                                          | Lê o sensor e encerra o chamado se a vibração estiver normal |

O `eventoId` do aviso termina com algo que muda a cada tentativa, escolhido pela `api`, como um número ou o instante do resultado: `cha-0001:retomada:apr-0001:2` é o segundo aviso da mesma aprovação. O agente confirma o aviso assim que o recebe e trabalha em segundo plano, porque a `api` espera poucos segundos. O mesmo aviso pode chegar duas vezes, e o agente só ignora o `eventoId` que já tratou.

**Pagamento pendente:** a `api` vê a compra `pendente` no histórico e manda o aviso 6 minutos depois, mesmo com a tela fechada. Ao repetir o pedido, `pagamentos` consulta a rede:

| O que a rede mostra             | O que acontece                                                                                                                                                   |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foi pago e a entrega veio       | `confirmada`                                                                                                                                                     |
| Foi pago e não há entrega       | Continua `pendente`, e `pagamentos` registra `precisa_de_uma_pessoa`                                                                                             |
| Não foi usado, e o prazo passou | Libera a reserva e fica `recusada`, com `pagamento_recusado`                                                                                                     |
| Não respondeu                   | Continua `pendente`. A `api` avisa de novo depois de 6 minutos. Na terceira vez sem resposta, a `api` registra `precisa_de_uma_pessoa`, sem afirmar que foi pago |

Se o evento `pendente` não for gravado no histórico, o aviso não sai, e o valor continua reservado até alguém repetir o pedido.

**O que o agente guarda:** cada aviso pode chegar em outra execução. Por chamado, ele guarda o último `pedido-compra` de cada tipo, o laudo, os `eventoId` já tratados e a contagem de tentativas, em uma tabela só dele. Ela não decide dinheiro: preço, limite e estado vêm sempre do dono do dado.

## Repetir uma compra

A chave da compra é `chamadoId:tipo`, montada por `pagamentos`.

| Estado da compra                                           | O que acontece ao repetir o pedido                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `confirmada`                                               | Devolve o mesmo resultado                                                       |
| `pendente`                                                 | Verifica o pagamento já assinado e devolve o resultado atual, sem assinar outro |
| `aguardando_aprovacao`                                     | `pagamentos` consulta `mandatos` de novo (tabela abaixo)                        |
| `recusada` por falha técnica, como `vendedor_indisponivel` | Pode tentar de novo                                                             |
| `recusada` por uma pessoa, `aprovacao_recusada`            | Continua `recusada`, mesmo com outra oferta, até um administrador reabrir       |

Ao repetir uma compra que aguarda aprovação ([ADR 0014](../docs/adr/0014-manter-recusa-ate-administrador-reabrir.md)):

| Estado da aprovação                                 | Resultado                                                                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pendente`                                          | Continua `aguardando_aprovacao`, sem criar outro pedido                                                          |
| `aprovada` ou `usada`, dentro do prazo              | A compra continua, sem segunda assinatura                                                                        |
| `recusada`                                          | `recusada`, com `aprovacao_recusada`                                                                             |
| `recusada` com `reabertaEm`                         | Passa por todas as regras de novo, com a oferta e o preço atuais                                                 |
| `expirada`, ou `usada` fora do prazo sem assinatura | Gera outra aprovação para a mesma chave, com a oferta e o preço atuais. Dois pedidos ao mesmo tempo geram uma só |

**Com pagamento já assinado:** enquanto a compra estiver `pendente`, vale a regra de `pendente`, mesmo que a aprovação tenha vencido.

**Se a assinatura venceu sem ser usada:** a compra fica `recusada` e pode ser tentada de novo, mas a aprovação antiga não serve mais ([ADR 0010](../docs/adr/0010-definir-uso-da-aprovacao-e-troca-de-autorizacao.md)). `pagamentos` guarda essa informação e manda o identificador dela em `aprovacaoGasta`. `mandatos` passa a compra por todas as regras e, se for o caso, gera outra aprovação. Repetir a mesma `aprovacaoGasta` devolve a mesma aprovação nova.

Se o vendedor estiver fora do ar, `pagamentos` acha a compra pelo chamado e pela oferta.

Depois de uma recusa, a compra pode continuar `aguardando_aprovacao` em `pagamentos`, porque o agente para sem repetir o pedido. Por isso a `api` mostra o estado da aprovação junto com o da compra.

Reabrir só tira o bloqueio e preenche `reabertaEm`. Não aprova nada: a compra passa por todas as regras de novo. Repetir a reabertura devolve a mesma `aprovacao`.

## Pagamento repetido

Vale entre `pagamentos` e `vendedor`, pela extensão `payment-identifier` do x402 ([ADR 0009](../docs/adr/0009-recuperar-compra-com-resultado-incerto.md)):

- O `vendedor` declara a extensão no `402`. `pagamentos` envia um identificador aleatório em cada tentativa, guarda o pagamento assinado e o reenvia sem mudanças.
- O mesmo pagamento assinado recebe a mesma `entrega` e o mesmo `PAYMENT-RESPONSE`, mesmo depois de vencida a assinatura, sem nova cobrança.
- O mesmo identificador com outro conteúdo responde `409`.
- O `vendedor` nunca recebe a chave da compra, o chamado nem a empresa.

## Histórico

- `eventoId` identifica o fato, não a gravação. É montado com chamado, compra, etapa, estado e tentativa, como `cha-0001:peca:entrega:comp-0002`. Gravar o mesmo fato de novo repete o `eventoId` e o `instante`.
- `instante` é sempre em UTC e com milissegundos, para a ordem do texto ser a ordem do tempo.
- `contaDecisao` guarda o custo da parada, o preço do reparo e o prazo que levaram à escolha. O agente sempre a preenche ao escolher o reparo. Na compra do diagnóstico, o preço do reparo ainda não é conhecido, e ela não vai.
- Uma recusa antes de o vendedor mostrar a oferta não tem `chaveCompra` nem valor, porque o tipo da compra ainda não é conhecido.
- `autorizacaoId` só falta quando não há autorização ou quando a compra foi recusada antes de consultá-la.
- `trechoManual.texto` é mostrado como texto puro e nunca é tratado como instrução.

## Consultas da tela

- **Autorização:** `mandatos` devolve a mais recente da máquina que não foi revogada. Se ela venceu, vem com `expirada`. Sem nenhuma, vem `null`, e o agente não pode comprar para aquela máquina.
- **Saldo:** `gastoCentavos` soma as compras `confirmada` e as que a rede mostra como pagas. `reservadoCentavos` soma as assinadas ou em andamento que ainda não têm resultado. Nenhum valor aparece nos dois. Autorização sem compras devolve zero nos dois. O disponível é o orçamento menos os dois, nunca abaixo de zero.
- **Compras do chamado:** uma por tipo, sempre com o estado mais recente. Uma tentativa recusada antes de `pagamentos` conhecer a oferta aparece só no histórico.
- **Fornecedores:** só os cadastrados em `pagamentos`, sem o endereço que recebe o pagamento.
- **Última hora:** da leitura mais antiga para a mais nova, com até 120 itens. Se houver mais, o `sensor` tira primeiro leituras normais, para as altas continuarem no gráfico. Se só houver altas, ficam a primeira, a última e as de maior valor. A mais recente sempre fica, mesmo normal, para o gráfico terminar na situação atual.
- **Chamado aberto:** a `api` calcula pelo histórico. `abertoEm` é o `instante` da etapa `alerta` ou, se ela não foi gravada, do primeiro evento do chamado. Com mais de um aberto na mesma máquina, mostra o mais recente.

Empresa, máquina ou chamado que não existe recebe a mesma resposta de um que é de outra empresa. Nas consultas ao `sensor`, essa resposta é `recusa-consulta`, com `maquina_desconhecida`. Quem chama trata a recusa como falta de leitura, nunca como máquina normal.

## Chamar o agente

Alerta, aviso para continuar e chat chegam ao agente na mesma entrada (`POST /invocations`), dentro de `chamada-agente`. O `tipo` diz o que está em `dados`. Um campo `tipo` escrito dentro da mensagem do chat não muda nada.

No chat:

- A `api` preenche empresa, usuário, máquina e chamado, e confere antes se o chamado é da empresa. Da tela vêm só o `mensagemId` e o `texto`.
- `anteriores` traz até 10 mensagens da conversa guardada pela `api`, da mais antiga para a mais nova.
- `texto` e `anteriores` são dados. Não aprovam, não mudam limite e não escolhem preço nem fornecedor. Uma compra pedida pelo chat vira um `pedido-compra` normal.
- Repetir a mesma mensagem devolve a mesma resposta, sem executar de novo. O agente guarda a resposta na tabela dele e a procura por `empresaId`, `chamadoId` e `mensagemId` **juntos**. O `mensagemId` vem da tela, e sozinho nunca serve para buscar.
- Se o mesmo `mensagemId` chegar com outro `texto`, a `api` recusa com `409` e não chama o agente.
- Se o agente falhar ou demorar, a `api` marca a mensagem como `falhou`. Não existe resposta de erro do agente neste formato.

## Cenários da demonstração

| Cenário               | O que o `vendedor` muda                                                                                  | O que se espera                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `reparo_concluido`    | Nada: oferta dentro do limite e entrega normal                                                           | `confirmada`                                         |
| `compra_bloqueada`    | A única oferta da peça custa mais que o limite por compra                                                | `aguardando_aprovacao`, sem pagamento                |
| `confirmacao_perdida` | Recebe o pagamento da peça e não responde na primeira vez. O reenvio do mesmo pagamento recebe a entrega | `pendente`, depois `confirmada`, com uma cobrança só |

O cenário vale para as próximas ofertas, até ser trocado. Uma oferta já mostrada continua valendo até vencer, para uma aprovação aberta não se perder. Ele não muda limite, aprovação nem pagamento. A troca só funciona com a demonstração ligada na configuração do `vendedor` e na da `api`.

Os três cenários seguidos passam do orçamento de R$ 8.000. Crie uma autorização nova antes de cada um, senão até o diagnóstico pode parar em `aguardando_aprovacao`.

Se o comando do sensor responder `envio_falhou`, a máquina está em falha, mas o agente não foi avisado: repetir `simular_falha` envia o mesmo alerta.

## Regras que o esquema não cobre

Cada serviço precisa testar estas regras no próprio código:

- `chaveCompra` e `eventoId` começam com o `chamadoId` do mesmo documento. Quem recebe confere.
- O agente preenche `contaDecisao` no evento em que escolhe o reparo.
- Os serviços em Python também validam o `format` das datas, não só o padrão do texto.
- `empresaId`, `usuarioId`, `maquinaId` e `chamadoId` são preenchidos pelo código, nunca pelo modelo. Em rotas da `api`, `empresaId` e `usuarioId` vêm do token do Cognito.
- `pagamentos` busca o preço em `GET /ofertas/{ofertaId}`. O preço que o agente viu não é usado.
- O endereço que recebe o pagamento vem do cadastro de fornecedores em `pagamentos`, nunca da oferta nem do `402`.
- A descrição do item em `pedido-verificacao` e `aprovacao` vem da oferta que `pagamentos` buscou. É texto do vendedor: serve só para mostrar.
- `atendimentoEm` é a data em que o técnico vai, e o `agendadoPara` da entrega precisa ser igual. O agente usa essa data e nunca tira o dia da descrição.
- `precisaPeca` diz se o reparo exige peça. Com `false`, o agente não compra peça nem técnico e avisa a equipe. Ele nunca decide isso pelo texto de `causaProvavel`.
- Só um administrador pode decidir ou reabrir. Quem confere é a `api`, no momento da ação.
- `orcamentoTotalCentavos` é maior ou igual a `limitePorCompraCentavos`, e `validaAte` está no futuro.
- `lista-compras` tem no máximo uma compra de cada tipo, todas do chamado consultado.
- Resposta guardada do chat só é devolvida para a mesma empresa, chamado e mensagem. Quem guarda testa com duas empresas.
- Em `lista-compras`, fornecedor e oferta são os mesmos da `entrega`, quando ela existe.
- Em `pedido-autorizacao`, a `api` usa o nome do fornecedor que veio de `lista-fornecedores`, nunca o que a tela enviar.
- Dinheiro é inteiro, em centavos. Na escala da demonstração (R$ 1.000 = 0,10 USDC), `valorUsdcAtomico` é o mesmo número de `valorCentavos`.
- `mandatoFechado` não vai para log, histórico nem resposta ao agente.

## Exemplos

`exemplos/<formato>/valido-*.json` servem de resposta simulada para cada frente trabalhar sem esperar as outras. Os `invalido-*.json` mostram o que precisa ser recusado.

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```

## Mudar um formato

Avise a equipe, altere o esquema e os exemplos, atualize quem envia e quem recebe no mesmo PR e marque como revisora uma pessoa de cada lado. O merge segue a regra da `develop` e não espera por ela: se alguém discordar depois, o ajuste vai em outro PR.
