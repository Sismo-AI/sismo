# 0015 — Publicar na AWS pelo GitHub Actions

Status: proposta

Data: 2026-12-30

## Contexto

O README já prevê publicar pelo GitHub Actions, com acesso temporário (OIDC) e aprovação, depois do merge na `main`. Falta definir como isso funciona. O repositório é público, então nenhuma credencial pode ficar nele, e um PR de fora não pode chegar à AWS.

## Decisão

- Um workflow publica com o CDK, em uma única conta, depois de cada merge na `main`. As verificações de PR continuam sem acesso à AWS.
- O workflow usa o ambiente `producao` do GitHub, que só aceita a `main` e espera a aprovação da PO.
- A AWS entrega um acesso temporário só para este repositório e este ambiente. Nenhuma chave da AWS fica no GitHub.
- O papel do GitHub só usa os papéis que o CDK cria na conta e envia a tela ao Amplify.
- Uma pessoa prepara a conta uma única vez, pelo terminal: `cdk bootstrap` e a stack que cria a confiança no GitHub.

## Alternativas consideradas

- **Publicar pelo terminal:** começa mais rápido, mas depende do computador de uma pessoa e não deixa registro no GitHub.
- **Guardar uma chave da AWS nos segredos do GitHub:** é mais simples, mas a chave não expira e um vazamento daria acesso à conta.
- **Publicar também a partir da `develop`:** facilita testar a integração, mas a AWS receberia versões que ainda não passaram pela aprovação da `main`.
- **Cada frente publicar na própria conta:** os serviços se chamam com permissões da mesma conta, e separá-los traria trabalho sem ganho para a demonstração.

## Consequências

- O GitHub registra quem aprovou, qual commit foi publicado e o resultado.
- Testar na AWS exige levar a `develop` para a `main`. A PO precisa fazer isso mais de uma vez antes da entrega.
- Quem administra o repositório precisa criar o ambiente, com a PO como revisora e sem permitir que administradores pulem a aprovação.
- O papel que o CDK usa para criar os recursos é de administrador, por padrão. No GitHub, só a `main` chega até ele, depois da aprovação.
- Se o workflow falhar no dia da entrega, publicar pelo terminal continua possível, com a aprovação da PO.
