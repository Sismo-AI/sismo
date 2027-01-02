import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Cena } from '../cena/cena.tsx';
import { PALETAS } from '../cena/paletas.ts';
import { formatHora, formatInstante, formatVibracao } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { ChamadoAberto, ClienteApi, Leitura, MaquinaPainel, Parte } from '../tipos.ts';
import { getSituacao, sortPorUrgencia } from './get-situacao.ts';
import { GraficoVibracao } from './grafico-vibracao.tsx';
import { ListaMaquinas } from './lista-maquinas.tsx';
import { usePainel } from './use-painel.ts';

type Props = { api: ClienteApi; menu: ReactNode; onSessaoEncerrada: () => void };

export function TelaPainel({ api, menu, onSessaoEncerrada }: Props) {
  const estado = usePainel(api, onSessaoEncerrada);
  const { painel, erro, atualizadoEm } = estado;
  const [escolhidaId, setEscolhidaId] = useState<string>();
  const maquinas = sortPorUrgencia(painel?.maquinas ?? []);
  const maquina = maquinas.find(({ maquinaId }) => maquinaId === escolhidaId) ?? maquinas[0];
  const situacao = getSituacao(estado, maquina);
  const leitura = maquina?.leitura.estado === 'disponivel' ? maquina.leitura.dados : null;

  return (
    <main className="pagina" style={{ '--brilho': PALETAS[situacao.cena].brilho }}>
      <section className="heroi" aria-labelledby="titulo-painel">
        <Cena nome={situacao.cena} />
        {menu}
        <div className="heroi-conteudo">
          <div className="heroi-texto">
            <h1 id="titulo-painel">{maquina?.nome ?? 'Painel'}</h1>
            <div className="situacao" role="status">
              <span className={`situacao-selo ${situacao.cena === 'carregando' ? 'gira' : ''}`}>
                <Icone nome={situacao.icone} />
              </span>
              <div>
                <strong>{situacao.nome}</strong>
                <p>{situacao.texto}</p>
              </div>
            </div>
            {leitura && <Medida leitura={leitura} />}
            {erro && atualizadoEm && <p className="desatualizado">Estes dados são das {formatHora(atualizadoEm)}.</p>}
          </div>
          {maquinas.length > 1 && <ListaMaquinas maquinas={maquinas} escolhidaId={maquina?.maquinaId} onEscolher={setEscolhidaId} />}
        </div>
      </section>
      <div className="cartoes">{maquina ? <Cartoes maquina={maquina} /> : !painel && !erro && <CartoesCarregando />}</div>
    </main>
  );
}

const Medida = ({ leitura: { medida, medidoEm } }: { leitura: Leitura }) => (
  <p className="medida">
    <span className="medida-valor">{formatVibracao(medida.valor)}</span>{' '}
    <span className="medida-unidade">
      <strong>mm/s</strong> <span>Limite normal: {formatVibracao(medida.limiteNormal)} mm/s</span>{' '}
      <span>Medido {formatInstante(medidoEm)}</span>
    </span>
  </p>
);

const CartoesCarregando = () => (
  <>
    <div className="cartao cartao-largo pulsa" aria-hidden="true" />
    <div className="cartao cartao-escuro pulsa" aria-hidden="true" />
  </>
);

const Cartoes = ({ maquina }: { maquina: MaquinaPainel }) => (
  <>
    <section className="cartao cartao-largo" aria-labelledby="titulo-hora">
      <h2 id="titulo-hora">Última hora</h2>
      <UltimaHora parte={maquina.ultimaHora} />
    </section>
    <section className="cartao cartao-escuro" aria-labelledby="titulo-chamado">
      <Chamado parte={maquina.chamado} />
    </section>
  </>
);

function UltimaHora({ parte }: { parte: Parte<Leitura[]> | undefined }) {
  if (parte?.estado !== 'disponivel') return <Indisponivel texto="Não conseguimos buscar o histórico do sensor agora." />;
  if (parte.dados.length < 2)
    return <Indisponivel texto="O gráfico aparece quando o sensor enviar as primeiras medidas." titulo="Sem leituras ainda" />;
  return <GraficoVibracao leituras={parte.dados} />;
}

function Chamado({ parte }: { parte: Parte<ChamadoAberto | null> | undefined }) {
  if (parte?.estado !== 'disponivel') {
    return <TextoChamado titulo="Chamado indisponível" texto="Não conseguimos conferir se há um chamado aberto." />;
  }
  if (!parte.dados) return <TextoChamado titulo="Nenhum chamado aberto" texto="O agente abre um se a vibração passar do limite." />;
  return (
    <>
      <TextoChamado titulo="Chamado aberto" texto={`Vibração anormal às ${formatHora(parte.dados.abertoEm)}.`} />
      <Link className="botao" to={`/chamados/${parte.dados.chamadoId}`}>
        Ver chamado
      </Link>
    </>
  );
}

const TextoChamado = ({ titulo, texto }: { titulo: string; texto: string }) => (
  <div>
    <h2 id="titulo-chamado">{titulo}</h2>
    <p>{texto}</p>
  </div>
);

const Indisponivel = ({ titulo = 'Sem dados agora', texto }: { titulo?: string; texto: string }) => (
  <div className="sem-dados">
    <Icone nome="vazio" />
    <strong>{titulo}</strong>
    <p>{texto}</p>
  </div>
);
