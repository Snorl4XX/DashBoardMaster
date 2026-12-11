'use strict';
/**
 * Token do JMS (AuthToken) usado nas consultas:
 *   1. o token deste app (dados/jms.json — bash token.sh), se houver;
 *   2. senão, o mesmo token que o Monitor de Recebimento usa (o que você cola na página /recebimento/token):
 *      assim, atualizando o token no Monitor, a expedição também passa a usar o novo.
 * O valor nunca vai para a tela nem para o registro.
 */
const fs = require('fs');
const path = require('path');

/** O valor como a pessoa colou: tira "authtoken:", aspas, espaços e quebras de linha. Aceita o JSON de cabeçalhos. */
function limparToken(v) {
  const s = String(v || '').trim();
  if (s.charAt(0) === '{') {
    try {
      const o = JSON.parse(s);
      const k = Object.keys(o || {}).find(x => /^auth-?token$/i.test(x.trim()));
      return k ? limparToken(o[k]) : '';
    } catch (e) { return ''; }
  }
  return s.replace(/^["'`]+|["'`]+$/g, '').replace(/^(auth-?token|token)\s*[:=]\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
}

function tokenProprio(cfg) {
  try { return limparToken(JSON.parse(fs.readFileSync(cfg.arq.jms, 'utf8')).authtoken); } catch (e) { return ''; }
}

function tokenDoMonitor(cfg) {
  const arq = path.join(cfg.monitorPasta || '', 'dados', 'recebimento.db');
  if (!cfg.monitorPasta || !fs.existsSync(arq)) return '';
  try {
    process.removeAllListeners('warning');
    const {DatabaseSync} = require('node:sqlite');
    let db;
    try { db = new DatabaseSync(arq, {readOnly: true}); } catch (e) { db = new DatabaseSync(arq); }
    try {
      const x = db.prepare('SELECT v FROM props WHERE k = ?').get('JMS_HEADERS_JSON');
      return x ? limparToken(String(x.v || '')) : '';
    } finally { db.close(); }
  } catch (e) { return ''; }
}

/** → {token, fonte: 'proprio' | 'monitor' | ''} */
function tokenJms(cfg) {
  const p = tokenProprio(cfg);
  if (p) return {token: p, fonte: 'proprio'};
  const m = tokenDoMonitor(cfg);
  if (m) return {token: m, fonte: 'monitor'};
  return {token: '', fonte: ''};
}

function gravarToken(cfg, texto, origem) {
  const t = limparToken(texto);
  if (!/^[\x21-\x7e]{8,}$/.test(t)) throw new Error('Isso não parece um AuthToken do JMS. Copie só o valor (sem espaços).');
  fs.writeFileSync(cfg.arq.jms, JSON.stringify({authtoken: t, salvoEm: new Date().toISOString(), origem: origem || 'servidor'}), {mode: 0o600});
  return t;
}
/** De onde veio o token próprio: {origem: 'planilha' | 'servidor', salvoEm} (sem o token). */
function infoTokenProprio(cfg) {
  try { const j = JSON.parse(fs.readFileSync(cfg.arq.jms, 'utf8')); return {origem: j.origem || 'servidor', salvoEm: j.salvoEm || ''}; } catch (e) { return null; }
}

module.exports = {tokenJms, gravarToken, limparToken, tokenDoMonitor, infoTokenProprio};
