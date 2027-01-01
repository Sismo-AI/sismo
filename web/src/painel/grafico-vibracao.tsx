import { VIBRACAO_MAXIMA_DO_GRAFICO as MAXIMO } from '../configuracao.ts';
import { formatHora, formatVibracao } from '../formatar.ts';
import type { Leitura } from '../tipos.ts';

const toAltura = (valor: number) => 100 - (Math.min(valor, MAXIMO) / MAXIMO) * 100;

function toLinha(leituras: Leitura[]): string {
  const inicio = Date.parse(leituras[0]?.medidoEm ?? '');
  const duracao = Date.parse(leituras.at(-1)?.medidoEm ?? '') - inicio || 1;
  return leituras
    .map(({ medidoEm, medida }, i) => {
      const x = ((Date.parse(medidoEm) - inicio) / duracao) * 100;
      return `${i ? 'L' : 'M'}${x.toFixed(2)} ${toAltura(medida.valor).toFixed(1)}`;
    })
    .join(' ');
}

export function GraficoVibracao({ leituras: recebidas }: { leituras: Leitura[] }) {
  const leituras = recebidas.toSorted((uma, outra) => Date.parse(uma.medidoEm) - Date.parse(outra.medidoEm));
  const [primeira, ultima] = [leituras[0], leituras.at(-1)];
  if (!primeira || !ultima) return null;
  const { limiteNormal } = ultima.medida;
  const linha = toLinha(leituras);
  const maior = Math.max(...leituras.map(({ medida }) => medida.valor));
  const descricao =
    `Vibração das ${formatHora(primeira.medidoEm)} às ${formatHora(ultima.medidoEm)}: ` +
    `de ${formatVibracao(primeira.medida.valor)} para ${formatVibracao(ultima.medida.valor)} mm/s, ` +
    `com pico de ${formatVibracao(maior)}. Limite normal: ${formatVibracao(limiteNormal)} mm/s.`;

  return (
    <div className="grafico">
      <div className="grafico-escala" aria-hidden="true">
        <span>{MAXIMO}</span>
        <span>{MAXIMO / 2}</span>
        <span>0</span>
      </div>
      <div className="grafico-area">
        <svg role="img" aria-label={descricao} viewBox="0 0 100 100" preserveAspectRatio="none">
          <path className="grafico-sombra" d={`${linha} L100 100 L0 100 Z`} />
          <line className="grafico-limite" x1="0" x2="100" y1={toAltura(limiteNormal)} y2={toAltura(limiteNormal)} />
          <path className="grafico-linha" d={linha} />
        </svg>
        <span className="grafico-rotulo" style={{ top: `${toAltura(limiteNormal)}%` }} aria-hidden="true">
          Limite {formatVibracao(limiteNormal)} mm/s
        </span>
        <span className="grafico-ponto" style={{ top: `${toAltura(ultima.medida.valor)}%` }} aria-hidden="true" />
      </div>
      <div className="grafico-horas" aria-hidden="true">
        <span>{formatHora(primeira.medidoEm)}</span>
        <span>{formatHora(ultima.medidoEm)}</span>
      </div>
    </div>
  );
}
