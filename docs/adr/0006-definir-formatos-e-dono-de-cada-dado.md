# 0006 — Definir os formatos entre serviços e o dono de cada dado

Status: aceita

Data: 2026-12-29

## Contexto

As frentes 1 a 6 só andam em paralelo com os formatos combinados.

## Decisão

- Os formatos são JSON Schema em `contratos/`, sem campos extras.
- O pedido de compra do agente leva fornecedor e oferta. Não leva valor, destinatário, autorização nem chave de compra.
- `mandatos` é dono das autorizações e aprovações. `pagamentos` é dono das compras, do saldo gasto e reservado e do cadastro de endereços dos fornecedores.
- Dinheiro trafega em centavos inteiros.
- O aviso para continuar um chamado leva só identificadores e o motivo. O agente repete o pedido e recebe o resultado do dono do dado (acrescentado em 2027-01-01, na #35).
- O agente guarda em uma tabela própria o que precisa para continuar: pedidos, laudo, avisos tratados e tentativas (acrescentado em 2027-01-01, na #35).
- A tela só recebe dados pela `api`, que consulta o dono de cada um: autorização em `mandatos`; saldo, compras e fornecedores em `pagamentos`; leituras em `sensor` (acrescentado em 2027-01-01, na #46).
- Tudo que chega ao agente vem em `chamada-agente`, com o tipo definido pelo código (acrescentado em 2027-01-01, na #46).
- As consultas ao `sensor` recusam com `recusa-consulta`. Máquina que não existe e máquina de outra empresa recebem a mesma resposta (acrescentado em 2027-01-02, na #99).

## Alternativas consideradas

- **Tipos em TypeScript:** `mandatos` e `agente` são em Python.
- **Agente envia o preço:** o modelo passaria a influenciar o valor pago.
- **Avisar o agente já com o resultado da compra:** o agente confiaria em uma cópia, que pode estar velha.
- **`mandatos` controla o saldo:** a contabilidade ficaria dividida entre dois serviços.

## Consequências

- `pagamentos` faz uma consulta a mais ao vendedor antes de reservar.
- `pagamentos` precisa de permissão de conferência na tabela de autorizações, sem poder alterá-la.
