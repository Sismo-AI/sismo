import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next/index.css';
import '@fontsource-variable/bricolage-grotesque/index.css';
import './estilo.css';
import { createAcessoCognito } from './acesso/create-acesso-cognito.ts';
import { createClienteApi } from './api/create-cliente-api.ts';
import { App } from './app.tsx';
import { readConfiguracao } from './configuracao.ts';

async function createServicos() {
  const configuracao = readConfiguracao(import.meta.env);
  if (configuracao) {
    const acesso = createAcessoCognito(configuracao);
    return { acesso, api: createClienteApi({ apiUrl: configuracao.apiUrl, getToken: acesso.getToken }) };
  }
  if (!import.meta.env.DEV) return null;
  const { createServicosSimulados } = await import('./simulado/create-servicos-simulados.ts');
  return createServicosSimulados();
}

const raiz = document.getElementById('raiz');
if (!raiz) throw new Error('A página não tem onde mostrar o Sismo.');
const servicos = await createServicos();
createRoot(raiz).render(
  <StrictMode>{servicos ? <App {...servicos} /> : <p className="faixa">O Sismo ainda não foi configurado neste endereço.</p>}</StrictMode>,
);
