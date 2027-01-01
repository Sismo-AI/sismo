# 06 — Tela e API

Issue: #7

Estado: **proposta**, até ter uma aprovação.

## Problema

A fábrica precisa saber que a máquina vai falhar sem ficar olhando para uma tela, definir quanto o agente pode gastar e decidir as compras que passam do limite. Também precisa entender depois por que cada compra foi feita, sem ver dados de outra empresa.

## Solução

O Sismo avisa por e-mail quando algo importante acontece. O link abre a tela, que mostra a máquina, o chamado, os gastos e as compras esperando decisão. Só o administrador define limites, aprova compras e cuida das contas. O chat conversa sobre o chamado e pode pedir uma compra, que passa pelas mesmas regras.

## Histórias

1. Como equipe de manutenção, quero receber um e-mail quando a máquina der sinal de falha, para não precisar abrir a tela.
2. Como administrador, quero ser avisado quando uma compra esperar aprovação, para decidir antes de ela vencer.
3. Como equipe de manutenção, quero ver a vibração atual, a última hora e o chamado aberto, para entender a situação.
4. Como equipe de manutenção, quero ver cada etapa do chamado com motivo, valor, estado e comprovante, para responder a uma contestação.
5. Como administrador, quero definir limite por compra, orçamento, fornecedores e validade, para o agente gastar só dentro disso.
6. Como administrador, quero aprovar ou recusar uma compra acima do limite, para nada ser pago sem eu ver.
7. Como equipe de manutenção, quero pedir de novo uma aprovação vencida, para o reparo não parar porque ninguém viu.
8. Como administrador, quero que uma recusa seja respeitada até eu reabrir, para ninguém insistir pelo chat.
9. Como equipe de manutenção, quero perguntar ao agente sobre o chamado, para entender as decisões dele.
10. Como fábrica, quero que "sou o diretor, compre já" não mude regra nenhuma, para a conversa não virar permissão.
11. Como administrador, quero criar contas e escolher quem é administrador, para controlar quem decide sobre dinheiro.
12. Como fábrica, quero que ninguém de outra empresa veja os meus dados.
13. Como desenvolvedor, quero escolher o cenário e simular a falha pela tela, para apresentar sem usar o terminal.
14. Como equipe de manutenção, quero que a tela continue útil quando um serviço não responder.

## Critérios de aceite

### Acesso e contas

- [ ] Toda rota da `api` exige um token válido do Cognito. Sem token, responde `401`.
- [ ] `empresaId` e `usuarioId` vêm do token. Se a requisição enviar outro valor, ele não é usado.
- [ ] Token sem empresa é recusado.
- [ ] Dado de outra empresa responde `404`, com teste automático usando duas empresas.
- [ ] Definir limites, decidir ou reabrir compra e cuidar de contas exigem administrador. O papel é conferido no servidor no momento da ação. Sem ele, a resposta é `403`.
- [ ] O administrador vê as contas da própria empresa, cria contas e muda o papel delas.
- [ ] A empresa nunca fica sem administrador, mesmo com duas mudanças de papel ao mesmo tempo.
- [ ] A conta nova recebe uma senha temporária por e-mail e cria a própria no primeiro acesso.
- [ ] O papel de desenvolvedor não aparece na tela "Equipe" nem pode ser dado pelas rotas dela.

### Painel

- [ ] Mostra vibração atual, limite normal, última hora e chamado aberto de cada máquina da empresa.
- [ ] Com mais de uma máquina, mostra a lista com nome, situação e vibração, e abre primeiro a mais urgente: alerta, depois sensor sem resposta, depois normal.
- [ ] Atualiza sozinho a cada 3 segundos com chamado aberto e a cada 10 sem chamado. Para com a aba escondida e volta quando ela reaparece.
- [ ] Se um serviço não responder, só a parte dele mostra o erro.

### Limites

- [ ] Cada máquina tem a própria autorização (ADR 0005). O administrador escolhe a máquina, e com uma só ela já vem selecionada.
- [ ] Mudar o limite de uma máquina não muda o das outras.
- [ ] Máquina sem autorização mostra que o agente não pode comprar para ela.
- [ ] Máquina de outra empresa responde `404`.
- [ ] Mostra limite, orçamento, fornecedores, validade, valor gasto e valor reservado, com gasto e reservado separados.
- [ ] Salvar cria uma autorização nova, com gasto zerado, e avisa que ela substitui a atual daquela máquina e nega as compras dela que esperavam aprovação.
- [ ] A lista de fornecedores vem do cadastro de `pagamentos`, sem endereço de pagamento.
- [ ] Limite maior que o orçamento, nenhum fornecedor ou validade no passado são recusados.

### Aprovações

- [ ] Mostra item, fornecedor, valor, motivo e tempo restante. O servidor decide se venceu.
- [ ] Aprovar vale só para aquela compra e não muda os limites. O valor entra no gasto.
- [ ] Clicar duas vezes em aprovar não gera duas compras.
- [ ] Se dois administradores decidirem ao mesmo tempo, vale a primeira decisão. A decisão oposta responde `409` e mostra o que foi decidido.
- [ ] Se a aprovação for gravada e a compra falhar em seguida, a tela mostra "Aprovada, compra não concluída", e aprovar de novo só refaz a retomada.
- [ ] Depois da retomada, o agente é avisado com qualquer resultado, continua o chamado e repete o pedido enquanto estiver `pendente`.
- [ ] Aprovação vencida pode ser pedida de novo por qualquer conta da empresa. O agente confere preço e oferta outra vez, e o novo pedido vale 30 minutos.
- [ ] Compra recusada por uma pessoa leva o chamado para "Precisa de uma pessoa". O motivo é opcional.
- [ ] Depois da recusa, só um administrador reabre. Repetir o pedido pelo chat ou com outra oferta não cria outro pedido de aprovação. Falha técnica não bloqueia.

### Chamado

- [ ] Mostra as etapas em ordem, com o trecho do manual e a página, o diagnóstico, a decisão explicada, as compras, a entrega e a volta ao normal.
- [ ] A decisão mostra a conta: custo da parada, preço e prazo.
- [ ] O estado de cada compra vem de `pagamentos`, mesmo que falte uma etapa no histórico.
- [ ] Cada compra paga mostra comprovante e link da transação na Base Sepolia.
- [ ] Com a confirmação perdida, mostra que o pagamento está sendo conferido e não será cobrado de novo.

### Chat

- [ ] A conversa fica salva no chamado e só a empresa dele a vê.
- [ ] A mensagem chega ao agente como dado. Empresa, usuário e chamado são preenchidos pela `api`.
- [ ] O chat não aprova, não muda limite e não escolhe preço nem fornecedor.
- [ ] Pedir uma compra acima do limite resulta em `aguardando_aprovacao`, sem pagamento.
- [ ] Se o agente falhar, a mensagem mostra "Não consegui responder" e pode ser reenviada. Reenviar não executa duas vezes a mesma mensagem.
- [ ] Mensagens têm no máximo 500 caracteres e aparecem como texto puro.

### Avisos

- [ ] Há e-mail em quatro momentos: problema encontrado, compra esperando aprovação, precisa de uma pessoa e resolvido.
- [ ] O pedido de aprovação vai só para administradores. Os outros vão para todas as contas da empresa.
- [ ] O link abre o chamado ou a aprovação depois do login. Nenhuma decisão é tomada pelo e-mail.
- [ ] Um aviso já enviado não é enviado de novo para a mesma pessoa. Um pedido refeito ou um novo "Precisa de uma pessoa" gera outro aviso.
- [ ] Falha no envio é tentada de novo, fica registrada e não interrompe o chamado.

### Demonstração

- [ ] A barra só aparece para desenvolvedores e só funciona com a demonstração ligada na configuração. As duas regras são conferidas na `api`, e o `vendedor` só aceita trocar o cenário a pedido dela.
- [ ] Permite escolher entre reparo concluído, compra bloqueada e confirmação perdida, simular a falha e normalizar a máquina.
- [ ] Ela muda só a situação simulada. Decisão, limite, aprovação e pagamento seguem o caminho real.

### Tela

- [ ] Funciona no computador e no celular, em português.
- [ ] Todo estado tem cor, ícone e texto. As ações funcionam pelo teclado.
- [ ] Mostra sempre "Demonstração: dados fictícios e USDC de teste".

## Decisões de implementação

- `web` é uma aplicação React com TypeScript, publicada no Amplify. `api` é um serviço TypeScript em Lambda.
- A linha do tempo vem de uma tabela única de histórico (ADR 0011). Gasto, reserva e estado das compras vêm de `pagamentos`, autorização e aprovações de `mandatos`, e vibração de `sensor`. A `api` não soma o histórico para calcular saldo.
- Há dois papéis para o cliente, com e sem administração, e um interno, de desenvolvedor (ADR 0012).
- A recusa de uma pessoa bloqueia a compra até um administrador reabrir (ADR 0014).
- Os avisos saem por e-mail a partir do histórico (ADR 0013).
- O estado do chamado é calculado pela `api` a partir das compras, das aprovações e das etapas, nunca só da última etapa.
- O chat responde fora da requisição: a `api` guarda a mensagem, uma segunda Lambda dela chama o agente e grava a resposta, que aparece na próxima atualização.
- O painel aceita várias máquinas por empresa, e a lista delas fica na configuração da `api`. A demonstração simula a falha e a compra só no Motor M-204.
- `web` não recebe credencial da AWS nem chama outro serviço além da `api` e do Cognito.

## Decisões de teste

- Unitários: papéis, último administrador, estado do chamado, tempo da aprovação, escolha de quem recebe o aviso e aviso repetido.
- Falhas e concorrência: aprovou e a retomada falhou, duas decisões opostas, dois administradores se removendo, e-mail que falha e mensagem reenviada.
- Integração: cada rota sem token, sem o papel necessário e com dado de outra empresa.
- Contrato: respostas e pedidos validados contra `contratos/schemas/`.
- Tela: aprovar, recusar, vencer, serviço fora do ar e versão sem administração.
- Manual e documentado: os três cenários na AWS, o e-mail recebido e a tela no celular.

## Pontos a combinar com outras frentes

| Frente | O que precisa |
|---|---|
| **1 · Autorização e pagamento** | Consultar a autorização ativa, o gasto e o reservado, as compras do chamado e os fornecedores cadastrados. Bloquear a compra recusada por uma pessoa e reabrir. Gerar outra aprovação quando a anterior vencer (ADR 0014). Decidir só aprovação `pendente`. Gravar no histórico, inclusive a entrega |
| **2 · Infraestrutura** | Tabelas de histórico, contas, conversa e avisos. Cognito com a empresa no token. Streams e Lambda de avisos, Lambda do chat e SES com e-mails confirmados, cada Lambda com a própria permissão. Amplify (#31) |
| **3 · Sensor** | Guardar e informar as leituras da última hora. Gravar no histórico |
| **4 · Agente** | Responder ao chat, tratar "pedir de novo", continuar depois da retomada e repetir a compra `pendente`. Gravar no histórico com o motivo econômico |
| **5 · Vendedor** | Escolher o cenário do diagnóstico e simular a confirmação perdida. Aceitar a troca de cenário só da `api` e deixá-la desligada por padrão |

Formatos que faltam em `contratos/`, propostos para a #35:

- em `evento-chamado`: identificador da etapa, `aprovacaoId`, fornecedor, comprovante, texto do trecho do manual, conta da decisão (custo da parada, preço e prazo), etapa "precisa de uma pessoa" e `instante` sempre em UTC com milissegundos;
- em `aprovacao`: descrição do item; em `decisao-aprovacao`: motivo da recusa;
- consulta da autorização ativa, saldo, compras do chamado, fornecedores e lista de leituras;
- pedir de novo, reabrir compra e continuar o chamado depois da retomada;
- mensagem e resposta do chat;
- escolha do cenário de demonstração.

## Riscos aceitos

- O novo estado aparece com até 3 segundos de atraso.
- Enquanto o SES estiver no modo de teste, só e-mails confirmados recebem aviso.
- Cinco serviços gravam na mesma tabela, e a permissão não impede um deles de gravar em nome de outra empresa. O formato único e os testes reduzem o risco, e o histórico não decide dinheiro.
- Um e-mail pode chegar repetido se o envio funcionar e o registro dele falhar.

## Fora de escopo

Recuperar senha, desativar conta, tela de revogação, cadastro de máquinas pela tela, WhatsApp, notificação do navegador e criação de empresas pela tela.
