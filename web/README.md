# web

Tela do Sismo para a fábrica: login, criação da própria senha no primeiro acesso, menu conforme o papel, painel das máquinas, limites do agente, aprovações e equipe. Feita com React e TypeScript (Vite). Ela conversa só com a `api` e com o login do Cognito, e não guarda credencial da AWS.

## Rodar no computador

```bash
npm ci --ignore-scripts
npm run dev
```

Sem configuração, a tela abre com respostas simuladas. Qualquer senha funciona, menos `errada`.

| E-mail                 | O que mostra                                 |
| ---------------------- | -------------------------------------------- |
| `ana@fabrica.exemplo`  | Administrador, com a tela Equipe no menu     |
| `bia@fabrica.exemplo`  | Conta comum                                  |
| `nova@fabrica.exemplo` | Primeiro acesso, que pede a criação da senha |
| `davi@sismo.exemplo`   | Desenvolvedor, com a barra de demonstração   |

Para ver outra situação, acrescente ao endereço: `?cenario=normal`, `alerta`, `sensor-fora`, `vazio`, `api-fora`, `uma-maquina` ou `sem-maquina`.

As respostas simuladas só existem no `npm run dev`. Elas ficam fora do pacote publicado.

## Configurar

Com as três variáveis, a tela usa a `api` e o Cognito de verdade. Nenhuma delas é segredo: todas aparecem no navegador.

| Variável                    | Valor                                   |
| --------------------------- | --------------------------------------- |
| `VITE_API_URL`              | Endereço da `api`                       |
| `VITE_COGNITO_USER_POOL_ID` | Grupo de usuários do Cognito            |
| `VITE_COGNITO_CLIENT_ID`    | Cliente da tela no Cognito, sem segredo |

As variáveis entram no momento do `npm run build`. Mudar uma delas exige montar o pacote de novo.

A hospedagem precisa devolver `index.html` para endereços como `/chamados/cha-1042`. Sem isso, o link dos avisos dá erro 404. A regra testada está em [`docs/evidencias/amplify.md`](../docs/evidencias/amplify.md).

O pacote publicado sem as três variáveis mostra só um aviso de que falta configurar.

## Como o painel se comporta

- Com mais de uma máquina, mostra a lista e abre primeiro a mais urgente: alerta, depois sensor sem resposta, depois normal.
- Busca os dados a cada 10 segundos, ou a cada 3 com um chamado aberto.
- Para de buscar quando a aba fica escondida e busca na hora quando ela volta.
- Se um serviço cai, só a parte dele mostra o aviso. Se a `api` cai, os últimos dados ficam na tela com a hora deles.
- A hora da medida aparece ao lado do valor, para uma leitura antiga não parecer atual.

## Como o chamado se comporta

- `/chamados` lista os chamados da empresa. `/chamados/{chamadoId}` mostra um deles.
- A situação no topo vem pronta da `api`. Sem conferir as compras, a tela diz que não sabe, em vez de adivinhar.
- O estado de cada compra vem de `pagamentos`, mesmo que falte a etapa dela na linha do tempo.
- Compra paga mostra o comprovante e o link da transação na Base Sepolia. Confirmação perdida mostra que está sendo conferida e não será cobrada de novo.
- Busca os dados a cada 3 segundos com o chamado aberto, ou a cada 10 depois de resolvido.

## Como limites e aprovações se comportam

- Com uma máquina só, ela já vem selecionada em Limites. Com mais de uma, a pessoa escolhe, para não mudar a errada.
- A validade escolhida vale até o fim do dia, no horário de Brasília.
- As aprovações se atualizam a cada 10 segundos. O tempo restante usa o relógio do servidor, que também decide se venceu.
- A `api` diz qual ação cada compra aceita. A tela só mostra o botão dessa ação, e a `api` confere de novo.
- Depois de uma ação, os botões daquela compra só voltam quando a busca seguinte termina.
- Compra paga ou recusada mostra "Avisar o agente de novo". Ele repete a mesma decisão, sem cobrar outra vez, para o chamado não ficar parado se o aviso se perdeu.
- Sem resposta, a tela pede para conferir antes de repetir. Ela não diz que falhou, porque a compra pode ter acontecido.

## Como a conversa se comporta

- Fica dentro do chamado. A resposta aparece na atualização seguinte: 3 segundos enquanto o agente responde, 10 no resto do tempo.
- Se o envio ficar sem resposta, o texto continua no campo. Enviar de novo usa o mesmo identificador e não repete a mensagem.
- Tudo aparece como texto puro.
- No simulado, uma mensagem com a palavra "falha" falha na primeira vez e funciona ao reenviar.

## Como a barra de demonstração se comporta

- Só aparece para contas de desenvolvedor e com a demonstração ligada na `api`, que confere as duas regras de novo em cada ação.
- Troca o cenário, simula a falha e normaliza a máquina. Não muda limite, aprovação nem pagamento.
- O cenário só aparece escolhido depois que a `api` confirma. Ao recarregar a página, nenhum aparece escolhido, porque o `vendedor` não informa o atual.
- Se a troca ficar sem resposta, nenhum cenário fica marcado, porque não dá para saber qual vale.

A sessão vale só na aba aberta e termina ao fechar a aba ([ADR 0017](../docs/adr/0017-entrar-pela-tela-com-amplify-auth.md)).

## Pastas

| Pasta              | Conteúdo                                          |
| ------------------ | ------------------------------------------------- |
| `src/acesso`       | Login e primeira senha                            |
| `src/api`          | Chamadas para a `api`                             |
| `src/painel`       | Painel, gráfico e atualização                     |
| `src/limites`      | Limites de cada máquina                           |
| `src/aprovacoes`   | Compras que esperam decisão e as já decididas     |
| `src/chamados`     | Lista de chamados e o que o agente fez em cada um |
| `src/chat`         | Conversa com o agente dentro do chamado           |
| `src/demonstracao` | Barra para apresentar os três cenários            |
| `src/cena`         | Fundo animado, que muda com a situação da máquina |
| `src/simulado`     | Respostas simuladas                               |
| `prova-amplify`    | Página usada no teste do Amplify Hosting          |

## Conferir

```bash
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
```
