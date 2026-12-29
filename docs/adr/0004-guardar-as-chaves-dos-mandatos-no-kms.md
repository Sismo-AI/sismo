# 0004 — Guardar as chaves dos mandatos no KMS

Status: proposta

Data: 2026-12-29

## Contexto

O ADR 0002 deixou em aberto como proteger a chave que assina mandatos, porque o SDK do AP2 recebe uma chave JWK em memória.

Teste local em 2026-12-29 com o SDK na tag `v0.2.0` e um KMS simulado: um objeto JWK que mantém só a chave pública e delega a assinatura do hash a um assinador externo produz mandatos que o próprio SDK verifica. Falta repetir com o KMS real.

## Decisão

`mandatos` usa duas chaves `ECC_NIST_P256` no KMS, sem parte privada fora dele: uma assina o mandato aberto, em nome do usuário autenticado, e a outra fecha o mandato de cada compra. Só o papel de `mandatos` tem `kms:Sign` nelas.

## Alternativas consideradas

- **Secrets Manager:** a chave privada passaria pela memória e pela permissão de leitura do serviço.
- **Uma chave só:** não separa o que o usuário autorizou do que o agente fechou.

## Consequências

- O AP2 deixa de depender de um segredo exportável.
- A adaptação depende de detalhe interno do `jwcrypto`. As versões ficam fixadas e há teste que assina e verifica.
- O mesmo serviço controla as duas chaves. A separação é de registro, não impede um `mandatos` comprometido de emitir os dois mandatos. Um produto real teria a chave do usuário fora do serviço.
- Se o teste com o KMS real falhar no Bolt 1, vale a alternativa do ADR 0002, registrada em novo ADR.

## Ajustes conhecidos no SDK

- Mandato com `payment.agent_recurrence` falha ao serializar a frequência. É preciso converter para JSON antes.
- `Budget.max` é em unidade inteira da moeda, com decimal; `AmountRange.max` é em centavos.
- O SDK grava o mandato assinado em um arquivo de log. Esse registro precisa ser desligado.
