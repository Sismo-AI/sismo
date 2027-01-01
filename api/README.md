# API

Porta de entrada da tela. Confere quem é a pessoa, de qual empresa ela é e o que pode fazer, antes de falar com os outros serviços.

Estado: base pronta no código, com os outros serviços simulados nos testes. A entrada da Lambda e os clientes reais entram na ligação com a AWS, e as tabelas e o Cognito ficam com a frente 2 ([plano](../specs/06-tela-api/plan.md)).

## Como uma requisição passa

1. `requireLogin` confere o ID token do Cognito. A empresa e a pessoa vêm só dele, nunca do que a tela enviar.
2. A conta é lida da tabela `contas` a cada requisição. Se o papel mudar, a mudança vale na ação seguinte.
3. `requireAdministrador` protege as rotas que mexem com dinheiro, limites ou contas.
4. `findDaEmpresa` trata o dado de outra empresa como inexistente.

O token precisa trazer a empresa em `custom:empresaId`. Papéis: `administrador`, `comum` e `desenvolvedor` ([ADR 0012](../docs/adr/0012-separar-papeis-de-acesso.md)).

## Rotas

| Rota          | Quem pode | Resposta                                                                                                                  |
| ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /conta`  | Todos     | `{ nome, email, papel }`, para a tela montar o menu                                                                       |
| `GET /painel` | Todos     | `{ maquinas: [{ maquinaId, nome, leitura }] }`, só com as máquinas da empresa. A última hora e o chamado entram com a #46 |

Cada parte do painel vem como `{ estado: "disponivel", dados }` ou `{ estado: "indisponivel" }`. Assim, um serviço fora do ar ou lento não derruba a tela nem as outras máquinas: depois de `prazoServicoMs`, a parte dele fica indisponível.

## Erros

Toda resposta de erro tem o formato `{ erro, mensagem }`. A mensagem pode ser mostrada para a pessoa.

| Código             | Status | Quando                                                     |
| ------------------ | ------ | ---------------------------------------------------------- |
| `token_invalido`   | 401    | Sem token, vencido, de outro aplicativo ou sem empresa     |
| `conta_sem_acesso` | 403    | O login é válido, mas não há conta na tabela               |
| `sem_permissao`    | 403    | A ação exige administrador                                 |
| `nao_encontrado`   | 404    | Não existe ou é de outra empresa                           |
| `erro_interno`     | 500    | Falha inesperada. O detalhe fica só no registro do serviço |

## Acrescentar uma rota

Crie a pasta da parte em `src/`, registre a rota em `src/create-app.ts` e acrescente em `Dependencias` só a operação do serviço que ela usa. Os testes recebem um simulado com os exemplos de `contratos/`.

## Verificar

```bash
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test
```
