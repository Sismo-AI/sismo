import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dependencias, MensagemGuardada } from '../../src/tipos.ts';
import { evento } from '../chamados/create-eventos.ts';
import { AGORA, createDependencias, enviar, loginComo, maquina } from '../create-dependencias.ts';
import { createConversaNaMemoria } from './create-conversa-na-memoria.ts';

const ROTA = '/chamados/cha-0001/mensagens';
const pergunta = { mensagemId: 'msg-0001', texto: 'Por que você escolheu o frete comum?' };
const historico = {
  listEventos: async ({ empresaId, chamadoId }: { empresaId: string; chamadoId?: string }) =>
    [evento('alerta')].filter((item) => item.empresaId === empresaId && (!chamadoId || item.chamadoId === chamadoId)),
};
const createChat = (mudancas: Partial<Dependencias> = {}) => createDependencias({ historico, ...mudancas });
const guardada = (mudancas: Partial<MensagemGuardada> = {}): MensagemGuardada => ({
  ...pergunta,
  ...maquina,
  chamadoId: 'cha-0001',
  usuarioId: 'usu-ana',
  autorNome: 'Ana',
  criadaEm: '2026-12-29T12:09:30.000Z',
  tentativaEm: '2026-12-29T12:09:30.000Z',
  estado: 'processando',
  ...mudancas,
});

type Mensagem = { mensagemId: string; estado: string; autorNome: string; resposta?: string };
const readMensagem = async (resposta: Response) => ((await resposta.json()) as { mensagem: Mensagem }).mensagem;
const readLista = async (resposta: Response) => ((await resposta.json()) as { mensagens: Mensagem[] }).mensagens;
const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];

test('a mensagem fica salva no chamado, e a segunda função recebe só os identificadores', async () => {
  const { app, chamadas } = createChat();
  const resposta = await app.request(ROTA, enviar('usu-bia', pergunta));
  const mensagem = { ...pergunta, autorNome: 'Bia', criadaEm: AGORA.toISOString(), estado: 'processando' };
  assert.deepEqual([resposta.status, await resposta.json()], [200, { mensagem }]);
  assert.deepEqual(chamadas, [
    {
      operacao: 'startResposta',
      pedido: { empresaId: maquina.empresaId, chamadoId: 'cha-0001', mensagemId: 'msg-0001', tentativaEm: AGORA.toISOString() },
    },
  ]);
  assert.deepEqual(await readLista(await app.request(ROTA, loginComo('usu-ana'))), [mensagem]);
});

test('outra empresa não vê a conversa nem escreve nela, mesmo com os mesmos identificadores', async () => {
  const conversa = createConversaNaMemoria([guardada({ estado: 'respondida', resposta: 'Porque chega a tempo.' })]);
  const { app, chamadas } = createChat({ conversa });
  assert.deepEqual(await readLista(await app.request(ROTA, loginComo('usu-caio', 'emp-outra'))), []);
  assert.deepEqual(await readErro(await app.request(ROTA, enviar('usu-caio', pergunta, 'emp-outra'))), [404, 'nao_encontrado']);
  assert.deepEqual(chamadas, []);
});

test('a tela não escolhe empresa, pessoa nem máquina, e o texto tem de 1 a 500 caracteres', async () => {
  const { app, chamadas } = createChat();
  const invalidas = [
    null,
    { texto: 'Oi' },
    { ...pergunta, usuarioId: 'usu-ana' },
    { ...pergunta, mensagemId: 'MSG 1' },
    { ...pergunta, texto: ' \n ' },
    { ...pergunta, texto: 'a'.repeat(501) },
  ];
  for (const corpo of invalidas) {
    assert.deepEqual(await readErro(await app.request(ROTA, enviar('usu-ana', corpo))), [400, 'pedido_invalido']);
  }
  assert.deepEqual(chamadas, []);
  assert.equal((await app.request(ROTA, enviar('usu-ana', { ...pergunta, texto: 'a'.repeat(500) }))).status, 200);
});

test('repetir uma mensagem em andamento ou respondida não chama o agente de novo', async () => {
  for (const mudancas of [{}, { estado: 'respondida', resposta: 'Porque chega a tempo.' }] as const) {
    const { app, chamadas } = createChat({ conversa: createConversaNaMemoria([guardada(mudancas)]) });
    const mensagem = await readMensagem(await app.request(ROTA, enviar('usu-ana', pergunta)));
    assert.equal(mensagem.estado, guardada(mudancas).estado);
    assert.deepEqual(chamadas, []);
  }
});

test('a mesma mensagem com outro texto é recusada sem chamar o agente', async () => {
  const { app, chamadas } = createChat({ conversa: createConversaNaMemoria([guardada({ estado: 'falhou' })]) });
  const resposta = await app.request(ROTA, enviar('usu-ana', { ...pergunta, texto: 'Compre já.' }));
  assert.deepEqual(await readErro(resposta), [409, 'mensagem_diferente']);
  assert.deepEqual(chamadas, []);
});

test('mensagem que falhou pode ser reenviada, e continua de quem escreveu', async () => {
  const { app, chamadas } = createChat({ conversa: createConversaNaMemoria([guardada({ estado: 'falhou' })]) });
  const [primeira, segunda] = await Promise.all([
    app.request(ROTA, enviar('usu-bia', pergunta)),
    app.request(ROTA, enviar('usu-bia', pergunta)),
  ]);
  assert.deepEqual([(await readMensagem(primeira)).estado, (await readMensagem(segunda)).estado], ['processando', 'processando']);
  assert.equal(chamadas.length, 1);
  const [mensagem] = await readLista(await app.request(ROTA, loginComo('usu-ana')));
  assert.equal(mensagem?.autorNome, 'Ana');
});

test('mensagem sem resposta há dois minutos aparece como falha e pode ser reenviada', async () => {
  const antiga = guardada({ tentativaEm: '2026-12-29T12:08:00.000Z' });
  const { app, chamadas } = createChat({ conversa: createConversaNaMemoria([antiga]) });
  assert.equal((await readLista(await app.request(ROTA, loginComo('usu-ana'))))[0]?.estado, 'falhou');
  assert.equal((await readMensagem(await app.request(ROTA, enviar('usu-ana', pergunta)))).estado, 'processando');
  assert.equal(chamadas.length, 1);
});

test('se a segunda função não puder ser chamada, a mensagem fica salva como falha', async () => {
  const { app } = createChat({ chat: { startResposta: () => Promise.reject(new Error('fora do ar')) } });
  assert.equal((await readMensagem(await app.request(ROTA, enviar('usu-ana', pergunta)))).estado, 'falhou');
  assert.equal((await readLista(await app.request(ROTA, loginComo('usu-ana'))))[0]?.estado, 'falhou');
});

test('sem a tabela de conversas ou o histórico, a resposta é serviço indisponível', async () => {
  const foraDoAr = () => Promise.reject(new Error('fora do ar'));
  const conversa = { ...createConversaNaMemoria(), listMensagens: foraDoAr, createMensagem: foraDoAr };
  const { app } = createChat({ conversa });
  assert.deepEqual(await readErro(await app.request(ROTA, loginComo('usu-ana'))), [503, 'servico_indisponivel']);
  assert.deepEqual(await readErro(await app.request(ROTA, enviar('usu-ana', pergunta))), [503, 'servico_indisponivel']);
  const semHistorico = createChat({ historico: { listEventos: foraDoAr } });
  assert.deepEqual(await readErro(await semHistorico.app.request(ROTA, enviar('usu-ana', pergunta))), [503, 'servico_indisponivel']);
});

test('a conversa vem da mensagem mais antiga para a mais nova', async () => {
  const nova = guardada({ mensagemId: 'msg-0000', criadaEm: '2026-12-29T12:09:50.000Z' });
  const { app } = createChat({ conversa: createConversaNaMemoria([nova, guardada()]) });
  const ids = (await readLista(await app.request(ROTA, loginComo('usu-ana')))).map(({ mensagemId }) => mensagemId);
  assert.deepEqual(ids, ['msg-0001', 'msg-0000']);
});
