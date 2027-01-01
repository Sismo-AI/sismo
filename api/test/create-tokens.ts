import { createSign, generateKeyPairSync } from 'node:crypto';
import { createVerificadorCognito, createVerifyToken } from '../src/verify-token.ts';

const USER_POOL_ID = 'us-east-1_ficticio1';
const CLIENT_ID = 'cliente-ficticio';
const EMISSOR = `https://cognito-idp.us-east-1.amazonaws.com/${USER_POOL_ID}`;

const daFabrica = generateKeyPairSync('rsa', { modulusLength: 2048 });
const deFora = generateKeyPairSync('rsa', { modulusLength: 2048 });

const verificador = createVerificadorCognito({ userPoolId: USER_POOL_ID, clientId: CLIENT_ID });
const { n = '', e = '' } = daFabrica.publicKey.export({ format: 'jwk' });
verificador.cacheJwks({ keys: [{ kid: 'chave-1', alg: 'RS256', use: 'sig', kty: 'RSA', n, e }] });

export const verifyToken = createVerifyToken(verificador);

const toBase64Url = (dado: object) => Buffer.from(JSON.stringify(dado)).toString('base64url');
const getSegundos = () => Math.floor(Date.now() / 1000);

export function createToken(mudancas: Record<string, unknown> = {}, chave: 'da_fabrica' | 'de_fora' = 'da_fabrica'): string {
  const conteudo = {
    iss: EMISSOR,
    aud: CLIENT_ID,
    token_use: 'id',
    sub: 'usu-ana',
    'custom:empresaId': 'emp-alimentos-ficticia',
    iat: getSegundos(),
    exp: getSegundos() + 3600,
    ...mudancas,
  };
  const assinado = `${toBase64Url({ alg: 'RS256', kid: 'chave-1' })}.${toBase64Url(conteudo)}`;
  const { privateKey } = chave === 'da_fabrica' ? daFabrica : deFora;
  return `${assinado}.${createSign('RSA-SHA256').update(assinado).sign(privateKey, 'base64url')}`;
}
