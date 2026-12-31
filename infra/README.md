# infra

Infraestrutura do Sismo na AWS, em CDK (TypeScript). Tudo fica em `us-east-1`, em uma única conta.

## O que existe

| Stack             | O que cria                                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sismo-mensagens` | Fila de alertas, do sensor para o agente, e a fila que guarda, por até 14 dias desde o envio, o alerta que falhou 3 vezes. As duas são criptografadas e recusam conexão sem TLS |

As próximas stacks estão no [plano da frente 2](../specs/02-infraestrutura/plan.md).

## Verificar

Precisa do Node 24. Nenhum destes comandos exige credencial nem muda a AWS.

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test && npm run synth
```

O `synth` monta a infraestrutura e aplica as regras do [cdk-nag](https://github.com/cdklabs/cdk-nag). Uma permissão ampla demais ou uma fila sem criptografia quebra o comando. Se uma exceção for mesmo necessária, registre o motivo com `Validations.of(recurso).acknowledge({ id, reason })`.

## Publicar

A publicação será feita pelo GitHub Actions, depois do merge na `main` e da aprovação da PO, com acesso temporário à AWS. Nenhuma chave da AWS fica no GitHub. **O workflow ainda não existe:** ele entra na próxima tarefa da frente 2, junto com o preparo da conta. Até lá, nada é publicado.

## Remover

A remoção é manual, com as credenciais da conta e a autorização da PO. Confira a conta antes de apagar.

```bash
aws sts get-caller-identity
npx cdk destroy --all
```

As filas saem com os alertas que estiverem nelas. A stack `CDKToolkit` e o bucket criados pelo `bootstrap` continuam na conta e são apagados pelo console.
