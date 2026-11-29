#!/usr/bin/env node
'use strict';
/**
 * J&T · REMESSAS NA ROTA ERRADA · SP GRU — servidor, coletor do JMS e conferência (scraper.js)
 * =============================================================================================
 * Roda no computador (Node.js 22.13 ou mais novo, sem instalar nada). Abre o painel em http://localhost:3900.
 *
 * A cada 15 minutos (o dia de hoje; antes das 06h também o de ontem):
 *   1. VIAGENS que SAEM do SP GRU (30001) com partida planejada no dia, só Concluído：已完成 e Em Trânsito：在途:
 *        troncal     GET  /transportation/tmsShipment/page                 (Consulta de Viagens)
 *        secundária  POST /transportation/tmsBranchTrackingDetail/page     (Consulta de Viagens Secundárias)
 *      Rota do caminhão = Unidade de destino da viagem (endName), procurada na tabela de rotas (rotas.json).
 *   2. Em cada viagem com rota na tabela: a linha "SP GRU · Bipe de carregamento" (Info de carga e descarga) e as remessas
 *      desse bipe (Digitalização de carregamento), 100 por página. Viagem concluída e já baixada não volta ao JMS.
 *   3. O "3 Segmentos" de cada remessa na Gestão de pedido JMS de remessa (POST /networkmanagement/omsWaybill/
 *      shippingWaybillList, formulário com waybillNos), até 1.000 remessas por consulta. Cada remessa vai uma vez só.
 *      Só o 3 Segmentos, o horário da última operação e a base de entrega são guardados (nada de nome, endereço ou CPF).
 *   4. Conferência na tabela de rotas do SC:
 *        1º segmento GRU, SP, SBN ou MOO → 1º e 2º segmento juntos (GRU,404-06 → F S-PENHA 03-SP);
 *        os outros → só o 1º (BAU,412-02,015 → BAU → DC BAU-SP);
 *        a rota que cita o 2º segmento vence a geral (SP,402-01 → DC TBT-SP; SP,397-00 → SP BRE).
 *      A remessa está CERTA quando a rota da tabela é a do caminhão (ou a Próxima parada do bipe). Senão: ROTA ERRADA.
 *
 * Erros: AuthToken vencido para a busca e avisa no painel (os números da última busca continuam); JMS bloqueou → pausa
 * de 15 min; erro numa viagem não para as outras; nenhuma falha derruba o painel.
 *
 * Arquivos: config.json (criado na 1ª vez), rotas.json (tabela de rotas), dados/ (dias buscados, registro, AuthToken).
 * Teste: node test/teste.js
 */

// O node:sqlite (só para ler o AuthToken do DashMaster) avisa que é experimental no Node 22: o aviso não interessa aqui.
const avisoOriginal = process.emitWarning;
process.emitWarning = function (aviso, ...resto) {
  const msg = typeof aviso === 'string' ? aviso : aviso && aviso.message;
  if (/sqlite/i.test(String(msg || ''))) return undefined;
  return avisoOriginal.call(process, aviso, ...resto);
};

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const VERSAO = (() => { try { return require('./package.json').version; } catch (e) { return '1.0.0'; } })();
const PASTA = __dirname;
const PASTA_DADOS = path.resolve(process.env.RRE_DADOS || path.join(PASTA, 'dados'));
const ARQ_CONFIG = path.resolve(process.env.RRE_CONFIG || path.join(PASTA, 'config.json'));
const ARQ_ROTAS = path.resolve(process.env.RRE_ROTAS || path.join(PASTA, 'rotas.json'));
const JMS_URL = String(process.env.RRE_JMS_URL || 'https://gw.jtjms-br.com').replace(/\/+$/, '');

// ===================================================================================================== configuração
const PADRAO = {
  porta: 3900,                 // livre: DashMaster 3000, Sorter 3100/3500, Pesquisa 3200, Expedição 3300, Lotes 3400, Monitor 3600, Pátio 3700, Rota Certa 3800
  escutar: '0.0.0.0',          // '127.0.0.1' = só este computador
  minutos: 15,                 // busca automática do dia de hoje
  codigoBase: '30001',         // PDD de saída (a nossa base)
  nomeBase: 'SP GRU',
  consultasPorSegundo: 4,      // ritmo máximo das consultas ao JMS, somando todas
  viagensAoMesmoTempo: 3,
  remessasPorConsulta: 1000,   // Gestão de pedido: o JMS aceita até 1.000 por consulta
  segundosEntreConsultas: 1,   // pausa entre as consultas da Gestão de pedido
  diasGuardados: 10,           // dias que ficam na pasta dados
  maxDiasPeriodo: 7,           // período máximo do filtro de datas
  status: {concluido: [4], emTransito: [3]}, // códigos do Status da tarefa no JMS (shipmentState)
  senha: '',                   // vazio = sem senha (quem abre pelo próprio computador nunca precisa de senha)
  dashmaster: ''               // pasta do DashMaster para usar o mesmo AuthToken (vazio = procura em C:\dashmaster; "nao" = não usar)
};
const LIMITES = {
  porta: [1, 65535], minutos: [5, 240], consultasPorSegundo: [0.2, 20], viagensAoMesmoTempo: [1, 8], remessasPorConsulta: [50, 1000],
  segundosEntreConsultas: [0, 60], diasGuardados: [1, 60], maxDiasPeriodo: [1, 31]
};
const AVISOS_CONFIG = [];

function lerConfig() {
  let lido = {};
  if (fs.existsSync(ARQ_CONFIG)) {
    try {
      lido = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8').replace(/^\uFEFF/, ''));
      if (!lido || typeof lido !== 'object' || Array.isArray(lido)) throw new Error('o arquivo não é um objeto { }');
    } catch (e) {
      AVISOS_CONFIG.push('config.json com erro (' + e.message + '): usando o padrão. Corrija o arquivo e abra o app de novo.');
      lido = {};
    }
  } else {
    try { fs.writeFileSync(ARQ_CONFIG, JSON.stringify(PADRAO, null, 2) + '\n'); } catch (e) { AVISOS_CONFIG.push('Não consegui criar o config.json: ' + e.message); }
  }
  const cfg = Object.assign({}, PADRAO);
  Object.keys(PADRAO).forEach(k => { if (lido[k] !== undefined && lido[k] !== null) cfg[k] = lido[k]; });
  Object.keys(LIMITES).forEach(k => {
    const n = Number(cfg[k]), [min, max] = LIMITES[k];
    if (!Number.isFinite(n) || n < min || n > max) {
      AVISOS_CONFIG.push('config.json: "' + k + '" = ' + JSON.stringify(cfg[k]) + ' fora do limite (' + min + ' a ' + max + '): usando ' + PADRAO[k] + '.');
      cfg[k] = PADRAO[k];
    } else cfg[k] = n;
  });
  ['codigoBase', 'nomeBase', 'senha', 'dashmaster', 'escutar'].forEach(k => { cfg[k] = String(cfg[k] === undefined || cfg[k] === null ? '' : cfg[k]).trim(); });
  if (!cfg.codigoBase) cfg.codigoBase = PADRAO.codigoBase;
  if (!cfg.escutar) cfg.escutar = PADRAO.escutar;
  if (process.env.RRE_PORTA) cfg.porta = Number(process.env.RRE_PORTA);
  cfg.statusCodigos = codigosStatus(cfg.status);
  return cfg;
}
/** {concluido: [4], emTransito: [3]} → {concluido: Set('4'), em_transito: Set('3')} */
function codigosStatus(c) {
  const o = c && typeof c === 'object' ? c : {};
  const lista = (v, padrao) => new Set([].concat(v === undefined || v === null ? padrao : v).map(x => String(x).trim()).filter(Boolean));
  return {concluido: lista(o.concluido, PADRAO.status.concluido), em_transito: lista(o.emTransito !== undefined ? o.emTransito : o.em_transito, PADRAO.status.emTransito)};
}
function statusDe(estado, codigos) {
  const e = estado === null || estado === undefined ? '' : String(estado).trim();
  return codigos.concluido.has(e) ? 'concluido' : codigos.em_transito.has(e) ? 'em_transito' : '';
}

// ===================================================================================================== registro
const REGISTRO = [];
function log(nivel, texto) {
  const linha = agoraTexto() + ' [' + nivel + '] ' + String(texto);
  REGISTRO.push(linha);
  if (REGISTRO.length > 120) REGISTRO.splice(0, REGISTRO.length - 120);
  if (!process.env.RRE_SILENCIO) (nivel === 'erro' ? console.error : console.log)(linha);
  try {
    const arq = path.join(PASTA_DADOS, 'registro.log');
    if (fs.existsSync(arq) && fs.statSync(arq).size > 5 * 1024 * 1024) fs.renameSync(arq, arq + '.1');
    fs.appendFileSync(arq, linha + '\n');
  } catch (e) { /* sem disco: fica só na janela */ }
}

// ===================================================================================================== tempo (horário de Brasília)
let FMT_SP = null;
try {
  FMT_SP = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'});
} catch (e) { FMT_SP = null; }
function partesSp(d) {
  const data = d instanceof Date ? d : new Date(d === undefined ? Date.now() : d);
  if (FMT_SP) {
    const p = {};
    FMT_SP.formatToParts(data).forEach(x => { p[x.type] = x.value; });
    return {ano: p.year, mes: p.month, dia: p.day, hora: String(Number(p.hour) % 24).padStart(2, '0'), min: p.minute, seg: p.second};
  }
  const z = n => String(n).padStart(2, '0');
  return {ano: String(data.getFullYear()), mes: z(data.getMonth() + 1), dia: z(data.getDate()), hora: z(data.getHours()), min: z(data.getMinutes()), seg: z(data.getSeconds())};
}
function hojeSp(d) { const p = partesSp(d); return p.ano + '-' + p.mes + '-' + p.dia; }
function horaSp(d) { return Number(partesSp(d).hora); }
function agoraTexto(d) { const p = partesSp(d); return p.ano + '-' + p.mes + '-' + p.dia + ' ' + p.hora + ':' + p.min + ':' + p.seg; }
function diaValido(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [a, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
function somaDias(dia, n) {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}
function listaDias(ini, fim) {
  const out = [];
  for (let d = ini; d <= fim && out.length < 400; d = somaDias(d, 1)) out.push(d);
  return out;
}
/** T1 06:00–13:59 · T2 14:00–21:59 · T3 22:00–05:59, pelo Tempo de digitalização do bipe. */
function turnoDe(horario) {
  const m = /(?:^|[ T])(\d{1,2}):(\d{2})/.exec(String(horario || ''));
  if (!m) return '';
  const h = Number(m[1]);
  if (h > 23) return '';
  return h >= 6 && h < 14 ? 'T1' : h >= 14 && h < 22 ? 'T2' : 'T3';
}
function horaDe(horario) {
  const m = /(?:^|[ T])(\d{1,2}):(\d{2})/.exec(String(horario || ''));
  return m && Number(m[1]) < 24 ? Number(m[1]) : -1;
}

// ===================================================================================================== textos
const texto = v => (v === null || v === undefined ? '' : String(v).trim());
const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const TRACOS = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;
/** Nome de rota para comparar: "dc s-moo 02 - sp" e "DC S-MOO 02-SP" → "DCSMOO02SP". */
const chaveNome = s => semAcento(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Código de segmento: " gru " → "GRU"; "404—06" → "404-06". */
const segNorm = s => semAcento(s).toUpperCase().replace(TRACOS, '-').replace(/\s+/g, '');
/** Remessa sem o volume ("888002719738926-001" → "888002719738926"). */
const remessaBase = w => texto(w).toUpperCase().replace(/-\d{1,4}$/, '');
/** Uma lista de códigos: ["SC", "SC1"] ou "SC, SC1、XAP". */
function listaCodigos(v) {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,，、;\n]/) : [];
  return arr.map(x => segNorm(x)).filter(x => x && x !== '-' && x !== '--');
}

// ===================================================================================================== tabela de rotas
const ROTAS = {atual: null, erro: '', mtime: 0, verificado: 0, versao: 0};

/** Lê e valida o texto do rotas.json. → tabela pronta para conferir. Erro com o motivo, se estiver inválida. */
function montarRotas(textoArquivo) {
  let o;
  try { o = JSON.parse(String(textoArquivo).replace(/^\uFEFF/, '')); }
  catch (e) { throw new Error('rotas.json não é um JSON válido (' + e.message + '). Confira vírgulas, aspas e colchetes.'); }
  if (!o || !Array.isArray(o.rotas) || !o.rotas.length) throw new Error('rotas.json sem a lista "rotas".');
  const duplos = new Set(listaCodigos(o.segmentosDuplos !== undefined ? o.segmentosDuplos : ['GRU', 'SP', 'SBN', 'MOO']));
  const lista = [], porNome = new Map(), mapa1 = new Map(), mapa2 = new Map(), avisos = [];
  const juntar = (mapa, chave, idx) => {
    const atual = mapa.get(chave);
    if (!atual) mapa.set(chave, [idx]);
    else if (atual.indexOf(idx) < 0) atual.push(idx);
  };
  o.rotas.forEach((r, i) => {
    if (!r || typeof r !== 'object') throw new Error('rotas.json: o item ' + (i + 1) + ' da lista "rotas" não é um objeto { }.');
    const nome = texto(r.rota).replace(TRACOS, '-').replace(/\s+/g, ' ');
    if (!nome) throw new Error('rotas.json: o item ' + (i + 1) + ' está sem o nome da "rota".');
    const chave = chaveNome(nome);
    let idx = porNome.get(chave);
    if (idx === undefined) {
      idx = lista.length;
      lista.push({nome, linha: texto(r.linha) || '', esteira: texto(r.esteira), docas: [], obs: [], primeiro: [], segundo: {}});
      porNome.set(chave, idx);
    }
    const e = lista[idx];
    if (texto(r.doca) && e.docas.indexOf(texto(r.doca)) < 0) e.docas.push(texto(r.doca));
    if (texto(r.obs) && e.obs.indexOf(texto(r.obs)) < 0) e.obs.push(texto(r.obs));
    listaCodigos(r.apelidos).forEach(a => { const k = chaveNome(a); if (k && !porNome.has(k)) porNome.set(k, idx); });
    listaCodigos(r.primeiro).forEach(c => {
      if (e.primeiro.indexOf(c) < 0) e.primeiro.push(c);
      juntar(mapa1, c, idx);
    });
    const seg = r.segundo && typeof r.segundo === 'object' && !Array.isArray(r.segundo) ? r.segundo : {};
    Object.keys(seg).forEach(k1 => {
      const c1 = segNorm(k1);
      if (!c1) return;
      const l2 = listaCodigos(seg[k1]);
      if (!l2.length) throw new Error('rotas.json: rota "' + nome + '", 1º segmento "' + c1 + '" sem nenhum 2º segmento (use "primeiro" para o 1º sozinho).');
      e.segundo[c1] = (e.segundo[c1] || []).concat(l2.filter(x => !(e.segundo[c1] || []).includes(x)));
      l2.forEach(c2 => juntar(mapa2, c1 + ',' + c2, idx));
    });
  });
  const conflito = (mapa, tipo) => mapa.forEach((idxs, k) => {
    if (idxs.length > 1) avisos.push('O código ' + k + ' (' + tipo + ') está em ' + idxs.length + ' rotas: ' + idxs.map(i => lista[i].nome).join(', ') + '. Vale qualquer uma delas.');
  });
  conflito(mapa1, '1º segmento');
  conflito(mapa2, '1º e 2º segmento');
  const at = o.atualizacao && typeof o.atualizacao === 'object' ? o.atualizacao : {};
  return {lista, porNome, mapa1, mapa2, duplos, avisos, atualizacao: {troncal: texto(at.troncal), secundaria: texto(at.secundaria)}};
}
/** A tabela atual (relê o rotas.json se ele mudou; arquivo com erro → continua a anterior e avisa). */
function rotas() {
  const agora = Date.now();
  if (ROTAS.atual && agora - ROTAS.verificado < 5000) return ROTAS.atual;
  ROTAS.verificado = agora;
  let mtime = 0;
  try { mtime = fs.statSync(ARQ_ROTAS).mtimeMs; }
  catch (e) {
    if (!ROTAS.erro) log('erro', 'Falta o arquivo ' + ARQ_ROTAS + ' (tabela de rotas).');
    ROTAS.erro = 'Falta o arquivo rotas.json (tabela de rotas) na pasta do app.';
    return ROTAS.atual;
  }
  if (ROTAS.atual && mtime === ROTAS.mtime) return ROTAS.atual;
  try {
    const t = montarRotas(fs.readFileSync(ARQ_ROTAS, 'utf8'));
    ROTAS.atual = t;
    ROTAS.versao++;
    ROTAS.erro = '';
    ROTAS.mtime = mtime;
    log('info', 'Tabela de rotas lida: ' + t.lista.length + ' rotas (' + t.mapa1.size + ' códigos de 1º segmento, ' + t.mapa2.size + ' de 1º e 2º).' +
      (t.avisos.length ? ' Avisos: ' + t.avisos.join(' ') : ''));
  } catch (e) {
    ROTAS.mtime = mtime;
    ROTAS.erro = e.message + (ROTAS.atual ? ' O painel continua com a tabela anterior.' : '');
    log('erro', ROTAS.erro);
  }
  return ROTAS.atual;
}
/** "SP,359-00,140" → {s1: 'SP', s2: '359-00'} (null = sem 3 Segmentos). */
function lerCodigo(codigo) {
  const partes = String(codigo || '').split(/[,，、;]/).map(segNorm);
  const s1 = partes[0] || '';
  if (!s1 || /^-+$/.test(s1)) return null;
  return {s1, s2: partes[1] && !/^-+$/.test(partes[1]) ? partes[1] : ''};
}
/** Rota(s) da tabela para o código. → {idx: [índices] | null, chave: segmento conferido} */
function rotaCorreta(R, s1, s2) {
  if (s2) {
    const m2 = R.mapa2.get(s1 + ',' + s2);
    if (m2) return {idx: m2, chave: s1 + ',' + s2};
  }
  const chave = R.duplos.has(s1) && s2 ? s1 + ',' + s2 : s1;
  return {idx: R.mapa1.get(s1) || null, chave};
}
/** Índice da rota (na tabela) de um nome de unidade do JMS; -1 = fora da tabela. */
function rotaPorNome(R, nome) {
  const k = chaveNome(nome);
  if (!k) return -1;
  const i = R.porNome.get(k);
  return i === undefined ? -1 : i;
}
/**
 * Conferência de uma remessa (função pura, testada).
 * caminhao = índices da rota do caminhão (Unidade de destino e Próxima parada); seg = {c, f} da Gestão de pedido ou null.
 * → {st, s1, s2, sk, corretas: [índices], det}
 *   st: correta | incorreta | fora_tabela | sem_segmento | aguardando | sem_rota
 */
function conferir(R, caminhao, seg) {
  if (!seg) return {st: 'aguardando', s1: '', s2: '', sk: '', corretas: [], det: 'Ainda não consultada na Gestão de pedido'};
  if (seg.f === 'nf') return {st: 'sem_segmento', s1: '', s2: '', sk: '', corretas: [], det: 'Não encontrada na Gestão de pedido'};
  const cod = lerCodigo(seg.c);
  if (!cod) return {st: 'sem_segmento', s1: '', s2: '', sk: '', corretas: [], det: 'O JMS não tem o 3 Segmentos'};
  const r = rotaCorreta(R, cod.s1, cod.s2);
  if (!r.idx) return {st: 'fora_tabela', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: [], det: 'Código ' + r.chave + ' não está na tabela de rotas'};
  if (!caminhao.length) return {st: 'sem_rota', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: r.idx, det: 'A rota do caminhão não está na tabela'};
  const certa = r.idx.some(i => caminhao.indexOf(i) >= 0);
  return {st: certa ? 'correta' : 'incorreta', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: r.idx, det: ''};
}

// ===================================================================================================== JMS
const AUTH_RE = /token|登录|登陆|login|expired|expirad|过期|失效|会话|session|sess[aã]o|unauthori|未授权|认证/i;
const ROUTENAME = {
  troncal: ['', 'monitoringSearch', 'tmsShipment', 'trackingDeatil', 'transportTaskManage'],
  secundaria: ['', 'brancTaskTrackSearch', 'brancTaskTrackSearchLoading', 'tmsBranchTrackingDetail', 'branchTrackingDetail'],
  gestao: ['', 'sendWaybillSite', 'omsWaybill', 'shippingWaybillList']
};
const GESTAO = '/networkmanagement/omsWaybill/shippingWaybillList';
const PASTA_BIPES = {troncal: '/transportation/trackingDeatil', secundaria: '/transportation/tmsBranchTrackingDetail'};

class ErroJms extends Error {
  constructor(msg, extra) { super(msg); Object.assign(this, extra || {}); }
}
/** Parâmetros na URL como a tela manda ("2026-11-13 00:00:00" → "2026-11-13+00:00:00"). */
function q(params) {
  return Object.keys(params).filter(k => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])).replace(/%20/g, '+').replace(/%3A/g, ':')).join('&');
}
function ascii(v) { const s = String(v || '').trim(); return /[^\x20-\x7E]/.test(s) ? encodeURIComponent(s) : s; }
function resumoPagina(html) {
  const t = /<title[^>]*>([^<]*)/i.exec(html);
  const txt = t && t[1].trim() ? t[1] : String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return txt.replace(/\s+/g, ' ').trim().slice(0, 120);
}
/** {data: {records, pages, total}} ou {data: [...]} → {registros, paginas, total} */
function paginaJms(json) {
  const d = json && json.data;
  const registros = (Array.isArray(d) ? d : d && Array.isArray(d.records) ? d.records : []).filter(x => x && typeof x === 'object');
  const obj = d && !Array.isArray(d) && typeof d === 'object';
  return {registros, paginas: obj ? Number(d.pages) || (registros.length ? 1 : 0) : 1, total: obj ? Number(d.total) || 0 : registros.length};
}

class Jms {
  /** {base, credenciais: () => ({JMS_AUTHTOKEN, …}), memoria: {get, set}, porSegundo, tempoMs} */
  constructor(o) {
    this.base = o.base;
    this.credenciais = o.credenciais;
    this.memoria = o.memoria;
    this.porSegundo = o.porSegundo > 0 ? o.porSegundo : 4;
    this.tempoMs = o.tempoMs || 60000;
    this.proxima = 0;
    this.testou = {};
    this.consultas = 0;
  }
  async vez() {
    const agora = Date.now(), quando = Math.max(agora, this.proxima);
    this.proxima = quando + 1000 / this.porSegundo;
    if (quando > agora) await new Promise(r => setTimeout(r, quando - agora));
  }
  novaRodada() { this.testou = {}; }
  rotaCabecalho(grupo) { return ROUTENAME[grupo][Number(this.memoria.get('routename_' + grupo)) || 0] || ''; }
  cabecalhos(grupo, variante) {
    const c = this.credenciais() || {};
    const h = {Accept: 'application/json, text/plain, */*', Lang: c.JMS_LANG || 'PT', Langtype: c.JMS_LANGTYPE || 'PT', Timezone: c.JMS_TIMEZONE || 'GMT-0300'};
    if (c.JMS_AUTHTOKEN) h.AuthToken = c.JMS_AUTHTOKEN;
    if (c.JMS_COOKIE) h.Cookie = String(c.JMS_COOKIE).trim();
    if (c.JMS_AUTHORIZATION) h.Authorization = String(c.JMS_AUTHORIZATION).trim();
    const nome = variante !== undefined ? variante : this.rotaCabecalho(grupo);
    if (nome) h.Routename = ascii(nome);
    return h;
  }
  /** Uma consulta. corpo = {json} | {form} | nada (GET). → JSON do JMS com code 1. */
  async umaVez(grupo, caminho, corpo, variante) {
    const c = this.credenciais() || {};
    if (!c.JMS_AUTHTOKEN && !c.JMS_COOKIE && !c.JMS_AUTHORIZATION) {
      throw new ErroJms('Falta o AuthToken do JMS: cole em Configurações (ou cadastre no DashMaster deste computador).', {auth: true, semToken: true});
    }
    await this.vez();
    this.consultas++;
    const headers = this.cabecalhos(grupo, variante), opts = {method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(this.tempoMs)};
    if (corpo && corpo.json) {
      opts.method = 'POST';
      headers['Content-Type'] = 'application/json;charset=UTF-8';
      opts.body = JSON.stringify(corpo.json);
    } else if (corpo && corpo.form) {
      opts.method = 'POST';
      const fd = new FormData();
      Object.keys(corpo.form).forEach(k => fd.append(k, String(corpo.form[k])));
      opts.body = fd;
    }
    let resp, txt;
    try { resp = await fetch(this.base + caminho, opts); txt = await resp.text(); }
    catch (e) {
      const motivo = e && e.name === 'TimeoutError' ? 'o JMS não respondeu em ' + Math.round(this.tempoMs / 1000) + ' s' : String(e && (e.cause && e.cause.code || e.message) || e);
      throw new ErroJms('Falha de rede ao consultar o JMS: ' + motivo.slice(0, 160), {rede: true});
    }
    const st = resp.status;
    if (st >= 300 && st < 400) throw new ErroJms('O JMS mandou para a tela de login (sessão vencida). Pegue um AuthToken novo no JMS.', {auth: true, status: st});
    if (st === 429) throw new ErroJms('O JMS pediu para esperar (HTTP 429: consultas demais seguidas).', {bloqueio: true, status: st});
    if (st >= 500) throw new ErroJms('JMS indisponível agora (HTTP ' + st + ').', {rede: true, status: st});
    let json = null;
    try { json = JSON.parse(txt); } catch (e) { json = null; }
    if (!json || typeof json !== 'object') {
      if (/^\s*</.test(txt || '')) {
        throw new ErroJms('O JMS devolveu uma página em vez de dados (consultas demais seguidas ou sessão vencida) · HTTP ' + st +
          (resumoPagina(txt) ? ' · página: "' + resumoPagina(txt) + '"' : '') + '.', {bloqueio: true, status: st});
      }
      throw new ErroJms('Resposta do JMS sem dados (HTTP ' + st + ').', {recusa: true, status: st});
    }
    const code = json.code === undefined || json.code === null ? null : Number(json.code);
    const msg = String(json.msg || json.message || '').replace(/\s+/g, ' ').slice(0, 160);
    if (st === 401 || st === 403 || json.fail === true || (code !== null && code !== 1 && code !== 200) || st >= 400) {
      const auth = st === 401 || code === 401 || AUTH_RE.test(msg);
      throw new ErroJms('O JMS recusou a consulta (' + (code !== null ? 'código ' + code : 'HTTP ' + st) + (msg ? ': ' + msg : '') + ')' +
        (auth ? '. Pegue um AuthToken novo no JMS e cole em Configurações (ou no DashMaster).' : '.'), {auth, recusa: !auth, status: st, code});
    }
    return json;
  }
  /** Até 3 tentativas (rede); se o JMS recusar, testa as outras variantes do cabeçalho Routename (uma vez por busca). */
  async pedir(grupo, caminho, corpo) {
    let erro;
    for (let t = 0; t < 3; t++) {
      try { return await this.umaVez(grupo, caminho, corpo); }
      catch (e) {
        erro = e;
        if (!e.rede) break;
        await new Promise(r => setTimeout(r, 1000 * (t + 1)));
      }
    }
    // "código 401: 页面长时间未操作，请重新登录系统" também testa os outros Routename; o "token失效" (vencido) não.
    if (erro.recusa || ((erro.status === 401 || erro.code === 401) && !erro.semToken && !/失效|expir/i.test(erro.message))) {
      const json = await this.trocarRota(grupo, caminho, corpo, erro);
      if (json) return json;
    }
    throw erro;
  }
  async trocarRota(grupo, caminho, corpo, erro) {
    if (this.testou[grupo]) return null;
    this.testou[grupo] = true;
    const atual = this.rotaCabecalho(grupo), lista = ROUTENAME[grupo];
    for (let i = 0; i < lista.length; i++) {
      if (lista[i] === atual) continue;
      try {
        const json = await this.umaVez(grupo, caminho, corpo, lista[i]);
        this.memoria.set('routename_' + grupo, i);
        log('info', 'JMS (' + grupo + '): aceitou o cabeçalho Routename "' + (lista[i] || 'nenhum') + '" (o anterior foi recusado: ' + erro.message + ')');
        return json;
      } catch (e) { if (e.bloqueio || e.rede || (e.auth && e.status !== 401 && e.code !== 401)) return null; }
    }
    return null;
  }
  /** Uma página das viagens do dia que saem da base. */
  async viagens(linha, dia, codigoBase, pagina, tamanho) {
    const ini = dia + ' 00:00:00', fim = dia + ' 23:59:59';
    const json = linha === 'troncal'
      ? await this.pedir('troncal', '/transportation/tmsShipment/page?' + q({current: pagina, size: tamanho, startCode: codigoBase,
        startDateTime: ini, endDateTime: fim, searchType: 'manage'}))
      : await this.pedir('secundaria', '/transportation/tmsBranchTrackingDetail/page', {json: {current: pagina, size: tamanho,
        startDepartureTime: ini, endDepartureTime: fim, startCode: codigoBase, countryId: '1'}});
    return paginaJms(json);
  }
  /** Info de carga e descarga da viagem. → [{loadingTypeName, scanNetworkCode, scanWaybillNum, …}] */
  async registros(linha, id) {
    const json = await this.pedir(linha, PASTA_BIPES[linha] + '/loading/scan/list?' + q({shipmentNo: id}));
    return paginaJms(json).registros;
  }
  /** Uma página das remessas do bipe de carregamento da base. variante (secundária): 'loading' ou 'unloading'. */
  async remessas(linha, id, codigoBase, total, pagina, tamanho, variante) {
    const tipo = linha === 'troncal' ? 'loading' : (variante || 'loading');
    return paginaJms(await this.pedir(linha, PASTA_BIPES[linha] + '/' + tipo + '/scan/page?' + q({current: pagina, size: tamanho, shipmentNo: id,
      scanNetworkCode: codigoBase, countNum: total})));
  }
  /**
   * 3 Segmentos de até 1.000 remessas (formulário, como a tela da Gestão de pedido).
   * → {achados: Map(remessa → {c, o, e}), faltando: [remessas que o JMS não devolveu], consultas}
   * Se o JMS devolver menos do que o pedido, pede só as que faltam em seguida; consulta sem nenhuma nova = as que faltam não existem.
   */
  async gestao(lista) {
    const ws = Array.from(new Set(lista.map(remessaBase).filter(Boolean))).slice(0, 1000), achados = new Map(), pedidas = new Set(ws);
    let pendentes = ws, consultas = 0;
    while (pendentes.length && consultas < 40) {
      const json = await this.pedir('gestao', GESTAO, {form: {waybillNos: pendentes.join(','), current: 1, size: pendentes.length}});
      consultas++;
      const recs = paginaJms(json).registros;
      const fora = recs.filter(x => !pedidas.has(remessaBase(x.waybillNo)));
      if (fora.length) {
        throw new ErroJms('A Gestão de pedido devolveu ' + fora.length + ' remessas que não foram pedidas: o JMS ignorou o filtro das remessas (waybillNos).', {recusa: true, semFiltro: true});
      }
      const antes = achados.size;
      recs.forEach(x => {
        achados.set(remessaBase(x.waybillNo), {c: texto(x.terminalDispatchCode), o: texto(x.latestScanTime).replace(/\.\d+$/, ''), e: texto(x.dispatchNetworkName)});
      });
      pendentes = pendentes.filter(w => !achados.has(w));
      if (achados.size === antes) break;
    }
    return {achados, faltando: pendentes, consultas};
  }
}

// ===================================================================================================== dados (um arquivo por dia)
/**
 * Dia na memória: {dia, versao, viagens: Map(id → viagem), linhas: Map(id → [remessa]), seg: Map(remessa → {c, o, e, t, f, n}),
 * coleta: {inicio, fim, ok, msg, completo}}. No disco, os textos que se repetem (lote, parada, login…) vão num dicionário.
 */
class Armazem {
  constructor(pasta) {
    this.pasta = pasta;
    this.dias = new Map();
    this.versaoGeral = 0;
    this.timers = new Map();
    this.memoriaArq = path.join(pasta, 'memoria.json');
    this.mem = {};
    try { this.mem = JSON.parse(fs.readFileSync(this.memoriaArq, 'utf8')) || {}; } catch (e) { this.mem = {}; }
  }
  get(k) { return this.mem[k]; }
  set(k, v) {
    this.mem[k] = v;
    try { gravarAtomico(this.memoriaArq, JSON.stringify(this.mem, null, 2)); } catch (e) { log('aviso', 'Não consegui gravar memoria.json: ' + e.message); }
  }
  arquivo(dia) { return path.join(this.pasta, 'dia-' + dia + '.json'); }
  existe(dia) { return this.dias.has(dia) || fs.existsSync(this.arquivo(dia)); }
  novo(dia) {
    return {dia, versao: 1, viagens: new Map(), linhas: new Map(), seg: new Map(), coleta: {inicio: 0, fim: 0, ok: false, okEm: 0, msg: '', completo: false},
      textos: new Map(), sujo: false, usadoEm: Date.now(), confChave: ''};
  }
  /** Texto único na memória (o mesmo login em 20 mil remessas ocupa uma vez só). */
  unico(d, s) {
    const t = texto(s);
    const x = d.textos.get(t);
    if (x !== undefined) return x;
    d.textos.set(t, t);
    return t;
  }
  pegar(dia, criar) {
    let d = this.dias.get(dia);
    if (!d) {
      if (fs.existsSync(this.arquivo(dia))) d = this.carregar(dia);
      else if (criar) d = this.novo(dia);
      if (d) this.dias.set(dia, d);
    }
    if (d) d.usadoEm = Date.now();
    return d || null;
  }
  carregar(dia) {
    const arq = this.arquivo(dia), d = this.novo(dia);
    try {
      const o = JSON.parse(fs.readFileSync(arq, 'utf8'));
      if (!o || o.formato !== 1 || o.dia !== dia) throw new Error('formato desconhecido');
      const dic = Array.isArray(o.dic) ? o.dic.map(s => this.unico(d, s)) : [];
      const de = i => (typeof i === 'number' && dic[i] !== undefined ? dic[i] : '');
      (o.viagens || []).forEach(v => { if (v && v.id) d.viagens.set(v.id, novaViagem(v)); });
      Object.keys(o.linhas || {}).forEach(id => {
        const v = d.viagens.get(id);
        if (!v || !Array.isArray(o.linhas[id])) return;
        d.linhas.set(id, o.linhas[id].filter(Array.isArray).map(a => novaRemessa(v, {r: texto(a[0]), h: texto(a[1]), b: Number(a[2]) || 1,
          lo: de(a[3]), px: de(a[4]), dr: de(a[5]), mu: de(a[6]), lg: de(a[7])})));
      });
      Object.keys(o.seg || {}).forEach(r => {
        const a = o.seg[r];
        if (Array.isArray(a)) d.seg.set(r, {c: this.unico(d, a[0]), o: texto(a[1]), e: this.unico(d, a[2]), t: Number(a[3]) || 0, f: texto(a[4]), n: Number(a[5]) || 0});
      });
      if (o.coleta && typeof o.coleta === 'object') Object.assign(d.coleta, o.coleta);
    } catch (e) {
      const ruim = arq + '.com-erro-' + Date.now();
      try { fs.renameSync(arq, ruim); } catch (e2) { /* fica */ }
      log('erro', 'O arquivo do dia ' + dia + ' estava com erro (' + e.message + ') e foi separado (' + path.basename(ruim) + '). O dia será buscado de novo.');
      return this.novo(dia);
    }
    return d;
  }
  serializar(d) {
    const dic = [], idx = new Map();
    const i = s => {
      const t = s || '';
      let n = idx.get(t);
      if (n === undefined) { n = dic.length; dic.push(t); idx.set(t, n); }
      return n;
    };
    const viagens = Array.from(d.viagens.values()).map(v => ({id: v.id, linha: v.linha, nome: v.nome, destino: v.destino, estado: v.estado, prevista: v.prevista,
      partida: v.partida, placa: v.placa, n: v.n, baixados: v.baixados, estadoBaixado: v.estadoBaixado, erro: v.erro, baixadoEm: v.baixadoEm}));
    const linhas = {};
    d.linhas.forEach((lista, id) => { linhas[id] = lista.map(x => [x.r, x.h, x.b, i(x.lo), i(x.px), i(x.dr), i(x.mu), i(x.lg)]); });
    const seg = {};
    d.seg.forEach((s, r) => { seg[r] = [s.c, s.o, s.e, s.t, s.f, s.n]; });
    return JSON.stringify({formato: 1, dia: d.dia, salvoEm: agoraTexto(), coleta: d.coleta, viagens, dic, linhas, seg});
  }
  salvar(dia) {
    const d = this.dias.get(dia);
    if (!d || !d.sujo) return;
    try {
      gravarAtomico(this.arquivo(dia), this.serializar(d));
      d.sujo = false;
    } catch (e) { log('erro', 'Não consegui gravar o dia ' + dia + ': ' + e.message + ' (tento de novo daqui a pouco).'); }
  }
  /** Mudou algo no dia: versão nova (painel confere de novo) e gravação em até 15 s. */
  marcar(d) {
    d.versao++;
    d.sujo = true;
    this.versaoGeral++;
    if (!this.timers.has(d.dia)) {
      const t = setTimeout(() => { this.timers.delete(d.dia); this.salvar(d.dia); }, 15000);
      if (t.unref) t.unref();
      this.timers.set(d.dia, t);
    }
  }
  salvarTudo() {
    this.timers.forEach(t => clearTimeout(t));
    this.timers.clear();
    this.dias.forEach((d, dia) => this.salvar(dia));
  }
  /** Tira da memória os dias que ninguém olha há 15 min (hoje e ontem ficam). */
  aliviar(manter) {
    const limite = Date.now() - 15 * 60000;
    this.dias.forEach((d, dia) => {
      if (manter.indexOf(dia) >= 0 || d.sujo || d.usadoEm > limite) return;
      this.dias.delete(dia);
    });
  }
  /** Apaga os arquivos dos dias antes de "primeiro". */
  limpar(primeiro) {
    let apagados = 0;
    try {
      fs.readdirSync(this.pasta).forEach(f => {
        const m = /^dia-(\d{4}-\d{2}-\d{2})\.json(\.com-erro-\d+)?$/.exec(f);
        if (m && m[1] < primeiro) {
          try { fs.unlinkSync(path.join(this.pasta, f)); apagados++; this.dias.delete(m[1]); } catch (e) { /* em uso: fica para a próxima */ }
        }
      });
    } catch (e) { /* sem pasta */ }
    if (apagados) log('info', apagados + ' arquivo(s) de dias antigos apagado(s) (guarda os últimos dias do config.json).');
  }
  diasGravados() {
    try { return fs.readdirSync(this.pasta).map(f => /^dia-(\d{4}-\d{2}-\d{2})\.json$/.exec(f)).filter(Boolean).map(m => m[1]).sort(); }
    catch (e) { return []; }
  }
}
function gravarAtomico(arq, conteudo) {
  const tmp = arq + '.tmp';
  fs.writeFileSync(tmp, conteudo);
  try { fs.renameSync(tmp, arq); }
  catch (e) { fs.copyFileSync(tmp, arq); try { fs.unlinkSync(tmp); } catch (e2) { /* fica */ } }
}
function novaViagem(v) {
  return {id: texto(v.id), linha: v.linha === 'secundaria' ? 'secundaria' : 'troncal', nome: texto(v.nome), destino: texto(v.destino), estado: texto(v.estado),
    prevista: texto(v.prevista), partida: texto(v.partida), placa: texto(v.placa), n: Number.isFinite(Number(v.n)) ? Number(v.n) : -1,
    baixados: Number.isFinite(Number(v.baixados)) ? Number(v.baixados) : -1, estadoBaixado: texto(v.estadoBaixado), erro: texto(v.erro),
    baixadoEm: Number(v.baixadoEm) || 0, rotaIdx: [], rotaNome: '', doca: ''};
}
/** Uma remessa do bipe de carregamento (todas com as mesmas propriedades: a conferência preenche as de baixo). */
function novaRemessa(v, x) {
  return {v, r: x.r, h: x.h, b: x.b || 1, lo: x.lo || '', px: x.px || '', dr: x.dr || '', mu: x.mu || '', lg: x.lg || '',
    tu: '', hr: -1, c: '', s1: '', s2: '', sk: '', st: '', dc: '', dcd: '', det: '', e: '', o: '', rn: ''};
}

// ===================================================================================================== coletor
async function emParalelo(itens, n, fn) {
  let i = 0, erro = null;
  const trabalhador = async () => {
    while (!erro && i < itens.length) {
      const k = i++;
      try { await fn(itens[k]); } catch (e) { erro = erro || e; }
    }
  };
  await Promise.all(Array.from({length: Math.max(1, Math.min(n, itens.length))}, trabalhador));
  if (erro) throw erro;
}

class Coletor {
  constructor(o) {
    this.jms = o.jms;
    this.armazem = o.armazem;
    this.cfg = o.cfg;
    this.temToken = o.temToken;
    this.estado = {rodando: false, etapa: 'Ainda não buscou.', progresso: null, inicio: 0, dia: '', ultimo: null, auth: false, authMsg: '',
      pausaAte: 0, erros: [], fila: [], proxima: 0, alerta: ''};
    this.fila = [];
    this.laco = null;
  }
  /** Põe dias na fila. → promessa que termina quando a fila esvaziar. */
  pedir(dias, opcoes) {
    const o = opcoes || {};
    dias.forEach(dia => {
      const ja = this.fila.find(x => x.dia === dia);
      if (ja) { ja.forcar = ja.forcar || !!o.forcar; return; }
      this.fila.push({dia, forcar: !!o.forcar, motivo: o.motivo || ''});
    });
    this.estado.fila = this.fila.map(x => x.dia);
    if (!this.laco) {
      this.laco = (async () => {
        try {
          while (this.fila.length) {
            const item = this.fila.shift();
            this.estado.fila = this.fila.map(x => x.dia);
            await this.executar(item);
          }
        } finally { this.laco = null; this.estado.fila = []; }
      })();
    }
    return this.laco;
  }
  fechado(dia) {
    const hoje = hojeSp(), ontem = somaDias(hoje, -1);
    return dia < ontem || (dia === ontem && horaSp() >= 6);
  }
  async executar(item) {
    const e = this.estado, cfg = this.cfg, dia = item.dia;
    if (e.pausaAte > Date.now()) {
      e.etapa = 'Pausado até ' + agoraTexto(e.pausaAte).slice(11, 16) + ' (o JMS bloqueou as consultas).';
      return;
    }
    if (!this.temToken()) {
      Object.assign(e, {auth: true, authMsg: 'Falta o AuthToken do JMS: cole em Configurações (ou cadastre no DashMaster deste computador).', etapa: 'Sem AuthToken.'});
      return;
    }
    const d = this.armazem.pegar(dia, true);
    if (!item.forcar && d.coleta.completo && this.fechado(dia)) return;
    Object.assign(e, {rodando: true, inicio: Date.now(), dia, etapa: 'Começando ' + dia + '…', progresso: null, erros: []});
    this.jms.novaRodada();
    const t0 = Date.now(), c0 = this.jms.consultas;
    let ok = true, msg = '', baixadas = 0, novas = 0;
    try {
      const R = rotas();
      if (!R) throw new Error(ROTAS.erro || 'Sem tabela de rotas.');
      const listadas = [];
      for (const linha of ['troncal', 'secundaria']) listadas.push(...await this.listar(d, linha, R));
      // Viagem que saiu da lista (cancelada, ou mudou de dia): sai do painel.
      const ids = new Set(listadas.map(v => v.id));
      let mudou = false;
      d.viagens.forEach((v, id) => { if (!ids.has(id)) { d.viagens.delete(id); d.linhas.delete(id); mudou = true; } });
      if (mudou) this.armazem.marcar(d);
      const comRota = listadas.filter(v => rotaPorNome(R, v.destino) >= 0);
      let feitas = 0;
      e.progresso = {feito: 0, total: comRota.length, texto: 'viagens'};
      await emParalelo(comRota, cfg.viagensAoMesmoTempo, async v => {
        try {
          const n = await this.baixarViagem(d, v);
          if (n >= 0) { baixadas++; novas += n; }
        } catch (err) {
          if (err.auth || err.bloqueio) throw err;
          const m = String(err && err.message || err);
          v.erro = m.slice(0, 300);
          this.armazem.marcar(d);
          if (e.erros.length < 30) e.erros.push(v.id + ' (' + v.destino + '): ' + m);
          log('aviso', 'Viagem ' + v.id + ' (' + v.destino + '): ' + m);
        } finally {
          feitas++;
          e.progresso = {feito: feitas, total: comRota.length, texto: 'viagens'};
          e.etapa = dia + ' · remessas das viagens: ' + feitas + ' de ' + comRota.length + '…';
        }
      });
      const seg = await this.buscarSegmentos(d);
      const semRota = listadas.length - comRota.length, pend = seg.pendentes;
      const todasConcluidas = comRota.every(v => statusDe(v.estado, cfg.statusCodigos) === 'concluido' && v.estadoBaixado === v.estado && !v.erro);
      d.coleta.completo = this.fechado(dia) && todasConcluidas && pend === 0;
      e.auth = false;
      e.authMsg = '';
      msg = listadas.length + ' viagens (' + comRota.length + ' com rota na tabela' + (semRota ? ', ' + semRota + ' fora da tabela' : '') + ') · ' +
        baixadas + ' baixadas agora (' + novas + ' remessas) · ' + seg.consultadas + ' remessas consultadas na Gestão de pedido' +
        (pend ? ' · ' + pend + ' ainda sem o 3 Segmentos' : '') + (e.erros.length ? ' · ' + e.erros.length + ' viagens com erro' : '') +
        ' · ' + (this.jms.consultas - c0) + ' consultas ao JMS em ' + Math.round((Date.now() - t0) / 1000) + ' s';
    } catch (err) {
      ok = false;
      msg = String(err && err.message || err);
      if (err && err.auth) { e.auth = true; e.authMsg = msg; }
      if (err && err.bloqueio) e.pausaAte = Date.now() + 15 * 60000;
      log('erro', 'A busca de ' + dia + ' parou: ' + msg);
    } finally {
      Object.assign(d.coleta, {inicio: t0, fim: Date.now(), ok, msg});
      if (ok) d.coleta.okEm = Date.now();
      this.armazem.marcar(d);
      this.armazem.salvar(dia);
      Object.assign(e, {rodando: false, progresso: null, etapa: ok ? 'Pronto.' : 'Parou: ' + msg});
      e.ultimo = {quando: Date.now(), dia, ok, msg};
      if (ok) log('info', 'Busca de ' + dia + ': ' + msg + '.');
    }
  }
  /** Viagens do dia de uma linha que saem da base, Concluído ou Em Trânsito. */
  async listar(d, linha, R) {
    const cfg = this.cfg, vistas = new Set(), lista = [];
    this.estado.etapa = d.dia + ' · viagens da linha ' + (linha === 'troncal' ? 'troncal' : 'secundária') + '…';
    for (let p = 1, paginas = 1; p <= paginas && p <= 60; p++) {
      const r = await this.jms.viagens(linha, d.dia, cfg.codigoBase, p, 100);
      paginas = r.paginas;
      r.registros.forEach(t => {
        const id = texto(t.shipmentNo);
        if (!id || vistas.has(id)) return;
        vistas.add(id);
        const origem = texto(t.startCode), nomeOrigem = texto(t.startName);
        if (origem ? origem !== cfg.codigoBase : nomeOrigem && chaveNome(nomeOrigem) !== chaveNome(cfg.nomeBase)) return;
        if (!statusDe(t.shipmentState, cfg.statusCodigos)) return;
        const fresca = novaViagem({id, linha, nome: t.shipmentName || t.lineName || t.shipmentSimpleName || t.vehiclelineName, destino: t.endName,
          estado: t.shipmentState, prevista: t.plannedDepartureTime, partida: t.actualDepartureTime, placa: t.plateNumber});
        const antes = d.viagens.get(id);
        if (antes) {
          const mudou = ['nome', 'destino', 'estado', 'prevista', 'partida', 'placa', 'linha'].some(k => antes[k] !== fresca[k]);
          if (mudou) {
            ['nome', 'destino', 'estado', 'prevista', 'partida', 'placa', 'linha'].forEach(k => { antes[k] = fresca[k]; });
            this.armazem.marcar(d);
          }
          lista.push(antes);
        } else {
          d.viagens.set(id, fresca);
          this.armazem.marcar(d);
          lista.push(fresca);
        }
      });
      if (!r.registros.length) break;
    }
    return lista;
  }
  /** Bipe de carregamento da base e, se mudou, as remessas. → remessas baixadas (-1 = não precisou baixar). */
  async baixarViagem(d, v) {
    const cfg = this.cfg, conc = statusDe(v.estado, cfg.statusCodigos) === 'concluido';
    if (conc && v.estadoBaixado === v.estado && v.baixados >= 0 && !v.erro && d.linhas.has(v.id)) return -1;
    const regs = await this.jms.registros(v.linha, v.id);
    const nossa = r => texto(r.scanNetworkCode) === cfg.codigoBase || (!texto(r.scanNetworkCode) && chaveNome(r.scanNetworkName) === chaveNome(cfg.nomeBase));
    const carga = regs.find(r => nossa(r) && (texto(r.loadingTypeName) === '1' || /carreg|装车/i.test(texto(r.loadingTypeName))));
    const n = carga ? Math.max(0, Number(carga.scanWaybillNum) || Number(carga.scanWaybillSingleNum) || 0) : 0;
    v.n = n;
    if (v.baixados === n && !v.erro && d.linhas.has(v.id)) {
      if (v.estadoBaixado !== v.estado) { v.estadoBaixado = v.estado; this.armazem.marcar(d); }
      return -1;
    }
    const brutas = n > 0 ? await this.baixarRemessas(v, n) : [];
    // Uma linha por remessa (volumes da mesma remessa = mais bipes); vale o bipe mais recente.
    const porRemessa = new Map();
    brutas.forEach(x => {
      const r = porRemessa.get(x.r);
      if (!r) porRemessa.set(x.r, Object.assign(x, {b: 1}));
      else { const b = r.b + 1; if (x.h > r.h) Object.assign(r, x); r.b = b; }
    });
    const linhas = Array.from(porRemessa.values()).map(x => novaRemessa(v, {r: x.r, h: x.h, b: x.b, lo: this.armazem.unico(d, x.lo),
      px: this.armazem.unico(d, x.px), dr: this.armazem.unico(d, x.dr), mu: this.armazem.unico(d, x.mu), lg: this.armazem.unico(d, x.lg)}));
    d.linhas.set(v.id, linhas);
    Object.assign(v, {baixados: n, estadoBaixado: v.estado, erro: '', baixadoEm: Date.now()});
    this.armazem.marcar(d);
    return linhas.length;
  }
  async baixarRemessas(v, n) {
    if (v.linha === 'troncal') return this.paginas(v, n, 'loading');
    const aprendida = this.armazem.get('remessasSecundaria'), ordem = aprendida === 'unloading' ? ['unloading', 'loading'] : ['loading', 'unloading'];
    let ultimo = null;
    for (const variante of ordem) {
      try {
        const lista = await this.paginas(v, n, variante);
        if (!lista.length) { ultimo = new Error('o JMS não devolveu as remessas do bipe (' + variante + ')'); continue; }
        if (aprendida !== variante) this.armazem.set('remessasSecundaria', variante);
        return lista;
      } catch (err) {
        if (err.auth || err.bloqueio) throw err;
        ultimo = err;
      }
    }
    throw ultimo || new Error('não consegui as remessas do bipe de carregamento');
  }
  async paginas(v, n, variante) {
    const cfg = this.cfg, lista = [], max = Math.min(3000, Math.ceil(n / 100) + 3);
    for (let p = 1, paginas = 1; p <= paginas && p <= max; p++) {
      const r = await this.jms.remessas(v.linha, v.id, cfg.codigoBase, n, p, 100, variante);
      paginas = r.paginas;
      r.registros.forEach(x => {
        if (texto(x.networkCode) && texto(x.networkCode) !== cfg.codigoBase) return; // só o bipe da nossa base
        const remessa = remessaBase(x.billCode);
        if (!remessa) return;
        lista.push({r: remessa, lo: texto(x.packageCode), px: texto(x.nextStation), dr: texto(x.destsite), mu: texto(x.destsiteCity),
          lg: texto(x.scanUser), h: texto(x.scanTime).replace(/\.\d+$/, '')});
      });
      if (!r.registros.length) break;
    }
    return lista;
  }
  /** Remessas do dia ainda sem 3 Segmentos (não encontradas: de novo depois de 1 h, até 3 vezes). */
  pendentes(d) {
    const agora = Date.now(), vistas = new Set(), out = [];
    d.linhas.forEach(lista => lista.forEach(x => {
      if (vistas.has(x.r)) return;
      vistas.add(x.r);
      const s = d.seg.get(x.r);
      if (!s || (s.f === 'nf' && s.n < 3 && agora - s.t > 3600000)) out.push(x.r);
    }));
    return out;
  }
  async buscarSegmentos(d) {
    const e = this.estado, cfg = this.cfg, pausa = cfg.segundosEntreConsultas * 1000;
    let fila = this.pendentes(d), consultadas = 0, voltas = 0;
    const total = fila.length;
    while (fila.length && voltas < 600) {
      voltas++;
      const lote = fila.slice(0, cfg.remessasPorConsulta);
      fila = fila.slice(lote.length);
      e.etapa = d.dia + ' · 3 Segmentos (Gestão de pedido): ' + consultadas + ' de ' + total + ' remessas…';
      e.progresso = {feito: consultadas, total, texto: 'remessas'};
      let r;
      try { r = await this.jms.gestao(lote); }
      catch (err) { if (err && err.message && !/^Gestão de pedido/.test(err.message)) err.message = 'Gestão de pedido: ' + err.message; throw err; }
      const agora = Date.now();
      r.achados.forEach((s, w) => d.seg.set(w, {c: this.armazem.unico(d, s.c), o: s.o, e: this.armazem.unico(d, s.e), t: agora, f: '', n: 0}));
      r.faltando.forEach(w => { const a = d.seg.get(w); d.seg.set(w, {c: '', o: '', e: '', t: agora, f: 'nf', n: (a && a.n || 0) + 1}); });
      consultadas += lote.length;
      this.armazem.marcar(d);
      if (pausa && fila.length) await new Promise(res => setTimeout(res, pausa));
    }
    return {consultadas, pendentes: this.pendentes(d).length};
  }
}

// ===================================================================================================== painel (filtros, cartões, gráficos, tabela)
const SITUACOES = ['incorreta', 'correta', 'fora_tabela', 'sem_segmento', 'aguardando', 'sem_rota'];
const NOME_SITUACAO = {incorreta: 'Rota errada', correta: 'Rota certa', fora_tabela: 'Código fora da tabela', sem_segmento: 'Sem 3 Segmentos',
  aguardando: 'Aguardando consulta', sem_rota: 'Caminhão fora da tabela'};
const ORDENS = Object.assign(Object.create(null), {dia: 'dia', viagem: 'viagem', rota: 'rn', remessa: 'r', lote: 'lo', login: 'lg', horario: 'h', turno: 'tu', codigo: 'c', segmento: 'sk',
  situacao: 'st', destinoCorreto: 'dc', proxima: 'px', destinoRemessa: 'dr'});
const ehOrdem = k => Object.prototype.hasOwnProperty.call(ORDENS, k);

/** Confere as remessas do dia com a tabela atual (só quando o dia ou a tabela mudaram). */
function conferirDia(d, R, versaoRotas) {
  const chave = versaoRotas + ':' + d.versao;
  if (d.confChave === chave) return;
  const nomes = idxs => idxs.map(i => R.lista[i].nome).join(' / ');
  const docas = idxs => idxs.map(i => R.lista[i].docas.join(', ')).filter(Boolean).join(' / ');
  const cacheParada = new Map();
  d.viagens.forEach(v => {
    const i = rotaPorNome(R, v.destino);
    v.rotaIdx = i >= 0 ? [i] : [];
    v.rotaNome = i >= 0 ? R.lista[i].nome : v.destino;
    v.doca = i >= 0 ? R.lista[i].docas.join(', ') : '';
  });
  d.linhas.forEach(lista => lista.forEach(x => {
    const v = x.v;
    let caminhao = v.rotaIdx;
    if (x.px) {
      let ip = cacheParada.get(x.px);
      if (ip === undefined) { ip = rotaPorNome(R, x.px); cacheParada.set(x.px, ip); }
      if (ip >= 0 && caminhao.indexOf(ip) < 0) caminhao = caminhao.concat(ip);
    }
    const s = d.seg.get(x.r) || null, c = conferir(R, caminhao, s);
    x.tu = turnoDe(x.h);
    x.hr = horaDe(x.h);
    x.c = s ? s.c : '';
    x.e = s ? s.e : '';
    x.o = s ? s.o : '';
    x.s1 = c.s1;
    x.s2 = c.s2;
    x.sk = c.sk;
    x.st = c.st;
    x.det = c.det;
    x.dc = c.corretas.length ? nomes(c.corretas) : '';
    x.dcd = c.corretas.length ? docas(c.corretas) : '';
    x.rn = v.rotaNome;
  }));
  d.confChave = chave;
}

function lerFiltros(qs, cfg) {
  const g = k => texto(qs.get(k)).slice(0, 80);
  const hoje = hojeSp();
  let ini = diaValido(g('ini')) ? g('ini') : hoje, fim = diaValido(g('fim')) ? g('fim') : ini;
  if (fim < ini) [ini, fim] = [fim, ini];
  let aviso = '';
  const max = cfg.maxDiasPeriodo;
  if (listaDias(ini, fim).length > max) { ini = somaDias(fim, -(max - 1)); aviso = 'O período vai até ' + max + ' dias: mostrando de ' + ini + ' a ' + fim + '.'; }
  const situacao = SITUACOES.concat('todas').indexOf(g('situacao')) >= 0 ? g('situacao') : 'incorreta';
  const tamanho = [25, 50, 100, 200].indexOf(Number(g('tamanho'))) >= 0 ? Number(g('tamanho')) : 50;
  return {ini, fim, aviso, linha: ['troncal', 'secundaria'].indexOf(g('linha')) >= 0 ? g('linha') : '', rota: g('rota'), correto: g('correto'),
    seg1: segNorm(g('seg1')), seg2: segNorm(g('seg2')), viagem: g('viagem').toUpperCase(), turno: ['T1', 'T2', 'T3'].indexOf(g('turno')) >= 0 ? g('turno') : '',
    situacao, busca: g('busca').toUpperCase(), ordem: ehOrdem(g('ordem')) ? g('ordem') : '', dir: g('dir') === 'asc' ? 'asc' : 'desc',
    pagina: Math.max(1, Math.floor(Number(g('pagina'))) || 1), tamanho};
}
/** As remessas do período que passam nos filtros de dimensão (sem situação e busca). */
function linhasDoPeriodo(armazem, f, R) {
  const dias = listaDias(f.ini, f.fim), faltando = [], todas = [], semRota = new Map();
  let viagensTotal = 0;
  dias.forEach(dia => {
    const d = armazem.pegar(dia, false);
    // Dia sem nenhuma busca que terminou bem: aparece como "não buscado" (com o que já tiver).
    if (!d || !d.coleta.okEm) { faltando.push(dia); if (!d) return; }
    conferirDia(d, R, ROTAS.versao);
    d.viagens.forEach(v => {
      viagensTotal++;
      if (!v.rotaIdx.length) semRota.set(v.destino || '(sem destino)', (semRota.get(v.destino || '(sem destino)') || 0) + 1);
    });
    d.linhas.forEach(lista => lista.forEach(x => todas.push({x, dia})));
  });
  return {dias, faltando, todas, viagensTotal, semRota: Array.from(semRota, ([k, n]) => ({k, n})).sort((a, b) => b.n - a.n).slice(0, 12)};
}
function passa(x, f, exceto) {
  const v = x.v;
  if (f.linha && exceto !== 'linha' && v.linha !== f.linha) return false;
  if (f.rota && exceto !== 'rota' && x.rn !== f.rota) return false;
  if (f.correto && exceto !== 'correto' && x.dc !== f.correto) return false;
  if (f.seg1 && exceto !== 'seg1' && x.s1 !== f.seg1) return false;
  if (f.seg2 && exceto !== 'seg2' && x.s2 !== f.seg2) return false;
  if (f.viagem && exceto !== 'viagem' && v.id !== f.viagem) return false;
  if (f.turno && exceto !== 'turno' && x.tu !== f.turno) return false;
  return true;
}
function contar(mapa, k, erro) {
  if (k === '' || k === null || k === undefined) return;
  let o = mapa.get(k);
  if (!o) { o = {n: 0, erros: 0}; mapa.set(k, o); }
  o.n++;
  if (erro) o.erros++;
}
function topo(mapa, n, extra) {
  return Array.from(mapa, ([k, o]) => Object.assign({k, n: o.erros, total: o.n}, extra ? extra(k) : {}))
    .filter(o => o.n > 0).sort((a, b) => b.n - a.n || String(a.k).localeCompare(String(b.k))).slice(0, n);
}
function opcoes(mapa, limite) {
  return Array.from(mapa, ([k, o]) => ({k, erros: o.erros, n: o.n})).sort((a, b) => b.erros - a.erros || String(a.k).localeCompare(String(b.k), 'pt-BR')).slice(0, limite || 400);
}
function linhaTabela(item) {
  const x = item.x, v = x.v;
  return {dia: item.dia, viagem: v.id, linha: v.linha === 'secundaria' ? 'Secundária' : 'Troncal', rota: x.rn, doca: v.doca, status: nomeStatus(v.estado),
    remessa: x.r, lote: x.lo, proxima: x.px, destinoRemessa: x.dr, municipio: x.mu, login: x.lg, horario: x.h, turno: x.tu, bipes: x.b,
    codigo: x.c, segmento: x.sk, situacao: x.st, situacaoNome: NOME_SITUACAO[x.st] || x.st, detalhe: x.det, destinoCorreto: x.dc,
    docaCorreta: x.dcd, baseEntrega: x.e, ultimaOperacao: x.o};
}
let CFG_ATUAL = null;
function nomeStatus(estado) {
  const s = CFG_ATUAL ? statusDe(estado, CFG_ATUAL.statusCodigos) : '';
  return s === 'concluido' ? 'Concluído' : s === 'em_transito' ? 'Em Trânsito' : texto(estado);
}
function valorOrdem(item, campo) {
  if (campo === 'dia') return item.dia;
  if (campo === 'viagem') return item.x.v.id;
  return item.x[campo];
}
function filtrarTabela(base, f) {
  const busca = f.busca;
  return base.filter(item => {
    const x = item.x;
    if (f.situacao !== 'todas' && x.st !== f.situacao) return false;
    if (busca) {
      const alvo = (x.r + ' ' + x.v.id + ' ' + x.lo + ' ' + x.lg + ' ' + x.rn + ' ' + x.dc + ' ' + x.c + ' ' + x.dr).toUpperCase();
      if (alvo.indexOf(busca) < 0) return false;
    }
    return true;
  });
}

const MEMO = new Map();
function montarPainel(armazem, cfg, qs) {
  const R = rotas();
  const f = lerFiltros(qs, cfg);
  if (!R) return {f, semTabela: true};
  const chave = qs.toString() + '|' + armazem.versaoGeral + '|' + ROTAS.versao + '|' + hojeSp();
  const memo = MEMO.get(chave);
  if (memo) return memo;
  const p = linhasDoPeriodo(armazem, f, R);
  const base = [], op = {rota: new Map(), correto: new Map(), seg1: new Map(), seg2: new Map(), viagem: new Map()};
  const sit = {}, turnos = new Map(), destinos = new Map(), segmentos = new Map(), viagens = new Map(), corretos = new Map(), horas = new Map();
  SITUACOES.forEach(s => { sit[s] = 0; });
  const viagensConf = new Set(), viagensErro = new Set(), segDestino = new Map(), viagemRota = new Map();
  p.todas.forEach(item => {
    const x = item.x, erro = x.st === 'incorreta';
    // Opções de cada filtro: as remessas que passam nos OUTROS filtros (a lista mostra o que existe com o que já foi escolhido).
    if (passa(x, f, 'rota')) contar(op.rota, x.rn, erro);
    if (passa(x, f, 'correto')) contar(op.correto, x.dc, erro);
    if (passa(x, f, 'seg1')) contar(op.seg1, x.s1, erro);
    if (f.seg1 && passa(x, f, 'seg2')) contar(op.seg2, x.s2, erro);
    if (passa(x, f, 'viagem')) contar(op.viagem, x.v.id, erro);
    if (!passa(x, f)) return;
    base.push(item);
    sit[x.st] = (sit[x.st] || 0) + 1;
    if (x.st === 'correta' || erro) viagensConf.add(x.v.id);
    contar(turnos, x.tu, erro);
    if (!erro) return;
    viagensErro.add(x.v.id);
    contar(destinos, x.rn, true);
    contar(segmentos, x.sk, true);
    contar(viagens, x.v.id, true);
    contar(corretos, x.dc, true);
    contar(horas, x.hr >= 0 ? x.hr : '', true);
    viagemRota.set(x.v.id, x.rn);
    const sd = segDestino.get(x.sk) || new Map();
    sd.set(x.dc, (sd.get(x.dc) || 0) + 1);
    segDestino.set(x.sk, sd);
  });
  const conferidas = sit.correta + sit.incorreta;
  const maisComum = m => { let k = '', n = -1; (m || new Map()).forEach((c, kk) => { if (c > n) { n = c; k = kk; } }); return k; };
  const kpis = {bipadas: base.length, conferidas, incorretas: sit.incorreta, corretas: sit.correta, taxa: conferidas ? sit.incorreta / conferidas : 0,
    situacoes: sit, viagensConferidas: viagensConf.size, viagensComErro: viagensErro.size, anterior: null};
  // Comparação com o dia anterior (período de um dia só, com o dia anterior já buscado).
  if (f.ini === f.fim && !f.viagem) {
    const ant = somaDias(f.ini, -1), da = armazem.existe(ant) ? armazem.pegar(ant, false) : null;
    if (da && da.coleta.okEm) {
      conferirDia(da, R, ROTAS.versao);
      let inc = 0, conf = 0;
      da.linhas.forEach(lista => lista.forEach(x => {
        if (!passa(x, f)) return;
        if (x.st === 'incorreta') { inc++; conf++; } else if (x.st === 'correta') conf++;
      }));
      kpis.anterior = {dia: ant, incorretas: inc, conferidas: conf, taxa: conf ? inc / conf : 0};
    }
  }
  const graficos = {
    turnos: ['T1', 'T2', 'T3'].map(t => ({k: t, n: (turnos.get(t) || {erros: 0}).erros, total: (turnos.get(t) || {n: 0}).n})),
    destinos: topo(destinos, 12),
    segmentos: topo(segmentos, 12, k => ({extra: maisComum(segDestino.get(k))})),
    viagens: topo(viagens, 12, k => ({extra: viagemRota.get(k) || ''})),
    corretos: topo(corretos, 12),
    horas: Array.from({length: 24}, (_, h) => ({k: String(h).padStart(2, '0') + 'h', n: (horas.get(h) || {erros: 0}).erros}))
  };
  const tab = filtrarTabela(base, f);
  let avisoOrdem = '';
  if (tab.length <= 200000) {
    // Sem coluna escolhida: as mais recentes primeiro (Tempo de digitalização).
    const campo = f.ordem ? ORDENS[f.ordem] : 'h', sinal = f.ordem && f.dir === 'asc' ? 1 : -1;
    tab.sort((a, b) => {
      const va = valorOrdem(a, campo), vb = valorOrdem(b, campo);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sinal;
    });
  } else avisoOrdem = 'Lista com mais de 200 mil remessas: sem ordenação. Use os filtros para diminuir a lista.';
  const paginas = Math.max(1, Math.ceil(tab.length / f.tamanho)), pagina = Math.min(f.pagina, paginas);
  const resultado = {
    f: {ini: f.ini, fim: f.fim, aviso: f.aviso, situacao: f.situacao, pagina, tamanho: f.tamanho, ordem: f.ordem, dir: f.dir},
    periodo: {dias: p.dias, faltando: p.faltando, viagens: p.viagensTotal, semRota: p.semRota},
    opcoes: {rota: opcoes(op.rota), correto: opcoes(op.correto), seg1: opcoes(op.seg1), seg2: opcoes(op.seg2), viagem: opcoes(op.viagem, 600)},
    kpis, graficos,
    tabela: {total: tab.length, pagina, paginas, aviso: avisoOrdem, linhas: tab.slice((pagina - 1) * f.tamanho, pagina * f.tamanho).map(linhaTabela)}
  };
  MEMO.set(chave, resultado);
  if (MEMO.size > 30) MEMO.delete(MEMO.keys().next().value);
  return resultado;
}

const COLUNAS_CSV = [['dia', 'Dia'], ['viagem', 'ID de viagem'], ['linha', 'Linha'], ['rota', 'Rota do caminhão (Unidade de destino)'], ['doca', 'Doca'],
  ['remessa', 'Remessa'], ['situacaoNome', 'Situação'], ['destinoCorreto', 'Destino correto'], ['docaCorreta', 'Doca correta'], ['codigo', '3 Segmentos'],
  ['segmento', 'Segmento conferido'], ['turno', 'Turno'], ['horario', 'Tempo de digitalização'], ['login', 'Digitalizado por'], ['lote', 'Número do lote'],
  ['proxima', 'Próxima parada'], ['destinoRemessa', 'Unidade de destino da remessa'], ['municipio', 'Município de destino'], ['baseEntrega', 'Base de entrega'],
  ['ultimaOperacao', 'Horário da última operação'], ['status', 'Status da viagem'], ['bipes', 'Bipes'], ['detalhe', 'Detalhe']];
function celulaCsv(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // não vira fórmula no Excel
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
async function exportarCsv(armazem, cfg, qs, res) {
  const R = rotas(), f = lerFiltros(qs, cfg);
  if (!R) { enviarJson(res, 503, {erro: ROTAS.erro || 'Sem tabela de rotas.'}); return; }
  const p = linhasDoPeriodo(armazem, f, R);
  const tab = filtrarTabela(p.todas.filter(item => passa(item.x, f)), f);
  tab.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : a.x.h < b.x.h ? -1 : a.x.h > b.x.h ? 1 : 0));
  const nome = 'remessas_' + (f.situacao === 'incorreta' ? 'rota_errada' : f.situacao) + '_' + f.ini + (f.fim !== f.ini ? '_a_' + f.fim : '') + '.csv';
  res.writeHead(200, Object.assign({'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + nome + '"'}, CABECALHOS_SEGUROS));
  // Espera o navegador ler (ou fechar a conexão: aí a exportação para sem prender memória).
  const escrever = s => new Promise(ok => {
    if (res.destroyed || res.write(s)) return ok();
    const seguir = () => { res.off('drain', seguir); res.off('close', seguir); ok(); };
    res.once('drain', seguir);
    res.once('close', seguir);
  });
  await escrever('\uFEFF' + COLUNAS_CSV.map(c => celulaCsv(c[1])).join(';') + '\r\n');
  for (let i = 0; i < tab.length; i += 2000) {
    if (res.destroyed) return;
    await escrever(tab.slice(i, i + 2000).map(item => { const l = linhaTabela(item); return COLUNAS_CSV.map(c => celulaCsv(l[c[0]])).join(';'); }).join('\r\n') + '\r\n');
  }
  res.end();
}

// ===================================================================================================== AuthToken (o deste app, ou o do DashMaster)
function limparToken(v) {
  let s = String(v || '').trim();
  if (/^\{/.test(s)) { try { const o = JSON.parse(s); s = String(o.authToken || o.authtoken || o.AuthToken || o.token || ''); } catch (e) { /* texto */ } }
  return s.replace(/^["'`]+|["'`]+$/g, '').replace(/^(auth-?token|token)\s*[:=]\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
}
const ARQ_TOKEN = () => path.join(PASTA_DADOS, 'authtoken.json');
function tokenProprio() {
  try { const o = JSON.parse(fs.readFileSync(ARQ_TOKEN(), 'utf8')); return limparToken(o && o.authToken); } catch (e) { return ''; }
}
const CHAVES_DM = ['JMS_AUTHTOKEN', 'JMS_COOKIE', 'JMS_AUTHORIZATION', 'JMS_LANG', 'JMS_LANGTYPE', 'JMS_TIMEZONE'];
let cacheDm = {em: 0, props: null};
function credenciaisDashmaster(cfg) {
  if (Date.now() - cacheDm.em < 15000) return cacheDm.props;
  let props = null;
  const d = cfg.dashmaster;
  if (!/^(nao|não|false|0)$/i.test(d)) {
    const bancos = [];
    if (d) bancos.push(path.resolve(d, /\.db$/i.test(d) ? '' : 'node/dados/dashmaster.db'));
    bancos.push(path.join(PASTA, '..', 'dashmaster', 'node', 'dados', 'dashmaster.db'), path.join(PASTA, '..', 'node', 'dados', 'dashmaster.db'));
    if (process.platform === 'win32') bancos.push('C:\\dashmaster\\node\\dados\\dashmaster.db', 'C:\\Users\\Public\\dashmaster\\node\\dados\\dashmaster.db');
    for (const f of bancos) {
      if (!f || !fs.existsSync(f)) continue;
      try {
        const {DatabaseSync} = require('node:sqlite');
        let db;
        try { db = new DatabaseSync(f, {readOnly: true}); } catch (e) { db = new DatabaseSync(f); }
        try {
          const o = {};
          db.prepare('SELECT k, v FROM props WHERE k IN (' + CHAVES_DM.map(() => '?').join(',') + ')').all(...CHAVES_DM).forEach(r => { o[r.k] = String(r.v || ''); });
          if (o.JMS_AUTHTOKEN) o.JMS_AUTHTOKEN = limparToken(o.JMS_AUTHTOKEN);
          if (o.JMS_AUTHTOKEN || o.JMS_COOKIE) { props = o; break; }
        } finally { db.close(); }
      } catch (e) { /* banco ocupado ou Node sem node:sqlite: tenta o próximo */ }
    }
  }
  cacheDm = {em: Date.now(), props};
  return props;
}
function credenciaisDe(cfg) {
  const proprio = tokenProprio();
  if (proprio) return {JMS_AUTHTOKEN: proprio, fonte: 'app'};
  const env = limparToken(process.env.RRE_TOKEN);
  if (env) return {JMS_AUTHTOKEN: env, fonte: 'variavel'};
  const dm = credenciaisDashmaster(cfg);
  return dm ? Object.assign({fonte: 'dashmaster'}, dm) : {fonte: ''};
}

// ===================================================================================================== servidor HTTP
const CABECALHOS_SEGUROS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
const ESTATICOS = {'/': ['index.html', 'text/html; charset=utf-8'], '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'], '/dashboard.js': ['dashboard.js', 'text/javascript; charset=utf-8']};

function enviarJson(res, status, obj) {
  if (res.headersSent) { try { res.end(); } catch (e) { /* fechada */ } return; }
  res.writeHead(status, Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, CABECALHOS_SEGUROS));
  res.end(JSON.stringify(obj));
}
function lerCorpo(req, limite) {
  return new Promise((ok, falha) => {
    let tam = 0;
    const partes = [];
    req.on('data', c => {
      tam += c.length;
      if (tam > limite) { falha(Object.assign(new Error('Pedido grande demais.'), {status: 413})); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      const t = Buffer.concat(partes).toString('utf8');
      if (!t.trim()) return ok({});
      try { const o = JSON.parse(t); ok(o && typeof o === 'object' ? o : {}); } catch (e) { falha(Object.assign(new Error('JSON inválido.'), {status: 400})); }
    });
    req.on('error', falha);
  });
}
/** Pedido feito neste computador (sem passar por proxy/túnel). */
function local(req) {
  const proxy = Object.keys(req.headers).some(h => /^(x-forwarded-|x-real-ip$|forwarded$|via$|true-client-ip$|cf-|tailscale-|x-ngrok|ngrok-)/.test(h));
  if (proxy) return false;
  const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') return false;
  return /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket.remoteAddress || ''));
}
function cookies(req) {
  const o = {};
  String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return o;
}

function criarApp(cfg) {
  CFG_ATUAL = cfg;
  fs.mkdirSync(PASTA_DADOS, {recursive: true});
  const armazem = new Armazem(PASTA_DADOS);
  const credenciais = () => credenciaisDe(cfg);
  const jms = new Jms({base: JMS_URL, credenciais, memoria: armazem, porSegundo: cfg.consultasPorSegundo});
  const coletor = new Coletor({jms, armazem, cfg, temToken: () => !!credenciais().fonte});
  let sal = armazem.get('sal');
  if (!sal) { sal = crypto.randomBytes(16).toString('hex'); armazem.set('sal', sal); }
  const marca = () => crypto.createHmac('sha256', sal).update('rre|' + cfg.senha).digest('hex');
  const liberado = req => !cfg.senha || local(req) || cookies(req).rre_sessao === marca();

  function estadoPublico() {
    const e = coletor.estado, R = rotas(), c = credenciais();
    return {versao: VERSAO, base: cfg.nomeBase, codigoBase: cfg.codigoBase, minutos: cfg.minutos, hoje: hojeSp(), agora: Date.now(), maxDiasPeriodo: cfg.maxDiasPeriodo,
      rodando: e.rodando, etapa: e.etapa, progresso: e.progresso, dia: e.dia, fila: e.fila, ultimo: e.ultimo, proxima: e.proxima,
      auth: e.auth, authMsg: e.authMsg, pausaAte: e.pausaAte > Date.now() ? e.pausaAte : 0, erros: e.erros.slice(0, 10),
      token: c.fonte, rotas: {ok: !!R, erro: ROTAS.erro, avisos: R ? R.avisos : [], atualizacao: R ? R.atualizacao : {}, total: R ? R.lista.length : 0},
      avisosConfig: AVISOS_CONFIG};
  }

  async function rotear(req, res) {
    const url = new URL(req.url, 'http://x');
    const rota = url.pathname.replace(/\/{2,}/g, '/');
    const metodo = req.method;
    if (metodo === 'GET' && ESTATICOS[rota]) {
      const [arq, tipo] = ESTATICOS[rota];
      let corpo;
      try { corpo = fs.readFileSync(path.join(PASTA, arq)); }
      catch (e) { res.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'}); res.end('Falta o arquivo ' + arq + ' na pasta do app.'); return; }
      res.writeHead(200, Object.assign({'Content-Type': tipo, 'Cache-Control': 'no-cache'}, CABECALHOS_SEGUROS));
      res.end(corpo);
      return;
    }
    if (rota === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (rota === '/api/saude') return enviarJson(res, 200, {ok: true, versao: VERSAO});
    if (rota === '/api/entrar' && metodo === 'POST') {
      const b = await lerCorpo(req, 4096);
      if (!cfg.senha || String(b.senha || '') === cfg.senha) {
        res.setHeader('Set-Cookie', 'rre_sessao=' + encodeURIComponent(marca()) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000');
        return enviarJson(res, 200, {ok: true});
      }
      await new Promise(r => setTimeout(r, 600));
      return enviarJson(res, 401, {ok: false, erro: 'Senha errada.'});
    }
    if (!rota.startsWith('/api/')) { res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'}); res.end('Página não encontrada.'); return; }
    if (!liberado(req)) return enviarJson(res, 401, {ok: false, senha: true, erro: 'Digite a senha do painel.'});

    if (rota === '/api/painel' && metodo === 'GET') {
      const p = montarPainel(armazem, cfg, url.searchParams);
      if (p.semTabela) return enviarJson(res, 200, {estado: estadoPublico(), semTabela: true});
      return enviarJson(res, 200, Object.assign({estado: estadoPublico()}, p));
    }
    if (rota === '/api/exportar' && metodo === 'GET') return exportarCsv(armazem, cfg, url.searchParams, res);
    if (rota === '/api/rotas' && metodo === 'GET') {
      const R = rotas();
      return enviarJson(res, 200, {erro: ROTAS.erro, atualizacao: R ? R.atualizacao : {}, avisos: R ? R.avisos : [], duplos: R ? Array.from(R.duplos) : [],
        rotas: R ? R.lista.map(r => ({nome: r.nome, linha: r.linha, esteira: r.esteira, docas: r.docas.join(', '), obs: r.obs.join(' · '), primeiro: r.primeiro,
          segundo: Object.keys(r.segundo).map(k => ({c1: k, c2: r.segundo[k]}))})) : []});
    }
    if (rota === '/api/estado' && metodo === 'GET') return enviarJson(res, 200, {estado: estadoPublico()});
    if (rota === '/api/config' && metodo === 'GET') {
      const c = credenciais();
      return enviarJson(res, 200, {local: local(req), token: {fonte: c.fonte, proprio: !!tokenProprio(), dashmaster: !!credenciaisDashmaster(cfg)},
        registro: local(req) ? REGISTRO.slice(-60) : [], diasGravados: armazem.diasGravados(), estado: estadoPublico()});
    }
    if (rota === '/api/atualizar' && metodo === 'POST') {
      const ja = coletor.estado.rodando;
      coletor.pedir([hojeSp()], {motivo: 'manual'}).catch(e => log('erro', 'Busca: ' + e.message));
      return enviarJson(res, 200, {ok: true, msg: ja ? 'Já está buscando: o dia de hoje entra na fila.' : 'Buscando o dia de hoje no JMS.'});
    }
    if (rota === '/api/buscar' && metodo === 'POST') {
      const b = await lerCorpo(req, 4096);
      const ini = diaValido(b.ini) ? b.ini : '', fim = diaValido(b.fim) ? b.fim : ini;
      if (!ini) return enviarJson(res, 400, {ok: false, erro: 'Data inválida.'});
      const dias = listaDias(ini < fim ? ini : fim, ini < fim ? fim : ini).filter(d => d <= hojeSp()).slice(-cfg.maxDiasPeriodo);
      const primeiro = somaDias(hojeSp(), -(cfg.diasGuardados - 1));
      const validos = dias.filter(d => d >= primeiro);
      if (!validos.length) return enviarJson(res, 400, {ok: false, erro: 'O app guarda só os últimos ' + cfg.diasGuardados + ' dias (config.json, "diasGuardados").'});
      coletor.pedir(validos, {forcar: !!b.forcar, motivo: 'pedido'}).catch(e => log('erro', 'Busca: ' + e.message));
      return enviarJson(res, 200, {ok: true, dias: validos, msg: 'Buscando no JMS: ' + validos.join(', ') + '.'});
    }
    if (rota === '/api/token' && (metodo === 'POST' || metodo === 'DELETE')) {
      if (!local(req)) return enviarJson(res, 403, {ok: false, erro: 'O AuthToken só pode ser trocado no computador do app (http://localhost:' + cfg.porta + ').'});
      if (metodo === 'DELETE') {
        try { fs.unlinkSync(ARQ_TOKEN()); } catch (e) { /* já não tinha */ }
        log('info', 'AuthToken deste app apagado (usa o do DashMaster, se houver).');
        return enviarJson(res, 200, {ok: true});
      }
      const b = await lerCorpo(req, 16384), t = limparToken(b.token);
      if (!t || t.length < 10 || t.length > 4000) return enviarJson(res, 400, {ok: false, erro: 'Cole só o valor do AuthToken (o texto que vem depois de "authToken:").'});
      gravarAtomico(ARQ_TOKEN(), JSON.stringify({authToken: t, salvoEm: agoraTexto()}));
      log('info', 'AuthToken do JMS salvo neste app.');
      try {
        await jms.viagens('troncal', hojeSp(), cfg.codigoBase, 1, 1);
        Object.assign(coletor.estado, {auth: false, authMsg: ''});
        coletor.pedir([hojeSp()], {motivo: 'token'}).catch(e => log('erro', 'Busca: ' + e.message));
        return enviarJson(res, 200, {ok: true, msg: 'AuthToken salvo e aceito pelo JMS. Buscando o dia de hoje.'});
      } catch (e) {
        return enviarJson(res, 200, {ok: false, salvo: true, erro: 'AuthToken salvo, mas o teste falhou: ' + e.message});
      }
    }
    return enviarJson(res, 404, {ok: false, erro: 'Endereço desconhecido.'});
  }

  const servidor = http.createServer((req, res) => {
    rotear(req, res).catch(e => {
      const st = e && e.status || 500;
      if (st >= 500) log('erro', 'Pedido ' + req.method + ' ' + req.url + ': ' + (e && e.stack || e));
      enviarJson(res, st, {ok: false, erro: st >= 500 ? 'Erro interno do painel (o registro tem o detalhe).' : e.message});
    });
  });
  servidor.keepAliveTimeout = 5000;
  servidor.requestTimeout = 120000;
  return {servidor, armazem, coletor, jms, credenciais};
}

// ===================================================================================================== início
function iniciar() {
  fs.mkdirSync(PASTA_DADOS, {recursive: true});
  const cfg = lerConfig();
  log('info', 'J&T · Remessas na rota errada · ' + cfg.nomeBase + ' · versão ' + VERSAO);
  AVISOS_CONFIG.forEach(a => log('aviso', a));
  rotas();
  const app = criarApp(cfg);
  const {servidor, armazem, coletor} = app;
  let timer = null;
  const agendar = ms => {
    clearTimeout(timer);
    coletor.estado.proxima = Date.now() + ms;
    timer = setTimeout(ciclo, ms);
  };
  async function ciclo() {
    const t0 = Date.now(), hoje = hojeSp();
    try {
      const dias = horaSp() < 6 ? [somaDias(hoje, -1), hoje] : [hoje];
      await coletor.pedir(dias, {motivo: 'automática'});
      armazem.limpar(somaDias(hoje, -(cfg.diasGuardados - 1)));
    } catch (e) { log('erro', 'Busca automática: ' + (e && e.message || e)); }
    finally { agendar(Math.max(60000, cfg.minutos * 60000 - (Date.now() - t0))); }
  }
  const manutencao = setInterval(() => {
    const hoje = hojeSp();
    try { armazem.aliviar([hoje, somaDias(hoje, -1)]); } catch (e) { log('erro', 'Manutenção: ' + e.message); }
  }, 60000);
  manutencao.unref();

  servidor.on('error', e => {
    if (e.code === 'EADDRINUSE') log('erro', 'A porta ' + cfg.porta + ' já está em uso: o app já está aberto em outra janela (ou mude "porta" no config.json).');
    else log('erro', 'O servidor não abriu: ' + e.message);
    process.exitCode = 1;
    setTimeout(() => process.exit(1), 300);
  });
  servidor.listen(cfg.porta, cfg.escutar, () => {
    log('info', 'Painel no ar: http://localhost:' + cfg.porta + ' (busca automática a cada ' + cfg.minutos + ' min).');
    if (!app.credenciais().fonte) log('aviso', 'Falta o AuthToken do JMS: abra o painel neste computador › Configurações.');
    if (process.env.RRE_SEM_AGENDA) coletor.estado.proxima = 0;
    else agendar(2000);
  });
  let saindo = false;
  const sair = () => {
    if (saindo) return;
    saindo = true;
    log('info', 'Encerrando: gravando os dados…');
    try { armazem.salvarTudo(); } catch (e) { log('erro', 'Gravação final: ' + e.message); }
    process.exit(0);
  };
  process.on('SIGINT', sair);
  process.on('SIGTERM', sair);
  process.on('unhandledRejection', e => log('erro', 'Promessa sem tratamento: ' + (e && e.stack || e)));
  process.on('uncaughtException', e => {
    log('erro', 'Erro inesperado (o app reinicia pelo iniciar.bat): ' + (e && e.stack || e));
    try { armazem.salvarTudo(); } catch (e2) { /* sem disco */ }
    process.exit(1);
  });
  return app;
}

if (require.main === module) iniciar();

module.exports = {montarRotas, lerCodigo, rotaCorreta, rotaPorNome, conferir, turnoDe, horaDe, chaveNome, segNorm, remessaBase, listaCodigos,
  somaDias, listaDias, diaValido, hojeSp, codigosStatus, statusDe, limparToken, celulaCsv, paginaJms, q, SITUACOES, NOME_SITUACAO};
