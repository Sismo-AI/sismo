import { SendEmailCommand, type SESv2Client } from '@aws-sdk/client-sesv2';
import type { Correio } from '../tipos.ts';

type Opcoes = { remetente: string; prazoMs: number };

const toTexto = (Data: string) => ({ Data, Charset: 'UTF-8' });

export const createCorreio = (cliente: Pick<SESv2Client, 'send'>, { remetente, prazoMs }: Opcoes): Correio => ({
  async sendEmail({ para, assunto, texto, html }) {
    const comando = new SendEmailCommand({
      FromEmailAddress: remetente,
      Destination: { ToAddresses: [para] },
      Content: { Simple: { Subject: toTexto(assunto), Body: { Text: toTexto(texto), Html: toTexto(html) } } },
    });
    await cliente.send(comando, { abortSignal: AbortSignal.timeout(prazoMs) });
  },
});
