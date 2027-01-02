# 0012 — Separar os papéis de acesso

Status: proposta

Data: 2026-12-30

## Contexto

O ADR 0005 diz que aprovar acontece na tela, com login, mas não diz quem pode. Qualquer conta da fábrica poderia aprovar uma compra ou aumentar o limite.

## Decisão

- Ao criar uma conta, o administrador escolhe se ela também será administradora. Só administradores definem limites, decidem ou reabrem compras e cuidam das contas da própria empresa.
- As outras contas veem tudo da empresa, usam o chat e podem pedir de novo uma aprovação vencida.
- O papel de desenvolvedor é interno, controla só a demonstração e não pode ser dado pela tela.
- O Cognito confirma quem é a pessoa e a empresa. O papel fica em uma tabela de contas da `api`, conferida em cada ação.
- A empresa nunca fica sem administrador, nem com duas mudanças de papel ao mesmo tempo.

## Alternativas consideradas

- **Todos podem tudo:** o limite protegeria contra o agente, mas não contra uma pessoa sem autoridade.
- **Papel em grupo do Cognito:** o token pode estar desatualizado, e o Cognito não impede que dois administradores se removam ao mesmo tempo.
- **Vários papéis configuráveis:** mais telas e testes do que cabem em uma semana.

## Consequências

- O cliente decide quem controla valores e compras.
- A primeira conta de cada empresa é criada pela equipe do Sismo.
- Dizer no chat que é diretor não muda o papel de ninguém.
