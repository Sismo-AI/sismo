# 0001 — Usar monorepo com serviços separados por fronteira de confiança

Status: proposta

Data: 2026-12-28

## Contexto

Quatro pessoas têm uma semana para entregar tela, API, agente, autorização, pagamento, vendedor e infraestrutura. Os formatos trocados entre essas partes vão mudar bastante no começo.

Duas restrições pedem alguma separação: o agente não pode acessar a carteira, e o SDK oficial do AP2 existe em Python, enquanto a base de x402 com KMS do desafio anterior está em TypeScript.

## Decisão

Um único repositório, com um pacote por parte e uma única aplicação CDK. Uma parte vira serviço separado só quando precisa de permissões diferentes ou de outra linguagem.

## Alternativas consideradas

- **Repositórios separados para frontend e backend:** duplicam esteira, regras e skills, e cada mudança de formato exige PRs coordenados.
- **Microserviços completos, com repositório, esteira e banco próprios:** dão autonomia a times grandes, mas o custo de coordenação não se paga com quatro pessoas em uma semana.
- **Um backend único:** mais simples, mas o agente e a assinatura dividiriam permissões, enfraquecendo a proteção da carteira.

## Consequências

- Uma mudança de formato entra em um só PR, com todos os lados atualizados.
- A esteira precisa verificar cada pacote separadamente.
- Conflitos são mais prováveis em `contratos/` e `infra/`; mudanças ali devem ser pequenas e avisadas à equipe.
- Pacotes não importam código uns dos outros por caminho relativo.
- Se um serviço ganhar um time próprio, ele pode ser extraído depois, porque já tem dependências separadas.
