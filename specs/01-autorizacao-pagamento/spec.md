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
12. Como administrador, quero que uma compra recusada continue bloqueada até eu reabrir, para ninguém insistir pelo chat.
13. Como equipe de manutenção, quero que uma aprovação vencida possa ser pedida de novo, para o reparo não parar.
14. Como fábrica, quero ver a autorização, o saldo, as compras e os fornecedores na tela, para acompanhar os gastos.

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
- [ ] Aprovar gera um mandato só para aquela compra, sem substituir a autorização ativa ([ADR 0018](../../docs/adr/0018-emitir-mandato-unico-para-compra-aprovada.md)).
- [ ] O valor aprovado entra no gasto, mesmo acima do orçamento, e não muda o limite.
- [ ] Repetir uma compra `aguardando_aprovacao` consulta `mandatos` de novo e segue a tabela de "Repetir uma compra" em [`contratos/README.md`](../../contratos/README.md#repetir-uma-compra).
- [ ] A recusa de uma pessoa bloqueia a chave da compra, mesmo com outra oferta, até um administrador reabrir. Reabrir não aprova (ADR 0014).
- [ ] Aprovação vencida gera outra para a mesma compra. Dois pedidos ao mesmo tempo geram uma só.
- [ ] Trocar a autorização passa as aprovações `pendente` e `aprovada` da antiga a `expirada`, sem contar como recusa, e grava a etapa `aprovacao` de cada uma. A `usada` mantém o estado, mas não libera outra verificação (ADR 0010).
- [ ] Depois da troca, o pedido seguinte passa por todas as regras da nova e só gera outra aprovação se precisar. Uma compra recusada por uma pessoa continua bloqueada, e um pagamento já assinado segue a regra de `pendente`.

### Falhas

- [ ] Repetir um pedido `confirmada`, `pendente` ou `aguardando_aprovacao` não cria outra reserva nem outra assinatura.
- [ ] Cada tentativa leva um identificador aleatório (`payment-identifier` do x402). O pagamento assinado é guardado e reenviado sem mudanças.
- [ ] O pagamento assinado vale no máximo 5 minutos.
- [ ] Com resultado incerto, a reserva continua presa. A verificação acontece quando o mesmo pedido é repetido.
- [ ] Depois do prazo, se a rede mostra que o pagamento não foi usado, a reserva é liberada e a compra fica `recusada`.
- [ ] Se a rede mostra que foi pago e não há entrega, a compra continua `pendente`, o valor conta como gasto, uma pessoa é chamada e nada é pago de novo.
- [ ] A recusa do vendedor depois da assinatura não libera a reserva antes do prazo.
- [ ] Se a assinatura de uma compra aprovada venceu sem uso, a tentativa seguinte envia `aprovacaoGasta`, e a aprovação antiga não serve mais.

### Consultas da tela

- [ ] Autorização da máquina, aprovações, saldo, compras do chamado e fornecedores seguem "Consultas da tela" em [`contratos/README.md`](../../contratos/README.md#consultas-da-tela).
- [ ] A lista de aprovações traz as 100 mais recentes da empresa.
- [ ] Uma empresa nunca recebe dados de outra, nem descobre que eles existem.

### Registro

- [ ] Toda decisão sobre uma compra gera um evento com motivo, autorização, valor e estado, sem repetição (ADR 0011). `mandatos` grava a etapa `aprovacao`, e `pagamentos` grava `verificacao` e as seguintes.
- [ ] Criar uma autorização não gera evento, porque não há chamado. Ela fica registrada em `mandatos`.
- [ ] `mandatoFechado`, pagamento assinado e chaves não aparecem em log, histórico nem resposta ao agente.

## Decisões de implementação

- `mandatos` é um serviço Python com o SDK do AP2 na tag `v0.2.0`. `pagamentos` é um serviço TypeScript.
- Os formatos são os de `contratos/`. Esta frente não muda nenhum.
- `mandatos` é dono das autorizações e aprovações. `pagamentos` é dono das compras, do saldo e do cadastro de endereços, e só lê as autorizações.
- O saldo é contado por autorização. Uma autorização nova começa sem gastos.
- A chave da compra é `chamadoId:tipo`.
- Em `pedido-verificacao`, `gastoCentavos` soma o gasto e o reservado da autorização, sem contar a própria compra. Se o saldo mudar antes da reserva, `pagamentos` consulta `mandatos` de novo.
- Há uma função por operação em `mandatos` e `pagamentos`, como no `sensor`. Cada uma recebe o formato do contrato direto e tem um só chamador, como pede o ADR 0016:

| Chamador | `mandatos` | `pagamentos` |
|---|---|---|
| `api` | Criar autorização, ver a da máquina, listar aprovações, decidir e reabrir | Retomar compra, ver saldo, listar compras e listar fornecedores |
| `pagamentos` | Verificar compra | — |
| `agente` | — | Comprar |

- Uma recusa sem formato em `contratos/` termina a função com erro. O motivo vai para o log, sem dados sensíveis, e nada é gravado nem pago. Vale para pedido fora do formato, autorização com valores ou validade inválidos, decidir, reabrir ou retomar uma aprovação que não existe ou é de outra empresa e `mandatos` fora do ar. Na verificação, a aprovação inválida tem formato: `negada`, com `aprovacao_invalida`. A `api` mostra "serviço indisponível".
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
- **Agente:** repetir o mesmo `pedido-compra` enquanto o resultado for `pendente`. Erro da função de compra não é `recusada`: o agente repete o mesmo pedido, sem trocar a oferta e com limite de tentativas.
- **Infraestrutura:** a frente 2 escreve o CDK, com uma função por operação. A primeira compra na AWS depende do passo 5 do plano dela, e as funções de aprovação, retomada e consulta pedem outra publicação depois.

## Riscos aceitos

- Uma compra `pendente` que ninguém repetir mantém o valor reservado.
- Com mais de 100 aprovações mais novas na empresa, uma compra recusada sai da lista e não pode mais ser reaberta pela tela.
- Uma carteira única não separa o dinheiro por empresa. A separação é feita pelo sistema.

## Fora de escopo

Tela e rotas da aplicação, login, infraestrutura como código, o vendedor, a decisão do agente e a tela de revogação.
