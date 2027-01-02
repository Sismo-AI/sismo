import type { Context } from 'hono';

const ERROS = {
  token_invalido: { status: 401, mensagem: 'Entre de novo para continuar.' },
  conta_sem_acesso: { status: 403, mensagem: 'Esta conta não tem acesso ao Sismo. Fale com um administrador.' },
  sem_permissao: { status: 403, mensagem: 'Só um administrador pode fazer isso.' },
  so_desenvolvedor: { status: 403, mensagem: 'Só um desenvolvedor pode usar a demonstração.' },
  pedido_invalido: { status: 400, mensagem: 'Confira os dados e tente de novo.' },
  limite_maior_que_orcamento: { status: 400, mensagem: 'O limite por compra não pode ser maior que o orçamento.' },
  sem_fornecedor: { status: 400, mensagem: 'Escolha pelo menos um fornecedor.' },
  validade_passada: { status: 400, mensagem: 'A validade precisa ser uma data futura.' },
  email_invalido: { status: 400, mensagem: 'Confira o e-mail e tente de novo.' },
  nao_encontrado: { status: 404, mensagem: 'Não encontramos o que você procura.' },
  ja_aprovada: { status: 409, mensagem: 'Outra pessoa já aprovou esta compra.' },
  ja_recusada: { status: 409, mensagem: 'Outra pessoa já recusou esta compra.' },
  aprovacao_vencida: { status: 409, mensagem: 'O prazo para decidir acabou. Peça de novo para o agente conferir o preço.' },
  aprovacao_substituida: { status: 409, mensagem: 'Já existe um pedido mais novo para esta compra.' },
  acao_indisponivel: { status: 409, mensagem: 'Esta compra mudou. Veja como ela está agora.' },
  envio_falhou: { status: 409, mensagem: 'A máquina está em falha, mas o agente não foi avisado. Simule de novo para avisar.' },
  estado_mudou: { status: 409, mensagem: 'Outro comando chegou junto. Veja o painel e tente de novo.' },
  comando_recusado: { status: 409, mensagem: 'O sensor não aceitou o comando. Confira a configuração da demonstração.' },
  email_em_uso: { status: 409, mensagem: 'Este e-mail já tem uma conta. Use outro.' },
  ultimo_administrador: { status: 409, mensagem: 'A empresa precisa de pelo menos um administrador. Escolha outro antes.' },
  equipe_mudou: { status: 409, mensagem: 'Outra pessoa mudou a equipe ao mesmo tempo. Veja como ficou e tente de novo.' },
  mensagem_diferente: { status: 409, mensagem: 'Esta mensagem já foi enviada com outro texto. Escreva de novo.' },
  servico_indisponivel: { status: 503, mensagem: 'Um serviço não respondeu. Tente de novo em instantes.' },
  erro_interno: { status: 500, mensagem: 'Algo deu errado. Tente de novo em instantes.' },
} as const;

export type CodigoErro = keyof typeof ERROS;

export function respondErro(contexto: Context, erro: CodigoErro) {
  const { status, mensagem } = ERROS[erro];
  return contexto.json({ erro, mensagem }, status);
}
