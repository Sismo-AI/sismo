# Plano técnico — Infraestrutura e publicação

Ordem de construção. Cada passo é uma tarefa e um PR. Os passos que mudam `infra/lib/create-aplicacao.ts` andam em fila.

| Passo | Entrega | Arquivos | Depende de |
|---|---|---|---|
| 1 | Base do CDK, regras de segurança e fila de alertas | `infra/` | — |
| 2 | Publicação: confiança no GitHub e workflow com aprovação | `infra/`, `.github/workflows/publicar.yml` | 1, ADR 0015 e conta da AWS |
| 3 | Prova do Amplify (#31) | `web/prova-amplify/`, `docs/evidencias/amplify.md` | Conta da AWS |
| 4 | Acesso: Cognito com a empresa no token | `infra/`, `.github/dependabot.yml` | 1 e tipo de login com a frente 6 |
| 5 | Pagamento: chaves, tabelas e funções de `mandatos` e `pagamentos` | `infra/`, `.github/workflows/pr.yml` | 1, #30 e pacotes da frente 1 |
| 6 | Vendedor: função, endereço público e tabela de entregas | `infra/`, `.github/workflows/pr.yml` | 1 e #22 |
| 7 | Sensor: comando, leitura, estado e envio à fila | `infra/`, `specs/02-infraestrutura/plan.md` | 1, 2 e #59 |
| 8 | Tela e `api`: rotas, tabelas, avisos, chat e Amplify | `infra/`, `.github/workflows/pr.yml`, `.github/workflows/publicar.yml` | 2, 3, 4 e frente 6 |
| 9 | Agente: AgentCore, leitor da fila e manual | `infra/`, `.github/workflows/pr.yml` | 5, 6, 7 e #26 |
| 10 | Observabilidade do agente (#44) | `docs/evidencias/observabilidade.md`, ADR 0002 | 9 |
| 11 | `README.md`, `docs/metodo.md` e índice de ADRs com as decisões aceitas | Os três arquivos | Aprovação dos ADRs e merge da #43 |
| 12 | Roteiro completo e jornada na AWS | `infra/README.md`, `docs/evidencias/publicacao.md` | 2 e 5 a 9 |

Cada passo entra assim que o pacote dele existir. A ordem de 5 a 8 pode mudar.

## Reaproveitar

Do repositório `FilipeAndrade404/agentic-payments-x402`, sem os comentários e com o domínio em português:

| Passo | De onde |
|---|---|
| 1 | `infra/bin/app.ts` e `infra/test/nag.test.ts` |
| 4 e 8 | `infra/lib/buyer-stack.ts` |
| 5 | `infra/lib/wallet-stack.ts` |
| 6 | `infra/lib/seller-stack.ts` |
| 9 | `infra/lib/agent-stack.ts` e `agent/build.py` |

## Quem acessa o quê

| Papel | Pode | Não pode |
|---|---|---|
| GitHub, na publicação | Usar os papéis do CDK; enviar a tela ao Amplify | Ser usado por um PR ou por outra branch |
| `api`, rotas | Chamar as funções dela em `mandatos` e `pagamentos`, o sensor e o `vendedor`; iniciar o chat; ler e acrescentar ao histórico; usar as próprias tabelas | Usar chaves |
| `api`, chat | Chamar o agente; gravar a resposta na conversa | Chamar `mandatos` e `pagamentos`; usar chaves |
| `api`, avisos | Ler as mudanças do histórico e as contas; enviar e-mail | Chamar outros serviços; usar chaves |
| Leitor da fila | Ler a fila e chamar o agente | Acessar tabelas e chaves |
| `agente` | Usar o Haiku 4.5 e o manual; pedir compra em `pagamentos`; ler o sensor; acrescentar ao histórico | Usar chaves; chamar `mandatos`; retomar compra; ler autorizações e compras |
| `pagamentos` | Assinar com a carteira; gravar compras; conferir a autorização; pedir a verificação em `mandatos`; acrescentar ao histórico | Criar autorização ou aprovar |
| `mandatos` | Assinar com as duas chaves dos mandatos; gravar autorizações e aprovações; acrescentar ao histórico | Usar a carteira |
| `sensor`, comando | Ler e gravar o estado da máquina; enviar à fila; acrescentar ao histórico. Só a `api` chama | Comprar |
| `sensor`, leitura | Ler o estado da máquina. A `api` e o `agente` chamam | Mudar o estado; enviar à fila |
| `vendedor` | Gravar entregas | Acessar dados da fábrica |

A carteira usa `ECC_SECG_P256K1`, e os mandatos usam `ECC_NIST_P256` (ADR 0004). A política de cada chave nega a assinatura a qualquer outro papel.

## Cuidados

- **Confiança no GitHub:** a AWS confere o repositório e o ambiente `producao`. Repositórios criados depois de 15/07/2026, como este, têm os números da organização e do repositório nessa identificação. Conferir o valor real no primeiro uso, porque a [documentação do GitHub](https://docs.github.com/en/actions/reference/security/oidc) só mostra o exemplo com branch.
- **Só o job que publica** recebe `id-token: write`. Ele roda no merge da `main`, nunca em `pull_request`, e uma publicação espera a outra terminar.
- **Conta já usada:** a AWS aceita uma única configuração do GitHub por conta. Conferir se ela já existe antes de criar.
- **Montagem no PR:** o `instalar-servicos` baixa as bibliotecas dos serviços antes do `synth` e dos testes. Serviço novo com biblioteca própria entra nesse comando. Quando houver pacote em Python, ele e o `publicar.yml` precisam montá-lo antes. Os testes de `infra/` montam o código real dos serviços em TypeScript: mudar o arquivo de entrada ou uma variável de ambiente de um serviço exige mudar `infra/` junto.
- **Pacotes em TypeScript:** o CDK junta o código de cada função em um arquivo com o esbuild, a partir da pasta do serviço. O SDK da AWS vem da própria Lambda, então ele não entra no pacote. Antes do passo 5, decidir se `pagamentos` leva o SDK no pacote, para rodar a mesma versão que foi testada.
- **Memória das funções:** 512 MB, porque a `api` espera o sensor por 2,5 segundos, contando a primeira chamada. Medir essa chamada na prova na AWS.
- **Histórico:** a ordenação da tabela se chama `ordem` e leva `chamadoId#instante#eventoId`. O comando do sensor já recebe a tabela e a permissão de gravar, sem ler.
- **Pacotes em Python:** as bibliotecas precisam ser baixadas para Linux ARM, mesmo com a montagem no Windows. O `agent/build.py` do desafio 2 já faz isso.
- **Fila:** o leitor dura até 5 minutos, e a mensagem fica escondida por 6. A sessão do agente usa o `chamadoId` e tem duração menor que a do leitor, para reduzir o risco de o mesmo alerta rodar em paralelo.
- **Amplify:** o CDK cria o aplicativo sem ligar ao GitHub. No `publicar.yml`, um script em Node envia o zip da tela com `CreateDeployment` e `StartDeployment`. O papel `sismo-envio-tela` só faz isso, nesta branch do aplicativo, e só o papel do GitHub pode usá-lo.
- **Tela e `api` em endereços diferentes:** o API Gateway libera CORS só para o endereço do Amplify e responde ao `OPTIONS` sem login. Assim, até a recusa por login vencido deve chegar à tela com o CORS certo, o que o roteiro do `infra/README.md` confere. Método ou cabeçalho novo na `api` também muda `infra/lib/api-stack.ts`.
- **Vendedor:** duas funções usam o mesmo código. A do endereço público não troca o cenário, e a que troca só é chamada pela `api` e só grava esse item. Usa um facilitador só, o da PayAI, porque o da x402.org ficou sem saldo para o gás no desafio 2. Com um segundo, as tentativas de 10 segundos passam do limite de 30 do API Gateway, e seria preciso baixar `X402_FACILITADOR_TIMEOUT_MS`. Medir a compra na AWS, porque conferir e liquidar podem levar 20 segundos, e a `api` espera 15. No passo 5, os endereços recebedores vão para um arquivo só, usado também por `pagamentos`.
- **Avisos:** a função espera o remetente do SES.
- **Falta no passo 8:** dar à `api` a leitura do histórico quando o código dela ler a tabela.
- **Empresa no token:** um atributo do Cognito não pode ser removido depois de criado. Combinar o nome com a frente 6 antes do passo 4.

## Se o prazo apertar

1. O manual fica na consulta local, sem o Knowledge Bases.
2. Uma Lambda serve a tela, se o Amplify der problema.
3. Os avisos por e-mail entram por último, porque nenhum dos três cenários do enunciado depende deles.
