# API

Porta de entrada da tela. Confere quem é a pessoa, de qual empresa ela é e o que pode fazer, antes de falar com os outros serviços.

Estado: pronta para subir na AWS com login, contas e leitura do sensor. A última hora do sensor e os outros serviços aparecem como indisponíveis até a ligação final ([plano](../specs/06-tela-api/plan.md), passo 10).

## Como uma requisição passa

1. `requireLogin` confere o ID token do Cognito. A empresa e a pessoa vêm só dele, nunca do que a tela enviar.
2. A conta é lida da tabela `contas` a cada requisição. Se o papel mudar, a mudança vale na ação seguinte.
3. `requireAdministrador` protege as rotas que mexem com dinheiro, limites ou contas. `requireDesenvolvedor` protege as da demonstração.
4. `findDaEmpresa` trata o dado de outra empresa como inexistente.

O token precisa trazer a empresa em `custom:empresaId`. Papéis: `administrador`, `comum` e `desenvolvedor` ([ADR 0012](../docs/adr/0012-separar-papeis-de-acesso.md)).

## Rotas

| Rota                                   | Quem pode     | Resposta                                                                                             |
| -------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| `GET /conta`                           | Todos         | `{ nome, email, papel }`, para a tela montar o menu                                                  |
| `GET /painel`                          | Todos         | `{ maquinas: [{ maquinaId, nome, leitura, ultimaHora, chamado }] }`, só com as máquinas da empresa   |
| `GET /chamados`                        | Todos         | `{ chamados: [{ chamadoId, maquinaNome, abertoEm, resolvidoEm }] }`, do mais novo para o mais antigo |
| `GET /chamados/{chamadoId}`            | Todos         | O chamado, com `situacao`, `etapas` e `compras`                                                      |
| `GET /chamados/{chamadoId}/mensagens`  | Todos         | `{ mensagens }`, da mais antiga para a mais nova                                                     |
| `POST /chamados/{chamadoId}/mensagens` | Todos         | Recebe `{ mensagemId, texto }`, guarda a mensagem e pede a resposta ao agente                        |
| `GET /autorizacao?maquinaId=`          | Todos         | `{ autorizacao, gastos }` da máquina. Sem autorização, os dois vêm `null`                            |
| `GET /fornecedores`                    | Todos         | `{ fornecedores }`, sem endereço de pagamento                                                        |
| `POST /autorizacao`                    | Administrador | Cria a autorização que substitui a atual da máquina                                                  |
| `GET /aprovacoes`                      | Todos         | `{ agora, aprovacoes }`, com a mais nova de cada compra, o estado da compra e a `acao` possível      |
| `POST /aprovacoes/{id}/decisao`        | Administrador | Aprova ou recusa. Aprovar também retoma a compra                                                     |
| `POST /aprovacoes/{id}/pedir-de-novo`  | Todos         | Avisa o agente para conferir o preço e pedir de novo uma aprovação vencida                           |
| `POST /aprovacoes/{id}/reabrir`        | Administrador | Reabre uma compra recusada e avisa o agente                                                          |
| `GET /demonstracao`                    | Desenvolvedor | `{ maquinaNome }`. Responde 404 com a demonstração desligada                                         |
| `POST /demonstracao/cenario`           | Desenvolvedor | Troca o cenário no `vendedor`                                                                        |
| `POST /demonstracao/maquina`           | Desenvolvedor | Simula a falha ou normaliza a máquina da demonstração                                                |

Cada parte do painel vem como `{ estado: "disponivel", dados }` ou `{ estado: "indisponivel" }`. Assim, um serviço fora do ar ou lento não derruba a tela nem as outras máquinas: depois de `prazoServicoMs`, a parte dele fica indisponível.

No chamado, `situacao` e `compras` seguem o mesmo formato. A `situacao` é calculada aqui, a partir das compras, das aprovações e das etapas, nunca só da última etapa. Se `pagamentos` ou `mandatos` não responder, ela fica indisponível e as etapas continuam. Chamado de outra empresa tem a mesma resposta de chamado que não existe: 404.

## Aprovar uma compra

1. `mandatos` grava a decisão. A `api` segue o estado que ele devolve, não o botão clicado: se outra pessoa decidiu o contrário, a resposta é `409`.
2. Aprovada, `pagamentos` retoma a compra com `{ empresaId, aprovacaoId }`. Repetir é seguro, porque a compra tem uma chave única.
3. O agente é avisado com qualquer resultado. Se ele não responder, a `api` tenta mais uma vez. Se falhar de novo, devolve `agenteAvisado: false`.

A `api` não guarda se o aviso chegou. Por isso, `GET /aprovacoes` informa em `decisaoRepetivel` a decisão que pode ser repetida para avisar o agente outra vez, mesmo depois de recarregar a página. O `eventoId` é o mesmo enquanto o resultado da compra não muda, então o agente ignora a repetição que já recebeu.

Se a compra falhar depois da aprovação, aprovar de novo só refaz os passos 2 e 3. Uma retomada que não respondeu volta como `compra: "indisponivel"`, nunca como falha, porque o pagamento pode ter acontecido.

## Conversar sobre o chamado

1. A tela cria o `mensagemId` e manda só ele e o `texto`, de 1 a 500 caracteres. Empresa, pessoa, máquina e chamado são preenchidos aqui.
2. A mensagem é guardada como `processando`, e a segunda função (`src/handler-chat.ts`) é chamada sem esperar o resultado. Ela recebe só os identificadores.
3. A segunda função manda a mensagem e até 10 anteriores ao agente, e guarda a resposta. Estados: `processando`, `respondida` e `falhou`.

A mensagem é dado: não aprova, não muda limite e não escolhe preço nem fornecedor.

- **Reenviar:** repete o mesmo `mensagemId`. Só chama o agente de novo se a mensagem falhou ou está sem resposta há 2 minutos. O agente devolve a mesma resposta se já tratou aquela mensagem.
- **Outra empresa:** a leitura usa a empresa do login. Conversa de outra empresa aparece vazia, e escrever nela responde 404.

## Cuidar da equipe

Só administradores usam estas rotas. Os outros recebem 403.

| Rota                                          | O que faz                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /equipe`                                 | Lista as contas da empresa, sem as de desenvolvedor                               |
| `POST /equipe`, com `nome`, `email` e `papel` | Cria o login no Cognito, que manda a senha temporária por e-mail, e grava a conta |
| `PATCH /equipe/{id}`, com `papel`             | Muda o papel, que vale já na próxima ação da pessoa                               |

- **Papéis aceitos:** `administrador` e `comum`. Desenvolvedor é recusado e só é gravado pela equipe do Sismo.
- **Empresa:** vem do login de quem pediu, nunca do corpo.
- **Sempre sobra um administrador:** um contador muda na mesma transação do papel e não desce de 1. Duas mudanças ao mesmo tempo não passam juntas.
- **Falha no meio:** se o login for criado e a conta não for gravada, repetir o pedido conclui a conta. Outra senha temporária só é enviada se a pessoa ainda não criou a dela, e `senhaEnviada` diz qual foi o caso.
- **Senha temporária vencida:** não há rota para reenviar. Alguém do Sismo reenvia o convite pelo Cognito.
- **SES em modo de teste:** confirme o e-mail no SES antes de criar a conta. Um endereço não confirmado atrasa os avisos da empresa.

## Avisar por e-mail

A função `src/handler-avisos.ts` lê as etapas novas do histórico (DynamoDB Streams) e manda e-mail pelo SES ([ADR 0013](../docs/adr/0013-avisar-por-email-a-partir-do-historico.md)).

| Momento                    | Etapa no histórico                 | Quem recebe                | O link abre |
| -------------------------- | ---------------------------------- | -------------------------- | ----------- |
| Problema encontrado        | `alerta`                           | Todas as contas da empresa | O chamado   |
| Compra esperando aprovação | `aprovacao` com `estado: pendente` | Administradores            | Aprovações  |
| Precisa de uma pessoa      | `precisa_de_uma_pessoa`            | Todas as contas da empresa | O chamado   |
| Resolvido                  | `normalizacao`                     | Todas as contas da empresa | O chamado   |

- **Conteúdo:** textos fixos, nome da máquina, horário, valor e link. A descrição da etapa não entra, porque pode trazer texto do vendedor ou do manual.
- **Sem repetir:** cada pessoa tem uma marca por aviso, com `enviando`, `enviado` ou `falhou`. Só `enviado` impede novo envio. Com `enviando`, a função espera 20 segundos e tenta de novo, para não mandar duas vezes. No pedido de aprovação, a marca usa o `aprovacaoId`, então um pedido refeito gera outro e-mail.
- **Falha:** os outros e-mails continuam. A AWS chama a função de novo, e só sai o que faltou. O que falhar até o fim vai para a fila de falhas, que guarda só a posição no stream: a etapa precisa ser buscada lá em até 24 horas.
- **Duplicado raro:** se o e-mail sair e a marca não for gravada, uma nova tentativa pode repeti-lo.

## Normalizar a máquina

Depois do comando, a `api` avisa o agente de cada chamado aberto da máquina, para ele ler o sensor e encerrar. Os chamados são lidos antes do comando, porque o sensor pode registrar a volta ao normal logo depois.

A resposta traz `agenteAvisado`: `false` se o aviso não chegou ou se não deu para ler os chamados, e `null` se não há chamado. Normalizar de novo repete o aviso, mesmo com a máquina já normal.

## Prazos

| Rota          | Pior caso                              | A tela espera |
| ------------- | -------------------------------------- | ------------- |
| Consultas     | `2 × prazoServicoMs`                   | 8 s           |
| Decisão       | `4 × prazoServicoMs + prazoCompraMs`   | 28 s          |
| Pedir de novo | `4 × prazoServicoMs`                   | 28 s          |
| Reabrir       | `5 × prazoServicoMs`                   | 28 s          |
| Normalizar    | `4 × prazoServicoMs`                   | 28 s          |
| Mensagem      | `6 × prazoServicoMs`                   | 28 s          |
| Criar conta   | `2 × prazoServicoMs` + 16 s do Cognito | 28 s          |
| Mudar papel   | `2 × prazoServicoMs`                   | 28 s          |

Some a leitura da conta e uma folga para a rede. Com `prazoServicoMs` de 2,5 segundos, `prazoCompraMs` pode ir até cerca de 15 segundos. O agente precisa confirmar o aviso dentro de `prazoServicoMs` e trabalhar em segundo plano.

## Erros

Toda resposta de erro tem o formato `{ erro, mensagem }`. A mensagem pode ser mostrada para a pessoa.

| Código                                                             | Status | Quando                                                                                 |
| ------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------- |
| `token_invalido`                                                   | 401    | Sem token, vencido, de outro aplicativo ou sem empresa                                 |
| `conta_sem_acesso`                                                 | 403    | O login é válido, mas não há conta na tabela                                           |
| `sem_permissao`                                                    | 403    | A ação exige administrador                                                             |
| `so_desenvolvedor`                                                 | 403    | A rota é da demonstração                                                               |
| `pedido_invalido`                                                  | 400    | Corpo que não é JSON, campo faltando, valor fora do formato ou fornecedor sem cadastro |
| `limite_maior_que_orcamento`, `sem_fornecedor`, `validade_passada` | 400    | Limites recusados                                                                      |
| `email_invalido`                                                   | 400    | E-mail fora do formato ou recusado pelo Cognito                                        |
| `nao_encontrado`                                                   | 404    | Não existe ou é de outra empresa                                                       |
| `ja_aprovada`, `ja_recusada`                                       | 409    | Outra pessoa decidiu o contrário antes                                                 |
| `aprovacao_vencida`, `aprovacao_substituida`, `acao_indisponivel`  | 409    | A compra mudou desde que a tela foi aberta                                             |
| `envio_falhou`                                                     | 409    | A máquina está em falha, mas o alerta não chegou ao agente. Repetir envia o mesmo      |
| `estado_mudou`                                                     | 409    | Dois comandos chegaram juntos ao sensor                                                |
| `comando_recusado`                                                 | 409    | O sensor não conhece a máquina ou o pedido. A configuração está errada                 |
| `mensagem_diferente`                                               | 409    | O mesmo `mensagemId` já foi usado com outro texto                                      |
| `email_em_uso`                                                     | 409    | O e-mail já tem conta, nesta ou em outra empresa                                       |
| `ultimo_administrador`                                             | 409    | A empresa ficaria sem administrador                                                    |
| `equipe_mudou`                                                     | 409    | Outra mudança na equipe chegou ao mesmo tempo                                          |
| `servico_indisponivel`                                             | 503    | Um serviço sem o qual a ação não pode continuar não respondeu                          |
| `erro_interno`                                                     | 500    | Falha inesperada. O detalhe fica só no registro do serviço                             |

## Publicar na AWS

A entrada é `handler`, em `src/handler.ts`. Ela recebe o evento HTTP do API Gateway. A frente 2 cria a função, e estas são as configurações dela:

| Variável                     | O que é                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `COGNITO_USER_POOL_ID`       | Grupo de usuários do Cognito                                                                       |
| `COGNITO_CLIENT_ID`          | Cliente da tela no Cognito, sem segredo                                                            |
| `CONTAS_TABELA_NOME`         | Tabela de contas, com partição `empresaId` e ordenação `usuarioId`                                 |
| `SENSOR_LEITURA_FUNCAO_NOME` | Função de leitura do sensor                                                                        |
| `CONVERSAS_TABELA_NOME`      | Tabela da conversa, com partição `empresaId` e ordenação `chave`, as duas em texto                 |
| `CHAT_RESPOSTA_FUNCAO_NOME`  | Segunda função, que pede a resposta ao agente                                                      |
| `TELA_ORIGEM`                | Endereço da tela, sem barra no fim, como `https://tela.exemplo`                                    |
| `MAQUINAS`                   | Lista JSON: `[{"empresaId":"emp-alimentos-ficticia","maquinaId":"maq-m204","nome":"Motor M-204"}]` |

Se faltar alguma, a função não sobe, e o registro diz quais são, sem mostrar valores.

Estas três são opcionais. Sem nenhuma, a demonstração fica desligada. Com só uma parte delas, a função não sobe:

| Variável                       | O que é                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `DEMONSTRACAO_MAQUINA_ID`      | Máquina em que a barra de demonstração age. Precisa estar em `MAQUINAS`, em uma empresa só |
| `SENSOR_COMANDO_FUNCAO_NOME`   | Função de comando do sensor                                                                |
| `VENDEDOR_CENARIO_FUNCAO_NOME` | Função do `vendedor` que troca o cenário                                                   |

Permissões mínimas, além de gravar os próprios registros:

- `dynamodb:GetItem`, `Query`, `PutItem` e `UpdateItem` só na tabela de contas
- `cognito-idp:AdminCreateUser` e `AdminGetUser` só no grupo de usuários do Sismo
- `dynamodb:Query`, `GetItem`, `PutItem` e `UpdateItem` só na tabela de conversas
- `lambda:InvokeFunction` só na função de leitura do sensor, na que responde o chat e, com a demonstração ligada, nas de comando e de cenário

O grupo de usuários do Cognito precisa de:

- Entrada por e-mail (`UsernameAttributes: ["email"]`) e sem cadastro aberto (`AllowAdminCreateUserOnly`).
- `UsernameConfiguration: { CaseSensitive: false }`, para `Ana@` e `ana@` serem a mesma pessoa. **Não dá para mudar depois de criar o grupo.**
- Atributo `custom:empresaId` em texto, que não muda depois de criado. O cliente da tela pode ler, mas **não pode gravar** esse atributo: ele decide quais dados a pessoa vê. Também não pode gravar `email`, para o login e a conta não ficarem diferentes.
- Mensagem de convite por e-mail, com o usuário e a senha temporária.

A primeira conta de cada empresa é criada pela equipe do Sismo. Na tabela de contas, grave dois itens:

- A conta: `empresaId`, `usuarioId` (o `sub` do Cognito), `nome`, `email` em letras minúsculas e `papel`, como `administrador`.
- O contador: `empresaId` igual a `<empresa>#administradores`, como `emp-alimentos-ficticia#administradores`, `usuarioId` igual a `total` e `quantidade` com o número de administradores gravados. Sem ele, a conta começa do zero, e a `api` pode recusar tirar a administração de alguém mesmo havendo outro administrador.

Use 29 segundos como prazo da função: a tela espera até 28 por uma decisão, e o API Gateway corta em 30.

No API Gateway:

- Use o estágio `$default`. Com outro nome, o endereço chega como `/prod/conta`, e a `api` responde 404.
- Deixe `OPTIONS` fora do autorizador do Cognito. O navegador faz esse pedido sem token antes dos outros, e a tela não funciona se ele for recusado.

O pacote é escrito em TypeScript e precisa ser montado em um arquivo só antes de subir. Com o `esbuild`, em formato ESM:

```bash
esbuild src/handler.ts --bundle --platform=node --format=esm --main-fields=module,main --outfile=pacote/index.mjs
```

A função que responde o chat é montada do mesmo jeito, a partir de `src/handler-chat.ts`:

- **Variável:** só `CONVERSAS_TABELA_NOME`.
- **Permissões:** `dynamodb:Query` e `UpdateItem` na tabela de conversas. A chamada ao agente entra na ligação final.
- **Prazo:** 110 segundos. Ela espera o agente por 90.
- **Chamada assíncrona:** 0 em `MaximumRetryAttempts` e 60 em `MaximumEventAgeInSeconds`. Quem decide reenviar é a pessoa.
- **Entrega atrasada:** um pedido que chega mais de 30 segundos depois vira falha sem chamar o agente. Assim, nada é executado depois de a tela mostrar "Não consegui responder".

A função dos avisos sai de `src/handler-avisos.ts`:

- **Variáveis:** `CONTAS_TABELA_NOME`, `TELA_ORIGEM` e `MAQUINAS`, iguais às da `api`. Mais `AVISOS_TABELA_NOME` e `AVISOS_REMETENTE`, só o endereço, como `sismo@exemplo.com`.
- **Tabela de avisos:** partição `empresaId` e ordenação `chave`, as duas em texto.
- **Permissões:** `dynamodb:Query` na tabela de contas, `GetItem`, `PutItem` e `UpdateItem` na de avisos, `ses:SendEmail` no remetente, a leitura do stream do histórico e `sqs:SendMessage` só na fila de falhas.
- **Ligação com o stream:** `NEW_IMAGE` no histórico, `ReportBatchItemFailures`, lotes de 5, um processo por partição, 20 novas tentativas, idade máxima de 1 hora e uma fila SQS para as falhas.
- **Prazo:** 15 minutos. Os e-mails saem um por vez. O modo de teste do SES aceita um por segundo, e o que passar disso é tentado de novo.
- **SES em modo de teste:** só entrega para endereços confirmados. Confirme o remetente e o e-mail de cada conta antes da demonstração.

Sem `--main-fields`, a função não sobe. Não use `--minify`: ele troca os nomes dos erros que aparecem nos registros.

## Acrescentar uma rota

Crie a pasta da parte em `src/`, registre a rota em `src/create-app.ts` e acrescente em `Dependencias` só a operação do serviço que ela usa. Os testes recebem um simulado com os exemplos de `contratos/`.

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```
