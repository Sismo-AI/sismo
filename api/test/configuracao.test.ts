import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfiguracao, readConfiguracaoAvisos, readConfiguracaoChat } from '../src/configuracao.ts';
import { MAQUINAS } from './create-dependencias.ts';

const ambiente = {
  COGNITO_USER_POOL_ID: 'us-east-1_teste',
  COGNITO_CLIENT_ID: 'cliente',
  CONTAS_TABELA_NOME: 'contas',
  SENSOR_LEITURA_FUNCAO_NOME: 'sensor-leitura',
  CONVERSAS_TABELA_NOME: 'conversas',
  CHAT_RESPOSTA_FUNCAO_NOME: 'chat-resposta',
  TELA_ORIGEM: 'https://tela.exemplo',
  MAQUINAS: JSON.stringify(MAQUINAS),
};

test('lê a configuração completa', () => {
  assert.deepEqual(readConfiguracao(ambiente), {
    userPoolId: 'us-east-1_teste',
    clientId: 'cliente',
    tabelaContas: 'contas',
    funcaoLeitura: 'sensor-leitura',
    tabelaConversas: 'conversas',
    funcaoResposta: 'chat-resposta',
    origemDaTela: 'https://tela.exemplo',
    maquinas: MAQUINAS,
    demonstracao: null,
  });
});

test('diz todas as variáveis que faltam, sem mostrar o valor das outras', () => {
  assert.throws(() => readConfiguracao({ ...ambiente, COGNITO_CLIENT_ID: undefined, CONTAS_TABELA_NOME: ' ' }), {
    message: 'Configure as variáveis de ambiente: COGNITO_CLIENT_ID, CONTAS_TABELA_NOME.',
  });
});

test('lista de máquinas inválida para a api, sem mostrar o conteúdo', () => {
  const [maquina] = MAQUINAS;
  const invalidas = ['segredo', '{}', '[]', JSON.stringify([maquina, { maquinaId: 'segredo' }]), JSON.stringify([maquina, maquina])];
  for (const lista of invalidas) {
    assert.throws(
      () => readConfiguracao({ ...ambiente, MAQUINAS: lista }),
      (erro: Error) => erro.message.startsWith('MAQUINAS precisa ser') && !erro.message.includes('segredo'),
    );
  }
});

test('o endereço da tela não aceita curinga, caminho nem barra no fim', () => {
  for (const origem of [
    '*',
    'https://*.exemplo',
    'ftp://tela.exemplo',
    'tela.exemplo',
    'https://tela.exemplo/',
    'https://tela.exemplo/painel',
  ]) {
    assert.throws(() => readConfiguracao({ ...ambiente, TELA_ORIGEM: origem }), /^Error: TELA_ORIGEM precisa ser/);
  }
});

test('grupo do Cognito malformado para a api, sem mostrar o valor', () => {
  assert.throws(
    () => readConfiguracao({ ...ambiente, COGNITO_USER_POOL_ID: 'segredo' }),
    (erro: Error) => erro.message.startsWith('COGNITO_USER_POOL_ID precisa') && !erro.message.includes('segredo'),
  );
});

test('a demonstração só liga com a configuração dela completa e uma máquina conhecida', () => {
  const demonstracao = {
    DEMONSTRACAO_MAQUINA_ID: 'maq-m204',
    SENSOR_COMANDO_FUNCAO_NOME: 'sensor-comando',
    VENDEDOR_CENARIO_FUNCAO_NOME: 'vendedor-cenario',
  };
  assert.deepEqual(readConfiguracao({ ...ambiente, ...demonstracao }).demonstracao, {
    maquinaId: 'maq-m204',
    funcaoComando: 'sensor-comando',
    funcaoCenario: 'vendedor-cenario',
  });
  assert.throws(() => readConfiguracao({ ...ambiente, DEMONSTRACAO_MAQUINA_ID: 'maq-m204' }), {
    message: 'Configure as variáveis de ambiente: SENSOR_COMANDO_FUNCAO_NOME, VENDEDOR_CENARIO_FUNCAO_NOME.',
  });
  assert.throws(
    () => readConfiguracao({ ...ambiente, ...demonstracao, DEMONSTRACAO_MAQUINA_ID: 'maq-nada' }),
    /^Error: DEMONSTRACAO_MAQUINA_ID precisa ser/,
  );
  const emDuasEmpresas = JSON.stringify([...MAQUINAS, { empresaId: 'emp-outra', maquinaId: 'maq-m204', nome: 'Motor' }]);
  assert.throws(
    () => readConfiguracao({ ...ambiente, ...demonstracao, MAQUINAS: emDuasEmpresas }),
    /^Error: DEMONSTRACAO_MAQUINA_ID precisa ser/,
  );
});

test('a função que responde o chat só precisa da tabela de conversas', () => {
  assert.deepEqual(readConfiguracaoChat(ambiente), { tabelaConversas: 'conversas' });
  assert.throws(() => readConfiguracaoChat({}), { message: 'Configure as variáveis de ambiente: CONVERSAS_TABELA_NOME.' });
});

test('a função dos avisos lê só o que usa, e o remetente precisa ser um endereço', () => {
  const avisos = { ...ambiente, AVISOS_TABELA_NOME: 'avisos', AVISOS_REMETENTE: 'sismo@exemplo.com' };
  assert.deepEqual(readConfiguracaoAvisos(avisos), {
    tabelaContas: 'contas',
    tabelaAvisos: 'avisos',
    remetente: 'sismo@exemplo.com',
    origemDaTela: 'https://tela.exemplo',
    maquinas: MAQUINAS,
  });
  assert.throws(() => readConfiguracaoAvisos({ ...avisos, AVISOS_REMETENTE: 'Sismo <sismo@exemplo.com>' }), /AVISOS_REMETENTE precisa ser/);
});
