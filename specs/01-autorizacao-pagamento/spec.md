# 01 — Autorização e pagamento

Issue: #2

Estado: **proposta**, até ter uma aprovação.

## Problema

O agente precisa comprar sem ninguém na frente da tela, mas a fábrica precisa garantir que ele só gaste o que autorizou. Uma conversa não pode ampliar limites, um vendedor não pode escolher quem recebe o dinheiro e uma resposta perdida não pode virar cobrança em dobro.

## Solução

A fábrica registra na tela o que autoriza para uma máquina: limite por compra, orçamento total, fornecedores e validade. O agente só pede a compra, informando a oferta e a justificativa. `mandatos` decide, com mandatos do AP2, se ela cabe na autorização. `pagamentos` reserva o valor, paga por x402 em USDC de teste e devolve um resultado claro: confirmada, pendente, recusada ou aguardando aprovação.

## Histórias

1. Como fábrica, quero registrar limite, orçamento, fornecedores e validade de uma máquina, para o agente comprar só dentro disso.
2. Como fábrica, quero que uma autorização nova substitua a ativa, para mudar os limites.
3. Como agente, quero pedir uma compra informando só a oferta, para não precisar de acesso a valor, destinatário ou carteira.
4. Como fábrica, quero que uma compra dentro da autorização seja paga e entregue sem a minha presença, para a linha não esperar.
5. Como fábrica, quero que uma compra acima do limite ou do orçamento espere a minha aprovação na tela, para nada ser pago sem eu ver.
6. Como fábrica, quero que fornecedor fora da lista ou autorização vencida ou revogada resulte em compra negada, sem pedido de aprovação.
7. Como fábrica, quero que uma oferta com preço, rede, ativo ou destinatário diferente do esperado não seja assinada.
8. Como fábrica, quero que repetir um pedido não cobre duas vezes.
9. Como fábrica, quero que uma resposta perdida seja recuperada antes de qualquer nova tentativa, para pagar uma única vez.
10. Como fábrica, quero que um pagamento feito e não entregue chame uma pessoa, para o dinheiro não sumir em silêncio.
11. Como equipe de manutenção, quero ver o motivo, a autorização, o valor, o estado e a transação de cada compra, para responder a uma contestação.

## Critérios de aceite

### Autorização

- [ ] Há no máximo uma autorização ativa por empresa e máquina. Criar outra revoga a anterior na mesma operação.
- [ ] `orcamentoTotalCentavos` menor que `limitePorCompraCentavos` ou `validaAte` no passado são recusados.
- [ ] Limite, orçamento, fornecedores e validade vêm só do mandato AP2 verificado.
- [ ] Os mandatos são assinados com duas chaves do KMS, e o registro do mandato assinado em log fica desligado.

### Compra

- [ ] O preço vem de `GET /ofertas/{ofertaId}`, e o destinatário vem do cadastro de fornecedores de `pagamentos`.
- [ ] A reserva é atômica e vem antes da assinatura. Duas compras simultâneas não passam juntas do orçamento.
- [ ] Antes de assinar, `pagamentos` confere mandato, rede `eip155:84532`, ativo USDC de teste, destinatário e valor. Qualquer divergência libera a reserva e responde `recusada` com o motivo.
- [ ] Oferta inexistente, expirada ou de outro fornecedor não é paga.
- [ ] Só `pagamentos` assina com a carteira, que é uma só.
- [ ] `confirmada` exige entrega e transação conferida na rede.
- [ ] A transação e o comprovante ficam ligados ao chamado.
- [ ] Vendedor fora do ar antes da assinatura libera a reserva e responde `recusada` com `vendedor_indisponivel`.

### Aprovação

- [ ] Acima do limite ou do orçamento, o resultado é `aguardando_aprovacao`, sem pagamento.
- [ ] A aprovação vale 30 minutos, para aquela oferta, fornecedor e valor. Se o preço mudar, a compra é `recusada`.
- [ ] Se a compra falhar antes da assinatura, a mesma aprovação ainda vale até expirar. Depois de assinada, não vale para outra assinatura.
- [ ] O valor aprovado entra no gasto e não muda o limite.

### Falhas

- [ ] Repetir um pedido `confirmada`, `pendente` ou `aguardando_aprovacao` não cria outra reserva nem outra assinatura.
- [ ] Cada tentativa leva um identificador aleatório (`payment-identifier` do x402). O pagamento assinado é guardado e reenviado sem mudanças.
- [ ] O pagamento assinado vale no máximo 5 minutos.
- [ ] Com resultado incerto, a reserva continua presa. A verificação acontece quando o mesmo pedido é repetido.
- [ ] Depois do prazo, se a rede mostra que o pagamento não foi usado, a reserva é liberada e a compra fica `recusada`.
- [ ] Se a rede mostra que foi pago e não há entrega, a compra continua `pendente`, o valor conta como gasto, uma pessoa é chamada e nada é pago de novo.
- [ ] A recusa do vendedor depois da assinatura não libera a reserva antes do prazo.

### Registro

- [ ] Toda decisão gera um evento com motivo, autorização, valor e estado.
- [ ] `mandatoFechado`, pagamento assinado e chaves não aparecem em log, histórico nem resposta ao agente.

## Decisões de implementação

- `mandatos` é um serviço Python com o SDK do AP2 na tag `v0.2.0`. `pagamentos` é um serviço TypeScript.
- Os formatos são os de `contratos/`. Esta frente não muda nenhum.
- `mandatos` é dono das autorizações e aprovações. `pagamentos` é dono das compras, do saldo e do cadastro de endereços, e só lê as autorizações.
- O saldo é contado por autorização. Uma autorização nova começa sem gastos.
- A chave da compra é `chamadoId:tipo`.
- O endereço de cada fornecedor vem da configuração de `pagamentos`. São duas carteiras de teste, uma por fornecedor, cujas chaves privadas não entram no repositório.
- A aprovação passa a `usada` quando `mandatos` emite o mandato fechado. A mesma chave de compra pode verificar de novo até a aprovação expirar, e `pagamentos` impede uma segunda assinatura com ela.
- Nenhuma rota de `mandatos` ou `pagamentos` é pública.

## Decisões de teste

- Unitários: limite, orçamento, fornecedor, validade, aprovação, reserva, conferências antes de assinar e cada saída de falha.
- Concorrência: duas compras ao mesmo tempo sobre o mesmo saldo.
- Contrato: entradas e saídas validadas contra `contratos/schemas/` com os exemplos.
- Assinatura: o que `mandatos` assina é verificado pelo próprio SDK.
- Manual e documentado: teste do KMS real (#30), uma compra confirmada na Base Sepolia e o cenário de confirmação perdida.

## Pontos a combinar com outras frentes

- **Vendedor:** declarar `payment-identifier`, guardar a entrega sem prazo curto de validade e, ao receber o mesmo pagamento assinado, devolver a mesma entrega e o mesmo `PAYMENT-RESPONSE`, mesmo depois de vencida a assinatura. Mesmo identificador com conteúdo diferente responde `409`. Usar os mesmos endereços de fornecedores.
- **Agente:** repetir o mesmo `pedido-compra` enquanto o resultado for `pendente`.
- **Infraestrutura:** quem escreve o CDK de `mandatos` e `pagamentos`, e como os serviços se chamam.
- **API:** onde gravar o `evento-chamado` e como chamar a retomada de uma compra aprovada.

## Riscos aceitos

- Uma compra `pendente` que ninguém repetir mantém o valor reservado.
- Uma carteira única não separa o dinheiro por empresa. A separação é feita pelo sistema.

## Fora de escopo

Tela e rotas da aplicação, login, infraestrutura como código, o vendedor, a decisão do agente e a tela de revogação.
