import { useEffect, useRef } from 'react';
import { drawCena } from './draw-cena.ts';
import { PALETAS, type NomeCena } from './paletas.ts';

const ENTRE_QUADROS_MS = 40;
const INSTANTE_PARADO = 2;

const isMovimentoReduzido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function Cena({ nome }: { nome: NomeCena }) {
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const elemento = tela.current;
    const pincel = elemento?.getContext('2d');
    if (!elemento || !pincel) return;
    let pedido = 0;
    let ultimo = 0;
    const pintar = (segundos: number) => {
      const escala = Math.min(window.devicePixelRatio || 1, 1.5);
      const { clientWidth: largura, clientHeight: altura } = elemento;
      if (!largura || !altura) return;
      const [larguraReal, alturaReal] = [Math.round(largura * escala), Math.round(altura * escala)];
      if (elemento.width !== larguraReal || elemento.height !== alturaReal)
        Object.assign(elemento, { width: larguraReal, height: alturaReal });
      pincel.setTransform(escala, 0, 0, escala, 0, 0);
      drawCena(pincel, PALETAS[nome], { largura, altura, segundos });
    };
    const animar = (agora: number) => {
      pedido = requestAnimationFrame(animar);
      if (agora - ultimo < ENTRE_QUADROS_MS) return;
      ultimo = agora;
      pintar(agora / 1000);
    };
    const observador = new ResizeObserver(() => pintar(ultimo / 1000 || INSTANTE_PARADO));
    observador.observe(elemento);
    if (isMovimentoReduzido()) pintar(INSTANTE_PARADO);
    else pedido = requestAnimationFrame(animar);
    return () => {
      cancelAnimationFrame(pedido);
      observador.disconnect();
    };
  }, [nome]);

  return <canvas ref={tela} className="cena" aria-hidden="true" />;
}
