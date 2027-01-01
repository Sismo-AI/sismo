import { Cena } from './cena/cena.tsx';

const TEXTOS = {
  conferindo: { titulo: 'Abrindo o Sismo', texto: 'Conferindo a sua conta.' },
  sem_acesso: { titulo: 'Sem acesso', texto: 'Esta conta não tem acesso ao Sismo. Fale com um administrador da sua empresa.' },
  indisponivel: { titulo: 'Sem conexão', texto: 'Não conseguimos conferir a sua conta. Nenhuma compra foi feita por causa deste erro.' },
};

type Props = { etapa: keyof typeof TEXTOS; onTentar: () => void; onSair: () => void };

export const TelaAviso = ({ etapa, onTentar, onSair }: Props) => (
  <main className="heroi heroi-inteiro">
    <Cena nome={etapa === 'conferindo' ? 'carregando' : 'erro'} />
    <div className="heroi-conteudo">
      <div className="heroi-texto" role={etapa === 'conferindo' ? 'status' : 'alert'}>
        <h1 className="titulo-grande">{TEXTOS[etapa].titulo}</h1>
        <p>{TEXTOS[etapa].texto}</p>
        {etapa !== 'conferindo' && (
          <div className="acoes">
            {etapa === 'indisponivel' && (
              <button type="button" className="botao" onClick={onTentar}>
                Tentar de novo
              </button>
            )}
            <button type="button" className="botao" onClick={onSair}>
              Sair
            </button>
          </div>
        )}
      </div>
    </div>
  </main>
);
