import { useState, type FormEvent } from 'react';
import { Campo } from '../acesso/campo.tsx';
import { formatValor, toDataDoCampo } from '../formatar.ts';
import type { Autorizacao, ClienteApi, Fornecedor } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { readFormulario } from './read-formulario.ts';

type Props = {
  api: ClienteApi;
  maquinaId: string;
  nome: string;
  autorizacao: Autorizacao | null;
  onSessaoEncerrada: () => void;
  onEnviar: () => void;
  onSalvar: () => Promise<void>;
};

const SEM_RESPOSTA = 'Não tivemos resposta. Abra a tela de novo e confira os valores antes de salvar outra vez.';

export function FormularioLimites({ api, maquinaId, nome, autorizacao, onSessaoEncerrada, onEnviar, onSalvar }: Props) {
  const { dados, erro: erroFornecedores, recarregar } = useBusca(api.listFornecedores, { onSessaoEncerrada });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    onEnviar();
    const pedido = readFormulario(new FormData(evento.currentTarget), maquinaId, new Date());
    if ('mensagem' in pedido) return setErro(pedido.mensagem);
    setErro('');
    setEnviando(true);
    const resposta = await api.saveLimites(pedido);
    if ('dados' in resposta) await onSalvar();
    setEnviando(false);
    if ('dados' in resposta) return;
    if (resposta.erro === 'sessao_encerrada') return onSessaoEncerrada();
    if (resposta.erro === 'sem_acesso') return setErro('Só um administrador pode mudar os limites.');
    setErro(resposta.mensagem ?? SEM_RESPOSTA);
  }

  return (
    <form className="formulario-limites" onSubmit={enviar} noValidate>
      <h2 id="titulo-mudar">{autorizacao ? 'Mudar limites' : 'Definir limites'}</h2>
      <Campo
        rotulo="Limite por compra (R$)"
        name="limite"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={autorizacao ? formatValor(autorizacao.limitePorCompraCentavos) : ''}
      />
      <Campo
        rotulo="Orçamento total (R$)"
        name="orcamento"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={autorizacao ? formatValor(autorizacao.orcamentoTotalCentavos) : ''}
      />
      <Campo
        rotulo="Válido até"
        name="validade"
        type="date"
        min={toDataDoCampo(new Date())}
        defaultValue={autorizacao?.estado === 'ativa' ? toDataDoCampo(autorizacao.validaAte) : ''}
      />
      {dados && <Fornecedores fornecedores={dados.fornecedores} escolhidos={autorizacao?.fornecedores ?? []} />}
      {!dados && erroFornecedores && (
        <div>
          <p role="alert">Não conseguimos buscar os fornecedores agora.</p>
          <button type="button" className="botao botao-leve" onClick={recarregar}>
            Buscar de novo
          </button>
        </div>
      )}
      {autorizacao && (
        <p className="aviso">
          Salvar substitui os limites atuais de {nome}, recomeça o gasto do zero e nega as compras dela que esperavam aprovação.
        </p>
      )}
      {erro && (
        <p role="alert" className="erro-formulario">
          {erro}
        </p>
      )}
      <button type="submit" className="botao botao-forte" disabled={!dados || enviando}>
        {enviando ? 'Salvando…' : 'Salvar limites'}
      </button>
    </form>
  );
}

const Fornecedores = ({ fornecedores, escolhidos }: { fornecedores: Fornecedor[]; escolhidos: Fornecedor[] }) => (
  <fieldset className="opcoes">
    <legend>Fornecedores permitidos</legend>
    {fornecedores.map(({ fornecedorId, nome }) => (
      <label key={fornecedorId}>
        <input
          type="checkbox"
          name="fornecedor"
          value={fornecedorId}
          defaultChecked={escolhidos.some((escolhido) => escolhido.fornecedorId === fornecedorId)}
        />
        {nome}
      </label>
    ))}
  </fieldset>
);
