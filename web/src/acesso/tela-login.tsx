import { useState, type ReactNode } from 'react';
import { Cena } from '../cena/cena.tsx';
import { Icone } from '../icone.tsx';
import type { Acesso } from '../tipos.ts';
import { FormularioEntrada } from './formulario-entrada.tsx';
import { FormularioSenha } from './formulario-senha.tsx';

type Props = { acesso: Acesso; aviso?: string | undefined; onEntrar: () => void };

export function TelaLogin({ acesso, aviso, onEntrar }: Props) {
  const [etapa, setEtapa] = useState<'entrada' | 'nova_senha'>('entrada');
  const [avisoAtual, setAvisoAtual] = useState(aviso);

  const recomecar = () => {
    setAvisoAtual('O tempo para criar a senha acabou. Entre de novo com a senha temporária.');
    setEtapa('entrada');
  };

  const formulario: ReactNode =
    etapa === 'entrada' ? (
      <FormularioEntrada acesso={acesso} aviso={avisoAtual} onEntrar={onEntrar} onPedirSenha={() => setEtapa('nova_senha')} />
    ) : (
      <FormularioSenha acesso={acesso} onEntrar={onEntrar} onRecomecar={recomecar} />
    );

  return (
    <main className="login">
      <Cena nome="login" />
      <p className="marca marca-grande">
        <Icone nome="marca" /> Sismo
      </p>
      <div className="login-conteudo">
        <div className="login-chamada">
          <h1>
            <span className="sobe">O sensor avisa.</span> <span className="sobe destaque">O agente resolve.</span>
          </h1>
          <p className="sobe">Vibração anormal vira reparo contratado, dentro do limite que a fábrica autorizou.</p>
        </div>
        {formulario}
      </div>
    </main>
  );
}
