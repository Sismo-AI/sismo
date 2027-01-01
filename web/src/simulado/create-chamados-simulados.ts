import type { Chamado, ChamadoDaLista, ClienteApi, CompraChamado, EtapaChamado, Resposta } from '../tipos.ts';

const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;
const TRANSACAO = `0x${'a1'.repeat(32)}`;
const ROLAMENTOS = 'Rolamentos Fictícia';
const MANUTENCAO = 'Manutenção Fictícia';

type Situacao = 'normal' | 'vazio' | 'fora';

function createCompras(inicio: number): CompraChamado[] {
  const emHoras = (horas: number) => new Date(inicio + horas * HORA_MS).toISOString();
  const paga = {
    estado: 'confirmada',
    motivo: 'dentro_do_limite',
    aprovacao: null,
    atualizadoEm: emHoras(0.1),
    txHash: TRANSACAO,
  } as const;
  return [
    {
      ...paga,
      tipo: 'diagnostico',
      descricao: 'Análise da vibração do motor M-204',
      fornecedorNome: MANUTENCAO,
      valorCentavos: 35_000,
      entrega: {
        comprovanteId: 'comp-0001',
        entregueEm: emHoras(0.1),
        diagnostico: {
          causaProvavel: 'Desgaste do rolamento',
          confianca: 0.92,
          diasAteFalha: 9,
          precisaPeca: true,
          codigoPeca: 'ROL-6205',
        },
      },
    },
    {
      ...paga,
      tipo: 'peca',
      descricao: 'Rolamento do motor M-204',
      fornecedorNome: ROLAMENTOS,
      valorCentavos: 280_000,
      entrega: { comprovanteId: 'comp-0002', entregueEm: emHoras(0.2), previsaoEntregaEm: emHoras(50) },
    },
    {
      ...paga,
      tipo: 'tecnico',
      descricao: 'Troca do rolamento',
      fornecedorNome: MANUTENCAO,
      valorCentavos: 105_000,
      entrega: { comprovanteId: 'comp-0003', entregueEm: emHoras(0.3), agendadoPara: emHoras(74) },
    },
  ];
}

function createEtapas(chamadoId: string, inicio: number): EtapaChamado[] {
  const criar = (minutos: number, etapa: EtapaChamado['etapa'], descricao: string, mudancas: Partial<EtapaChamado> = {}): EtapaChamado => ({
    eventoId: `${chamadoId}:${etapa}:${minutos}`,
    instante: new Date(inicio + minutos * MINUTO_MS).toISOString(),
    etapa,
    descricao,
    ...mudancas,
  });
  const peca = { fornecedorNome: ROLAMENTOS, valorCentavos: 280_000 };
  return [
    criar(0, 'alerta', 'A vibração passou de 4,5 mm/s.'),
    criar(1, 'manual', 'Trecho sobre vibração do rolamento', {
      trechoManual: {
        documento: 'manual-m204.pdf',
        pagina: 12,
        texto: 'Vibração acima do limite normal indica desgaste do rolamento ROL-6205.',
      },
    }),
    criar(2, 'decisao', 'Peça com entrega comum e técnico no domingo. Parar sem aviso custaria mais que o reparo.', {
      contaDecisao: { custoParadaCentavos: 6_400_000, custoReparoCentavos: 385_000, prazoHoras: 74 },
    }),
    criar(3, 'pagamento', 'Pagamento da peça enviado', { ...peca, estado: 'pendente' }),
    criar(4, 'confirmacao', 'Pagamento confirmado na rede', { ...peca, estado: 'confirmada' }),
    criar(5, 'entrega', 'Peça comprada, com entrega prevista', { ...peca, estado: 'confirmada' }),
  ];
}

function createChamados(agora: number): Chamado[] {
  const criar = (chamadoId: string, haHoras: number, mudancas: Partial<Chamado>): Chamado => {
    const inicio = agora - haHoras * HORA_MS;
    return {
      chamadoId,
      maquinaNome: 'Motor M-204',
      abertoEm: new Date(inicio).toISOString(),
      resolvidoEm: null,
      situacao: { estado: 'disponivel', dados: 'reparo_agendado' },
      etapas: createEtapas(chamadoId, inicio),
      compras: { estado: 'disponivel', dados: createCompras(inicio) },
      ...mudancas,
    };
  };
  const conferindo = createCompras(agora - 30 * HORA_MS).slice(0, 2);
  const [diagnostico, peca] = conferindo;
  const semResultado: CompraChamado[] = [];
  if (diagnostico && peca) {
    const { tipo, descricao, fornecedorNome, valorCentavos, atualizadoEm } = peca;
    const pendente: CompraChamado = {
      tipo,
      descricao,
      fornecedorNome,
      valorCentavos,
      atualizadoEm,
      estado: 'pendente',
      motivo: 'confirmacao_pendente',
      aprovacao: null,
    };
    semResultado.push(diagnostico, pendente);
  }
  const fim = new Date(agora - 400 * HORA_MS).toISOString();
  const resolvido = criar('cha-1029', 500, { resolvidoEm: fim, situacao: { estado: 'disponivel', dados: 'resolvido' } });
  return [
    criar('cha-1042', 1, {}),
    criar('cha-1038', 30, {
      situacao: { estado: 'disponivel', dados: 'conferindo_pagamento' },
      compras: { estado: 'disponivel', dados: semResultado },
      etapas: createEtapas('cha-1038', agora - 30 * HORA_MS).slice(0, 4),
    }),
    {
      ...resolvido,
      etapas: [
        ...resolvido.etapas,
        { eventoId: 'cha-1029:normalizacao:1', instante: fim, etapa: 'normalizacao', descricao: 'A vibração voltou a 2,1 mm/s.' },
      ],
    },
  ];
}

const toItem = ({ chamadoId, maquinaNome, abertoEm, resolvidoEm }: Chamado): ChamadoDaLista => ({
  chamadoId,
  maquinaNome,
  abertoEm,
  resolvidoEm,
});

export function createChamadosSimulados(getSituacao: () => Situacao): Pick<ClienteApi, 'listChamados' | 'getChamado'> {
  const listar = () => (getSituacao() === 'vazio' ? [] : createChamados(Date.now()));
  const respond = <T>(getResposta: () => Resposta<T>): Promise<Resposta<T>> =>
    Promise.resolve(getSituacao() === 'fora' ? { erro: 'indisponivel' } : getResposta());
  return {
    listChamados: () => respond(() => ({ dados: { chamados: listar().map(toItem) } })),
    getChamado: (chamadoId) =>
      respond<Chamado>(() => {
        const chamado = listar().find((item) => item.chamadoId === chamadoId);
        return chamado ? { dados: chamado } : { erro: 'nao_encontrado' };
      }),
  };
}
