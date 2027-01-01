import { Hono } from 'hono';
import { findOfertaPorId, listOfertas, readLaudoDiagnostico } from './catalogo.ts';
import { createEntrega } from './create-entrega.ts';
import { createRepositorioEntregasEmMemoria } from './repositorio-entregas.ts';
import { createRepositorioCenarioEmMemoria } from './simulacao.ts';
import { isTipoCompra, type PerfilLaudoDiagnostico, type RepositorioCenarioDemonstracao, type RepositorioEntregas } from './tipos.ts';
import {
  buildCabecalhoRespostaPagamento,
  buildRequisitosPagamento,
  decodeEnvelopePagamento,
  encodeCabecalhoBase64,
  resolveEnderecoRecebedor,
} from './x402/build-requisitos.ts';
import { createFacilitadorMemoria } from './x402/facilitador-memoria.ts';
import type { FacilitadorX402 } from './x402/tipos-x402.ts';

export interface OpcoesAppVendedor {
  readonly repositorioCenario?: RepositorioCenarioDemonstracao;
  readonly repositorioEntregas?: RepositorioEntregas;
  readonly facilitador?: FacilitadorX402;
  readonly enderecosRecebedores?: Readonly<Record<string, string>>;
  readonly perfilLaudo?: PerfilLaudoDiagnostico;
  readonly obterAgora?: () => Date;
}

export function createApp(opcoes: OpcoesAppVendedor = {}): Hono {
  const repositorioCenario = opcoes.repositorioCenario ?? createRepositorioCenarioEmMemoria();
  const repositorioEntregas = opcoes.repositorioEntregas ?? createRepositorioEntregasEmMemoria();
  const facilitador = opcoes.facilitador ?? createFacilitadorMemoria();
  const enderecosRecebedores = opcoes.enderecosRecebedores;
  const perfilLaudo = opcoes.perfilLaudo ?? 'falha_5_dias';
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

  app.post('/ofertas/:ofertaId/comprar', async (c) => {
    const oferta = findOfertaPorId(c.req.param('ofertaId'));
    if (!oferta) {
      return c.json({ erro: 'oferta_inexistente', mensagem: 'Oferta não encontrada.' }, 404);
    }

    const enderecoRecebedor = resolveEnderecoRecebedor(oferta.fornecedorId, enderecosRecebedores);
    if (!enderecoRecebedor) {
      return c.json({ erro: 'recebedor_nao_configurado', mensagem: 'Endereço recebedor do fornecedor não configurado.' }, 500);
    }

    const agora = obterAgora();
    const requisitoPagamento = buildRequisitosPagamento(oferta, c.req.url, enderecoRecebedor);
    const cabecalhoComprovante = c.req.header('payment-signature');

    if (!cabecalhoComprovante) {
      if (Date.parse(oferta.validaAte) <= agora.getTime()) {
        return c.json({ erro: 'oferta_expirada', mensagem: 'Esta oferta expirou.' }, 410);
      }
      c.header('PAYMENT-REQUIRED', encodeCabecalhoBase64(requisitoPagamento));
      return c.json({ erro: 'pagamento_obrigatorio', mensagem: 'Pagamento obrigatório via x402.' }, 402);
    }

    const decodificado = decodeEnvelopePagamento(cabecalhoComprovante);
    if (!decodificado.ok) {
      if (Date.parse(oferta.validaAte) <= agora.getTime()) {
        return c.json({ erro: 'oferta_expirada', mensagem: 'Esta oferta expirou.' }, 410);
      }
      c.header('PAYMENT-REQUIRED', encodeCabecalhoBase64(requisitoPagamento));
      return c.json({ erro: decodificado.erro, mensagem: decodificado.mensagem }, 402);
    }

    const existente = await repositorioEntregas.findPorIdentificador(decodificado.identificadorPagamento);
    if (existente) {
      if (existente.ofertaId !== oferta.ofertaId || existente.hashEnvelope !== decodificado.hashEnvelope) {
        return c.json(
          {
            erro: 'identificador_pagamento_conflitante',
            mensagem: 'Identificador de pagamento já utilizado com conteúdo ou oferta diferente.',
          },
          409,
        );
      }
      c.header('PAYMENT-RESPONSE', existente.cabecalhoRespostaPagamento);
      return c.json(existente.entrega, 200);
    }

    if (Date.parse(oferta.validaAte) <= agora.getTime()) {
      return c.json({ erro: 'oferta_expirada', mensagem: 'Esta oferta expirou.' }, 410);
    }

    const requisitoAceito = requisitoPagamento.accepts[0];
    const verificacao = await facilitador.verify(decodificado.envelopePagamento, requisitoAceito);
    if (!verificacao.valido) {
      if (verificacao.erro === 'facilitador_indisponivel') {
        return c.json({ erro: verificacao.erro, mensagem: verificacao.mensagem }, 503);
      }
      c.header('PAYMENT-REQUIRED', encodeCabecalhoBase64(requisitoPagamento));
      return c.json({ erro: verificacao.erro, mensagem: verificacao.mensagem }, 402);
    }

    const liquidacao = await facilitador.settle(decodificado.envelopePagamento, requisitoAceito);
    if (!liquidacao.liquidado) {
      if (liquidacao.erro === 'facilitador_indisponivel') {
        return c.json({ erro: liquidacao.erro, mensagem: liquidacao.mensagem }, 503);
      }
      c.header('PAYMENT-REQUIRED', encodeCabecalhoBase64(requisitoPagamento));
      return c.json({ erro: liquidacao.erro, mensagem: liquidacao.mensagem }, 402);
    }

    const laudo = readLaudoDiagnostico(perfilLaudo);
    const entrega = createEntrega(oferta, laudo, agora);
    const cabecalhoRespostaPagamento = buildCabecalhoRespostaPagamento(liquidacao.transacao, liquidacao.pagador);
    const cenario = await repositorioCenario.getCenario();
    const simulouPerdaConfirmacao = cenario === 'confirmacao_perdida' && oferta.tipo === 'peca';

    await repositorioEntregas.saveEntrega({
      identificadorPagamento: decodificado.identificadorPagamento,
      ofertaId: oferta.ofertaId,
      hashEnvelope: decodificado.hashEnvelope,
      entrega,
      cabecalhoRespostaPagamento,
      simulouPerdaConfirmacao,
    });

    if (simulouPerdaConfirmacao) {
      return c.json(
        {
          erro: 'confirmacao_perdida',
          mensagem: 'Confirmação de entrega indisponível no momento. Reenvie o mesmo pagamento.',
        },
        504,
      );
    }

    c.header('PAYMENT-RESPONSE', cabecalhoRespostaPagamento);
    return c.json(entrega, 200);
  });

  return app;
}
