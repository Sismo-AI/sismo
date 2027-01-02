# 02 — Infraestrutura e publicação

Issue: #3

Estado: **proposta**, até ter uma aprovação.

## Problema

O Sismo só vale para a banca se funcionar na AWS com os computadores da equipe desligados. Hoje nada está publicado, e as outras frentes não sabem como os serviços se chamam, quais acessos recebem nem como chegam à AWS.

## Solução

Um projeto CDK publica tudo em uma conta, em `us-east-1`. A equipe de manutenção abre a tela por um endereço público e entra com a conta que recebeu. Cada serviço recebe só o acesso de que precisa, e apenas `pagamentos` assina com a carteira. O GitHub Actions verifica cada PR e, depois do merge na `main` e da aprovação da PO, publica na AWS.

## Histórias

1. Como equipe de manutenção, quero abrir o Sismo por um endereço público, para acompanhar a máquina de qualquer lugar.
2. Como equipe de manutenção, quero que o chamado continue com a página fechada, para o reparo não depender do meu navegador.
3. Como fábrica, quero que ninguém se cadastre sozinho, para só pessoas convidadas verem meus dados.
4. Como fábrica, quero que uma requisição sem token válido seja recusada antes de chegar ao código, para proteger minhas operações.
5. Como fábrica, quero que só `pagamentos` consiga assinar com a carteira, para um agente manipulado não gastar por conta própria.
6. Como fábrica, quero que um alerta entregue duas vezes não gere duas compras, para não pagar em dobro.
7. Como equipe de manutenção, quero que um alerta que falhou fique guardado, para descobrir o que aconteceu.
8. Como PO, quero aprovar cada publicação, para nada chegar à AWS sem eu saber.
9. Como equipe, quero que uma permissão ampla demais seja barrada no PR, para o erro não chegar à AWS.
10. Como equipe, quero um roteiro para preparar a conta, publicar e remover tudo, para outra pessoa conseguir repetir e os custos acabarem depois da banca.

## Critérios de aceite

### Publicação

- [ ] A infraestrutura está em CDK. O que for criado fora dele está no roteiro, com o motivo.
- [ ] O merge na `main` publica pelo GitHub Actions, só depois da aprovação da PO.
- [ ] O acesso do GitHub à AWS é temporário e só vale para a `main` deste repositório. Um PR não consegue usá-lo.
- [ ] Outra pessoa da equipe consegue preparar uma conta e publicar seguindo `infra/README.md`.
- [ ] O roteiro explica como criar a primeira conta, abastecer a carteira e remover tudo.
- [ ] Os três cenários funcionam na AWS com os computadores da equipe desligados.
- [ ] A tela abre pelo Amplify. Se a conta bloquear, uma Lambda serve a página, com o motivo registrado.

### Acesso

- [ ] O autocadastro do Cognito está desligado, e a tentativa de se cadastrar falha.
- [ ] A empresa vai no token, e o cliente da tela não consegue mudá-la.
- [ ] Toda rota da `api` recusa requisição sem token, com token vencido ou de outro aplicativo.
- [ ] `mandatos`, `pagamentos` e o sensor não têm endereço público.
- [ ] A troca de cenário do `vendedor` não tem rota pública.

### Permissões

- [ ] Só `pagamentos` assina com a chave da carteira. Só `mandatos` assina com as chaves dos mandatos.
- [ ] O agente não acessa chaves, autorizações nem compras.
- [ ] Só a `api` consegue chamar as funções que criam autorização, aprovam e retomam compra.
- [ ] `sensor`, `agente`, `mandatos` e `pagamentos` só acrescentam ao histórico. Só a `api` lê.
- [ ] Permissão com curinga sem motivo registrado quebra a verificação do PR.

### Falhas

- [ ] Alerta que falha 3 vezes vai para uma fila de falhas e fica guardado por até 14 dias.
- [ ] Aviso por e-mail que falha também vai para uma fila de falhas.

## Decisões de implementação

- CDK em TypeScript, com uma aplicação e uma stack por parte do sistema.
- Publicação pelo GitHub Actions, com acesso temporário (OIDC) e aprovação, em uma única conta (ADR 0015).
- Serviços internos chamados direto. `mandatos` e `pagamentos` têm uma função por tipo de chamador (ADR 0016).
- O alerta passa pela fila. O chat e a continuação do chamado seguem o desenho da spec 06: a `api` chama o agente fora da requisição.
- O agente usa o Claude Haiku 4.5 pelo Bedrock e roda no AgentCore.
- **A frente 2 escreve o CDK de todos os serviços.** Cada frente entrega o próprio pacote pronto para enviar, com a função de entrada e a lista de variáveis de ambiente no README.
- Cada dado tem um dono: `mandatos`, `pagamentos`, `vendedor` e `api` têm tabelas separadas. `pagamentos` só confere a autorização, como define o ADR 0006.
- Os endereços de pagamento dos fornecedores saem de uma única configuração, enviada a `vendedor` e `pagamentos`, para os dois não divergirem. `pagamentos` continua sem confiar no endereço que vem no `402`.
- Tabelas, filas e logs são apagados com o projeto. As chaves do KMS são apagadas após 7 dias, o prazo mínimo da AWS.

## Valores escolhidos

Quando o repositório já sugere um valor, ele é usado. Os outros são escolhas desta frente e podem mudar na revisão.

| Valor | Origem |
|---|---|
| Região `us-east-1` | Repositório: a prova do manual (#32) usou essa região |
| Publicação depois do merge na `main`, com OIDC e aprovação | Repositório: seção 11 do README e critério da #3 |
| Chaves `ECC_NIST_P256` para os mandatos | Repositório: ADR 0004 |
| Leitor da fila com até 5 minutos | Desafio 2: mesmo limite da função que chamava o agente |
| Alerta escondido por 6 minutos durante a leitura | Escolha: 1 minuto a mais que o leitor |
| 3 tentativas antes da fila de falhas | Escolha: tolera uma falha passageira sem repetir para sempre |
| Alerta com falha guardado por até 14 dias | Escolha: o máximo que o SQS permite, para cobrir a entrega e a banca |
| Alerta sem leitura guardado por 4 dias | Padrão do SQS |
| Chaves apagadas após 7 dias | Mínimo do KMS |

## Decisões de teste

- **Automáticos, no PR:** autocadastro desligado, rotas com token, quem pode usar o acesso do GitHub à AWS, quem assina com cada chave, o que o agente não acessa, serviços sem endereço público, filas de falhas e bloqueio de permissão com curinga.
- **Montagem, no PR:** a infraestrutura é montada com os pacotes reais, sem publicar.
- **Manual e documentado:** publicação que espera a aprovação, Amplify (#31), login, tentativa de cadastro, requisição sem token, os três cenários e a remoção.

## Pontos a combinar com outras frentes

| Frente | O que precisa |
|---|---|
| **1 · Autorização e pagamento** | Confirmar que a frente 2 escreve o CDK. Entregar uma função de entrada por tipo de chamador. Definir as chaves das tabelas. Dizer como empacotar o SDK do AP2, que vem do Git |
| **3 · Sensor** | Decidir se usa o IoT Core. Nos dois casos, o alerta chega à fila |
| **4 · Agente** | Escolher entre zip e imagem Docker para o AgentCore. A recomendação é zip: funcionou no desafio 2 e dispensa Docker para publicar. A #26 prevê Docker. Definir, com a frente 1, quem repete uma compra `pendente`: a assinatura pode valer 5 minutos, o mesmo tempo máximo do leitor da fila. Confirmar também se o manual usa o Knowledge Bases na demonstração, já que a #32 passou |
| **5 · Vendedor** | Atender à troca de cenário por chamada direta da `api`, no lugar da rota `POST /simulacao/cenario` do plano 05. Dizer se `GET /entregas/{identificador}` ainda será pública. Confirmar o facilitador: no desafio 2, o da x402.org ficou sem saldo para o gás e o da PayAI funcionou |
| **6 · Tela e API** | Confirmar as tabelas de histórico, contas, conversa e avisos. Escolher entre tela de login própria e a do Cognito. Informar os e-mails para confirmar no SES |
| **7 · PO** | Aprovar as publicações no GitHub e levar a `develop` para a `main` mais de uma vez antes da entrega, para testar na AWS |

## Riscos aceitos

- Uma conta só: uma publicação com erro afeta todo o ambiente.
- A fila pode atrasar um alerta em cerca de 6 minutos a cada tentativa que falhar.
- O mesmo alerta pode ser investigado duas vezes, mas não cobrado duas vezes.
- Sem cópia de segurança dos dados, que são fictícios.

## Fora de escopo

Publicação sem aprovação, CloudFront, que a organização bloqueia, domínio próprio, mais de um ambiente, regras de negócio dos serviços e conteúdo da tela.
