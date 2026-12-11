'use strict';
/**
 * V1.4 — trocar o token do JMS PELA PLANILHA sem o token ficar visível nela.
 *   - O servidor tem um par de chaves (dados/chave-token.pem — a PRIVADA, só o dono lê; nunca vai no ZIP).
 *   - A chave PÚBLICA vai para a aba SERVIDOR (B10). Ela não é segredo: só serve para fechar, não para abrir.
 *   - O menu da planilha (🔑 Trocar token do JMS) criptografa o token com essa chave (RSA-OAEP, SHA-256) e grava só o
 *     texto embaralhado em SERVIDOR!B11. Quem olhar a célula ou o histórico de versões não consegue usar.
 *   - O servidor abre com a chave privada, confere no JMS, grava em dados/jms.json e limpa B11.
 */
const fs = require('fs');
const crypto = require('crypto');

let cache = null;

/** → {priv, publica (JSON {n, e, id} em hexadecimal, para a planilha), id} — cria o par na primeira vez. */
function chaves(cfg) {
  if (cache && cache.arq === cfg.arq.chaveToken) return cache;
  let pem = null;
  try { pem = fs.readFileSync(cfg.arq.chaveToken, 'utf8'); } catch (e) { pem = null; }
  if (!pem) {
    const {privateKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
    pem = privateKey.export({type: 'pkcs8', format: 'pem'});
    fs.writeFileSync(cfg.arq.chaveToken, pem, {mode: 0o600});
  }
  const priv = crypto.createPrivateKey(pem);
  const jwk = crypto.createPublicKey(priv).export({format: 'jwk'});
  const hex = b => Buffer.from(b, 'base64url').toString('hex');
  const n = hex(jwk.n), e = hex(jwk.e), id = crypto.createHash('sha256').update(n).digest('hex').slice(0, 8);
  cache = {arq: cfg.arq.chaveToken, priv, id, publica: JSON.stringify({n, e, id})};
  return cache;
}

/** Abre o que a planilha gravou: "v1.<id da chave>.<bloco base64>.<bloco base64>…" → texto. */
function abrir(cfg, cifra) {
  const p = String(cifra || '').trim().split('.');
  if (p[0] !== 'v1' || p.length < 3) throw new Error('formato desconhecido (cole o token de novo pelo menu)');
  const k = chaves(cfg);
  if (p[1] !== k.id) throw new Error('foi feito com uma chave antiga do servidor (cole o token de novo pelo menu)');
  return Buffer.concat(p.slice(2).map(b => crypto.privateDecrypt({key: k.priv, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256'},
    Buffer.from(b, 'base64')))).toString('utf8');
}

/** Impressão curta do texto embaralhado (para saber se já foi tratado, sem guardar o texto). */
const marca = cifra => crypto.createHash('sha256').update(String(cifra || '')).digest('hex').slice(0, 16);

module.exports = {chaves, abrir, marca};
