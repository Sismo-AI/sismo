import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const raizContratos = new URL('../../contratos/', import.meta.url);

export const readJsonContrato = (caminho: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(caminho, raizContratos), 'utf8')) as Record<string, unknown>;

export const listArquivosContrato = (caminho: string): string[] => readdirSync(new URL(caminho, raizContratos)).sort();

export function createValidadorContrato() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  addFormats.default(ajv);
  for (const arquivo of listArquivosContrato('schemas/')) {
    ajv.addSchema(readJsonContrato(`schemas/${arquivo}`));
  }
  return (nome: string, dado: unknown): boolean => {
    const validar = ajv.getSchema(`https://sismo.example/contratos/${nome}.schema.json`);
    if (!validar) throw new Error(`Formato desconhecido: ${nome}`);
    return validar(dado) as boolean;
  };
}
