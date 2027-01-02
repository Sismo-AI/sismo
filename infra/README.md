# infra

Infraestrutura do Sismo na AWS, em CDK (TypeScript). Tudo fica em `us-east-1`, em uma única conta.

## O que existe

| Stack             | O que cria                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sismo-mensagens` | Fila de alertas, do sensor para o agente, e a fila que guarda, por até 14 dias desde o envio, o alerta que falhou 3 vezes. As duas são criptografadas e recusam conexão sem TLS |

A stack `sismo-publicacao` fica separada, porque cria o acesso que o GitHub usa. Ela não é publicada pelo workflow: veja [Preparar a conta](#preparar-a-conta).

As próximas stacks estão no [plano da frente 2](../specs/02-infraestrutura/plan.md).

## Verificar

Precisa do Node 24. Nenhum destes comandos exige credencial nem muda a AWS.

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test && npm run synth
```

O `synth` monta a infraestrutura e aplica as regras do [cdk-nag](https://github.com/cdklabs/cdk-nag). Uma permissão ampla demais ou uma fila sem criptografia quebra o comando. Se uma exceção for mesmo necessária, registre o motivo com `Validations.of(recurso).acknowledge({ id, reason })`.

## Publicar

Depois do merge na `main`, o workflow [`publicar`](../.github/workflows/publicar.yml) espera a aprovação da PO e publica com o CDK. A AWS entrega a ele um acesso de até uma hora. Nenhuma chave da AWS fica no GitHub.

1. Revise o que muda no PR da `develop` para a `main` e faça o merge. O workflow só mostra as diferenças depois da aprovação, como registro.
2. Em **Actions**, confira se as verificações da `main` passaram. Se uma publicação antiga ainda espera aprovação, rejeite-a, porque ela segura a nova.
3. Abra a execução de `publicar`. A PO clica em **Review deployments**, escolhe `producao` e aprova.
4. Confira o resultado do passo "Publicar".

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

O workflow não muda o próprio acesso. Quando `lib/publicacao-stack.ts` mudar, repita o último comando antes do merge na `main`.

Se a AWS recusar o acesso (`Not authorized to perform sts:AssumeRoleWithWebIdentity`), veja no CloudTrail a identidade que o GitHub enviou e compare com `IDENTIDADE_AUTORIZADA`, em `lib/publicacao-stack.ts`. Ela tem os números da organização e do repositório, que mudam se ele for recriado.

## Remover

A remoção é manual, com as credenciais da conta e a autorização da PO. Confira a conta antes de apagar.

```bash
aws sts get-caller-identity
npx cdk destroy --all
npx cdk destroy --app "node bin/preparo.ts"
```

As filas saem com os alertas que estiverem nelas. O último comando tira o acesso do GitHub. A stack `CDKToolkit` e o bucket criados pelo `bootstrap` continuam na conta e são apagados pelo console.
