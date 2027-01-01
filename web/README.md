# web

Tela do Sismo para a fábrica: login, criação da própria senha no primeiro acesso, menu conforme o papel e painel das máquinas. Feita com React e TypeScript (Vite). Ela conversa só com a `api` e com o login do Cognito, e não guarda credencial da AWS.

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

Para ver outra situação no painel, acrescente ao endereço: `?cenario=normal`, `alerta`, `sensor-fora`, `vazio`, `api-fora`, `uma-maquina` ou `sem-maquina`.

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
- A última hora e o chamado aberto ainda não vêm da `api`. Até os formatos deles existirem em `contratos/`, essas duas partes aparecem como indisponíveis fora da simulação.
- A hora da medida aparece ao lado do valor, para uma leitura antiga não parecer atual.

A sessão vale só na aba aberta e termina ao fechar a aba ([ADR 0017](../docs/adr/0017-entrar-pela-tela-com-amplify-auth.md)).

## Pastas

| Pasta           | Conteúdo                                          |
| --------------- | ------------------------------------------------- |
| `src/acesso`    | Login e primeira senha                            |
| `src/api`       | Chamadas para a `api`                             |
| `src/painel`    | Painel, gráfico e atualização                     |
| `src/cena`      | Fundo animado, que muda com a situação da máquina |
| `src/simulado`  | Respostas simuladas                               |
| `prova-amplify` | Página usada no teste do Amplify Hosting          |

## Conferir

```bash
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
```
