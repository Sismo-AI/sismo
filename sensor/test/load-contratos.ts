import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const raiz = new URL('../../contratos/', import.meta.url);

export const readContrato = (caminho: string) => JSON.parse(readFileSync(new URL(caminho, raiz), 'utf8'));

export function createValidador() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  addFormats.default(ajv);
  for (const arquivo of readdirSync(new URL('schemas/', raiz))) ajv.addSchema(readContrato(`schemas/${arquivo}`));
  return (nome: string, dado: unknown): boolean => {
    const validar = ajv.getSchema(`https://sismo.example/contratos/${nome}.schema.json`);
    if (!validar) throw new Error(`Formato desconhecido: ${nome}`);
    return validar(dado) as boolean;
  };
}

export const listExemplos = (nome: string) =>
  readdirSync(new URL(`exemplos/${nome}/`, raiz)).map((arquivo) => ({ arquivo, dado: readContrato(`exemplos/${nome}/${arquivo}`) }));
