# infra

Infraestrutura do Sismo na AWS, em CDK (TypeScript). Tudo fica em `us-east-1`, em uma única conta.

## O que existe

| Stack             | O que cria                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sismo-mensagens` | Fila de alertas, do sensor para o agente, e a fila que guarda, por até 14 dias desde o envio, o alerta que falhou 3 vezes. As duas são criptografadas e recusam conexão sem TLS |
| `sismo-historico` | Tabela com as etapas de cada chamado. Os serviços só gravam nela, e só a `api` vai poder ler                                                                                    |
| `sismo-sensor`    | Tabela com o estado da máquina e as funções `sismo-sensor-comando` e `sismo-sensor-leitura`, cada uma com o próprio papel. Nenhuma tem endereço público                         |
| `sismo-tela`      | Endereço da tela no Amplify e o papel `sismo-envio-tela`, que só envia a página. O workflow usa esse papel depois do CDK                                                        |
| `sismo-acesso`    | Login no Cognito, sem cadastro aberto. A empresa vai no token e não pode ser mudada pela tela                                                                                   |
| `sismo-api`       | Entrada da tela, que exige login em toda rota, a função que pede a resposta do chat e as tabelas de contas e de conversas                                                       |
| `sismo-vendedor`  | Loja fictícia que cobra por x402 na rede de teste: o endereço público das ofertas, a função que troca o cenário da demonstração e a tabela de entregas                          |

A stack `sismo-publicacao` fica separada, porque cria o acesso que o GitHub usa. Ela não é publicada pelo workflow: veja [Preparar a conta](#preparar-a-conta).

As próximas stacks estão no [plano da frente 2](../specs/02-infraestrutura/plan.md).

## Verificar

Precisa do Node 24. Nenhum destes comandos exige credencial nem muda a AWS.

```bash
npm ci --ignore-scripts
npm run instalar-servicos
npm run format:check && npm run lint && npm run typecheck && npm test && npm run synth
```

O `instalar-servicos` baixa as bibliotecas dos serviços que o CDK empacota. O `synth` monta a infraestrutura e aplica as regras do [cdk-nag](https://github.com/cdklabs/cdk-nag). Uma permissão ampla demais ou uma fila sem criptografia quebra o comando. Se uma exceção for mesmo necessária, registre o motivo com `Validations.of(recurso).acknowledge({ id, reason })`.

## Publicar

Depois do merge na `main`, o workflow [`publicar`](../.github/workflows/publicar.yml) espera a aprovação da PO e publica com o CDK. A AWS entrega a ele um acesso de até uma hora. Nenhuma chave da AWS fica no GitHub.

1. Revise o que muda no PR da `develop` para a `main` e faça o merge. O workflow só mostra as diferenças depois da aprovação, como registro.
2. Em **Actions**, confira se as verificações da `main` passaram. Se uma publicação antiga ainda espera aprovação, rejeite-a, porque ela segura a nova.
3. Abra a execução de `publicar`. A PO clica em **Review deployments**, escolhe `producao` e aprova.
4. Confira os passos "Publicar" e "Publicar a tela". O endereço da tela é a saída `TelaUrl` da stack `sismo-tela`. Se só o envio da tela falhar, rode o job de novo. Se o Amplify disser que já há um envio em andamento, cancele-o no console do Amplify antes.

O repositório é público, então os registros também são. O número da conta aparece como `***`. Não imprima outros dados da conta no workflow.

## Preparar a conta

É feito por uma pessoa, com a autorização da PO, antes do primeiro merge na `main`. Siga a ordem: o ambiente precisa estar protegido antes de a AWS confiar no GitHub.

**1. No GitHub.** Em **Settings**, **Environments**, crie o ambiente `producao`:

- **Required reviewers:** a PO.
- **Allow administrators to bypass configured protection rules:** desmarcado.
- **Deployment branches and tags:** só a branch `main`.

**2. Na AWS.** Precisa do Node 24 e de credenciais de administrador. No CloudShell, `npx --yes --package=node@24 -- bash` abre um terminal com o Node 24.

```bash
aws sts get-caller-identity
aws iam list-open-id-connect-providers
npm ci --ignore-scripts
npx cdk bootstrap --app "node bin/preparo.ts"
npx cdk deploy --app "node bin/preparo.ts"
```

O primeiro comando mostra em qual conta você está. Se o segundo mostrar `token.actions.githubusercontent.com`, pare: a conta já confia no GitHub, e a AWS só aceita um cadastro desses. O último cria a stack `sismo-publicacao` e mostra o `PapelArn`.

**3. No GitHub.** No ambiente `producao`, crie o segredo `AWS_PAPEL_PUBLICACAO` com o valor de `PapelArn`.

O workflow não muda o próprio acesso. Quando `lib/publicacao-stack.ts` mudar, repita o último comando antes do merge na `main`. Isso vai acontecer quando o agente for publicado como imagem, que precisa do `image-publishing-role`. Se o `PapelArn` mostrado for outro, atualize o segredo `AWS_PAPEL_PUBLICACAO`. Quem preparou a conta antes de existir o papel `sismo-publicacao` precisa fazer as duas coisas.

Se a AWS recusar o acesso (`Not authorized to perform sts:AssumeRoleWithWebIdentity`), veja no CloudTrail a identidade que o GitHub enviou e compare com `IDENTIDADE_AUTORIZADA`, em `lib/publicacao-stack.ts`. Ela tem os números da organização e do repositório, que mudam se ele for recriado.

## Criar a primeira conta

A primeira conta de administrador de cada empresa é criada pela equipe. As outras saem da tela Equipe. Crie a conta depois que a tela estiver no ar, porque o convite leva o endereço dela e a senha temporária vence em 7 dias.

Rode no CloudShell, em `us-east-1`, com a autorização da PO. Preencha o nome e o e-mail nas duas primeiras linhas, com o e-mail em letras minúsculas:

```bash
NOME=''
EMAIL=''
EMPRESA=emp-alimentos-ficticia
get_saida() {
  aws cloudformation describe-stacks --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text
}
get_usuario() {
  aws cognito-idp admin-get-user --user-pool-id "$USUARIOS" --username "$EMAIL" 2> /dev/null |
    jq -r --arg e "$EMPRESA" '.UserAttributes | map({(.Name): .Value}) | add | select(."custom:empresaId" == $e) | .sub'
}
create_primeira_conta() {
  USUARIOS=$(get_saida sismo-acesso UsuariosId) && CONTAS=$(get_saida sismo-api ContasTabela)
  if [ -z "$NOME" ] || [ -z "$EMAIL" ] || [ -z "$USUARIOS" ] || [ -z "$CONTAS" ]; then
    echo 'Falta o nome, o e-mail ou a publicação da api. Nada foi criado.'
    return 1
  fi
  aws cognito-idp admin-create-user --user-pool-id "$USUARIOS" --username "$EMAIL" --desired-delivery-mediums EMAIL \
    --user-attributes Name=email,Value="$EMAIL" Name=email_verified,Value=true Name=custom:empresaId,Value="$EMPRESA" > /dev/null
  USUARIO=$(get_usuario)
  if [ -z "$USUARIO" ]; then
    echo 'O login não foi criado ou é de outra empresa. A conta não foi gravada.'
    return 1
  fi
  CONTA=$(jq -n --arg t "$CONTAS" --arg e "$EMPRESA" --arg u "$USUARIO" --arg n "$NOME" --arg m "$EMAIL" '[
    {Put: {TableName: $t, ConditionExpression: "attribute_not_exists(usuarioId)",
      Item: {empresaId: {S: $e}, usuarioId: {S: $u}, nome: {S: $n}, email: {S: $m}, papel: {S: "administrador"}}}},
    {Update: {TableName: $t, Key: {empresaId: {S: ($e + "#administradores")}, usuarioId: {S: "total"}},
      UpdateExpression: "ADD quantidade :um", ExpressionAttributeValues: {":um": {N: "1"}}}}]')
  aws dynamodb transact-write-items --transact-items "$CONTA" && echo 'Conta criada.'
}
create_primeira_conta
```

A pessoa recebe a senha temporária por e-mail. Se o comando parar no meio, rode de novo: ele aproveita o login que já existe e não grava a conta duas vezes. Nesse caso, a mensagem `UsernameExistsException` é esperada.

Para uma conta de desenvolvedor, que só a equipe cria, troque `administrador` por `desenvolvedor` e tire o `Update`, porque ela não conta como administradora.

## Conferir a entrada da api

Depois da publicação, sem login e com o endereço da tela como origem:

```bash
API=$(aws cloudformation describe-stacks --stack-name sismo-api --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
TELA=$(aws cloudformation describe-stacks --stack-name sismo-tela --query "Stacks[0].Outputs[?OutputKey=='TelaUrl'].OutputValue" --output text)
curl -si "$API/conta" -H "Origin: $TELA"
```

A resposta deve ser `401`, com o cabeçalho `access-control-allow-origin` igual ao endereço da tela. Sem ele, a tela não percebe que o login venceu.

## Conferir o vendedor

O vendedor é público, como uma loja de fora. Depois da publicação:

```bash
VENDEDOR=$(aws cloudformation describe-stacks --stack-name sismo-vendedor --query "Stacks[0].Outputs[?OutputKey=='VendedorUrl'].OutputValue" --output text)
curl -s "$VENDEDOR/ofertas" | jq '.ofertas[].ofertaId'
OFERTA=$(curl -s "$VENDEDOR/ofertas" | jq -r '.ofertas[0].ofertaId')
curl -si -X POST "$VENDEDOR/ofertas/$OFERTA/comprar"
```

O último comando deve responder `402`, com o cabeçalho `payment-required`. A compra paga é provada pelo `pagamentos`.

Os endereços que recebem o USDC de teste estão em `lib/vendedor-stack.ts`. São os fictícios do `vendedor/.env.example`: o valor enviado a eles não pode ser recuperado. Para usar carteiras da equipe, troque os dois ali e, quando o `pagamentos` existir, também no que ele confere. Endereço de carteira é público, mas a chave dela nunca entra no repositório.

## Provar o sensor na AWS

Depois da publicação, rode no CloudShell, em `us-east-1`, com a autorização da PO:

```bash
FILA=$(aws cloudformation describe-stacks --stack-name sismo-mensagens \
  --query "Stacks[0].Outputs[?OutputKey=='FilaAlertasUrl'].OutputValue" --output text)
MAQUINA='"empresaId":"emp-alimentos-ficticia","maquinaId":"maq-m204"'
invoke_sensor() {
  rm -f /tmp/resposta.json
  aws lambda invoke --function-name "sismo-sensor-$1" --cli-binary-format raw-in-base64-out --payload "$2" /tmp/resposta.json > /dev/null && cat /tmp/resposta.json && echo
}
count_alertas() {
  aws sqs get-queue-attributes --queue-url "$FILA" --attribute-names ApproximateNumberOfMessages --query Attributes.ApproximateNumberOfMessages --output text
}

invoke_sensor comando "{$MAQUINA,\"acao\":\"normalizar\"}"
count_alertas
invoke_sensor comando "{$MAQUINA,\"acao\":\"simular_falha\"}"
invoke_sensor leitura "{$MAQUINA}"
invoke_sensor comando "{$MAQUINA,\"acao\":\"simular_falha\"}"
sleep 60
count_alertas
invoke_sensor comando "{$MAQUINA,\"acao\":\"normalizar\"}"
invoke_sensor leitura "{$MAQUINA}"
```

| Passo                                     | Esperado                                           |
| ----------------------------------------- | -------------------------------------------------- |
| Normalizar, para começar do estado normal | `ja_normal` ou `normalizada`                       |
| Fila no início                            | `0`                                                |
| Simular falha                             | `alerta_enviado`, com um `chamadoId`               |
| Ler                                       | `7.8` e `"normal":false`                           |
| Simular de novo                           | `alerta_ja_enviado`, com o mesmo `chamadoId`       |
| Fila                                      | `1`. O número é aproximado e pode demorar um pouco |
| Normalizar                                | `normalizada`                                      |
| Ler                                       | `2.1` e `"normal":true`                            |

Se a fila não começar em `0`, há alertas de um teste anterior: apague-os com o comando do fim desta seção, espere 60 segundos e recomece. A limpeza pode levar esse tempo e apagar também um alerta novo.

Este roteiro vale só até o agente ser publicado. Depois disso, o alerta abre um chamado de verdade, que pode gerar compra, e a prova passa a ser a jornada completa.

Enquanto o agente não estiver publicado, ninguém retira os alertas da fila, nem os do botão "Simular falha" da tela. Esvazie a fila no fim do teste e, sempre, antes de publicar o agente, para ele não investigar uma falha antiga: `aws sqs purge-queue --queue-url "$FILA"`.

## Remover

A remoção é manual, com as credenciais da conta e a autorização da PO. Confira a conta antes de apagar.

```bash
aws sts get-caller-identity
npm ci --ignore-scripts
npm run instalar-servicos
npx cdk destroy --all
npx cdk destroy --app "node bin/preparo.ts"
```

As filas saem com os alertas que estiverem nelas, e as tabelas, com os dados delas. As contas e o endereço da tela também são apagados. O último comando tira o acesso do GitHub. A stack `CDKToolkit` e o bucket criados pelo `bootstrap` continuam na conta e são apagados pelo console.
