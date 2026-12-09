'use strict';
/**
 * O "Apps Script" do servidor: carrega os arquivos .gs da pasta gs/ num ambiente com os mesmos serviços do Google, para o
 * código da Central/Secundária rodar sem mudar nada:
 *   SpreadsheetApp    → a planilha de verdade, pela API do Google Sheets (lib/planilha.js);
 *   UrlFetchApp       → consultas HTTP de verdade ao JMS, sem cota (lib/syncfetch.js);
 *   PropertiesService → dados/propriedades.json (JMS_AUTHTOKEN vem do token do servidor ou do Monitor de Recebimento);
 *   CacheService      → dados/cache.json (marcas de "detalhe já consultado", sem CPF nem token);
 *   Utilities, LockService, ScriptApp (os acionadores do Apps Script não são usados aqui: o agendamento é do servidor).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const {fetchAllSync, sleepSync} = require('./syncfetch');
const {criarSpreadsheetApp, formatarData} = require('./planilha');

function lerJson(arq, padrao) { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { return padrao; } }
function gravarJson(arq, obj) {
  const tmp = arq + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), {mode: 0o600});
  fs.renameSync(tmp, arq);
}

/** Propriedades do script. virtuais: {CHAVE: () => valor} (lidas na hora, não gravadas no arquivo). */
function criarPropriedades(arquivo, virtuais) {
  let dados = lerJson(arquivo, {}) || {};
  const obj = {
    getProperty(k) {
      if (virtuais[k]) { const v = virtuais[k](); return v === undefined || v === null || v === '' ? null : String(v); }
      return Object.prototype.hasOwnProperty.call(dados, k) ? String(dados[k]) : null;
    },
    getProperties() { const o = Object.assign({}, dados); Object.keys(virtuais).forEach(k => { const v = obj.getProperty(k); if (v !== null) o[k] = k === 'JMS_AUTHTOKEN' ? '(oculto)' : v; }); return o; },
    getKeys() { return Object.keys(obj.getProperties()); },
    setProperty(k, v) { if (!virtuais[k]) { dados[k] = String(v); gravarJson(arquivo, dados); } return obj; },
    setProperties(o) { Object.keys(o || {}).forEach(k => { if (!virtuais[k]) dados[k] = String(o[k]); }); gravarJson(arquivo, dados); return obj; },
    deleteProperty(k) { delete dados[k]; gravarJson(arquivo, dados); return obj; },
    deleteAllProperties() { dados = {}; gravarJson(arquivo, dados); return obj; }
  };
  return {getScriptProperties: () => obj, getDocumentProperties: () => obj, getUserProperties: () => obj};
}

/** CacheService: chave → {v, ate}. */
function criarCache(arquivo) {
  let dados = lerJson(arquivo, {}) || {};
  const agora = () => Date.now();
  Object.keys(dados).forEach(k => { if (!dados[k] || dados[k].ate < agora()) delete dados[k]; });
  const salvar = () => { try { gravarJson(arquivo, dados); } catch (e) { /* cache só na memória */ } };
  const tempo = s => Math.min(21600, Math.max(1, Number(s) || 600)) * 1000;
  const obj = {
    get(k) { const x = dados[k]; return x && x.ate >= agora() ? x.v : null; },
    getAll(ks) { const o = {}; (ks || []).forEach(k => { const v = obj.get(k); if (v !== null) o[k] = v; }); return o; },
    put(k, v, s) { dados[k] = {v: String(v), ate: agora() + tempo(s)}; salvar(); },
    putAll(o, s) { Object.keys(o || {}).forEach(k => { dados[k] = {v: String(o[k]), ate: agora() + tempo(s)}; }); salvar(); },
    remove(k) { delete dados[k]; salvar(); },
    removeAll(ks) { (ks || []).forEach(k => delete dados[k]); salvar(); }
  };
  return {getScriptCache: () => obj, getDocumentCache: () => obj, getUserCache: () => obj};
}

/** UrlFetchApp (fetch e fetchAll) com a mesma resposta do Google. jmsUrl: troca o endereço do JMS (testes). */
function criarUrlFetch(jmsUrl) {
  const trocar = url => (jmsUrl ? String(url).replace(/^https:\/\/gw\.jtjms-br\.com/, jmsUrl.replace(/\/+$/, '')) : String(url));
  function pedido(url, o) {
    o = o || {};
    return {url: trocar(url), method: o.method || 'get', headers: o.headers || {}, contentType: o.contentType, payload: o.payload,
      followRedirects: o.followRedirects !== false, timeoutMs: 90000, mudo: !!o.muteHttpExceptions};
  }
  function resposta(r, p) {
    if (!r || r.error) throw new Error('Falha de rede: ' + (r ? r.error : 'sem resposta'));
    const texto = Buffer.from(r.body || []).toString('utf8');
    const cab = r.headers || {};
    if (!p.mudo && r.code >= 400) throw new Error('A solicitação para ' + p.url.split('?')[0] + ' retornou o código ' + r.code + '.');
    return {getResponseCode: () => r.code, getContentText: () => texto, getHeaders: () => Object.assign({}, cab), getAllHeaders: () => Object.assign({}, cab)};
  }
  return {
    fetch(url, o) { const p = pedido(url, o); return resposta(fetchAllSync([p], 120000)[0], p); },
    fetchAll(lista) {
      const ps = (lista || []).map(x => (typeof x === 'string' ? pedido(x) : pedido(x.url, x)));
      const rs = fetchAllSync(ps, 240000);
      return rs.map((r, i) => resposta(r, ps[i]));
    }
  };
}

function criarUtilities() {
  const bytes = v => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(Array.from(v || []).map(b => b & 255)));
  return {
    formatDate: (d, fuso, padrao) => formatarData(Number(d), padrao, fuso || 'America/Sao_Paulo'),
    sleep: ms => sleepSync(Number(ms) || 0),
    DigestAlgorithm: {MD5: 'md5', SHA_1: 'sha1', SHA_256: 'sha256', SHA_512: 'sha512'},
    Charset: {UTF_8: 'utf8'},
    computeDigest(alg, valor) { return Array.from(crypto.createHash(alg).update(bytes(valor)).digest()).map(b => (b > 127 ? b - 256 : b)); },
    base64Encode: v => bytes(v).toString('base64'),
    base64EncodeWebSafe: v => bytes(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64Decode: s => Array.from(Buffer.from(String(s), 'base64')).map(b => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID()
  };
}

/**
 * Cria o ambiente e carrega os .gs. opcoes: {pastaGs, google, log, planilhaId, arquivoPropriedades, arquivoCache, tokenJms(), jmsUrl}
 * → {ctx (as funções do script), app (SpreadsheetApp), arquivos}
 */
function carregarScript(opcoes) {
  const log = opcoes.log || ((n, t) => console.log(t));
  const texto = args => Array.from(args).map(a => (typeof a === 'string' ? a : (a && a.message) || JSON.stringify(a))).join(' ');
  const ctx = vm.createContext({});
  const DataCtx = vm.runInContext('Date', ctx);
  const app = criarSpreadsheetApp({google: opcoes.google, log, novaData: ms => new DataCtx(ms), planilhaPadrao: opcoes.planilhaId});
  const encadeado = () => new Proxy({}, {get: (alvo, k) => (k === 'create' ? () => ({getHandlerFunction: () => '', getUniqueId: () => ''}) : () => encadeado())});
  Object.assign(ctx, {
    console: {log() { log('info', texto(arguments)); }, info() { log('info', texto(arguments)); }, warn() { log('aviso', texto(arguments)); }, error() { log('erro', texto(arguments)); }},
    Logger: {log() { log('info', texto(arguments)); }},
    SpreadsheetApp: app,
    PropertiesService: criarPropriedades(opcoes.arquivoPropriedades, {
      JMS_AUTHTOKEN: () => (opcoes.tokenJms ? opcoes.tokenJms() : null),
      EXP_GRU_PLANILHA_ID: () => opcoes.planilhaId
    }),
    CacheService: criarCache(opcoes.arquivoCache),
    UrlFetchApp: criarUrlFetch(opcoes.jmsUrl),
    Utilities: criarUtilities(),
    LockService: {getScriptLock: () => ({tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true}),
      getDocumentLock: () => ({tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true})},
    ScriptApp: {getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => encadeado()},
    HtmlService: {createHtmlOutput() { throw new Error('Janelas só existem na planilha.'); }},
    Session: {getScriptTimeZone: () => 'America/Sao_Paulo'}
  });
  const arquivos = fs.readdirSync(opcoes.pastaGs).filter(f => /\.gs$/i.test(f)).sort();
  if (!arquivos.length) throw new Error('Nenhum arquivo .gs em ' + opcoes.pastaGs + '.');
  arquivos.forEach(f => vm.runInContext(fs.readFileSync(path.join(opcoes.pastaGs, f), 'utf8'), ctx, {filename: f}));
  return {ctx, app, arquivos};
}

module.exports = {carregarScript, criarPropriedades, criarCache, lerJson, gravarJson};
