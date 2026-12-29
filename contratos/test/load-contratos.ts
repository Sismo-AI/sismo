import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const raiz = new URL('../', import.meta.url);

export const readJson = (caminho: string): Record<string, unknown> => JSON.parse(readFileSync(new URL(caminho, raiz), 'utf8'));

export const listPasta = (caminho: string): string[] => readdirSync(new URL(caminho, raiz)).sort();

export const nomes = listPasta('schemas/')
  .map((arquivo) => arquivo.replace('.schema.json', ''))
  .filter((nome) => nome !== 'comum');

export function createValidador() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  addFormats.default(ajv);
  for (const arquivo of listPasta('schemas/')) ajv.addSchema(readJson(`schemas/${arquivo}`));
  return (nome: string, dado: unknown): boolean => {
    const validar = ajv.getSchema(`https://sismo.example/contratos/${nome}.schema.json`);
    if (!validar) throw new Error(`Formato desconhecido: ${nome}`);
    return validar(dado) as boolean;
  };
}
