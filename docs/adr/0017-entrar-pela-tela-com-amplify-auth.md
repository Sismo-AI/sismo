# 0017 — Entrar pela tela com o Amplify Auth

Status: proposta

Data: 2027-01-01

## Contexto

A tela precisa do login do Cognito, da criação da própria senha no primeiro acesso e da renovação do token. Ela também precisa guardar a sessão em algum lugar do navegador.

## Decisão

- A tela usa a biblioteca de login do `aws-amplify`, com formulário próprio.
- A sessão fica no `sessionStorage`: vale só na aba aberta e termina quando ela fecha.
- "Sair" tira a pessoa na hora, mesmo que o Cognito demore para cancelar a sessão.
- A tela manda o ID token para a `api`, que confere a empresa e o papel em cada ação.

## Alternativas consideradas

- **Página de login do Cognito:** menos código, mas a pessoa sai da tela do Sismo e o visual é limitado.
- **Sessão em cookie `HttpOnly` criado pela `api`:** protege melhor contra um script malicioso, mas exige rotas de login, renovação e proteção contra pedidos forjados.
- **Guardar no `localStorage`:** a sessão continuaria no computador depois de fechar a aba, o que é ruim em computador compartilhado.

## Consequências

- Abrir o link de um aviso em outra aba pede login de novo.
- Um script malicioso na página conseguiria ler o token. Por isso a tela mostra conteúdo externo só como texto.
- A biblioteca é a maior dependência da `web`.
