const CIRCULO = 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z';

const DESENHOS = {
  marca: 'M2 12h4l2-6 4 13 3-10 2 3h5',
  normal: 'M5 13l4 4L19 7',
  alerta: 'M12 3L2 20h20L12 3zM12 10v4M12 17v.5',
  vazio: 'M4 13h4l2 3h4l2-3h4M4 13l3-8h10l3 8v6H4v-6z',
  carregando: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
  espera: `${CIRCULO}M12 7v5l3 2`,
  erro: `${CIRCULO}M12 8v5M12 16v.5`,
};

export type NomeIcone = keyof typeof DESENHOS;

export const Icone = ({ nome, className = '' }: { nome: NomeIcone; className?: string }) => (
  <svg className={`icone ${className}`} viewBox="0 0 24 24" aria-hidden="true">
    <path d={DESENHOS[nome]} />
  </svg>
);
