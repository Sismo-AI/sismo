import { Hono } from 'hono';
import { findOfertaPorId, listOfertas } from './catalogo.ts';
import { createRepositorioCenarioEmMemoria } from './simulacao.ts';
import { isTipoCompra, type RepositorioCenarioDemonstracao } from './tipos.ts';

export interface OpcoesAppVendedor {
  readonly repositorioCenario?: RepositorioCenarioDemonstracao;
  readonly obterAgora?: () => Date;
}

export function createApp(opcoes: OpcoesAppVendedor = {}): Hono {
  const repositorioCenario = opcoes.repositorioCenario ?? createRepositorioCenarioEmMemoria();
  const obterAgora = opcoes.obterAgora ?? (() => new Date());
  const app = new Hono();

  app.get('/saude', (c) => c.json({ estado: 'ok' }, 200));

  app.get('/ofertas', async (c) => {
    const tipo = c.req.query('tipo');
    if (tipo !== undefined && !isTipoCompra(tipo)) {
      return c.json({ erro: 'tipo_invalido', mensagem: 'Tipo de oferta inválido.' }, 400);
    }
    const codigoPeca = c.req.query('codigoPeca');
    const cenario = await repositorioCenario.getCenario();
    const ofertas = listOfertas(cenario, { tipo, codigoPeca }, obterAgora());
    return c.json({ ofertas }, 200);
  });

  app.get('/ofertas/:ofertaId', (c) => {
    const oferta = findOfertaPorId(c.req.param('ofertaId'));
    if (!oferta) {
      return c.json({ erro: 'oferta_inexistente', mensagem: 'Oferta não encontrada.' }, 404);
    }
    return c.json(oferta, 200);
  });

  return app;
}
