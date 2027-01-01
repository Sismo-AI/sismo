import { createSign, generateKeyPairSync } from 'node:crypto';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';
import { createVerificadorCognito, createVerifyToken } from '../src/verify-token.ts';

const USER_POOL_ID = 'us-east-1_ficticio1';
const CLIENT_ID = 'cliente-ficticio';
const EMISSOR = `https://cognito-idp.us-east-1.amazonaws.com/${USER_POOL_ID}`;

const daFabrica = generateKeyPairSync('rsa', { modulusLength: 2048 });
const deFora = generateKeyPairSync('rsa', { modulusLength: 2048 });

const verificador = createVerificadorCognito({ userPoolId: USER_POOL_ID, clientId: CLIENT_ID });
const { n = '', e = '' } = daFabrica.publicKey.export({ format: 'jwk' });
verificador.cacheJwks({ keys: [{ kid: 'chave-1', alg: 'RS256', use: 'sig', kty: 'RSA', n, e }] });

export function createVerificadorSemChave() {
  const jwks = JSON.stringify({ keys: [{ kid: 'chave-1', alg: 'RS256', use: 'sig', kty: 'RSA', n, e }] });
  const fetcher = { fetch: async () => new TextEncoder().encode(jwks).buffer as ArrayBuffer };
  const configuracao = { userPoolId: USER_POOL_ID, clientId: CLIENT_ID, tokenUse: 'id' as const };
  return CognitoJwtVerifier.create(configuracao, { jwksCache: new SimpleJwksCache({ fetcher }) });
}

export const verifyToken = createVerifyToken(verificador);

const toBase64Url = (dado: object) => Buffer.from(JSON.stringify(dado)).toString('base64url');
const getSegundos = () => Math.floor(Date.now() / 1000);

export function createToken(
  mudancas: Record<string, unknown> = {},
  chave: 'da_fabrica' | 'de_fora' = 'da_fabrica',
  kid = 'chave-1',
): string {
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
  const assinado = `${toBase64Url({ alg: 'RS256', kid })}.${toBase64Url(conteudo)}`;
  const { privateKey } = chave === 'da_fabrica' ? daFabrica : deFora;
  return `${assinado}.${createSign('RSA-SHA256').update(assinado).sign(privateKey, 'base64url')}`;
}
