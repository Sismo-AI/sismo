# 0016 — Chamar os serviços internos direto, sem endereço público

Status: proposta

Data: 2026-12-30

## Contexto

`contratos/README.md` deixou para a frente 2 a forma como os serviços se chamam. A spec 01 exige que `mandatos` e `pagamentos` não tenham rota pública. O `vendedor` precisa de HTTP por causa do x402.

## Decisão

- `mandatos`, `pagamentos` e o serviço do sensor rodam em Lambda, chamados pelo SDK da AWS. O mesmo pacote gera uma função para cada tipo de chamador, e cada chamador só pode chamar a sua. Assim, `pagamentos` verifica uma compra em `mandatos`, mas não consegue aprovar nem criar autorização.
- O alerta do sensor chega ao agente por uma fila SQS. Uma Lambda lê a fila e chama o agente. Depois de 3 falhas, o alerta vai para uma fila de falhas.
- Só a `api`, com token do Cognito, e o `vendedor` têm endereço público. No `vendedor`, as rotas públicas são listadas uma a uma.
- A troca de cenário do `vendedor` não é publicada. A `api` chama a função dele direto.

## Alternativas consideradas

- **HTTP interno com assinatura da AWS:** funciona, mas acrescenta um endereço por serviço para proteger.
- **Uma função por serviço, que confere o chamador pelo conteúdo do pedido:** o chamador poderia mentir.
- **Rede privada (VPC):** isola mais, mas traz custo e configuração que a demonstração não precisa.
- **Uma fila entre todos os serviços:** a compra precisa de resposta na hora para o agente decidir o próximo passo.

## Consequências

- Ninguém fora da conta alcança `pagamentos`, mesmo conhecendo o nome da função.
- A separação é feita pela permissão da AWS, porque uma Lambda não sabe com segurança quem a chamou. Em troca, `mandatos` e `pagamentos` precisam de mais de uma função de entrada.
- A fila pode entregar o mesmo alerta duas vezes. A chave da compra em `pagamentos` impede a segunda cobrança.
- Para rodar no computador, cada pacote precisa de um cliente simulado dos outros serviços.
