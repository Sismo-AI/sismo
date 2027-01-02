import { Hono } from 'hono';
import { findOfertaPorId, listOfertas, readLaudoDiagnostico } from './catalogo.ts';
import { createEntrega } from './create-entrega.ts';
import { createRepositorioEntregasEmMemoria } from './repositorio-entregas.ts';
import { createRepositorioCenarioEmMemoria } from './simulacao.ts';
import {
  isTipoCompra,
  type Entrega,
  type PerfilLaudoDiagnostico,
  type RepositorioCenarioDemonstracao,
  type RepositorioEntregas,
} from './tipos.ts';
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

type ResultadoExecucaoCompra =
  | { readonly status: 200; readonly corpo: Entrega; readonly cabecalhoRespostaPagamento: string }
  | { readonly status: 402; readonly corpo: { readonly erro: string; readonly mensagem: string }; readonly incluirRequisitos: true }
  | { readonly status: 409 | 410 | 503 | 504; readonly corpo: { readonly erro: string; readonly mensagem: string } };

export function createApp(opcoes: OpcoesAppVendedor = {}): Hono {
  const repositorioCenario = opcoes.repositorioCenario ?? createRepositorioCenarioEmMemoria();
  const repositorioEntregas = opcoes.repositorioEntregas ?? createRepositorioEntregasEmMemoria();
  const facilitador = opcoes.facilitador ?? createFacilitadorMemoria();
  const enderecosRecebedores = opcoes.enderecosRecebedores;
  const perfilLaudo = opcoes.perfilLaudo ?? 'falha_5_dias';
  const obterAgora = opcoes.obterAgora ?? (() => new Date());
  const comprasEmVoo = new Map<string, Promise<unknown>>();
  const app = new Hono();

  async function executarEmSerie<T>(chave: string, acao: () => Promise<T>): Promise<T> {
    const anterior = comprasEmVoo.get(chave);
    const proxima = (anterior ? anterior.catch(() => undefined) : Promise.resolve()).then(acao);
    comprasEmVoo.set(chave, proxima);
    try {
      return await proxima;
    } finally {
      if (comprasEmVoo.get(chave) === proxima) {
        comprasEmVoo.delete(chave);
      }
    }
  }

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

    const resultado = await executarEmSerie<ResultadoExecucaoCompra>(decodificado.identificadorPagamento, async () => {
      const existente = await repositorioEntregas.findPorIdentificador(decodificado.identificadorPagamento);
      if (existente) {
        if (existente.ofertaId !== oferta.ofertaId || existente.hashEnvelope !== decodificado.hashEnvelope) {
          return {
            status: 409,
            corpo: {
              erro: 'identificador_pagamento_conflitante',
              mensagem: 'Identificador de pagamento já utilizado com conteúdo ou oferta diferente.',
            },
          };
        }
        return {
          status: 200,
          corpo: existente.entrega,
          cabecalhoRespostaPagamento: existente.cabecalhoRespostaPagamento,
        };
      }

      if (Date.parse(oferta.validaAte) <= agora.getTime()) {
        return { status: 410, corpo: { erro: 'oferta_expirada', mensagem: 'Esta oferta expirou.' } };
      }

      const requisitoAceito = requisitoPagamento.accepts[0];
      const verificacao = await facilitador.verify(decodificado.envelopePagamento, requisitoAceito);
      if (!verificacao.valido) {
        if (verificacao.erro === 'facilitador_indisponivel') {
          return { status: 503, corpo: { erro: verificacao.erro, mensagem: verificacao.mensagem } };
        }
        return { status: 402, corpo: { erro: verificacao.erro, mensagem: verificacao.mensagem }, incluirRequisitos: true };
      }

      const liquidacao = await facilitador.settle(decodificado.envelopePagamento, requisitoAceito);
      if (!liquidacao.liquidado) {
        if (liquidacao.erro === 'facilitador_indisponivel') {
          return { status: 503, corpo: { erro: liquidacao.erro, mensagem: liquidacao.mensagem } };
        }
        return { status: 402, corpo: { erro: liquidacao.erro, mensagem: liquidacao.mensagem }, incluirRequisitos: true };
      }

      const laudo = readLaudoDiagnostico(perfilLaudo);
      const entrega = createEntrega(oferta, laudo, agora);
      const cabecalhoRespostaPagamento = buildCabecalhoRespostaPagamento(liquidacao.transacao, liquidacao.pagador);
      const cenario = await repositorioCenario.getCenario();
      const simulouPerdaConfirmacao = cenario === 'confirmacao_perdida' && oferta.tipo === 'peca';

      const persistido = await repositorioEntregas.saveEntrega({
        identificadorPagamento: decodificado.identificadorPagamento,
        ofertaId: oferta.ofertaId,
        hashEnvelope: decodificado.hashEnvelope,
        entrega,
        cabecalhoRespostaPagamento,
        simulouPerdaConfirmacao,
      });

      if (persistido.ofertaId !== oferta.ofertaId || persistido.hashEnvelope !== decodificado.hashEnvelope) {
        return {
          status: 409,
          corpo: {
            erro: 'identificador_pagamento_conflitante',
            mensagem: 'Identificador de pagamento já utilizado com conteúdo ou oferta diferente.',
          },
        };
      }

      if (persistido.entrega.comprovanteId !== entrega.comprovanteId) {
        return {
          status: 200,
          corpo: persistido.entrega,
          cabecalhoRespostaPagamento: persistido.cabecalhoRespostaPagamento,
        };
      }

      if (simulouPerdaConfirmacao) {
        return {
          status: 504,
          corpo: {
            erro: 'confirmacao_perdida',
            mensagem: 'Confirmação de entrega indisponível no momento. Reenvie o mesmo pagamento.',
          },
        };
      }

      return { status: 200, corpo: persistido.entrega, cabecalhoRespostaPagamento: persistido.cabecalhoRespostaPagamento };
    });

    if (resultado.status === 200) {
      c.header('PAYMENT-RESPONSE', resultado.cabecalhoRespostaPagamento);
      return c.json(resultado.corpo, 200);
    }
    if (resultado.status === 402) {
      c.header('PAYMENT-REQUIRED', encodeCabecalhoBase64(requisitoPagamento));
      return c.json(resultado.corpo, 402);
    }
    return c.json(resultado.corpo, resultado.status);
  });

  return app;
}
