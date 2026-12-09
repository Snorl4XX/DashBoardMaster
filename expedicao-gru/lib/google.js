'use strict';
/**
 * Google: a "conta de serviço" (arquivo de chave JSON baixado do Google Cloud) vira um token de acesso, e as chamadas à
 * API do Google Sheets esperam a resposta paradas, como no Apps Script (lib/syncfetch.js).
 *  - token de acesso guardado em dados/google-token.json (vale 1 h) para não pedir outro a cada minuto;
 *  - no máximo ~1 chamada por segundo (a cota do Google é 60 leituras + 60 gravações por minuto);
 *  - "Google ocupado" (429/500/503) ou queda de rede: tenta de novo, esperando cada vez mais.
 * A chave nunca vai para o registro nem para a tela (só o e-mail da conta de serviço, que não é segredo).
 */
const fs = require('fs');
const crypto = require('crypto');
const {fetchAllSync, sleepSync} = require('./syncfetch');

const ESCOPO = 'https://www.googleapis.com/auth/spreadsheets';
const b64url = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Lê e confere o arquivo de chave da conta de serviço. */
function lerChave(arquivo) {
  let k;
  try { k = JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch (e) {
    throw new Error('Não consegui ler a chave do Google (' + arquivo + '): ' + (e.code === 'ENOENT' ? 'arquivo não existe' : 'não é um JSON válido') +
      '. Rode: bash configurar.sh');
  }
  if (!k || k.type !== 'service_account' || !k.client_email || !k.private_key) {
    throw new Error('Esse arquivo não é a chave de uma conta de serviço do Google (falta "type": "service_account", "client_email" ou "private_key"). ' +
      'No Google Cloud: IAM e administrador > Contas de serviço > a conta > Chaves > Adicionar chave > JSON.');
  }
  return k;
}

function mensagemErro(status, j, email) {
  const m = (j && j.error && (j.error.message || j.error_description || j.error)) || '';
  const msg = typeof m === 'string' ? m : JSON.stringify(m);
  if (status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) {
    return 'A API do Google Sheets não está ativada no projeto do Google Cloud. Ative em: APIs e serviços > Biblioteca > "Google Sheets API" > Ativar (espere 2 min e tente de novo).';
  }
  if (status === 403) return 'A conta de serviço não tem acesso a esta planilha. Na planilha: Compartilhar > cole ' + (email || 'o e-mail da conta de serviço') + ' > Editor > Enviar.';
  if (status === 404) return 'Planilha não encontrada: confira o ID/link da planilha (bash configurar.sh).';
  if (status === 401) return 'O Google recusou a chave da conta de serviço (' + msg + '). Gere uma chave nova (JSON) e rode bash configurar.sh.';
  return 'O Google recusou o pedido (HTTP ' + status + (msg ? ': ' + msg : '') + ').';
}

/**
 * opcoes: {arquivoChave, arquivoToken, sheetsUrl, intervaloMs, log}
 * → {chamar(metodo, caminho, corpo), tokenAcesso(forcar), email(), chamadas()}
 */
function criarGoogle(opcoes) {
  const base = String(opcoes.sheetsUrl || 'https://sheets.googleapis.com').replace(/\/+$/, '');
  const intervalo = opcoes.intervaloMs === undefined ? 1100 : Number(opcoes.intervaloMs) || 0;
  const log = opcoes.log || (() => {});
  let chave = null, token = null, venceEm = 0, ultimo = 0, chamadas = 0;

  function obterChave() { if (!chave) chave = lerChave(opcoes.arquivoChave); return chave; }

  function tokenGuardado() {
    if (!opcoes.arquivoToken) return;
    try {
      const t = JSON.parse(fs.readFileSync(opcoes.arquivoToken, 'utf8'));
      if (t && t.email === obterChave().client_email && t.venceEm > Date.now() + 120000) { token = t.token; venceEm = t.venceEm; }
    } catch (e) { /* ainda não tem */ }
  }
  function guardarToken() {
    if (!opcoes.arquivoToken) return;
    try { fs.writeFileSync(opcoes.arquivoToken, JSON.stringify({email: obterChave().client_email, token, venceEm}), {mode: 0o600}); } catch (e) { /* só na memória */ }
  }

  function tokenAcesso(forcar) {
    if (!forcar && !token) tokenGuardado();
    if (!forcar && token && Date.now() < venceEm - 60000) return token;
    const k = obterChave(), agora = Math.floor(Date.now() / 1000);
    const aud = k.token_uri || 'https://oauth2.googleapis.com/token';
    const cab = b64url(JSON.stringify({alg: 'RS256', typ: 'JWT', kid: k.private_key_id}));
    const corpo = b64url(JSON.stringify({iss: k.client_email, scope: ESCOPO, aud, iat: agora, exp: agora + 3600}));
    let assinatura;
    try { assinatura = b64url(crypto.createSign('RSA-SHA256').update(cab + '.' + corpo).sign(k.private_key)); } catch (e) {
      throw new Error('A chave privada do arquivo da conta de serviço está corrompida. Baixe uma chave nova (JSON) no Google Cloud.');
    }
    const payload = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + cab + '.' + corpo + '.' + assinatura;
    let r = null;
    for (let t = 0; t < 4; t++) {
      r = fetchAllSync([{url: aud, method: 'post', contentType: 'application/x-www-form-urlencoded', payload, timeoutMs: 60000}], 70000)[0];
      if (!r.error && r.code < 500) break;
      sleepSync(2000 * Math.pow(2, t));
    }
    if (r.error) throw new Error('Sem acesso ao Google (login da conta de serviço): ' + r.error);
    let j = null;
    try { j = JSON.parse(Buffer.from(r.body || []).toString('utf8')); } catch (e) { j = null; }
    if (r.code !== 200 || !j || !j.access_token) {
      const d = (j && (j.error_description || j.error)) || ('HTTP ' + r.code);
      throw new Error('O Google recusou a chave da conta de serviço (' + d + '). Confira se a chave não foi apagada no Google Cloud e se o relógio do servidor está certo.');
    }
    token = j.access_token;
    venceEm = Date.now() + (Number(j.expires_in) || 3600) * 1000;
    guardarToken();
    return token;
  }

  /** Chamada à API do Sheets (caminho começando com /v4/...). Devolve o JSON da resposta. */
  function chamar(metodo, caminho, corpo) {
    let renovou = false;
    for (let tentativa = 0; ; tentativa++) {
      const espera = ultimo + intervalo - Date.now();
      if (espera > 0) sleepSync(espera);
      ultimo = Date.now();
      chamadas++;
      const r = fetchAllSync([{url: base + caminho, method: metodo, headers: {Authorization: 'Bearer ' + tokenAcesso()},
        contentType: corpo === undefined ? undefined : 'application/json; charset=utf-8',
        payload: corpo === undefined ? undefined : JSON.stringify(corpo), timeoutMs: 180000}], 190000)[0];
      if (r.error) {
        if (tentativa < 4) { log('aviso', 'Google sem resposta (' + r.error + '); tentando de novo.'); sleepSync(3000 * Math.pow(2, tentativa)); continue; }
        throw new Error('Sem acesso ao Google: ' + r.error);
      }
      let j = null;
      try { j = JSON.parse(Buffer.from(r.body || []).toString('utf8') || '{}'); } catch (e) { j = null; }
      if (r.code === 401 && !renovou) { renovou = true; token = null; venceEm = 0; tokenAcesso(true); continue; }
      if ((r.code === 429 || r.code >= 500) && tentativa < 6) {
        log('aviso', 'Google ocupado (HTTP ' + r.code + '); esperando para tentar de novo.');
        sleepSync(Math.min(64000, 4000 * Math.pow(2, tentativa)));
        continue;
      }
      if (r.code < 200 || r.code >= 300) {
        const e = new Error(mensagemErro(r.code, j, chave && chave.client_email));
        e.status = r.code;
        e.googleMsg = (j && j.error && j.error.message) || '';
        throw e;
      }
      return j || {};
    }
  }

  return {chamar, tokenAcesso, email: () => obterChave().client_email, chamadas: () => chamadas};
}

module.exports = {criarGoogle, lerChave};
