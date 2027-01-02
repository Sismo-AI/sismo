# Prova do Amplify

Publica uma página simples no Amplify para confirmar que a conta da AWS permite (#31). O resultado fica em `docs/evidencias/amplify.md`. Esta pasta é só do teste e pode ser apagada quando a tela existir.

Os comandos criam e apagam recursos na AWS. Rode só com a autorização do dono da tarefa, no CloudShell, em `us-east-1`, a partir desta pasta.

## Publicar

```bash
export AWS_REGION=us-east-1
APP=$(aws amplify create-app --name sismo-prova-amplify --platform WEB \
  --custom-rules '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>","target":"/index.html","status":"200"}]' \
  --query app.appId --output text)
aws amplify create-branch --app-id "$APP" --branch-name prova --query branch.branchName --output text
(cd site && python3 -m zipfile -c ../site.zip index.html estilo.css)
read -r JOB ENVIO < <(aws amplify create-deployment --app-id "$APP" --branch-name prova \
  --query '[jobId,zipUploadUrl]' --output text)
curl --fail --silent --show-error --upload-file site.zip "$ENVIO"
aws amplify start-deployment --app-id "$APP" --branch-name prova --job-id "$JOB" --query jobSummary.status --output text
```

A regra em `--custom-rules` faz um caminho interno, como `/chamados/1`, abrir a mesma página. A tela do Sismo vai precisar disso. Arquivos com as extensões da lista são entregues como estão.

## Conferir

Espere cerca de um minuto. O primeiro comando precisa responder `SUCCEED`, e os quatro seguintes, `200`.

```bash
SITE="https://prova.$APP.amplifyapp.com"
aws amplify get-job --app-id "$APP" --branch-name prova --job-id "$JOB" --query job.summary.status --output text
for CAMINHO in / /estilo.css /chamados/1 /chamados/1/; do
  curl --silent --output /dev/null --write-out "%{http_code} $CAMINHO\n" "$SITE$CAMINHO"
done
echo "$SITE"
```

Abra o endereço no navegador e confira o fundo colorido, que vem do `estilo.css`.

## Apagar

```bash
export AWS_REGION=us-east-1
for ID in $(aws amplify list-apps --query "apps[?name=='sismo-prova-amplify'].appId" --output text); do
  aws amplify delete-app --app-id "$ID" --query app.name --output text
done
aws amplify list-apps --query "apps[?name=='sismo-prova-amplify'].name" --output text
rm -f site.zip
```

O último `list-apps` não pode mostrar nada. Os comandos funcionam mesmo se o CloudShell tiver reiniciado.
