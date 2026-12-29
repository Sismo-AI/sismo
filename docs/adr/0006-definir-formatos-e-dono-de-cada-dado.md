# 0006 — Definir os formatos entre serviços e o dono de cada dado

Status: proposta

Data: 2026-12-29

## Contexto

As frentes 1 a 6 só andam em paralelo com os formatos combinados.

## Decisão

- Os formatos são JSON Schema em `contratos/`, sem campos extras.
- O pedido de compra do agente leva fornecedor e oferta. Não leva valor, destinatário, autorização nem chave de compra.
- `mandatos` é dono das autorizações e aprovações. `pagamentos` é dono das compras, do saldo gasto e reservado e do cadastro de endereços dos fornecedores.
- Dinheiro trafega em centavos inteiros.

## Alternativas consideradas

- **Tipos em TypeScript:** `mandatos` e `agente` são em Python.
- **Agente envia o preço:** o modelo passaria a influenciar o valor pago.
- **`mandatos` controla o saldo:** a contabilidade ficaria dividida entre dois serviços.

## Consequências

- `pagamentos` faz uma consulta a mais ao vendedor antes de reservar.
- `pagamentos` precisa de permissão de conferência na tabela de autorizações, sem poder alterá-la.
