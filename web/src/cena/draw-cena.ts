import type { Paleta } from './paletas.ts';

type Cor = [number, number, number];
type Quadro = { largura: number; altura: number; segundos: number };

const MORROS = 7;
const ONDAS = 5;

const toCor = (hex: string): Cor => [1, 3, 5].map((inicio) => parseInt(hex.slice(inicio, inicio + 2), 16)) as Cor;
const mix = (de: Cor, para: Cor, quanto: number): Cor => de.map((valor, i) => valor + ((para[i] ?? 0) - valor) * quanto) as Cor;
const toCss = (cor: Cor, opacidade = 1): string => `rgba(${cor.map(Math.round).join(',')},${opacidade})`;

function createDegrade(pincel: CanvasRenderingContext2D, pontos: [number, number, number, number], cores: string[]): CanvasGradient {
  const degrade = pincel.createLinearGradient(...pontos);
  cores.forEach((cor, i) => degrade.addColorStop(i / (cores.length - 1), cor));
  return degrade;
}

export function drawCena(pincel: CanvasRenderingContext2D, paleta: Paleta, { largura, altura, segundos }: Quadro): void {
  const [ceu, meio, brilho, sol] = [paleta.ceu, paleta.meio, paleta.brilho, paleta.sol].map(toCor) as [Cor, Cor, Cor, Cor];
  const estreita = largura < 720;
  const centroX = largura * (estreita ? 0.66 : 0.73);
  const centroY = altura * (estreita ? 0.62 : 0.42);
  const raio = Math.min(largura * 0.34, altura * 0.36);
  const escuro = mix(ceu, [2, 6, 9], 0.45);

  const fillTudo = (preenchimento: CanvasGradient) => {
    pincel.fillStyle = preenchimento;
    pincel.fillRect(0, 0, largura, altura);
  };
  const traceCirculo = (tamanho: number) => {
    pincel.beginPath();
    pincel.arc(centroX, centroY, tamanho, 0, Math.PI * 2);
  };

  fillTudo(createDegrade(pincel, [0, 0, 0, altura], [toCss(ceu), toCss(meio), toCss(mix(meio, brilho, 0.55))]));

  const halo = pincel.createRadialGradient(centroX, centroY, raio * 0.4, centroX, centroY, raio * 3);
  halo.addColorStop(0, toCss(brilho, 0.75));
  halo.addColorStop(0.45, toCss(brilho, 0.22));
  halo.addColorStop(1, toCss(brilho, 0));
  fillTudo(halo);

  for (let i = 0; i < ONDAS; i++) {
    const avanco = (segundos * 0.16 + i / ONDAS) % 1;
    traceCirculo(raio * (1 + avanco * 1.9));
    pincel.lineWidth = 2.5;
    pincel.strokeStyle = toCss(sol, (1 - avanco) * (0.1 + paleta.tremor * 0.38));
    pincel.stroke();
  }

  traceCirculo(raio);
  pincel.fillStyle = createDegrade(pincel, [0, centroY - raio, 0, centroY + raio], [toCss(sol), toCss(brilho)]);
  pincel.fill();

  for (let i = 0; i < MORROS; i++) {
    const perto = i / (MORROS - 1);
    const base = altura * (0.56 + 0.068 * i);
    pincel.beginPath();
    pincel.moveTo(-4, altura + 4);
    for (let x = -4; x <= largura + 4; x += 4) {
      const posicao = x + segundos * (3 + i * 3) + i * 311;
      const morro = altura * 0.05 * (Math.sin(posicao * 0.0042) + 0.55 * Math.sin(posicao * 0.0097 + i * 2));
      const distancia = Math.exp(-(((x - centroX) / (largura * (estreita ? 0.5 : 0.27))) ** 2));
      const vibracao = Math.sin(x * 0.17 + i * 1.7 + segundos * 2.4) * Math.sin(x * 0.041 + i * 2.6 - segundos * 1.1);
      pincel.lineTo(x, base - morro - paleta.tremor * altura * (0.13 - perto * 0.05) * distancia * vibracao);
    }
    pincel.lineTo(largura + 4, altura + 4);
    pincel.closePath();
    const cor = mix(mix(meio, brilho, 0.62), escuro, perto ** 0.75);
    pincel.fillStyle = createDegrade(pincel, [0, base - altura * 0.12, 0, base + altura * 0.2], [toCss(cor), toCss(mix(cor, escuro, 0.5))]);
    pincel.fill();
    pincel.lineWidth = 1.5;
    pincel.strokeStyle = toCss(sol, 0.32 * (1 - perto) + 0.06);
    pincel.stroke();
  }

  const sombra = [0.9, 0.72, 0.3, 0].map((opacidade) => toCss(escuro, opacidade));
  fillTudo(createDegrade(pincel, [0, 0, largura * (estreita ? 1.6 : 0.78), 0], sombra));
}
