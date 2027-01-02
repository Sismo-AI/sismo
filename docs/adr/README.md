# Registro de decisões (ADR)

Um ADR registra uma decisão e o motivo dela. Copie o [`TEMPLATE.md`](TEMPLATE.md) para `NNNN-titulo-curto.md`.

## Quando abrir

- Muda o formato de dados entre serviços.
- Adiciona ou troca uma dependência externa importante.
- Define uma regra de negócio difícil de reverter.
- Trata de segurança, chaves ou permissões.
- Escolhe entre caminhos concorrentes.
- Diverge do enunciado ou preenche algo que ele não define.

Correção de bug e detalhe interno de um pacote não precisam de ADR.

## Estados

- **proposta:** escrita, aguardando a equipe;
- **aceita:** aprovada e em vigor;
- **substituída por ADR-NNNN:** outra decisão a trocou. A antiga continua no histórico.

## Índice

| ADR | Decisão | Estado |
|---|---|---|
| [0001](0001-usar-monorepo-com-servicos-por-fronteira-de-confianca.md) | Usar monorepo com serviços separados por fronteira de confiança | proposta |
| [0002](0002-usar-ap2-para-autorizar-e-x402-para-pagar.md) | Usar AP2 para autorizar e x402 para pagar | proposta |
| [0003](0003-reservar-arquivos-antes-de-trabalhar.md) | Reservar os arquivos antes de trabalhar em uma tarefa | proposta |
| [0004](0004-guardar-as-chaves-dos-mandatos-no-kms.md) | Guardar as chaves dos mandatos no KMS | aceita |
| [0005](0005-definir-limites-aprovacao-e-revogacao.md) | Definir limites, aprovação e revogação da autorização | aceita |
| [0006](0006-definir-formatos-e-dono-de-cada-dado.md) | Definir os formatos entre serviços e o dono de cada dado | aceita |
| [0007](0007-usar-facilitador-x402-plugavel-no-vendedor.md) | Usar porta plugável de facilitador x402 no vendedor | proposta |
| [0008](0008-separar-motor-deterministico-e-rag-paginado-no-agente.md) | Separar motor determinístico de decisão e RAG paginado da orquestração Strands | proposta |
| [0009](0009-recuperar-compra-com-resultado-incerto.md) | Recuperar a compra com resultado incerto | proposta |
| [0010](0010-definir-uso-da-aprovacao-e-troca-de-autorizacao.md) | Definir o uso da aprovação e a troca da autorização ativa | proposta |
| [0011](0011-gravar-historico-em-tabela-unica.md) | Gravar o histórico do chamado em uma tabela única | proposta |
| [0012](0012-separar-papeis-de-acesso.md) | Separar os papéis de acesso | proposta |
| [0013](0013-avisar-por-email-a-partir-do-historico.md) | Avisar por e-mail a partir do histórico | proposta |
| [0014](0014-manter-recusa-ate-administrador-reabrir.md) | Manter a recusa até um administrador reabrir | proposta |
| [0017](0017-entrar-pela-tela-com-amplify-auth.md) | Entrar pela tela com o Amplify Auth | proposta |
| [0018](0018-emitir-mandato-unico-para-compra-aprovada.md) | Emitir um mandato único para a compra aprovada | proposta |
