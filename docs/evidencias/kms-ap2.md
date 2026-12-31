# Evidência — Assinatura de mandatos AP2 com o KMS real (#30)

Data: `2026-12-30`
Região: `us-east-1`
Chaves: duas `ECC_NIST_P256` (`SIGN_VERIFY`), assinatura `ECDSA_SHA_256` sobre o digest
Acesso: credenciais temporárias do IAM Identity Center
Versões: AP2 `v0.2.0` (`b4587ac`), `boto3 1.45.11`, `jwcrypto 1.5.6`, `cryptography 46.0.5`

## Resumo

A prova **passou**. O SDK do AP2 verificou mandatos assinados por chaves que não saem do KMS. Foram 5 chamadas de `kms:Sign`, e a exclusão das duas chaves foi agendada para 7 dias depois.

A decisão do [ADR 0004](../adr/0004-guardar-as-chaves-dos-mandatos-no-kms.md) se confirma. Não é preciso um ADR para o Secrets Manager.

## Resultados

| Verificação | Resultado |
|---|---|
| Compra dentro da autorização é aceita | OK |
| Compra acima do limite é recusada | OK |
| Compra que estoura o orçamento é recusada | OK |
| Fornecedor fora da lista é recusado | OK |
| Mandato fechado por outra chave é recusado | OK |
| Autorização conferida com a chave errada é recusada | OK |
| Valor da compra alterado depois de assinado é recusado | OK |
| Limite da autorização alterado depois de assinado é recusado | OK |
| Conteúdo assinado alterado é recusado | OK |
| As assinaturas passaram pelas duas chaves | OK |
| O SDK não gravou o mandato em log | OK |

## O que a tarefa de `mandatos/` precisa levar

1. **O log do SDK sai de três módulos.** Desligar `_log_event` em `mandate`, `payment_mandate_chain` e `checkout_mandate_chain`. Desligar só o primeiro não basta.
2. **`payment.agent_recurrence` precisa ser convertido para JSON** antes de serializar.
3. **A assinatura usa um detalhe interno do `jwcrypto`** (`get_op_key`). Manter a versão fixada e um teste que assina e verifica.
4. **O `verify` do SDK pode não dar erro com um mandato alterado.** A recusa precisa ser tratada no `verify` e no `PaymentMandateChain.parse`:

   | Alteração | Onde é recusada | Erro |
   |---|---|---|
   | Valor da compra | `parse` (o `verify` retorna com `delegate_payload` vazio) | `ValidationError` |
   | Limite da autorização | `verify` | `ValueError` |
   | Conteúdo assinado (`iat`) | `verify` | `InvalidJWSSignature` |

## Limites da prova

- Rodou com um papel de administrador. As permissões mínimas não foram testadas. As ações usadas foram `kms:CreateKey`, `kms:TagResource`, `kms:GetPublicKey`, `kms:Sign` e `kms:ScheduleKeyDeletion`.
- Só as dependências diretas estão com versão fixada.
- As chaves eram temporárias. A criação das chaves definitivas fica para a tarefa de AWS.
- A validade não foi testada. O `verify` do SDK tolera 5 minutos depois do vencimento (`clock_skew_seconds=300`). A tarefa de `mandatos/` precisa conferir o prazo sem essa folga.

## Como reproduzir

```bash
uv run mandatos/provas/kms/run_prova_kms.py --simulado
uv run mandatos/provas/kms/run_prova_kms.py --perfil <PERFIL_AWS>
```

O modo `--simulado` não acessa a AWS. O bloco `# ///` no topo do script declara as dependências para o `uv`.
