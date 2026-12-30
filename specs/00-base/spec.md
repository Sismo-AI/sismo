# 00 — Base e formatos

Issue: #1

Estado: **aceita** pela PO em 2026-12-29. Os testes na conta AWS ainda não foram feitos.

## Base

O documento principal do estágio é o enunciado "Projeto final - Agentic Payments". O PDF da Trilha B serve de referência e não cria exigência. O trabalho sai da `develop`, e a `main` só recebe a `develop`.

## Decisões aprovadas

| # | Decisão | Escolha | Onde |
|---|---|---|---|
| 1 | Limites da demonstração | R$ 5.000 por compra e R$ 8.000 no total, com validade | [ADR 0005](../../docs/adr/0005-definir-limites-aprovacao-e-revogacao.md) |
| 2 | Compra acima do limite | Aprovação única na tela, válida por 30 minutos | ADR 0005 |
| 3 | Revogação da autorização | Opcional, depois dos três cenários | ADR 0005 |
| 4 | Chave dos mandatos | Duas chaves no KMS | [ADR 0004](../../docs/adr/0004-guardar-as-chaves-dos-mandatos-no-kms.md) |
| 5 | Dono do saldo e dos formatos | `pagamentos` cuida do saldo; formatos em `contratos/` | [ADR 0006](../../docs/adr/0006-definir-formatos-e-dono-de-cada-dado.md) |
| 6 | Reais e USDC de teste | R$ 1.000 = 0,10 USDC, ou seja, 1 centavo = 1 unidade mínima | README |
| 7 | Repositório público | Já está público; confirmar que não há segredos no histórico | README |

## Depende de teste na conta AWS

| Pergunta | Como testar | Frente | Tarefa | Se falhar |
|---|---|---|---|---|
| O KMS assina o mandato AP2? | Assinar e verificar um mandato com uma chave `ECC_NIST_P256` | 1 | #30 | Secrets Manager, com novo ADR |
| O Amplify funciona? | Publicar uma página simples | 2 | #31 | Servir a tela por Lambda |
| O RAG devolve a página do manual? | Indexar 3 páginas, um arquivo por página, no Knowledge Bases com S3 Vectors | 4 | #32 | Usar a consulta local ao manual paginado (ADR 0008, proposta) |

## Problema

Sem formatos combinados, cada frente inventa os próprios campos e a integração falha no quarto dia.

## Solução

Cada frente recebe o formato do que envia e recebe, com exemplos que servem de resposta simulada.

## Histórias

1. Como pessoa de uma frente, quero exemplos válidos para trabalhar sem esperar as outras.
2. Como revisor, quero que um formato errado quebre o teste antes do merge.
3. Como fábrica, quero que o agente não consiga enviar valor nem destinatário, para a conversa não mudar o pagamento.
4. (Opcional) Como fábrica, quero revogar a autorização, para interromper novas compras.
5. Como fábrica, quero aprovar ou recusar na tela o que passar do limite.

## Critérios de aceite

- [ ] Todo formato entre serviços tem esquema, exemplo válido e exemplo inválido.
- [ ] Pedido de compra com valor, destinatário ou chave é recusado.
- [ ] Valor com casas decimais, zero ou negativo é recusado.
- [ ] `contratos/` passa em formato, lint, tipos e testes.
- [x] As decisões 1 a 7 têm resposta, e os ADRs aceitos mudam de estado.

## Decisões de implementação

Ver ADRs 0004 a 0006 e [`contratos/README.md`](../../contratos/README.md).

## Decisões de teste

Os esquemas são testados com os exemplos. Os testes de integração entre serviços entram quando os dois lados existirem.

## Fora de escopo

Código dos serviços, infraestrutura, transporte entre Lambdas e formatos internos de cada pacote.
