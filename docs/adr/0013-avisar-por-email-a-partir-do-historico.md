# 0013 — Avisar por e-mail a partir do histórico

Status: proposta

Data: 2026-12-30

## Contexto

O Sismo promete avisar antes da falha. Se a pessoa precisar abrir a tela para saber, uma compra esperando aprovação pode vencer sem ninguém ver.

## Decisão

- O Sismo envia e-mail pelo Amazon SES em quatro momentos: problema encontrado, compra esperando aprovação, precisa de uma pessoa e resolvido.
- O envio nasce da gravação no histórico (ADR 0011). Os outros serviços não enviam mensagem.
- O e-mail só informa e leva à tela. Decidir continua exigindo login.

## Alternativas consideradas

- **WhatsApp:** depende de conta comercial e de mensagens aprovadas pela Meta, um risco para uma semana.
- **Telegram:** cada pessoa precisaria ligar a própria conta a um robô.
- **Notificação do navegador:** no iPhone, exige adicionar o site à tela inicial.
- **Aprovar pelo e-mail:** quem tivesse acesso à caixa de entrada poderia liberar dinheiro.

## Consequências

- Outro canal pode ser acrescentado sem mudar os outros serviços.
- No modo de teste do SES, só e-mails confirmados recebem mensagens. A equipe precisa confirmar os endereços antes da demonstração.
- Se o envio falhar, ele é tentado de novo. Perder um aviso é pior que repetir, então um e-mail duplicado raro é aceito.
