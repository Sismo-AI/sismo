import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const esquemas = resolve(import.meta.dirname, '../../contratos/schemas');

export function createValidador() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  addFormats.default(ajv);
  for (const arquivo of readdirSync(esquemas)) ajv.addSchema(JSON.parse(readFileSync(resolve(esquemas, arquivo), 'utf8')));
  return (nome: string, dado: unknown): boolean => {
    const validar = ajv.getSchema(`https://sismo.example/contratos/${nome}.schema.json`);
    if (!validar) throw new Error(`Formato desconhecido: ${nome}`);
    return validar(dado) as boolean;
  };
}
