# Evidência: publicação de uma página no Amplify (#31)

Data: `2026-12-30`
Região: `us-east-1`
Envio: zip, sem ligar o Amplify ao GitHub

## Resultado

**A conta aceita o Amplify.** A página de teste foi publicada (`SUCCEED`) e respondeu por HTTPS. A alternativa de servir a tela por uma Lambda não é necessária.

O teste usou o acesso de uma pessoa, pelo CloudShell. A publicação pelo GitHub Actions ainda não foi testada.

## Caminhos internos

A tela precisa abrir em endereços como `/chamados/1`, que não existem como arquivo. A primeira regra testada não funcionou:

| Caminho | Regra 1: `/<*>` com `404-200` | Regra 2: só caminhos que não são arquivos, com `200` |
|---|---|---|
| `/` | `200` | `200` |
| `/estilo.css` | `200` | `200` |
| `/chamados/1` | `301` para `/chamados/1/`, que deu `404` | `200` |
| `/chamados/1/` | `404` | `200` |

No navegador, `/chamados/1` abriu a página com o estilo aplicado.

A tela do Sismo deve usar a regra 2, que a frente 2 vai levar para o CDK:

```json
[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>","target":"/index.html","status":"200"}]
```

## Cuidado para a tela

A regra 2 reconhece um arquivo pela extensão. Se a tela usar uma extensão fora da lista, como `.pdf` ou `.webmanifest`, ela precisa ser acrescentada. Sem isso, o Amplify entrega a página no lugar do arquivo.

## Limpeza

O aplicativo de teste foi apagado. A listagem seguinte não mostrou nenhum `sismo-prova-amplify` na região.
