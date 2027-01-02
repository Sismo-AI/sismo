import { createHash } from 'node:crypto';
import type { Oferta } from '../tipos.ts';
import {
  ATIVO_USDC_BASE_SEPOLIA,
  REDE_BASE_SEPOLIA,
  type EnvelopePagamentoX402,
  type RequisitoAceitoX402,
  type RequisitoPagamentoX402,
  type ResultadoDecodificacaoEnvelope,
} from './tipos-x402.ts';

export const ENDERECOS_RECEBEDORES_PADRAO: Readonly<Record<string, string>> = {
  'forn-manutencao': '0x1111111111111111111111111111111111111111',
  'forn-rolamentos': '0x2222222222222222222222222222222222222222',
};

export function resolveEnderecoRecebedor(
  fornecedorId: string,
  recebedores: Readonly<Record<string, string>> = ENDERECOS_RECEBEDORES_PADRAO,
): string | null {
  return recebedores[fornecedorId] ?? null;
}

export function buildRequisitosPagamento(
  oferta: Oferta,
  urlRecurso: string,
  enderecoRecebedor: string,
  mensagemErro: string = 'Pagamento obrigatório para concluir a compra.',
): RequisitoPagamentoX402 {
  const requisitoAceito: RequisitoAceitoX402 = {
    scheme: 'exact',
    network: REDE_BASE_SEPOLIA,
    amount: String(oferta.precoCentavos),
    asset: ATIVO_USDC_BASE_SEPOLIA,
    payTo: enderecoRecebedor,
    maxTimeoutSeconds: 300,
    extra: {
      name: 'USDC',
      version: '2',
    },
  };

  return {
    x402Version: 2,
    error: mensagemErro,
    resource: {
      url: urlRecurso,
      description: oferta.descricao,
      mimeType: 'application/json',
    },
    accepts: [requisitoAceito],
    extensions: {
      'payment-identifier': {
        info: {
          required: true,
        },
      },
    },
  };
}

export const encodeCabecalhoBase64 = (dado: unknown): string => Buffer.from(JSON.stringify(dado), 'utf8').toString('base64');

export function buildCabecalhoRespostaPagamento(transacao: string, pagador: string): string {
  return encodeCabecalhoBase64({
    success: true,
    transaction: transacao,
    network: REDE_BASE_SEPOLIA,
    payer: pagador,
  });
}

function serializeCanonico(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') {
    return JSON.stringify(valor);
  }
  if (Array.isArray(valor)) {
    return `[${valor.map((item) => serializeCanonico(item)).join(',')}]`;
  }
  const registro = valor as Record<string, unknown>;
  const chavesOrdenadas = Object.keys(registro).sort();
  const pares = chavesOrdenadas
    .filter((chave) => registro[chave] !== undefined)
    .map((chave) => `${JSON.stringify(chave)}:${serializeCanonico(registro[chave])}`);
  return `{${pares.join(',')}}`;
}

export function hashEnvelopeCanonico(envelopePagamento: EnvelopePagamentoX402): string {
  return createHash('sha256').update(serializeCanonico(envelopePagamento), 'utf8').digest('hex');
}

function extractIdentificadorPagamento(envelopePagamento: EnvelopePagamentoX402): string | null {
  const extensoes = envelopePagamento.extensions;
  if (typeof extensoes !== 'object' || extensoes === null || Array.isArray(extensoes)) {
    return null;
  }
  const extensaoId = extensoes['payment-identifier'];
  if (typeof extensaoId !== 'object' || extensaoId === null || Array.isArray(extensaoId)) {
    return null;
  }
  const info = (extensaoId as Record<string, unknown>).info;
  if (typeof info !== 'object' || info === null || Array.isArray(info)) {
    return null;
  }
  const id = (info as Record<string, unknown>).id;
  if (typeof id !== 'string') {
    return null;
  }
  const limpo = id.trim();
  if (limpo.length < 16 || limpo.length > 128) {
    return null;
  }
  return limpo;
}

export function decodeEnvelopePagamento(cabecalhoComprovante: string): ResultadoDecodificacaoEnvelope {
  let textoJson: string;
  try {
    textoJson = Buffer.from(cabecalhoComprovante, 'base64').toString('utf8');
  } catch {
    return {
      ok: false,
      erro: 'pagamento_invalido',
      mensagem: 'Cabeçalho de pagamento inválido.',
    };
  }

  let lido: unknown;
  try {
    lido = JSON.parse(textoJson);
  } catch {
    return {
      ok: false,
      erro: 'pagamento_invalido',
      mensagem: 'Conteúdo do pagamento não é JSON válido.',
    };
  }

  if (typeof lido !== 'object' || lido === null || Array.isArray(lido)) {
    return {
      ok: false,
      erro: 'pagamento_invalido',
      mensagem: 'Envelope de pagamento inválido.',
    };
  }

  const envelopePagamento = lido as EnvelopePagamentoX402;
  const identificadorPagamento = extractIdentificadorPagamento(envelopePagamento);
  if (!identificadorPagamento) {
    return {
      ok: false,
      erro: 'identificador_pagamento_ausente',
      mensagem: 'Extensão payment-identifier ausente ou inválida.',
    };
  }

  return {
    ok: true,
    envelopePagamento,
    identificadorPagamento,
    hashEnvelope: hashEnvelopeCanonico(envelopePagamento),
  };
}
