#!/usr/bin/env node
'use strict';
/**
 * J&T · CONFERÊNCIA DE REMESSAS NA ROTA ERRADA · SP GRU — servidor, consulta ao JMS e conferência (scraper.js)
 * ==========================================================================================================
 * Roda no computador (Node.js 22.13 ou mais novo, sem instalar nada). Abre em http://localhost:3900.
 *
 * Cada ENVIO:
 *   1. No JMS, a pessoa faz a "Consultas por importação" (Gestão de pedido JMS de remessa: modelo com as remessas do caminhão ›
 *      Fazer upload de arquivo › Confirmação de importação) e baixa na Central de Downloads o arquivo gerado (寄件运单导入查询导出…).
 *   2. No app: ID de viagem + rota desse ID (tabela de rotas do SC, rotas.json) + esse arquivo. O app lê as remessas e o
 *      "3 Segmentos" de cada uma e confere na hora. Não pesquisa nada remessa por remessa no JMS.
 *      Só o 3 Segmentos, o horário da última operação e a base de entrega são guardados (nada de nome ou CPF).
 *   3. Confere na tabela de rotas do SC:
 *        1º segmento GRU, SP, SBN ou MOO → 1º e 2º segmento juntos (GRU,404-06 → F S-PENHA 03-SP);
 *        os outros → só o 1º (BAU,412-02,015 → BAU → DC BAU-SP);
 *        a rota que cita o 2º segmento vence a geral (SP,402-01 → DC TBT-SP; SP,397-00 → SP BRE).
 *      A rota da tabela não é a do ID → ROTA ERRADA, com o destino correto e a doca.
 *   4. Quem bipou: o app procura as remessas erradas no "Bipe de carregamento" do SP GRU desse ID no JMS
 *      (Info de carga e descarga › Digitalização de carregamento), pelo ID de viagem.
 *   Tudo fica guardado (um arquivo por dia em dados/): histórico, filtros, gráficos (quem fez mais erros, turnos, rotas,
 *   segmentos, IDs, destino correto), tabela e planilha.
 *
 * Erros: AuthToken vencido ou JMS fora → só "quem bipou" fica de fora, com aviso. Arquivo errado (ex.: o modelo, sem o
 * 3 Segmentos) → a tela diz qual arquivo anexar. Nenhuma falha derruba o painel.
 *
 * Arquivos: config.json (criado na 1ª vez), rotas.json (tabela de rotas), dados/ (envios, registro, AuthToken).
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
const zlib = require('zlib');
const crypto = require('crypto');

const VERSAO = (() => { try { return require('./package.json').version; } catch (e) { return '2.0.0'; } })();
const PASTA = __dirname;
const PASTA_DADOS = path.resolve(process.env.RRE_DADOS || path.join(PASTA, 'dados'));
const ARQ_CONFIG = path.resolve(process.env.RRE_CONFIG || path.join(PASTA, 'config.json'));
const ARQ_ROTAS = path.resolve(process.env.RRE_ROTAS || path.join(PASTA, 'rotas.json'));
/** Tabelas que valeram antes da atual (uma por "valeDesde"): cada dia é conferido com a tabela que valia nele. */
const PASTA_ROTAS_ANTERIORES = path.join(path.dirname(ARQ_ROTAS), 'rotas_anteriores');
const JMS_URL = String(process.env.RRE_JMS_URL || 'https://gw.jtjms-br.com').replace(/\/+$/, '');

// ===================================================================================================== configuração
/** Remessas por envio: o limite da "Consultas por importação" do JMS (50.000 por arquivo). */
const LIMITE_ENVIO = 50000;
const PADRAO = {
  versaoConfig: 3,
  porta: 3900,                 // livre: DashMaster 3000, Sorter 3100/3500, Pesquisa 3200, Expedição 3300, Lotes 3400, Monitor 3600, Pátio 3700, Rota Certa 3800
  escutar: '0.0.0.0',          // '127.0.0.1' = só este computador
  codigoBase: '30001',         // a nossa base (bipe de carregamento do SP GRU)
  nomeBase: 'SP GRU',
  consultasPorSegundo: 4,      // ritmo máximo das consultas ao JMS
  buscarLogin: true,           // procura quem bipou no bipe de carregamento do ID no JMS
  importarNoJms: true,         // envio pelo modelo: o app faz o upload e a Confirmação de importação no JMS (false = você faz no JMS)
  maxRemessasPorEnvio: 50000,  // o limite da "Consultas por importação" do JMS
  diasGuardados: 90,           // dias de envios que ficam na pasta dados
  maxDiasPeriodo: 31,          // período máximo do filtro de datas
  senha: '',                   // vazio = sem senha (quem abre pelo próprio computador nunca precisa de senha)
  dashmaster: ''               // pasta do DashMaster para usar o mesmo AuthToken (vazio = procura em C:\dashmaster; "nao" = não usar)
};
const LIMITES = {
  porta: [1, 65535], consultasPorSegundo: [0.2, 20],
  maxRemessasPorEnvio: [100, 50000], diasGuardados: [1, 730], maxDiasPeriodo: [1, 92]
};
const AVISOS_CONFIG = [];

function lerConfig() {
  let lido = {}, existia = false;
  if (fs.existsSync(ARQ_CONFIG)) {
    existia = true;
    try {
      lido = JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8').replace(/^\uFEFF/, ''));
      if (!lido || typeof lido !== 'object' || Array.isArray(lido)) throw new Error('o arquivo não é um objeto { }');
    } catch (e) {
      AVISOS_CONFIG.push('config.json com erro (' + e.message + '): usando o padrão. Corrija o arquivo e abra o app de novo.');
      lido = null;
    }
  }
  const cfg = Object.assign({}, PADRAO);
  if (lido) {
    const versaoLida = Number(lido.versaoConfig) || 1;
    if (versaoLida < PADRAO.versaoConfig) {
      // Versão 1 (busca automática): os dias guardados e o período passam para os da conferência por envio.
      if (versaoLida < 2) {
        ['minutos', 'viagensAoMesmoTempo', 'status'].forEach(k => { delete lido[k]; });
        lido.diasGuardados = Math.max(Number(lido.diasGuardados) || 0, PADRAO.diasGuardados);
        lido.maxDiasPeriodo = Math.max(Number(lido.maxDiasPeriodo) || 0, PADRAO.maxDiasPeriodo);
      }
      // Versão 3: no máximo 50.000 remessas por envio (o limite da importação do JMS).
      if (!(Number(lido.maxRemessasPorEnvio) <= LIMITE_ENVIO)) lido.maxRemessasPorEnvio = LIMITE_ENVIO;
      lido.versaoConfig = PADRAO.versaoConfig;
      const novo = Object.assign({}, PADRAO, lido);
      try { fs.writeFileSync(ARQ_CONFIG, JSON.stringify(novo, null, 2) + '\n'); } catch (e) { AVISOS_CONFIG.push('Não consegui atualizar o config.json: ' + e.message); }
    }
    Object.keys(PADRAO).forEach(k => { if (lido[k] !== undefined && lido[k] !== null) cfg[k] = lido[k]; });
  } else if (!existia) {
    try { fs.writeFileSync(ARQ_CONFIG, JSON.stringify(PADRAO, null, 2) + '\n'); } catch (e) { AVISOS_CONFIG.push('Não consegui criar o config.json: ' + e.message); }
  }
  Object.keys(LIMITES).forEach(k => {
    const n = Number(cfg[k]), [min, max] = LIMITES[k];
    if (!Number.isFinite(n) || n < min || n > max) {
      AVISOS_CONFIG.push('config.json: "' + k + '" = ' + JSON.stringify(cfg[k]) + ' fora do limite (' + min + ' a ' + max + '): usando ' + PADRAO[k] + '.');
      cfg[k] = PADRAO[k];
    } else cfg[k] = n;
  });
  ['codigoBase', 'nomeBase', 'senha', 'dashmaster', 'escutar'].forEach(k => { cfg[k] = String(cfg[k] === undefined || cfg[k] === null ? '' : cfg[k]).trim(); });
  cfg.buscarLogin = !(cfg.buscarLogin === false || /^(nao|não|false|0|off)$/i.test(String(cfg.buscarLogin)));
  cfg.importarNoJms = !(cfg.importarNoJms === false || /^(nao|não|false|0|off)$/i.test(String(cfg.importarNoJms)));
  if (!cfg.codigoBase) cfg.codigoBase = PADRAO.codigoBase;
  if (!cfg.escutar) cfg.escutar = PADRAO.escutar;
  if (process.env.RRE_PORTA) cfg.porta = Number(process.env.RRE_PORTA);
  return cfg;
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
const ROTAS = {atual: null, erro: '', mtime: 0, verificado: 0, versao: 0, anteriores: [], ids: 0};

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
  const desde = texto(o.valeDesde);
  if (desde && !diaValido(desde)) throw new Error('rotas.json: "valeDesde" tem que ser uma data AAAA-MM-DD (ex.: "2026-11-30"), veio "' + desde + '".');
  return {lista, porNome, mapa1, mapa2, duplos, avisos, desde, id: ++ROTAS.ids, atualizacao: {troncal: texto(at.troncal), secundaria: texto(at.secundaria)}};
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
    const bruto = fs.readFileSync(ARQ_ROTAS, 'utf8'), t = montarRotas(bruto);
    ROTAS.atual = t;
    ROTAS.versao++;
    ROTAS.erro = '';
    ROTAS.mtime = mtime;
    guardarTabela(bruto, t);
    ROTAS.anteriores = lerTabelasAnteriores(t);
    log('info', 'Tabela de rotas lida: ' + t.lista.length + ' rotas (' + t.mapa1.size + ' códigos de 1º segmento, ' + t.mapa2.size + ' de 1º e 2º)' +
      (t.desde ? ', vale desde ' + t.desde : '') + (ROTAS.anteriores.length ? '; tabelas anteriores: ' + ROTAS.anteriores.map(a => a.desde).join(', ') : '') + '.' +
      (t.avisos.length ? ' Avisos: ' + t.avisos.join(' ') : ''));
  } catch (e) {
    ROTAS.mtime = mtime;
    ROTAS.erro = e.message + (ROTAS.atual ? ' O painel continua com a tabela anterior.' : '');
    log('erro', ROTAS.erro);
  }
  return ROTAS.atual;
}
/**
 * Guarda uma cópia da tabela atual em rotas_anteriores/rotas-<valeDesde>.json: quando chegar uma tabela com outro
 * "valeDesde", os dias de antes continuam conferidos com esta (mesmo que o app esteja fechado na troca).
 */
function guardarTabela(bruto, t) {
  if (!t.desde) return;
  const arq = path.join(PASTA_ROTAS_ANTERIORES, 'rotas-' + t.desde + '.json');
  try {
    // Cópias com data DEPOIS da atual (o "valeDesde" voltou para trás): não são tabelas anteriores, saem.
    (fs.existsSync(PASTA_ROTAS_ANTERIORES) ? fs.readdirSync(PASTA_ROTAS_ANTERIORES) : []).forEach(n => {
      const m = /^rotas-(\d{4}-\d{2}-\d{2})\.json$/.exec(n);
      if (m && m[1] > t.desde) { fs.unlinkSync(path.join(PASTA_ROTAS_ANTERIORES, n)); log('info', 'Cópia da tabela de rotas ' + n + ' apagada (data depois da tabela atual).'); }
    });
    if (fs.existsSync(arq) && fs.readFileSync(arq, 'utf8') === bruto) return;
    fs.mkdirSync(PASTA_ROTAS_ANTERIORES, {recursive: true});
    gravarAtomico(arq, bruto);
  } catch (e) { log('aviso', 'Não consegui guardar a cópia da tabela de rotas em ' + arq + ': ' + e.message); }
}
/** As tabelas de rotas_anteriores que valeram antes da atual (com o "valeDesde" de cada uma), da mais velha para a mais nova. */
function lerTabelasAnteriores(atual) {
  let nomes = [];
  try { nomes = fs.readdirSync(PASTA_ROTAS_ANTERIORES).filter(n => /^rotas-\d{4}-\d{2}-\d{2}\.json$/.test(n)); } catch (e) { return []; }
  const out = [];
  nomes.forEach(n => {
    try {
      const t = montarRotas(fs.readFileSync(path.join(PASTA_ROTAS_ANTERIORES, n), 'utf8'));
      if (!t.desde) t.desde = n.slice(6, 16);
      if (atual.desde && t.desde >= atual.desde) return; // a atual (ou uma cópia dela) vale a partir do "valeDesde" dela
      out.push(t);
    } catch (e) { log('aviso', 'Tabela anterior ' + n + ' com erro (ignorada): ' + e.message); }
  });
  return out.sort((a, b) => (a.desde < b.desde ? -1 : 1));
}
/** A tabela que valia no dia: a de maior "valeDesde" até esse dia (dia antes de todas: a mais velha). */
function escolherTabela(tabelas, dia) {
  let escolhida = null;
  tabelas.forEach(t => { if ((!t.desde || t.desde <= dia) && (!escolhida || (t.desde || '') >= (escolhida.desde || ''))) escolhida = t; });
  return escolhida || tabelas.slice().sort((a, b) => ((a.desde || '') < (b.desde || '') ? -1 : 1))[0] || null;
}
function rotasDoDia(dia) {
  const atual = rotas();
  if (!atual) return null;
  if (!atual.desde || !dia || dia >= atual.desde || !ROTAS.anteriores.length) return atual;
  return escolherTabela(ROTAS.anteriores.concat([atual]), dia);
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
  if (!seg || seg.f === 'nf') return {st: 'aguardando', s1: '', s2: '', sk: '', corretas: [], det: 'Falta o arquivo do JMS com esta remessa (envio de uma versão antiga)'};
  if (seg.f === 'nfi') return {st: 'sem_segmento', s1: '', s2: '', sk: '', corretas: [], det: 'Não veio no resultado da importação do JMS'};
  const cod = lerCodigo(seg.c);
  if (!cod) return {st: 'sem_segmento', s1: '', s2: '', sk: '', corretas: [], det: 'O JMS não tem o 3 Segmentos'};
  const r = rotaCorreta(R, cod.s1, cod.s2);
  if (!r.idx) return {st: 'fora_tabela', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: [], det: 'Código ' + r.chave + ' não está na tabela de rotas'};
  if (!caminhao.length) return {st: 'sem_rota', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: r.idx, det: 'A rota do caminhão não está na tabela'};
  const certa = r.idx.some(i => caminhao.indexOf(i) >= 0);
  return {st: certa ? 'correta' : 'incorreta', s1: cod.s1, s2: cod.s2, sk: r.chave, corretas: r.idx, det: ''};
}

// ===================================================================================================== remessas enviadas (texto ou planilha)
/** Número de pedido JMS: até 4 letras + 8 a 20 algarismos (+ "-001" do volume). */
const REMESSA_RE = /^[A-Z]{0,4}\d{8,20}(?:-\d{1,4})?$/;
const CIENTIFICA_RE = /^\d[.,]\d+E\+?\d+$/i; // "8,88003E+14": número cortado pelo Excel
/** "8,88003E+14": o Excel cortou o número (a remessa se perdeu). */
function celula(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 1e21 ? v.toFixed(0) : String(v);
  return String(v).replace(/[​-‍﻿ ]/g, ' ').trim();
}
function limparRemessa(v) { return celula(v).toUpperCase().replace(/\s+/g, '').replace(/^['"]+|['"]+$/g, ''); }
function ehRemessa(v) { return REMESSA_RE.test(limparRemessa(v)); }
const normCab = v => semAcento(v).toUpperCase().replace(/\s+/g, ' ').trim();
/** Data do Excel (dias desde 1900) → "AAAA-MM-DD HH:MM:SS". */
function dataExcel(n) { return new Date(Math.round((n - 25569) * 86400000)).toISOString().replace('T', ' ').slice(0, 19); }
/** "13/11/2026 03:24:47", "2026-11-13 03:24:47.0" ou número do Excel → "2026-11-13 03:24:47" ('' se não for data). */
function horarioNorm(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return dataExcel(v);
  const s = celula(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (m) return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4].padStart(2, '0') + ':' + m[5] + ':' + (m[6] || '00');
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') + ' ' + m[4].padStart(2, '0') + ':' + m[5] + ':' + (m[6] || '00');
  return '';
}

/** Arquivos de um ZIP pelo diretório central (aceita "data descriptor", do Excel e do WPS). → {nome: Buffer} */
function unzip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('Arquivo vazio ou que não é .xlsx.');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('Este arquivo não é um .xlsx (salve a planilha como "Pasta de Trabalho do Excel").');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < total; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('.xlsx danificado (diretório do ZIP).');
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20), tamNome = buf.readUInt16LE(p + 28);
    const tamExtra = buf.readUInt16LE(p + 30), tamComent = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const nome = buf.slice(p + 46, p + 46 + tamNome).toString('utf8');
    if (local + 30 > buf.length) throw new Error('.xlsx danificado.');
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const cru = buf.slice(ini, ini + tam);
    if (!/\/$/.test(nome)) out[nome] = metodo === 0 ? cru : metodo === 8 ? zlib.inflateRawSync(cru, {maxOutputLength: 400 * 1024 * 1024}) : null;
    p += 46 + tamNome + tamExtra + tamComent;
  }
  return out;
}
function decodificar(s) {
  return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) =>
    e === 'amp' ? '&' : e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" :
      String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
}
function textoDe(xml) {
  let s = '';
  xml.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g, (m, t) => { s += t === undefined ? '' : t; return m; });
  return decodificar(s);
}
function numColuna(letras) { let n = 0; for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
/** Tags com prefixo ("<x:sheet>") → sem prefixo ("<sheet>"), como as planilhas geradas por alguns sistemas. */
function semPrefixo(xml) {
  const s = xml === undefined || xml === null ? '' : String(xml);
  return /<[A-Za-z_][\w.-]*:[A-Za-z]/.test(s.slice(0, 4000)) ? s.replace(/<(\/?)[A-Za-z_][\w.-]*:/g, '<$1') : s;
}
/** Abas do .xlsx → [{nome, linhas: [[valor, …], …]}] (texto ou número; célula vazia = ''). */
function lerXlsx(buf) {
  const arqs = unzip(buf);
  ['xl/workbook.xml', 'xl/sharedStrings.xml'].forEach(k => { if (arqs[k]) arqs[k] = semPrefixo(arqs[k]); });
  const wb = arqs['xl/workbook.xml'];
  if (!wb) throw new Error('Este arquivo não é uma planilha do Excel (.xlsx).');
  const rels = {};
  String(arqs['xl/_rels/workbook.xml.rels'] || '').replace(/<Relationship\b([^>]*)\/?>/g, (m, a) => {
    const id = /\bId="([^"]+)"/.exec(a), alvo = /\bTarget="([^"]+)"/.exec(a);
    if (id && alvo) rels[id[1]] = alvo[1];
    return m;
  });
  const compartilhados = [];
  const ss = arqs['xl/sharedStrings.xml'];
  if (ss) String(ss).replace(/<si>([\s\S]*?)<\/si>|<si\/>/g, (m, dentro) => { compartilhados.push(dentro === undefined ? '' : textoDe(dentro)); return m; });
  const abas = [];
  String(wb).replace(/<sheet\b([^>]*)\/?>/g, (m, a) => {
    const nome = /\bname="([^"]*)"/.exec(a), rid = /\br:id="([^"]+)"/.exec(a) || /\bid="([^"]+)"/.exec(a);
    let alvo = rid && rels[rid[1]] ? rels[rid[1]] : '';
    alvo = alvo.replace(/^\/?xl\//, '').replace(/^\//, '');
    abas.push({nome: nome ? decodificar(nome[1]) : 'Planilha', arquivo: alvo ? 'xl/' + alvo : ''});
    return m;
  });
  return abas.map((s, i) => {
    const xml = arqs[s.arquivo] || arqs['xl/worksheets/sheet' + (i + 1) + '.xml'];
    return {nome: s.nome, linhas: xml ? lerAba(semPrefixo(xml.toString('utf8')), compartilhados) : []};
  });
}
/**
 * Linhas de uma aba (sheetN.xml). Lê linha por linha: a posição vem do r="B7" da célula e do r="7" da linha; sem eles
 * (planilhas geradas por alguns sistemas), a célula vai para a coluna seguinte e a linha para a seguinte.
 */
function lerAba(xml, compartilhados) {
  const linhas = [];
  const a = xml.indexOf('<sheetData'), b = xml.lastIndexOf('</sheetData>');
  const dados = a >= 0 && b > a ? xml.slice(a, b) : '';
  let pos = 0, proxLinha = 0;
  for (;;) {
    const ri = dados.indexOf('<row', pos);
    if (ri < 0) break;
    const rj = dados.indexOf('>', ri);
    if (rj < 0) break;
    const rNum = /\br="(\d+)"/.exec(dados.slice(ri + 4, rj));
    const linhaIdx = rNum ? Number(rNum[1]) - 1 : proxLinha;
    proxLinha = linhaIdx + 1;
    if (dados.charCodeAt(rj - 1) === 47 /* "/" */) { pos = rj + 1; continue; } // <row …/> vazia
    const rk = dados.indexOf('</row>', rj);
    const corpo = dados.slice(rj + 1, rk < 0 ? dados.length : rk);
    pos = rk < 0 ? dados.length : rk + 6;
    if (linhaIdx > 300000) continue;
    const valores = [];
    let cp = 0, proxCol = 0;
    for (;;) {
      const i = corpo.indexOf('<c', cp);
      if (i < 0) break;
      const ch = corpo.charCodeAt(i + 2);
      if (ch !== 32 && ch !== 62 && ch !== 47 && ch !== 9 && ch !== 10 && ch !== 13) { cp = i + 2; continue; }
      const j = corpo.indexOf('>', i);
      if (j < 0) break;
      const atr = corpo.slice(i + 2, j), ref = /\br="([A-Z]+)\d*"/.exec(atr);
      const col = ref ? numColuna(ref[1]) - 1 : proxCol;
      proxCol = col + 1;
      if (corpo.charCodeAt(j - 1) === 47) { cp = j + 1; continue; } // <c …/> vazia
      const k = corpo.indexOf('</c>', j);
      if (k < 0) break;
      const dentro = corpo.slice(j + 1, k);
      cp = k + 4;
      const t = /\bt="([^"]+)"/.exec(atr), tipo = t ? t[1] : 'n';
      let val;
      if (tipo === 'inlineStr') val = textoDe(dentro);
      else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(dentro);
        if (!v) continue;
        val = tipo === 's' ? (compartilhados[Number(v[1])] === undefined ? '' : compartilhados[Number(v[1])]) : tipo === 'n' ? Number(v[1]) : decodificar(v[1]);
      }
      if (val === '' || (typeof val === 'number' && !isFinite(val)) || col > 200) continue;
      valores[col] = val;
    }
    if (!valores.length) continue;
    while (linhas.length <= linhaIdx) linhas.push([]);
    const l = linhas[linhaIdx];
    for (let c = 0; c < valores.length; c++) l[c] = valores[c] === undefined ? (l[c] === undefined ? '' : l[c]) : valores[c];
  }
  while (linhas.length && !linhas[linhas.length - 1].some(v => v !== '')) linhas.pop();
  return linhas;
}
/** CSV/TXT com aspas ("SP,359-00,140" dentro de aspas não é separado). Separador: tab, ";" ou ",". → linhas */
function lerCsv(txt) {
  const t = String(txt || '').replace(/^\uFEFF/, '');
  const primeira = (t.split(/\r?\n/).find(l => l.trim()) || '').replace(/"[^"]*"/g, '');
  const conta = c => primeira.split(c).length - 1;
  const sep = conta('\t') ? '\t' : conta(';') >= conta(',') && conta(';') ? ';' : ',';
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"' && campo === '') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

// ===================================================================================================== arquivo do JMS (resultado da importação)
/**
 * "Consultas por importação" da Gestão de pedido JMS de remessa: a pessoa põe as remessas no modelo (运单号导入查询模板.xlsx,
 * coluna A), faz o upload e a Confirmação de importação no JMS e baixa na Central de Downloads o arquivo gerado
 * (寄件运单导入查询导出…), com as colunas da lista da tela (precisa ter "3 Segmentos"). É esse arquivo que vem no envio.
 */
/** Os 3 cabeçalhos do modelo do JMS (运单号导入查询模板.xlsx): o modelo anexado por engano é reconhecido por eles. */
const CABECALHOS_MODELO = ['运单号Número de pedido JMS', '客户订单编号EncomendaNº', '第三方单号Nº pedidos terceiros'];
const CABECALHO_MODELO = CABECALHOS_MODELO[0];
const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = TABELA_CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/** ZIP (deflate), nomes em UTF-8, data fixa. [{nome, dados: Buffer|string}] → Buffer */
function zipar(entradas) {
  const locais = [], centrais = [];
  let desl = 0;
  entradas.forEach(e => {
    const nome = Buffer.from(e.nome, 'utf8'), dados = Buffer.isBuffer(e.dados) ? e.dados : Buffer.from(String(e.dados), 'utf8');
    const comp = zlib.deflateRawSync(dados, {level: 6}), crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(dados.length, 22); local.writeUInt16LE(nome.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(0, 12); central.writeUInt16LE(0x21, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(dados.length, 24); central.writeUInt16LE(nome.length, 28); central.writeUInt32LE(desl, 42);
    locais.push(local, nome, comp);
    centrais.push(central, nome);
    desl += local.length + nome.length + comp.length;
  });
  const cd = Buffer.concat(centrais), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(desl, 16);
  return Buffer.concat(locais.concat([cd, fim]));
}
const escXml = v => String(v).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
/**
 * Planilha modelo da importação já preenchida: coluna A, cabeçalho na linha 1, uma remessa por linha (como texto, com o
 * formato de célula "Texto", para o Excel não cortar o número se alguém abrir e salvar). → Buffer (.xlsx)
 */
function escreverModelo(remessas) {
  if (remessas.length > LIMITE_ENVIO) throw new Error('A importação do JMS aceita no máximo ' + LIMITE_ENVIO + ' remessas por planilha.');
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const textos = CABECALHOS_MODELO.concat(remessas), h = CABECALHOS_MODELO.length;
  const linhas = '<row r="1">' + CABECALHOS_MODELO.map((t, c) => '<c r="' + 'ABC'[c] + '1" t="s"><v>' + c + '</v></c>').join('') + '</row>' +
    remessas.map((t, i) => '<row r="' + (i + 2) + '"><c r="A' + (i + 2) + '" t="s" s="1"><v>' + (i + h) + '</v></c></row>').join('');
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zipar([
    {nome: '[Content_Types].xml', dados: xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'},
    {nome: '_rels/.rels', dados: xml + '<Relationships xmlns="' + PNS + '"><Relationship Id="rId1" Type="' + RNS + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {nome: 'xl/workbook.xml', dados: xml + '<workbook xmlns="' + NS + '" xmlns:r="' + RNS + '"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {nome: 'xl/_rels/workbook.xml.rels', dados: xml + '<Relationships xmlns="' + PNS + '">' +
      '<Relationship Id="rId1" Type="' + RNS + '/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="' + RNS + '/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId3" Type="' + RNS + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>'},
    {nome: 'xl/styles.xml', dados: xml + '<styleSheet xmlns="' + NS + '"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
    {nome: 'xl/sharedStrings.xml', dados: xml + '<sst xmlns="' + NS + '" count="' + textos.length + '" uniqueCount="' + textos.length + '">' +
      textos.map(t => '<si><t>' + escXml(t) + '</t></si>').join('') + '</sst>'},
    {nome: 'xl/worksheets/sheet1.xml', dados: xml + '<worksheet xmlns="' + NS + '" xmlns:r="' + RNS + '"><dimension ref="A1:C' + (remessas.length + 1) + '"/>' +
      '<cols><col min="1" max="3" width="30" customWidth="1"/></cols><sheetData>' + linhas + '</sheetData></worksheet>'}
  ]);
}
/** Código de 3 segmentos: "SP,359-00,140", "LDB,E311-00,001", "GRU,404-06" (vírgula comum ou chinesa). */
const COD3_RE = /^[A-Z0-9]{1,8}\s*[,，、]\s*[A-Z0-9-]{1,14}(\s*[,，、]\s*[A-Z0-9-]{0,10})?$/i;
const ehCod3 = v => COD3_RE.test(celula(v));
/** Cabeçalho da planilha do resultado (Central de Downloads). → {r, c, o, e} (c = -1: sem a coluna 3 Segmentos) | null */
function cabecalhoResultado(linha) {
  const cols = (linha || []).map(c => normCab(celula(c)));
  const achar = re => cols.findIndex(c => c && !REMESSA_RE.test(c.replace(/\s+/g, '')) && re.test(c));
  let r = achar(/PEDIDO JMS|运单号|WAYBILL ?NO|NUMERO DA REMESSA/);
  if (r < 0) r = achar(/PEDIDO|REMESSA|运单|WAYBILL/);
  if (r < 0) return null;
  return {r, c: achar(/3 ?SEGMENTOS?|TRES SEGMENTOS?|三段码|三段|TERMINAL ?DISPATCH/), o: achar(/ULTIMA OPERACAO|最新.{0,6}时间|LATEST SCAN TIME/),
    e: achar(/BASE DE ENTREGA|派件网点|DISPATCH NETWORK/)};
}
/** A coluna parece de 3 Segmentos? (metade ou mais dos valores preenchidos no formato "SP,359-00,140"; vazia também serve) */
function colunaDeCodigos(linhas, ini, c) {
  let preenchidos = 0, codigos = 0;
  for (let i = ini; i < linhas.length && preenchidos < 300; i++) {
    const v = celula((linhas[i] || [])[c]);
    if (!v || /^-+$/.test(v)) continue;
    preenchidos++;
    if (ehCod3(v)) codigos++;
  }
  return !preenchidos || codigos * 2 >= preenchidos;
}
/** As colunas da remessa e do 3 Segmentos: pelo cabeçalho; se não der, pelo conteúdo. → {r, c, o, e, ini, como} | {semColuna} | null */
function acharColunasResultado(linhas) {
  let semColuna = false;
  for (let i = 0; i < Math.min(10, linhas.length); i++) {
    const cab = cabecalhoResultado(linhas[i]);
    if (!cab) continue;
    if (cab.c < 0) { semColuna = true; break; }
    if (colunaDeCodigos(linhas, i + 1, cab.c)) return Object.assign(cab, {ini: i + 1, como: 'cabeçalho'});
    break;
  }
  // Pelo conteúdo: a coluna com mais remessas diferentes e a com mais códigos de 3 segmentos (cabeçalho em outra língua ou sem cabeçalho).
  const rem = [], cod = [];
  linhas.slice(0, 500).forEach(l => (l || []).forEach((v, c) => {
    if (ehRemessa(v)) (rem[c] = rem[c] || new Set()).add(limparRemessa(v));
    else if (ehCod3(v)) cod[c] = (cod[c] || 0) + 1;
  }));
  let r = -1, c = -1;
  rem.forEach((set, k) => { if (set && (r < 0 || set.size > rem[r].size)) r = k; });
  cod.forEach((n, k) => { if (n && k !== r && (c < 0 || n > cod[c])) c = k; });
  if (r >= 0 && c >= 0) return {r, c, o: -1, e: -1, ini: 0, como: 'conteúdo'};
  return semColuna ? {semColuna: true} : null;
}
/** As abas de um arquivo: .xlsx, .csv/.txt, ou um .zip com planilhas dentro (o JMS às vezes compacta). → [{nome, linhas}] */
function tabelasDoArquivo(buf, nivel) {
  if (buf[0] === 0xD0 && buf[1] === 0xCF) throw new Error('Planilha .xls antiga: abra no Excel e salve como .xlsx.');
  if (buf[0] === 0x50 && buf[1] === 0x4B) {
    const arqs = unzip(buf);
    if (arqs['xl/workbook.xml']) return lerXlsx(buf);
    const out = [];
    Object.keys(arqs).forEach(nome => {
      if (!nivel && arqs[nome] && /\.(xlsx|csv|txt)$/i.test(nome)) tabelasDoArquivo(arqs[nome], 1).forEach(t => out.push({nome: nome + ' › ' + t.nome, linhas: t.linhas}));
    });
    if (!out.length) throw new Error('O arquivo .zip não tem planilha (.xlsx ou .csv) dentro.');
    return out;
  }
  if (/^\s*<(!doctype|html|table)/i.test(buf.slice(0, 200).toString('latin1'))) throw new Error('O arquivo é uma página (HTML), não uma planilha: baixe de novo na Central de Downloads.');
  let txt = buf[0] === 0xFF && buf[1] === 0xFE ? buf.toString('utf16le') : buf.toString('utf8');
  if (txt.indexOf('\uFFFD') >= 0) txt = buf.toString('latin1');
  return [{nome: 'texto', linhas: lerCsv(txt)}];
}
/** O que tem no começo das abas (para a mensagem de erro dizer o que foi encontrado). */
function amostraDoArquivo(tabelas) {
  return tabelas.slice(0, 3).map(t => {
    const l = t.linhas.find(x => x && x.some(v => celula(v)));
    return '"' + t.nome + '": ' + (l ? l.slice(0, 8).map(v => '[' + celula(v).slice(0, 28) + ']').join(' ') : '(vazia)');
  }).join(' | ');
}
/**
 * Planilha do resultado da importação. → {mapa: Map(remessa → {c, o, e}), linhas, semCodigo, como}
 * Erro claro (com o começo da planilha) se não achar as colunas da remessa e do 3 Segmentos.
 */
function lerResultadoJms(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('Arquivo vazio.');
  const tabelas = tabelasDoArquivo(buf, 0);
  let melhor = null, semColuna = false;
  tabelas.forEach(t => {
    const col = acharColunasResultado(t.linhas);
    if (!col) return;
    if (col.semColuna) { semColuna = true; return; }
    const mapa = new Map();
    let linhas = 0, semCodigo = 0;
    t.linhas.slice(col.ini).forEach(l => {
      const w = remessaBase(limparRemessa((l || [])[col.r]));
      if (!w || !REMESSA_RE.test(w)) return;
      linhas++;
      let c = celula((l || [])[col.c]);
      if (/^-+$/.test(c)) c = '';
      if (!c) semCodigo++;
      const ant = mapa.get(w);
      if (ant && ant.c && !c) return; // linha repetida sem código não apaga a que tem
      mapa.set(w, {c, o: col.o >= 0 ? (horarioNorm((l || [])[col.o]) || celula((l || [])[col.o])) : '', e: col.e >= 0 ? celula((l || [])[col.e]) : ''});
    });
    if (!melhor || mapa.size > melhor.mapa.size) melhor = {mapa, linhas, semCodigo, como: col.como};
  });
  if (!melhor || !melhor.mapa.size) {
    const inicio = t => t.linhas.slice(0, 50);
    const modelo = tabelas.some(t => inicio(t).slice(0, 5).some(l => (l || []).some(v => /客户订单编号|第三方单号|ENCOMENDA ?N|PEDIDOS TERCEIROS/i.test(semAcento(celula(v))))));
    const soRemessas = semColuna || tabelas.some(t => inicio(t).some(l => (l || []).some(ehRemessa)));
    const PASSOS = 'No JMS: Gestão de pedido JMS de remessa › Consultas por importação › Fazer upload de arquivo › Confirmação de importação › ' +
      'Central de Downloads › Baixar. Anexe aqui o arquivo baixado (寄件运单导入查询导出…).';
    throw new Error((modelo ? 'Esse é o arquivo MODELO da importação (运单号导入查询模板): ele só tem as remessas, sem o 3 Segmentos. ' + PASSOS
      : soRemessas ? 'Esse arquivo só tem as remessas, sem a coluna "3 Segmentos". ' + PASSOS + ' Se o arquivo da Central também vier sem ela: na Gestão de ' +
        'pedido JMS de remessa, deixe a coluna 3 Segmentos na lista da tela e faça a importação de novo.'
      : 'Não achei as colunas "Número de pedido JMS" e "3 Segmentos" nesse arquivo. ' + PASSOS) + ' Começo da planilha: ' + amostraDoArquivo(tabelas));
  }
  return melhor;
}
/**
 * Modelo da importação do JMS (运单号导入查询模板, remessas na coluna A) ou qualquer lista de remessas sem o 3 Segmentos:
 * a coluna com mais remessas diferentes. → {itens: [remessa], repetidas, cientificas}
 */
function remessasDoArquivo(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('Arquivo vazio.');
  let melhor = {itens: [], repetidas: 0, cientificas: 0};
  tabelasDoArquivo(buf, 0).forEach(t => {
    const porColuna = [];
    t.linhas.forEach(l => (l || []).forEach((v, c) => {
      const w = limparRemessa(v);
      const o = porColuna[c] = porColuna[c] || {itens: [], vistos: new Set(), repetidas: 0, cientificas: 0};
      if (CIENTIFICA_RE.test(w)) { o.cientificas++; return; }
      if (!REMESSA_RE.test(w)) return;
      const r = remessaBase(w);
      if (o.vistos.has(r)) { o.repetidas++; return; }
      o.vistos.add(r);
      o.itens.push(r);
    }));
    porColuna.forEach(o => { if (o && (o.itens.length > melhor.itens.length || (!melhor.itens.length && o.cientificas > melhor.cientificas))) melhor = o; });
  });
  return {itens: melhor.itens, repetidas: melhor.repetidas, cientificas: melhor.cientificas};
}

// ===================================================================================================== JMS
const AUTH_RE = /token|登录|登陆|login|expired|expirad|过期|失效|会话|session|sess[aã]o|unauthori|未授权|认证/i;
const ROUTENAME = {
  troncal: ['', 'monitoringSearch', 'tmsShipment', 'trackingDeatil', 'transportTaskManage'],
  secundaria: ['', 'brancTaskTrackSearch', 'brancTaskTrackSearchLoading', 'tmsBranchTrackingDetail', 'branchTrackingDetail'],
  gestao: ['', 'sendWaybillSite', 'omsWaybill', 'shippingWaybillList'] // Central de Downloads (networkmanagement)
};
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
  /** Central de Downloads (Download documento exportado): arquivos exportados no período. → registros */
  async exportacoes(operador, ini, fim, pagina) {
    const json = await this.pedir('gestao', '/networkmanagement/ft/ftExport/pageBalance?' + q({current: pagina || 1, size: 100, operatorCode: operador,
      operatingStartTime: ini, operatingEndTime: fim}));
    return paginaJms(json);
  }
  /**
   * "Fazer upload de arquivo" da Consultas por importação (GET uploadFile): o JMS devolve onde guardar a planilha
   * (path) e um link assinado só para gravar o arquivo (url, sp=cw). → {path, url, contentType}
   */
  async pedirUpload(nome, tamanho) {
    const json = await this.pedir('gestao', '/networkmanagement/file/uploadFile?' + q({projectName: 'jmsweb', moduleName: 'network', fileNames: nome, size: tamanho}));
    const d = Array.isArray(json && json.data) ? json.data[0] : json && json.data;
    const caminho = texto(d && d.path), link = texto(d && d.url), teste = /^http:\/\/127\.0\.0\.1[:/]/.test(this.base);
    if (!caminho || !(/^https:\/\//i.test(link) || (teste && /^http:\/\/127\.0\.0\.1[:/]/.test(link)))) {
      throw new ErroJms('O JMS não devolveu onde guardar a planilha (uploadFile).', {recusa: true});
    }
    return {path: caminho, url: link, contentType: texto(d.contentType) || TIPO_XLSX};
  }
  /**
   * "Confirmação de importação" (POST importQuery com o path da planilha): o JMS gera o resultado na Central de Downloads.
   * Uma tentativa só, sem repetir nem trocar o Routename: cada pedido cria uma importação no JMS. → texto da resposta
   */
  async importarConsulta(caminho) {
    const json = await this.umaVez('gestao', '/networkmanagement/omsWaybill/importQuery', {json: {importPath: caminho, countryId: '1'}});
    return texto(json && json.data);
  }
  /** Link assinado (vale poucos minutos) para baixar um arquivo da Central de Downloads. */
  async linkArquivo(caminho) {
    const json = await this.pedir('gestao', '/networkmanagement/file/downloadFile?' + q({path: caminho}));
    const link = texto(json && json.data), teste = /^http:\/\/127\.0\.0\.1[:/]/.test(this.base);
    if (!/^https:\/\//i.test(link) && !(teste && /^http:\/\/127\.0\.0\.1[:/]/.test(link))) throw new ErroJms('O JMS não devolveu o link do arquivo da Central de Downloads.', {recusa: true});
    return link;
  }
}

const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Grava a planilha no link assinado que o uploadFile devolveu (armazenamento de arquivos do JMS, sem o AuthToken). */
async function enviarArquivo(link, buf, tipo) {
  const sv = (/[?&]sv=([^&]+)/.exec(link) || [])[1];
  const headers = {'x-ms-blob-type': 'BlockBlob', 'Content-Type': tipo || TIPO_XLSX};
  if (sv) headers['x-ms-version'] = decodeURIComponent(sv);
  let resp;
  try { resp = await fetch(link, {method: 'PUT', headers, body: buf, redirect: 'manual', signal: AbortSignal.timeout(120000)}); }
  catch (e) { throw new ErroJms('Falha de rede ao enviar a planilha ao JMS: ' + String(e && (e.cause && e.cause.code || e.message) || e).slice(0, 120), {rede: true}); }
  if (resp.status !== 201 && resp.status !== 200) {
    const corpo = await resp.text().catch(() => '');
    const codigo = (/<Code>([^<]{1,60})<\/Code>/.exec(corpo) || [])[1];
    throw new ErroJms('O armazenamento do JMS não aceitou a planilha (HTTP ' + resp.status + (codigo ? ': ' + codigo : '') + ').', {recusa: true});
  }
}
/** Baixa o arquivo pelo link assinado (sem mandar o AuthToken para o armazenamento de arquivos). → Buffer */
async function baixarArquivo(link) {
  let resp;
  try { resp = await fetch(link, {redirect: 'follow', signal: AbortSignal.timeout(120000)}); }
  catch (e) { throw new ErroJms('Falha de rede ao baixar o arquivo da Central de Downloads: ' + String(e && (e.cause && e.cause.code || e.message) || e).slice(0, 120), {rede: true}); }
  if (!resp.ok) throw new ErroJms('O arquivo da Central de Downloads não abriu (HTTP ' + resp.status + ').', {recusa: true});
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length > 40 * 1024 * 1024) throw new ErroJms('O arquivo da Central de Downloads é grande demais (mais de 40 MB).', {recusa: true});
  return buf;
}


// ===================================================================================================== dados (um arquivo por dia)
/**
 * Dia na memória: {dia, versao, viagens: Map(ID → viagem {id, rota, linha, bipe}), envios: [envio], linhas: Map(ID → Map(remessa → linha)),
 * seg: Map(remessa → {c, o, e, t, f, n})}. No disco (dados/envios-AAAA-MM-DD.json), os textos repetidos (login, saca…) vão num dicionário.
 * O dia é o dia em que o envio foi feito (horário de Brasília).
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
  /** Número do próximo envio (sobe sempre, mesmo trocando de dia). */
  proximoEnvio() {
    const n = (Number(this.get('ultimoEnvio')) || 0) + 1;
    this.set('ultimoEnvio', n);
    return n;
  }
  arquivo(dia) { return path.join(this.pasta, 'envios-' + dia + '.json'); }
  existe(dia) { return this.dias.has(dia) || fs.existsSync(this.arquivo(dia)); }
  novo(dia) {
    return {dia, versao: 1, viagens: new Map(), envios: [], linhas: new Map(), seg: new Map(), textos: new Map(), sujo: false, usadoEm: Date.now(), confChave: ''};
  }
  /** Texto único na memória (o mesmo login em mil remessas ocupa uma vez só). */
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
      if (!o || o.formato !== 2 || o.dia !== dia) throw new Error('formato desconhecido');
      const dic = Array.isArray(o.dic) ? o.dic.map(s => this.unico(d, s)) : [];
      const de = i => (typeof i === 'number' && dic[i] !== undefined ? dic[i] : '');
      (o.viagens || []).forEach(v => { if (v && v.id) d.viagens.set(texto(v.id), novaViagem(v)); });
      d.envios = (o.envios || []).filter(e => e && Number(e.n) > 0).map(novoEnvio);
      Object.keys(o.linhas || {}).forEach(id => {
        const v = d.viagens.get(id);
        if (!v || !Array.isArray(o.linhas[id])) return;
        const m = new Map();
        o.linhas[id].filter(Array.isArray).forEach(a => {
          const r = texto(a[0]);
          if (r) m.set(r, novaLinha(v, {r, h: texto(a[1]), lg: de(a[2]), lo: de(a[3]), px: de(a[4]), dr: de(a[5]), en: Number(a[6]) || 0, ol: texto(a[7])}));
        });
        d.linhas.set(id, m);
      });
      Object.keys(o.seg || {}).forEach(r => {
        const a = o.seg[r];
        if (Array.isArray(a)) d.seg.set(r, {c: this.unico(d, a[0]), o: texto(a[1]), e: this.unico(d, a[2]), t: Number(a[3]) || 0, f: texto(a[4]), n: Number(a[5]) || 0});
      });
    } catch (e) {
      const ruim = arq + '.com-erro-' + Date.now();
      try { fs.renameSync(arq, ruim); } catch (e2) { /* fica */ }
      log('erro', 'O arquivo dos envios de ' + dia + ' estava com erro (' + e.message + ') e foi separado (' + path.basename(ruim) + ').');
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
    const viagens = Array.from(d.viagens.values()).map(v => ({id: v.id, rota: v.rota, linha: v.linha, criadoEm: v.criadoEm, atualizadoEm: v.atualizadoEm, bipe: v.bipe}));
    const linhas = {};
    d.linhas.forEach((m, id) => { linhas[id] = Array.from(m.values()).map(x => [x.r, x.h, i(x.lg), i(x.lo), i(x.px), i(x.dr), x.en, x.ol]); });
    const seg = {};
    d.seg.forEach((s, r) => { seg[r] = [s.c, s.o, s.e, s.t, s.f, s.n]; });
    const envios = d.envios.map(e => ({n: e.n, quando: e.quando, quandoTexto: e.quandoTexto, viagem: e.viagem, rota: e.rota, rotaAnterior: e.rotaAnterior,
      lidas: e.lidas, novas: e.novas, jaConferidas: e.jaConferidas, repetidas: e.repetidas, ignoradas: e.ignoradas, cientificas: e.cientificas,
      colunas: e.colunas, origem: e.origem, arquivo: e.arquivo, estado: e.estado, msg: e.msg, avisos: e.avisos, resultado: e.resultado, modeloEm: e.modeloEm, central: e.central, importacao: e.importacao}));
    return JSON.stringify({formato: 2, dia: d.dia, salvoEm: agoraTexto(), viagens, envios, dic, linhas, seg});
  }
  salvar(dia) {
    const d = this.dias.get(dia);
    if (!d || !d.sujo) return true;
    try {
      gravarAtomico(this.arquivo(dia), this.serializar(d));
      d.sujo = false;
      return true;
    } catch (e) { log('erro', 'Não consegui gravar os envios de ' + dia + ': ' + e.message + ' (tento de novo daqui a pouco).'); return false; }
  }
  /** Mudou algo no dia: versão nova (o painel confere de novo) e gravação em até 5 s. */
  marcar(d) {
    d.versao++;
    d.sujo = true;
    this.versaoGeral++;
    if (!this.timers.has(d.dia)) {
      const t = setTimeout(() => { this.timers.delete(d.dia); this.salvar(d.dia); }, 5000);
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
  /** Apaga os arquivos dos dias antes de "primeiro" (inclusive os "dia-…" da versão 1, de busca automática). */
  limpar(primeiro) {
    let apagados = 0;
    try {
      fs.readdirSync(this.pasta).forEach(f => {
        const m = /^(?:envios|dia)-(\d{4}-\d{2}-\d{2})\.json(\.com-erro-\d+)?$/.exec(f);
        if (m && m[1] < primeiro) {
          try { fs.unlinkSync(path.join(this.pasta, f)); apagados++; this.dias.delete(m[1]); } catch (e) { /* em uso: fica para a próxima */ }
        }
      });
    } catch (e) { /* sem pasta */ }
    if (apagados) log('info', apagados + ' arquivo(s) de dias antigos apagado(s) (guarda os últimos dias do config.json).');
  }
  diasGravados() {
    try { return fs.readdirSync(this.pasta).map(f => /^envios-(\d{4}-\d{2}-\d{2})\.json$/.exec(f)).filter(Boolean).map(m => m[1]).sort(); }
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
  return {id: texto(v.id), rota: texto(v.rota), linha: texto(v.linha), criadoEm: Number(v.criadoEm) || Date.now(), atualizadoEm: Number(v.atualizadoEm) || Date.now(),
    bipe: v.bipe && typeof v.bipe === 'object' ? {ok: !!v.bipe.ok, msg: texto(v.bipe.msg), em: Number(v.bipe.em) || 0, n: Number(v.bipe.n) || 0} : null,
    rotaIdx: [], rotaNome: '', doca: '', lt: ''};
}
function novoEnvio(e) {
  const num = k => Math.max(0, Number(e[k]) || 0);
  return {n: Number(e.n), quando: Number(e.quando) || 0, quandoTexto: texto(e.quandoTexto), viagem: texto(e.viagem), rota: texto(e.rota),
    rotaAnterior: texto(e.rotaAnterior), lidas: num('lidas'), novas: num('novas'), jaConferidas: num('jaConferidas'), repetidas: num('repetidas'),
    ignoradas: num('ignoradas'), cientificas: num('cientificas'), colunas: Array.isArray(e.colunas) ? e.colunas.map(texto) : [], origem: texto(e.origem),
    arquivo: texto(e.arquivo), estado: ['aguardando', 'consultando', 'importacao', 'pronto', 'erro'].indexOf(e.estado) >= 0 ? e.estado : 'aguardando',
    modeloEm: Number(e.modeloEm) || 0,
    importacao: e.importacao && typeof e.importacao === 'object' ? {quando: Number(e.importacao.quando) || 0, estado: texto(e.importacao.estado),
      msg: texto(e.importacao.msg), remessas: Number(e.importacao.remessas) || 0, arquivo: texto(e.importacao.arquivo)} : null,
    central: e.central && typeof e.central === 'object' ? {quando: Number(e.central.quando) || 0, msg: texto(e.central.msg)} : null,
    resultado: e.resultado && typeof e.resultado === 'object' ? {arquivo: texto(e.resultado.arquivo), quando: Number(e.resultado.quando) || 0,
      linhas: Number(e.resultado.linhas) || 0, achadas: Number(e.resultado.achadas) || 0, naoVieram: Number(e.resultado.naoVieram) || 0} : null,
    msg: texto(e.msg), avisos: Array.isArray(e.avisos) ? e.avisos.map(texto).slice(0, 20) : []};
}
/** Uma remessa enviada (todas com as mesmas propriedades: a conferência preenche as de baixo). */
function novaLinha(v, x) {
  return {v, r: x.r, h: x.h || '', lg: x.lg || '', lo: x.lo || '', px: x.px || '', dr: x.dr || '', en: x.en || 0, ol: x.ol || '',
    tu: '', tf: '', hr: -1, eq: 0, c: '', s1: '', s2: '', sk: '', st: '', dc: '', dcd: '', det: '', e: '', o: '', rn: ''};
}

// ===================================================================================================== conferência (fila de envios)
const NAO_INFORMADO = 'Não informado';

class Conferente {
  constructor(o) {
    this.jms = o.jms;
    this.armazem = o.armazem;
    this.cfg = o.cfg;
    this.temToken = o.temToken;
    this.estado = {rodando: false, etapa: 'Pronto para conferir.', progresso: null, envio: null, ultimo: null, auth: false, authMsg: '', pausaAte: 0, fila: []};
    this.fila = [];
    this.laco = null;
    this.bipes = new Map();
  }
  /** Põe o envio na fila. → promessa que termina quando a fila esvaziar. */
  pedir(dia, n) {
    if (!this.fila.some(x => x.dia === dia && x.n === n) && !(this.estado.envio && this.estado.envio.dia === dia && this.estado.envio.n === n)) this.fila.push({dia, n});
    this.estado.fila = this.fila.map(x => x.n);
    if (!this.laco) {
      this.laco = (async () => {
        try {
          while (this.fila.length) {
            const item = this.fila.shift();
            this.estado.fila = this.fila.map(x => x.n);
            try { await this.executar(item); } catch (e) { log('erro', 'Envio ' + item.n + ': ' + (e && e.stack || e)); }
          }
        } finally { this.laco = null; this.estado.fila = []; }
      })();
    }
    return this.laco;
  }
  emAndamento(dia, n) { return !!(this.estado.envio && this.estado.envio.dia === dia && this.estado.envio.n === n); }
  async executar(item) {
    const e = this.estado, a = this.armazem, d = a.pegar(item.dia, false);
    const env = d && d.envios.find(x => x.n === item.n);
    if (!env) return;
    const v = d.viagens.get(env.viagem);
    if (!v) { Object.assign(env, {estado: 'erro', msg: 'O ID de viagem do envio não foi encontrado.'}); a.marcar(d); return; }
    env.avisos = env.avisos.filter(x => !/^(Quem bipou|Sem o arquivo do JMS)/.test(x));
    // Envio pelo modelo: as remessas sem o 3 Segmentos esperam o resultado da importação do JMS (o app procura na Central de Downloads).
    const semArquivo = this.pendentesDoEnvio(d, v, item.n).length;
    if (semArquivo && env.origem === 'modelo' && Date.now() - env.quando < 24 * 3600000) {
      Object.assign(env, {estado: 'importacao', msg: ''});
      a.marcar(d);
      a.salvar(item.dia);
      if (this.aoEsperar) this.aoEsperar();
      return;
    }
    // Envio de versão antiga com remessas sem o 3 Segmentos: confere o resto e avisa.
    if (semArquivo) env.avisos.push('Sem o arquivo do JMS: ' + semArquivo + ' remessa(s) deste envio estão sem o 3 Segmentos (o resultado da importação do JMS não ' +
      'chegou). Anexe o arquivo da Central de Downloads com o mesmo ID de viagem, ou apague este envio.');
    const podeJms = this.temToken() && e.pausaAte <= Date.now();
    Object.assign(e, {rodando: true, envio: {dia: item.dia, n: item.n}, etapa: 'Envio ' + item.n + ' · conferindo…', progresso: null});
    Object.assign(env, {estado: 'consultando', msg: ''});
    a.marcar(d);
    this.jms.novaRodada();
    let ok = true, msg = '';
    const t0 = Date.now();
    try {
      const bipe = this.cfg.buscarLogin ? await this.quemBipou(d, v, env, podeJms) : '';
      Object.assign(env, {estado: 'pronto', msg: ''});
      msg = 'Envio ' + item.n + ' (ID ' + v.id + ', ' + v.rota + ') conferido' + (bipe ? ' · ' + bipe : '') + ' · ' + Math.round((Date.now() - t0) / 1000) + ' s';
    } catch (err) {
      ok = false;
      msg = String(err && err.message || err);
      Object.assign(env, {estado: 'erro', msg: msg + ' As remessas estão guardadas: clique em "Tentar de novo".'});
      log('erro', 'Envio ' + item.n + ' parou: ' + msg);
    } finally {
      a.marcar(d);
      a.salvar(item.dia);
      Object.assign(e, {rodando: false, envio: null, progresso: null, etapa: ok ? 'Pronto para conferir.' : 'O envio ' + item.n + ' parou: ' + msg});
      e.ultimo = {quando: Date.now(), dia: item.dia, n: item.n, ok, msg};
      if (ok) log('info', msg + '.');
    }
  }
  /**
   * Remessas do ID ainda sem 3 Segmentos: sem resposta nenhuma, ou "não encontrada" pela consulta automática das versões
   * antigas (f = 'nf', que não era confiável). As que não vieram no resultado da importação (f = 'nfi') não voltam.
   * Copia o 3 Segmentos que ontem já tinha.
   */
  pendentes(d, v) {
    const out = [], m = d.linhas.get(v.id);
    if (!m) return out;
    let ontem;
    m.forEach(x => {
      const s = d.seg.get(x.r);
      if (s && s.f !== 'nf') return;
      if (!s) {
        if (ontem === undefined) ontem = this.armazem.pegar(somaDias(d.dia, -1), false);
        const so = ontem && ontem.seg.get(x.r);
        if (so && !so.f) { d.seg.set(x.r, Object.assign({}, so)); return; }
      }
      out.push(x.r);
    });
    return out;
  }
  /** As pendentes que são deste envio (envios de versões antigas, sem o arquivo do JMS). */
  pendentesDoEnvio(d, v, n) {
    const m = d.linhas.get(v.id);
    return m ? this.pendentes(d, v).filter(r => { const x = m.get(r); return x && x.en === n; }) : [];
  }
  /** Quem bipou as remessas erradas sem "Digitalizado por": o bipe de carregamento da base desse ID no JMS. → resumo */
  async quemBipou(d, v, env, podeJms) {
    if (!rotas()) return '';
    conferirDia(d);
    const m = d.linhas.get(v.id);
    if (!m) return '';
    const linhas = Array.from(m.values()), faltam = linhas.filter(x => !x.lg && x.st === 'incorreta');
    if (!faltam.length) return '';
    if (!podeJms) {
      env.avisos.push('Quem bipou: sem acesso ao JMS agora (falta o AuthToken ou o JMS pediu pausa): ' + faltam.length +
        ' remessa(s) errada(s) ficam com "Não informado" por enquanto. O app procura de novo quando o AuthToken entrar (ou clique em "Tentar de novo").');
      this.armazem.marcar(d);
      return 'quem bipou: sem acesso ao JMS';
    }
    this.estado.etapa = 'Envio ' + env.n + ' · procurando quem bipou no bipe de carregamento do ID ' + v.id + '…';
    this.estado.progresso = null;
    let b;
    try { b = await this.bipeDaViagem(v, faltam.map(x => x.r)); }
    catch (err) {
      // O 3 Segmentos já está conferido: o envio não para por causa do nome de quem bipou.
      if (err && err.auth) Object.assign(this.estado, {auth: true, authMsg: err.message, authEm: Date.now()});
      if (err && err.bloqueio) this.estado.pausaAte = Date.now() + 15 * 60000;
      env.avisos.push('Quem bipou: ' + String(err && err.message || err) + ' As remessas erradas ficam com "Não informado" por enquanto ("Tentar de novo" procura de novo).');
      this.armazem.marcar(d);
      return 'quem bipou: ' + String(err && err.message || err);
    }
    v.bipe = {ok: b.ok, msg: b.msg, em: Date.now(), n: b.mapa ? b.mapa.size : 0};
    if (!b.mapa) {
      env.avisos.push('Quem bipou: ' + b.msg + '. As remessas erradas ficam com "Não informado".');
      this.armazem.marcar(d);
      return 'bipe do ID não encontrado';
    }
    let achadas = 0;
    linhas.forEach(x => {
      const i = b.mapa.get(x.r);
      if (!i) return;
      if (!x.lg && i.lg) { x.lg = this.armazem.unico(d, i.lg); x.ol = 'jms'; if (x.st === 'incorreta') achadas++; }
      if (!x.h && i.h) x.h = i.h;
      if (!x.lo && i.lo) x.lo = this.armazem.unico(d, i.lo);
      if (!x.px && i.px) x.px = this.armazem.unico(d, i.px);
      if (!x.dr && i.dr) x.dr = this.armazem.unico(d, i.dr);
    });
    const sem = faltam.length - achadas;
    if (sem > 0) env.avisos.push('Quem bipou: ' + sem + ' remessa(s) errada(s) não estão no bipe de carregamento do ' + this.cfg.nomeBase + ' deste ID no JMS (ficam com "Não informado").');
    this.armazem.marcar(d);
    return 'quem bipou: ' + achadas + ' de ' + faltam.length + ' remessas erradas achadas no bipe de carregamento';
  }
  async bipeDaViagem(v, precisa) {
    const cache = this.bipes.get(v.id), agora = Date.now();
    // O bipe guardado serve se tem todas as remessas procuradas (no máximo uma busca nova por envio: o ID pode estar carregando).
    if (cache && agora - cache.em < 10 * 60000 && precisa.every(r => cache.mapa.has(r))) return cache;
    const cfg = this.cfg;
    const ordem = /^S[A-Z]TR/i.test(v.id) || /SECUND/.test(normCab(v.linha)) ? ['secundaria', 'troncal'] : ['troncal', 'secundaria'];
    let motivo = '';
    for (const linha of ordem) {
      let regs;
      try { regs = await this.jms.registros(linha, v.id); }
      catch (err) { if (err.auth || err.bloqueio) throw err; motivo = err.message; continue; }
      if (!regs.length) continue;
      const nossa = r => texto(r.scanNetworkCode) === cfg.codigoBase || (!texto(r.scanNetworkCode) && chaveNome(r.scanNetworkName) === chaveNome(cfg.nomeBase));
      const carga = regs.find(r => nossa(r) && (texto(r.loadingTypeName) === '1' || /carreg|装车/i.test(texto(r.loadingTypeName))));
      if (!carga) { motivo = 'o ID ' + v.id + ' ainda não tem bipe de carregamento do ' + cfg.nomeBase + ' no JMS'; continue; }
      const n = Math.max(0, Number(carga.scanWaybillNum) || Number(carga.scanWaybillSingleNum) || 0);
      const lista = n > 0 ? await this.paginasBipe(linha, v.id, n) : [];
      const mapa = new Map();
      lista.forEach(x => { const a = mapa.get(x.r); if (!a || x.h > a.h) mapa.set(x.r, x); });
      const res = {ok: true, msg: '', mapa, em: Date.now()};
      this.bipes.set(v.id, res);
      if (this.bipes.size > 40) this.bipes.delete(this.bipes.keys().next().value);
      return res;
    }
    return {ok: false, msg: motivo || 'o JMS não achou o ID ' + v.id + ' (nem na troncal nem na secundária)', mapa: null};
  }
  async paginasBipe(linha, id, n) {
    const variantes = linha === 'troncal' ? ['loading'] : (this.armazem.get('remessasSecundaria') === 'unloading' ? ['unloading', 'loading'] : ['loading', 'unloading']);
    let ultimo = null;
    for (const variante of variantes) {
      try {
        const lista = [], max = Math.min(3000, Math.ceil(n / 100) + 3);
        for (let p = 1, paginas = 1; p <= paginas && p <= max; p++) {
          this.estado.etapa = 'Procurando quem bipou no ID ' + id + ': página ' + p + ' de ' + Math.max(paginas, 1) + '…';
          const r = await this.jms.remessas(linha, id, this.cfg.codigoBase, n, p, 100, variante);
          paginas = r.paginas;
          r.registros.forEach(x => {
            if (texto(x.networkCode) && texto(x.networkCode) !== this.cfg.codigoBase) return; // só o bipe da nossa base
            const remessa = remessaBase(x.billCode);
            if (remessa) lista.push({r: remessa, lg: texto(x.scanUser), h: horarioNorm(x.scanTime), lo: texto(x.packageCode), px: texto(x.nextStation), dr: texto(x.destsite)});
          });
          if (!r.registros.length) break;
        }
        if (!lista.length && variantes.length > 1) { ultimo = new Error('o JMS não devolveu as remessas do bipe (' + variante + ')'); continue; }
        if (linha === 'secundaria' && this.armazem.get('remessasSecundaria') !== variante) this.armazem.set('remessasSecundaria', variante);
        return lista;
      } catch (err) {
        if (err.auth || err.bloqueio) throw err;
        ultimo = err;
      }
    }
    throw ultimo || new Error('não consegui as remessas do bipe de carregamento');
  }
}

// ===================================================================================================== painel (filtros, cartões, gráficos, tabela)
const SITUACOES = ['incorreta', 'correta', 'fora_tabela', 'sem_segmento', 'aguardando', 'sem_rota'];
const NOME_SITUACAO = {incorreta: 'Rota errada', correta: 'Rota certa', fora_tabela: 'Código fora da tabela', sem_segmento: 'Sem 3 Segmentos',
  aguardando: 'Sem o arquivo do JMS', sem_rota: 'Rota fora da tabela'};
const ORDENS = Object.assign(Object.create(null), {dia: 'dia', envio: 'en', viagem: 'viagem', rota: 'rn', remessa: 'r', saca: 'lo', login: 'lg', horario: 'h',
  turno: 'tu', codigo: 'c', segmento: 'sk', situacao: 'st', destinoCorreto: 'dc', proxima: 'px'});
const ehOrdem = k => Object.prototype.hasOwnProperty.call(ORDENS, k);

/** Confere as remessas do dia com a tabela que valia nele (só quando o dia ou a tabela mudaram). */
function conferirDia(d) {
  const R = rotasDoDia(d.dia);
  if (!R) return;
  const chave = R.id + ':' + d.versao;
  if (d.confChave === chave) return;
  const nomes = idxs => idxs.map(i => R.lista[i].nome).join(' / ');
  const docas = idxs => idxs.map(i => R.lista[i].docas.join(', ')).filter(Boolean).join(' / ');
  const cacheParada = new Map(), envios = new Map(d.envios.map(e => [e.n, e]));
  d.viagens.forEach(v => {
    const i = rotaPorNome(R, v.rota);
    v.rotaIdx = i >= 0 ? [i] : [];
    v.rotaNome = i >= 0 ? R.lista[i].nome : v.rota;
    v.doca = i >= 0 ? R.lista[i].docas.join(', ') : '';
    const linha = normCab(i >= 0 ? R.lista[i].linha : v.linha);
    v.lt = /SECUND/.test(linha) ? 'secundaria' : /TRONCAL|PRINCIPAL/.test(linha) ? 'troncal' : '';
  });
  d.linhas.forEach(m => m.forEach(x => {
    const v = x.v;
    let caminhao = v.rotaIdx;
    if (x.px) {
      let ip = cacheParada.get(x.px);
      if (ip === undefined) { ip = rotaPorNome(R, x.px); cacheParada.set(x.px, ip); }
      if (ip >= 0 && caminhao.indexOf(ip) < 0) caminhao = caminhao.concat(ip);
    }
    const s = d.seg.get(x.r) || null, c = conferir(R, caminhao, s), env = envios.get(x.en);
    x.eq = env ? env.quando : 0;
    if (x.h) { x.tu = turnoDe(x.h); x.hr = horaDe(x.h); x.tf = 'bipe'; }
    else { const t = env ? env.quandoTexto : ''; x.tu = turnoDe(t); x.hr = horaDe(t); x.tf = 'envio'; }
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
  const envio = /^\d{1,9}$/.test(g('envio')) ? Number(g('envio')) : 0;
  return {ini, fim, aviso, linha: ['troncal', 'secundaria'].indexOf(g('linha')) >= 0 ? g('linha') : '', rota: g('rota'), correto: g('correto'),
    seg1: segNorm(g('seg1')), seg2: segNorm(g('seg2')), viagem: g('viagem').toUpperCase().replace(/\s+/g, ''), turno: ['T1', 'T2', 'T3'].indexOf(g('turno')) >= 0 ? g('turno') : '',
    login: g('login'), envio, situacao, busca: g('busca').toUpperCase(), ordem: ehOrdem(g('ordem')) ? g('ordem') : '', dir: g('dir') === 'asc' ? 'asc' : 'desc',
    pagina: Math.max(1, Math.floor(Number(g('pagina'))) || 1), tamanho};
}
/** Remessas e envios do período (dia do envio). */
function doPeriodo(armazem, f, R) {
  const dias = listaDias(f.ini, f.fim), todas = [], envios = [];
  dias.forEach(dia => {
    const d = armazem.pegar(dia, false);
    if (!d) return;
    conferirDia(d);
    d.envios.forEach(e => envios.push({dia, e}));
    d.linhas.forEach(m => m.forEach(x => todas.push({x, dia})));
  });
  return {dias, todas, envios};
}
const loginDe = x => x.lg || NAO_INFORMADO;
function passa(x, f, exceto) {
  const v = x.v;
  if (f.linha && exceto !== 'linha' && v.lt !== f.linha) return false;
  if (f.rota && exceto !== 'rota' && x.rn !== f.rota) return false;
  if (f.correto && exceto !== 'correto' && x.dc !== f.correto) return false;
  if (f.seg1 && exceto !== 'seg1' && x.s1 !== f.seg1) return false;
  if (f.seg2 && exceto !== 'seg2' && x.s2 !== f.seg2) return false;
  if (f.viagem && exceto !== 'viagem' && v.id !== f.viagem) return false;
  if (f.turno && exceto !== 'turno' && x.tu !== f.turno) return false;
  if (f.login && exceto !== 'login' && loginDe(x) !== f.login) return false;
  if (f.envio && exceto !== 'envio' && x.en !== f.envio) return false;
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
  return {dia: item.dia, envio: x.en, enviadoEm: x.eq ? agoraTexto(x.eq) : '', viagem: v.id, linha: v.lt === 'secundaria' ? 'Secundária' : v.lt === 'troncal' ? 'Troncal' : '',
    rota: x.rn, doca: v.doca, remessa: x.r, saca: x.lo, proxima: x.px, destinoRemessa: x.dr, login: loginDe(x),
    loginFonte: x.ol === 'lista' ? 'Lista enviada' : x.ol === 'jms' ? 'Bipe de carregamento (JMS)' : '', horario: x.h, turno: x.tu,
    turnoFonte: x.tf === 'bipe' ? 'Tempo de digitalização' : 'Horário do envio', codigo: x.c, segmento: x.sk, situacao: x.st,
    situacaoNome: NOME_SITUACAO[x.st] || x.st, detalhe: x.det, destinoCorreto: x.dc, docaCorreta: x.dcd, baseEntrega: x.e, ultimaOperacao: x.o};
}
function valorOrdem(item, campo) {
  if (campo === 'dia') return item.dia;
  if (campo === 'viagem') return item.x.v.id;
  if (campo === 'h') return item.x.h || (item.x.eq ? agoraTexto(item.x.eq) : '');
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
function ordenar(tab, f) {
  if (tab.length > 200000) return 'Lista com mais de 200 mil remessas: sem ordenação. Use os filtros para diminuir a lista.';
  // Sem coluna escolhida: o envio mais recente primeiro.
  const campo = f.ordem ? ORDENS[f.ordem] : 'en', sinal = f.ordem && f.dir === 'asc' ? 1 : -1;
  tab.sort((a, b) => {
    const va = valorOrdem(a, campo), vb = valorOrdem(b, campo);
    const r = (va < vb ? -1 : va > vb ? 1 : 0) * sinal;
    return r || (a.x.r < b.x.r ? -1 : a.x.r > b.x.r ? 1 : 0);
  });
  return '';
}
function envioPublico(dia, e, conta) {
  const c = conta || {total: 0, incorretas: 0, conferidas: 0, sit: {}};
  return {dia, n: e.n, quando: e.quando, quandoTexto: e.quandoTexto, viagem: e.viagem, rota: e.rota, rotaAnterior: e.rotaAnterior, lidas: e.lidas,
    novas: e.novas, jaConferidas: e.jaConferidas, repetidas: e.repetidas, ignoradas: e.ignoradas, cientificas: e.cientificas, colunas: e.colunas,
    origem: e.origem, arquivo: e.arquivo, estado: e.estado, msg: e.msg, avisos: e.avisos, resultado: e.resultado, modeloEm: e.modeloEm, central: e.central, importacao: e.importacao, remessas: c.total, incorretas: c.incorretas,
    conferidas: c.conferidas, taxa: c.conferidas ? c.incorretas / c.conferidas : 0, situacoes: c.sit};
}
function somar(conta, x) {
  conta.total++;
  conta.sit[x.st] = (conta.sit[x.st] || 0) + 1;
  if (x.st === 'incorreta') { conta.incorretas++; conta.conferidas++; } else if (x.st === 'correta') conta.conferidas++;
}
const novaConta = () => ({total: 0, incorretas: 0, conferidas: 0, sit: {}});

const MEMO = new Map();
function montarPainel(armazem, cfg, qs) {
  const R = rotas();
  const f = lerFiltros(qs, cfg);
  if (!R) return {f, semTabela: true};
  const chave = qs.toString() + '|' + armazem.versaoGeral + '|' + ROTAS.versao + '|' + hojeSp();
  const memo = MEMO.get(chave);
  if (memo) return memo;
  const p = doPeriodo(armazem, f, R);
  const base = [], op = {rota: new Map(), correto: new Map(), seg1: new Map(), seg2: new Map(), viagem: new Map(), login: new Map()};
  const sit = {}, turnos = new Map(), destinos = new Map(), segmentos = new Map(), viagens = new Map(), corretos = new Map(), logins = new Map();
  SITUACOES.forEach(s => { sit[s] = 0; });
  const viagensBase = new Set(), viagensErro = new Set(), loginsErro = new Set(), segDestino = new Map(), viagemRota = new Map(), porEnvio = new Map();
  p.todas.forEach(item => {
    const x = item.x, erro = x.st === 'incorreta';
    const ce = porEnvio.get(item.dia + '#' + x.en) || novaConta();
    porEnvio.set(item.dia + '#' + x.en, ce);
    somar(ce, x);
    if (passa(x, f, 'rota')) contar(op.rota, x.rn, erro);
    if (passa(x, f, 'correto')) contar(op.correto, x.dc, erro);
    if (passa(x, f, 'seg1')) contar(op.seg1, x.s1, erro);
    if (f.seg1 && passa(x, f, 'seg2')) contar(op.seg2, x.s2, erro);
    if (passa(x, f, 'viagem')) contar(op.viagem, x.v.id, erro);
    if (passa(x, f, 'login')) contar(op.login, loginDe(x), erro);
    if (!passa(x, f)) return;
    base.push(item);
    sit[x.st] = (sit[x.st] || 0) + 1;
    viagensBase.add(x.v.id);
    contar(turnos, x.tu, erro);
    contar(logins, loginDe(x), erro);
    contar(destinos, x.rn, erro);
    if (!erro) return;
    viagensErro.add(x.v.id);
    if (x.lg) loginsErro.add(x.lg);
    contar(segmentos, x.sk, true);
    contar(viagens, x.v.id, true);
    contar(corretos, x.dc, true);
    viagemRota.set(x.v.id, x.rn);
    const sd = segDestino.get(x.sk) || new Map();
    sd.set(x.dc, (sd.get(x.dc) || 0) + 1);
    segDestino.set(x.sk, sd);
  });
  const conferidas = sit.correta + sit.incorreta;
  const maisComum = m => { let k = '', n = -1; (m || new Map()).forEach((c, kk) => { if (c > n) { n = c; k = kk; } }); return k; };
  const envios = p.envios.filter(({e}) => (!f.viagem || e.viagem === f.viagem) && (!f.envio || e.n === f.envio) && (!f.rota || e.rota === f.rota))
    .sort((a, b) => b.e.n - a.e.n).map(({dia, e}) => envioPublico(dia, e, porEnvio.get(dia + '#' + e.n)));
  const kpis = {remessas: base.length, conferidas, incorretas: sit.incorreta, corretas: sit.correta, taxa: conferidas ? sit.incorreta / conferidas : 0,
    situacoes: sit, viagens: viagensBase.size, viagensComErro: viagensErro.size, envios: envios.length, loginsComErro: loginsErro.size, anterior: null};
  if (f.ini === f.fim && !f.viagem && !f.envio) {
    const ant = somaDias(f.ini, -1), da = armazem.existe(ant) ? armazem.pegar(ant, false) : null;
    if (da && da.envios.length) {
      conferirDia(da);
      let inc = 0, conf = 0;
      da.linhas.forEach(m => m.forEach(x => {
        if (!passa(x, f)) return;
        if (x.st === 'incorreta') { inc++; conf++; } else if (x.st === 'correta') conf++;
      }));
      kpis.anterior = {dia: ant, incorretas: inc, conferidas: conf, taxa: conf ? inc / conf : 0};
    }
  }
  const graficos = {
    logins: topo(logins, 15),
    turnos: ['T1', 'T2', 'T3'].map(t => ({k: t, n: (turnos.get(t) || {erros: 0}).erros, total: (turnos.get(t) || {n: 0}).n})),
    destinos: topo(destinos, 12),
    segmentos: topo(segmentos, 12, k => ({extra: maisComum(segDestino.get(k))})),
    viagens: topo(viagens, 12, k => ({extra: viagemRota.get(k) || ''})),
    corretos: topo(corretos, 12)
  };
  const tab = filtrarTabela(base, f);
  const avisoOrdem = ordenar(tab, f);
  const paginas = Math.max(1, Math.ceil(tab.length / f.tamanho)), pagina = Math.min(f.pagina, paginas);
  const resultado = {
    f: {ini: f.ini, fim: f.fim, aviso: f.aviso, situacao: f.situacao, pagina, tamanho: f.tamanho, ordem: f.ordem, dir: f.dir},
    opcoes: {rota: opcoes(op.rota), correto: opcoes(op.correto), seg1: opcoes(op.seg1), seg2: opcoes(op.seg2), viagem: opcoes(op.viagem, 600), login: opcoes(op.login, 600)},
    kpis, graficos, envios: envios.slice(0, 300),
    tabela: {total: tab.length, pagina, paginas, aviso: avisoOrdem, linhas: tab.slice((pagina - 1) * f.tamanho, pagina * f.tamanho).map(linhaTabela)}
  };
  MEMO.set(chave, resultado);
  if (MEMO.size > 30) MEMO.delete(MEMO.keys().next().value);
  return resultado;
}
/** Resultado de um envio: os números dele, os do ID (todos os envios do dia) e as remessas erradas do ID. */
function montarEnvio(armazem, dia, n) {
  const R = rotas(), d = diaValido(dia) ? armazem.pegar(dia, false) : null;
  const e = d && d.envios.find(x => x.n === n);
  if (!e) return null;
  if (R) conferirDia(d);
  const v = d.viagens.get(e.viagem), m = (v && d.linhas.get(v.id)) || new Map();
  const doEnvio = novaConta(), daViagem = novaConta(), erradas = [];
  m.forEach(x => {
    somar(daViagem, x);
    if (x.en === n) somar(doEnvio, x);
    if (x.st === 'incorreta') erradas.push({x, dia});
  });
  erradas.sort((a, b) => b.x.en - a.x.en || (a.x.dc < b.x.dc ? -1 : a.x.dc > b.x.dc ? 1 : 0) || (a.x.r < b.x.r ? -1 : 1));
  let faltam = 0;
  m.forEach(x => { const s0 = x.en === n && d.seg.get(x.r); if (x.en === n && (!s0 || s0.f === 'nf')) faltam++; });
  return {faltam, envio: envioPublico(dia, e, doEnvio), viagem: v ? {id: v.id, rota: v.rotaNome || v.rota, doca: v.doca, linha: v.lt, bipe: v.bipe, envios: d.envios.filter(x => x.viagem === v.id).length,
    remessas: daViagem.total, incorretas: daViagem.incorretas, conferidas: daViagem.conferidas, taxa: daViagem.conferidas ? daViagem.incorretas / daViagem.conferidas : 0,
    situacoes: daViagem.sit} : null, erradas: erradas.slice(0, 3000).map(linhaTabela), totalErradas: erradas.length};
}

const COLUNAS_CSV = [['dia', 'Dia do envio'], ['envio', 'Envio nº'], ['enviadoEm', 'Enviado em'], ['viagem', 'ID de viagem'], ['linha', 'Linha'],
  ['rota', 'Rota do ID'], ['doca', 'Doca'], ['remessa', 'Remessa'], ['situacaoNome', 'Situação'], ['destinoCorreto', 'Destino correto'],
  ['docaCorreta', 'Doca correta'], ['codigo', '3 Segmentos'], ['segmento', 'Segmento conferido'], ['login', 'Digitalizado por (quem bipou)'],
  ['loginFonte', 'De onde veio o nome'], ['turno', 'Turno'], ['horario', 'Tempo de digitalização'], ['saca', 'Número do lote (saca)'],
  ['proxima', 'Próxima parada'], ['destinoRemessa', 'Unidade de destino da remessa'], ['baseEntrega', 'Base de entrega'],
  ['ultimaOperacao', 'Horário da última operação'], ['detalhe', 'Detalhe']];
function celulaCsv(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // não vira fórmula no Excel
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
async function exportarCsv(armazem, cfg, qs, res) {
  const R = rotas(), f = lerFiltros(qs, cfg);
  if (!R) { enviarJson(res, 503, {erro: ROTAS.erro || 'Sem tabela de rotas.'}); return; }
  const p = doPeriodo(armazem, f, R);
  const tab = filtrarTabela(p.todas.filter(item => passa(item.x, f)), f);
  ordenar(tab, {ordem: 'envio', dir: 'asc'});
  const nome = 'remessas_' + (f.situacao === 'incorreta' ? 'rota_errada' : f.situacao) + '_' + f.ini + (f.fim !== f.ini ? '_a_' + f.fim : '') +
    (f.viagem ? '_' + f.viagem.replace(/[^A-Z0-9-]/g, '') : '') + (f.envio ? '_envio' + f.envio : '') + '.csv';
  res.writeHead(200, Object.assign({'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + nome + '"'}, CABECALHOS_SEGUROS));
  // Espera o navegador ler (ou fechar a conexão: aí a exportação para sem prender memória).
  const escrever = s => new Promise(ok => {
    if (res.destroyed || res.write(s)) return ok();
    const seguir = () => { res.off('drain', seguir); res.off('close', seguir); ok(); };
    res.once('drain', seguir);
    res.once('close', seguir);
  });
  await escrever('﻿' + COLUNAS_CSV.map(c => celulaCsv(c[1])).join(';') + '\r\n');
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
  fs.mkdirSync(PASTA_DADOS, {recursive: true});
  const armazem = new Armazem(PASTA_DADOS);
  const credenciais = () => credenciaisDe(cfg);
  const jms = new Jms({base: JMS_URL, credenciais, memoria: armazem, porSegundo: cfg.consultasPorSegundo});
  const conferente = new Conferente({jms, armazem, cfg, temToken: () => !!credenciais().fonte});
  let sal = armazem.get('sal');
  if (!sal) { sal = crypto.randomBytes(16).toString('hex'); armazem.set('sal', sal); }
  const marca = () => crypto.createHmac('sha256', sal).update('rre|' + cfg.senha).digest('hex');
  const liberado = req => !cfg.senha || local(req) || cookies(req).rre_sessao === marca();

  function estadoPublico() {
    const e = conferente.estado, R = rotas(), c = credenciais();
    return {versao: VERSAO, base: cfg.nomeBase, hoje: hojeSp(), agora: Date.now(), maxDiasPeriodo: cfg.maxDiasPeriodo, buscarLogin: cfg.buscarLogin,
      maxRemessasPorEnvio: cfg.maxRemessasPorEnvio, importarNoJms: cfg.importarNoJms, operador: !!armazem.get('codigoOperador'), rodando: e.rodando, etapa: e.etapa, progresso: e.progresso, envio: e.envio, fila: e.fila, ultimo: e.ultimo,
      auth: e.auth, authMsg: e.authMsg, pausaAte: e.pausaAte > Date.now() ? e.pausaAte : 0, token: c.fonte,
      rotas: {ok: !!R, erro: ROTAS.erro, avisos: R ? R.avisos : [], atualizacao: R ? R.atualizacao : {}, total: R ? R.lista.length : 0},
      avisosConfig: AVISOS_CONFIG};
  }
  /** Envios de hoje e de ontem que ficaram sem terminar (app fechado, AuthToken vencido, JMS fora): para a fila. */
  function retomar(soComErro) {
    const hoje = hojeSp();
    let n = 0;
    [somaDias(hoje, -1), hoje].forEach(dia => {
      const d = armazem.pegar(dia, false);
      if (!d) return;
      d.envios.forEach(e => {
        const v = d.viagens.get(e.viagem);
        // Envio de versão antiga parado esperando a importação: confere o que tem e avisa das que ficaram sem o arquivo do JMS.
        if (e.estado === 'pronto' && v && !e.avisos.some(a => /^Sem o arquivo do JMS/.test(a)) && conferente.pendentesDoEnvio(d, v, e.n).length) e.estado = 'aguardando';
        // Ficou sem "quem bipou" por falta de acesso ao JMS: procura de novo (AuthToken novo, app reaberto).
        if (e.estado === 'pronto' && !soComErro && e.avisos.some(a => /^Quem bipou: (sem acesso ao JMS|.*AuthToken)/.test(a))) e.estado = 'aguardando';
        if (e.estado === 'pronto' || (soComErro && e.estado !== 'erro')) return;
        conferente.pedir(dia, e.n).catch(err => log('erro', 'Fila: ' + err.message));
        n++;
      });
    });
    return n;
  }
  /**
   * Novo envio: ID de viagem + rota + um arquivo do JMS:
   *  - o MODELO da importação (运单号导入查询模板, só as remessas): o envio guarda as remessas e espera o resultado da
   *    "Consultas por importação" feita no JMS com esse mesmo arquivo; o app acha o resultado na Central de Downloads sozinho;
   *  - o arquivo da Central de Downloads (寄件运单导入查询导出…, com o 3 Segmentos): confere na hora. Se as remessas dele são
   *    de envios do mesmo ID que esperam o resultado, completa esses envios (sem criar outro).
   * Nada é pesquisado remessa por remessa no JMS. → resposta para a tela
   */
  function receberEnvio(b) {
    const R = rotas();
    if (!R) return {status: 503, corpo: {ok: false, erro: ROTAS.erro || 'Sem tabela de rotas (rotas.json).'}};
    const id = celula(b.viagem).toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9][A-Z0-9_-]{3,39}$/.test(id)) return {status: 400, corpo: {ok: false, erro: 'Digite o ID de viagem (ex.: DKGX26112900051 ou SRTR22606546911).'}};
    const i = rotaPorNome(R, b.rota);
    if (i < 0) return {status: 400, corpo: {ok: false, erro: 'Escolha a rota do ID na lista (tabela de rotas do SC).'}};
    if (!b.arquivo) return {status: 400, corpo: {ok: false, erro: 'Anexe o arquivo do JMS: o modelo com as remessas (运单号导入查询模板) ou o arquivo da Central de Downloads.'}};
    let r = null, lista = null;
    try {
      const buf = Buffer.from(String(b.arquivo), 'base64');
      if (buf.length > 15 * 1024 * 1024) return {status: 400, corpo: {ok: false, erro: 'Arquivo grande demais (máximo 15 MB).'}};
      try { r = lerResultadoJms(buf); }
      catch (semSegmentos) {
        lista = remessasDoArquivo(buf);
        if (!lista.itens.length) {
          throw new Error(lista.cientificas ? 'O Excel cortou ' + lista.cientificas + ' número(s) de remessa (ex.: 8,88003E+14): formate a coluna como Texto, cole as remessas de novo e salve.'
            : 'Nenhuma remessa nesse arquivo. Anexe o modelo com as remessas na coluna "运单号Número de pedido JMS" ou o arquivo da Central de Downloads. ' +
              String(semSegmentos.message || '').replace(/^.*?(Começo da planilha:)/, '$1'));
        }
      }
    } catch (e) { return {status: 400, corpo: {ok: false, erro: e.message}}; }
    const itens = r ? Array.from(r.mapa.keys()) : lista.itens;
    if (itens.length > cfg.maxRemessasPorEnvio) {
      return {status: 400, corpo: {ok: false, erro: 'São ' + itens.length + ' remessas: o máximo por envio é ' + cfg.maxRemessasPorEnvio + ' (config.json, "maxRemessasPorEnvio").'}};
    }
    const dia = hojeSp(), d = armazem.pegar(dia, true), rotaNome = R.lista[i].nome, agora = Date.now(), avisos = [];
    const nomeArquivo = celula(b.nomeArquivo).slice(0, 120);
    let v = d.viagens.get(id), rotaAnterior = '';
    // Arquivo da Central com as remessas de envios deste ID que esperam o resultado: completa esses envios.
    if (r && v && chaveNome(v.rota) === chaveNome(rotaNome)) {
      const m0 = d.linhas.get(id) || new Map();
      if (itens.every(w => m0.has(w))) {
        const esperando = d.envios.filter(e => e.viagem === id && e.estado !== 'consultando' && conferente.pendentesDoEnvio(d, v, e.n).some(w => r.mapa.has(w)));
        if (esperando.length) {
          const msgs = esperando.map(e => { const a = aplicarResultado(dia, d, e, v, r, nomeArquivo || 'arquivo enviado'); return a.msg || a.erro; });
          return {status: 200, corpo: {ok: true, dia, n: esperando[esperando.length - 1].n, viagem: id, rota: rotaNome, modo: 'completou', lidas: itens.length, msg: msgs.join(' ')}};
        }
      }
    }
    if (!v) {
      v = novaViagem({id, rota: rotaNome, linha: R.lista[i].linha, criadoEm: agora, atualizadoEm: agora});
      d.viagens.set(id, v);
    } else if (chaveNome(v.rota) !== chaveNome(rotaNome)) {
      rotaAnterior = v.rota;
      avisos.push('O ID ' + id + ' estava com a rota ' + v.rota + ': agora todas as remessas dele são conferidas com ' + rotaNome + '.');
      Object.assign(v, {rota: rotaNome, linha: R.lista[i].linha});
    }
    v.atualizadoEm = agora;
    const n = armazem.proximoEnvio(), m = d.linhas.get(id) || new Map();
    d.linhas.set(id, m);
    let novas = 0, ja = 0;
    const completadas = new Set();
    itens.forEach(w => {
      if (r) {
        // O 3 Segmentos do arquivo vale para a remessa no dia todo; as que estavam sem ele (outros envios) são completadas.
        const s0 = d.seg.get(w), x = r.mapa.get(w);
        if (!s0 || s0.f === 'nf') completadas.add(w);
        d.seg.set(w, {c: armazem.unico(d, x.c), o: x.o, e: armazem.unico(d, x.e), t: agora, f: '', n: 0});
      }
      if (m.has(w)) { ja++; return; }
      m.set(w, novaLinha(v, {r: w, en: n}));
      novas++;
    });
    if (ja) avisos.push(ja + ' remessa(s) já tinham sido enviadas para este ID hoje: contam uma vez só.');
    if (r && r.semCodigo) avisos.push(r.semCodigo + ' remessa(s) vieram sem o 3 Segmentos no arquivo do JMS (ficam como "Sem 3 Segmentos").');
    if (lista && lista.cientificas) avisos.push('O Excel cortou ' + lista.cientificas + ' número(s) (ex.: 8,88003E+14) e essas remessas ficaram de fora: formate a coluna como Texto e envie de novo.');
    const env = novoEnvio({n, quando: agora, quandoTexto: agoraTexto(agora), viagem: id, rota: rotaNome, rotaAnterior, lidas: itens.length, novas, jaConferidas: ja,
      repetidas: r ? Math.max(0, r.linhas - itens.length) : lista.repetidas, cientificas: lista ? lista.cientificas : 0, origem: r ? 'arquivo' : 'modelo',
      arquivo: nomeArquivo, estado: 'aguardando', msg: '', avisos,
      resultado: r ? {arquivo: nomeArquivo, quando: agora, linhas: r.linhas, achadas: itens.length, naoVieram: 0} : null});
    d.envios.push(env);
    armazem.marcar(d);
    armazem.salvar(dia);
    const faltam = r ? 0 : conferente.pendentesDoEnvio(d, v, n).length;
    log('info', 'Envio ' + n + ': ID ' + id + ' · ' + rotaNome + ' · ' + (r ? 'arquivo da Central com ' : 'modelo com ') + itens.length + ' remessas (' + novas + ' novas' +
      (ja ? ', ' + ja + ' já enviadas' : '') + (r && r.semCodigo ? ', ' + r.semCodigo + ' sem 3 Segmentos' : '') + (faltam ? ', ' + faltam + ' esperando o resultado da importação' : '') + ').');
    conferente.pedir(dia, n).catch(e => log('erro', 'Fila: ' + e.message));
    reconferirTocados(dia, d, completadas, env);
    return {status: 200, corpo: {ok: true, dia, n, viagem: id, rota: rotaNome, modo: r ? 'resultado' : 'modelo', faltam, lidas: itens.length, novas, jaConferidas: ja,
      repetidas: env.repetidas, semCodigo: r ? r.semCodigo : 0, avisos}};
  }
  /** Outros envios do dia que tinham remessas sem o 3 Segmentos e agora têm: conferidos de novo. */
  function reconferirTocados(dia, d, completadas, exceto) {
    if (!completadas.size) return;
    d.envios.forEach(o => {
      if (o === exceto || conferente.emAndamento(dia, o.n)) return;
      const mo = d.linhas.get(o.viagem);
      if (!mo) return;
      for (const w of completadas) {
        const x = mo.get(w);
        if (x && x.en === o.n) { o.estado = 'aguardando'; conferente.pedir(dia, o.n).catch(e => log('erro', 'Fila: ' + e.message)); return; }
      }
    });
  }
  /** Resultado da importação (Central de Downloads ou anexado) num envio que espera: 3 Segmentos das remessas e conferência. → {ok, msg|erro} */
  function aplicarResultado(dia, d, e, v, r, nomeArquivo) {
    const n = e.n, pend = conferente.pendentesDoEnvio(d, v, n), doDia = new Set();
    d.linhas.forEach(m => m.forEach((x, w) => doDia.add(w)));
    const achadas = pend.filter(w => r.mapa.has(w)).length;
    let aplicadas = 0;
    r.mapa.forEach((s, w) => { if (doDia.has(w)) aplicadas++; });
    if (pend.length ? !achadas : !aplicadas) {
      return {ok: false, erro: pend.length ? 'Nenhuma das ' + pend.length + ' remessas que faltam no envio nº ' + n + ' está nesse arquivo (' + r.linhas +
        ' remessas). Confira se é o resultado da importação deste envio.' : 'Nenhuma remessa enviada hoje está nesse arquivo.'};
    }
    const agora = Date.now(), completadas = new Set();
    r.mapa.forEach((s, w) => {
      if (!doDia.has(w)) return;
      const s0 = d.seg.get(w);
      if (!s0 || s0.f === 'nf') completadas.add(w);
      d.seg.set(w, {c: armazem.unico(d, s.c), o: s.o, e: armazem.unico(d, s.e), t: agora, f: '', n: 0});
    });
    // As que faltavam e não vieram: o JMS não achou (só quando o arquivo é deste envio, com a maioria delas).
    const naoVieram = pend.filter(w => !r.mapa.has(w));
    if (achadas >= pend.length / 2) naoVieram.forEach(w => { const a0 = d.seg.get(w); d.seg.set(w, {c: '', o: '', e: '', t: agora, f: 'nfi', n: (a0 && a0.n || 0) + 1}); });
    e.resultado = {arquivo: nomeArquivo, quando: agora, linhas: r.linhas, achadas, naoVieram: naoVieram.length};
    e.avisos = e.avisos.filter(x => !/^Resultado do JMS/.test(x));
    if (naoVieram.length) e.avisos.push('Resultado do JMS: ' + naoVieram.length + ' remessa(s) deste envio não vieram no arquivo' +
      (achadas >= pend.length / 2 ? ' (ficam como "Sem 3 Segmentos").' : '. Confira se o arquivo é o deste envio.'));
    Object.assign(e, {estado: 'aguardando', msg: ''});
    armazem.marcar(d);
    armazem.salvar(dia);
    log('info', 'Envio ' + n + ': resultado da importação do JMS lido (' + r.linhas + ' remessas no arquivo, ' + achadas + ' do envio, ' + aplicadas + ' do dia).');
    conferente.pedir(dia, n).catch(err => log('erro', 'Fila: ' + err.message));
    reconferirTocados(dia, d, completadas, e);
    return {ok: true, achadas, naoVieram: naoVieram.length, aplicadas, linhas: r.linhas,
      msg: 'Resultado do JMS lido: ' + achadas + ' remessa(s) do envio nº ' + n + ' com o 3 Segmentos' + (naoVieram.length ? ', ' + naoVieram.length + ' não vieram' : '') + '.'};
  }

  /**
   * Procura o resultado da importação do envio na Central de Downloads: os arquivos WAYBILL_IMPORT_QUERY_EXPORT (寄件运单导入查询导出)
   * com Estado "Sucesso" das últimas horas. Baixa cada um que ainda não olhou e usa o que tiver as remessas que faltam no envio
   * (a planilha pode ter sido feita pelo app ou pela pessoa, antes ou depois do envio). → {ok, msg}
   */
  const vistosCentral = new Map();
  async function buscarCentral(dia, d, e, v) {
    const agora = Date.now(), operador = armazem.get('codigoOperador') || '';
    const desde = Math.max(Math.min(e.quando || agora, e.modeloEm || agora) - 6 * 3600000, agora - 24 * 3600000), iniTexto = agoraTexto(desde);
    const chave = dia + '#' + e.n, ja = vistosCentral.get(chave) || new Set();
    vistosCentral.set(chave, ja);
    const aviso = msg => { e.central = {quando: Date.now(), msg}; armazem.marcar(d); return {ok: false, msg}; };
    const regs = [];
    try {
      jms.novaRodada();
      for (let p = 1; p <= 3; p++) {
        const pg = await jms.exportacoes(operador, iniTexto, agoraTexto(agora + 5 * 60000), p);
        regs.push(...pg.registros);
        if (p >= pg.paginas || !pg.registros.length) break;
      }
    } catch (err) {
      if (err && err.auth) Object.assign(conferente.estado, {auth: true, authMsg: err.message, authEm: Date.now()});
      if (err && err.bloqueio) conferente.estado.pausaAte = Date.now() + 15 * 60000;
      return aviso('Central de Downloads: ' + err.message + (operador ? '' : ' Se continuar, informe o código do seu usuário do JMS em Configurações.'));
    }
    const daImportacao = regs.filter(x => (texto(x.modelType) === 'WAYBILL_IMPORT_QUERY_EXPORT' || /导入查询导出/.test(texto(x.modelName) + texto(x.jobName))) &&
      (!texto(x.createTime) || texto(x.createTime) >= iniTexto)).sort((a, b) => (texto(a.createTime) < texto(b.createTime) ? 1 : -1));
    const erros = [];
    for (const x of daImportacao.filter(y => String(y.statusType) === '1' && texto(y.fileUrl) && !ja.has(texto(y.id) || texto(y.fileUrl)))) {
      const idx = texto(x.id) || texto(x.fileUrl);
      let r;
      try { r = lerResultadoJms(await baixarArquivo(await jms.linkArquivo(texto(x.fileUrl)))); }
      catch (err) {
        if (err && (err.auth || err.bloqueio)) return aviso('Central de Downloads: ' + err.message);
        if (err && err.rede) { erros.push(texto(x.jobName) + ': ' + err.message); continue; } // tenta de novo na próxima volta
        ja.add(idx);
        erros.push(texto(x.jobName) + ': ' + err.message);
        log('aviso', 'Central de Downloads (' + texto(x.jobName) + '): ' + err.message);
        continue;
      }
      ja.add(idx);
      const a = aplicarResultado(dia, d, e, v, r, texto(x.jobName) || 'Central de Downloads');
      if (a.ok) {
        // Aprende o código do usuário pelo nome do arquivo ("…-0201xxxxSPE.xlsx"), para as próximas buscas virem só dele.
        const cod = /-([A-Z0-9]{4,20})\.(xlsx|csv|zip)$/i.exec(texto(x.fileUrl));
        if (!operador && cod) { armazem.set('codigoOperador', cod[1].toUpperCase()); log('info', 'Código do usuário do JMS aprendido pelo arquivo da Central de Downloads: ' + cod[1].toUpperCase() + '.'); }
        e.central = {quando: Date.now(), msg: 'Resultado achado na Central de Downloads (' + texto(x.jobName) + ').'};
        armazem.marcar(d);
        log('info', 'Envio ' + e.n + ': resultado achado na Central de Downloads (' + texto(x.jobName) + ').');
        return {ok: true, msg: a.msg + ' (Central de Downloads: ' + texto(x.jobName) + ')'};
      }
    }
    const gerando = daImportacao.filter(y => String(y.statusType) === '0').length;
    const outros = daImportacao.filter(y => ['0', '1'].indexOf(String(y.statusType)) < 0).length;
    const prontos = daImportacao.filter(y => String(y.statusType) === '1').length;
    const visto = regs.length + ' arquivo(s) na Central de Downloads desde ' + iniTexto.slice(11, 16) + (operador ? ' (usuário ' + operador + ')' : '') + ', ' +
      daImportacao.length + ' da importação';
    return aviso(erros.length ? 'Não consegui ler ' + erros.length + ' arquivo(s) da importação: ' + erros.slice(0, 2).join(' | ')
      : gerando ? 'A Central de Downloads ainda está gerando ' + gerando + ' arquivo(s) da importação: o app olha de novo em instantes. (' + visto + ')'
        : outros ? outros + ' arquivo(s) da importação na Central de Downloads sem "Sucesso" (veja o Estado no JMS). (' + visto + ')'
          : prontos ? 'Os arquivos da importação na Central de Downloads não têm as remessas que faltam neste envio. (' + visto + ')'
            : (regs.length || operador) && e.importacao && e.importacao.estado === 'ok' ? 'O app fez a importação no JMS; o resultado ainda não apareceu na Central de Downloads: o app olha de novo em instantes. (' + visto + ')'
            : regs.length || operador ? 'Nenhum arquivo da importação na Central de Downloads ainda: no JMS, faça o upload deste modelo e a Confirmação de importação. (' + visto + ')'
              : 'A Central de Downloads veio vazia. Se você já fez a importação, informe o código do seu usuário do JMS em Configurações (ex.: o final do nome do arquivo exportado, …-0201xxxxSPE).');
  }
  /**
   * Faz no JMS a "Consultas por importação" das remessas do envio que ainda estão sem o 3 Segmentos: planilha modelo →
   * uploadFile → grava no link assinado → importQuery (Confirmação de importação). O resultado sai na Central de Downloads,
   * onde o app procura em seguida. → {ok, msg}
   */
  async function importarNoJms(dia, d, e, v) {
    const pend = conferente.pendentesDoEnvio(d, v, e.n).slice(0, LIMITE_ENVIO), agora = Date.now();
    if (!pend.length) return {ok: false, msg: 'Nenhuma remessa deste envio espera o resultado.'};
    const nome = '运单号导入查询模板-envio' + e.n + '-' + agoraTexto(agora).slice(11).replace(/\D/g, '') + '.xlsx';
    const fim = (estado, msg) => {
      e.importacao = {quando: agora, estado, msg, remessas: pend.length, arquivo: nome};
      armazem.marcar(d);
      armazem.salvar(dia);
      return {ok: estado === 'ok', msg};
    };
    fim('enviando', 'Enviando a planilha com ' + pend.length + ' remessa(s) ao JMS…');
    try {
      jms.novaRodada();
      const buf = escreverModelo(pend);
      const up = await jms.pedirUpload(nome, buf.length);
      await enviarArquivo(up.url, buf, up.contentType);
      const resp = await jms.importarConsulta(up.path);
      e.modeloEm = Date.now(); // a Central de Downloads é olhada por mais 6 h
      log('info', 'Envio ' + e.n + ': planilha com ' + pend.length + ' remessas importada no JMS (Consultas por importação: ' + (resp || 'ok') + ').');
      return fim('ok', 'Importação feita no JMS às ' + agoraTexto(Date.now()).slice(11, 16) + ' (' + pend.length + ' remessa(s)). O resultado sai na Central de Downloads em instantes.');
    } catch (err) {
      if (err && err.auth) Object.assign(conferente.estado, {auth: true, authMsg: err.message, authEm: Date.now()});
      if (err && err.bloqueio) conferente.estado.pausaAte = Date.now() + 15 * 60000;
      log('aviso', 'Envio ' + e.n + ': a importação no JMS não foi feita: ' + (err && err.message || err));
      return fim('erro', 'Não consegui fazer a importação no JMS: ' + String(err && err.message || err) +
        ' Clique em "Importar no JMS de novo", ou faça a importação no JMS com o modelo (o app acha o resultado do mesmo jeito).');
    }
  }
  /** Envios do modelo que esperam o resultado da importação (com remessas sem 3 Segmentos), de hoje e de ontem. */
  function enviosEsperando() {
    const hoje = hojeSp(), out = [];
    [somaDias(hoje, -1), hoje].forEach(dia => {
      const d = armazem.pegar(dia, false);
      if (!d) return;
      d.envios.forEach(e => {
        const v = d.viagens.get(e.viagem);
        if (v && e.estado === 'importacao' && conferente.pendentesDoEnvio(d, v, e.n).length) out.push({dia, d, e, v});
      });
    });
    return out;
  }
  // De tempos em tempos (e logo depois de um envio do modelo), os envios que esperam procuram o resultado na Central de Downloads:
  // por 6 h depois do envio ou do último "Procurar agora".
  let buscandoCentral = false;
  async function rodadaCentral() {
    const ce = conferente.estado;
    // AuthToken recusado: tenta de novo a cada 5 min (o do DashMaster pode ter sido trocado lá).
    if (buscandoCentral || !credenciais().fonte || (ce.auth && Date.now() - (ce.authEm || 0) < 5 * 60000) || ce.pausaAte > Date.now()) return;
    buscandoCentral = true;
    try {
      for (const x of enviosEsperando()) {
        if (Date.now() - Math.max(x.e.quando || 0, x.e.modeloEm || 0) > 6 * 3600000 || conferente.emAndamento(x.dia, x.e.n)) continue;
        const authAntes = conferente.estado.authEm || 0;
        // Primeira vez: o app mesmo faz a importação no JMS (uma vez por envio; de novo só pelo botão).
        if (cfg.importarNoJms && !x.e.importacao && x.e.origem === 'modelo') {
          await importarNoJms(x.dia, x.d, x.e, x.v);
          if (conferente.estado.auth && (conferente.estado.authEm || 0) !== authAntes) return;
        }
        await buscarCentral(x.dia, x.d, x.e, x.v);
        armazem.salvar(x.dia);
        if (conferente.estado.auth && (conferente.estado.authEm || 0) !== authAntes) return;
        if (conferente.estado.auth && conferente.estado.authEm === authAntes) Object.assign(conferente.estado, {auth: false, authMsg: ''}); // voltou a funcionar
      }
    } catch (err) { log('erro', 'Central de Downloads: ' + (err && err.stack || err)); }
    finally { buscandoCentral = false; }
  }
  const timerCentral = setInterval(rodadaCentral, Math.max(1, Number(process.env.RRE_CENTRAL_SEGUNDOS) || 30) * 1000);
  timerCentral.unref();
  conferente.aoEsperar = () => setTimeout(() => { rodadaCentral().catch(() => {}); }, 300);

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

    if (rota === '/api/conferir' && metodo === 'POST') {
      const r = receberEnvio(await lerCorpo(req, 18 * 1024 * 1024));
      return enviarJson(res, r.status, r.corpo);
    }
    if (rota === '/api/envio') {
      const dia = texto(url.searchParams.get('dia')), n = Number(url.searchParams.get('n'));
      if (metodo === 'GET') {
        const r = Number.isInteger(n) && n > 0 ? montarEnvio(armazem, dia, n) : null;
        return r ? enviarJson(res, 200, Object.assign({estado: estadoPublico()}, r)) : enviarJson(res, 404, {ok: false, erro: 'Envio não encontrado.'});
      }
      const d = diaValido(dia) ? armazem.pegar(dia, false) : null, e = d && d.envios.find(x => x.n === n);
      if (!e) return enviarJson(res, 404, {ok: false, erro: 'Envio não encontrado.'});
      if (metodo === 'DELETE') {
        if (conferente.emAndamento(dia, n)) return enviarJson(res, 409, {ok: false, erro: 'O envio ' + n + ' está sendo consultado agora: espere terminar.'});
        conferente.fila = conferente.fila.filter(x => !(x.dia === dia && x.n === n));
        const m = d.linhas.get(e.viagem);
        let tiradas = 0;
        if (m) m.forEach((x, r) => { if (x.en === n) { m.delete(r); tiradas++; } });
        d.envios = d.envios.filter(x => x !== e);
        if ((!m || !m.size) && !d.envios.some(x => x.viagem === e.viagem)) { d.viagens.delete(e.viagem); d.linhas.delete(e.viagem); }
        armazem.marcar(d);
        armazem.salvar(dia);
        log('info', 'Envio ' + n + ' apagado (ID ' + e.viagem + ', ' + tiradas + ' remessas).');
        return enviarJson(res, 200, {ok: true, msg: 'Envio ' + n + ' apagado (' + tiradas + ' remessas).'});
      }
      if (metodo === 'POST') {
        const b = await lerCorpo(req, 4096);
        if (b.acao === 'importar') {
          if (!credenciais().fonte) return enviarJson(res, 200, {ok: false, erro: 'Falta o AuthToken do JMS (Configurações).'});
          if (conferente.emAndamento(dia, n) || buscandoCentral) return enviarJson(res, 409, {ok: false, erro: 'O app está falando com o JMS agora: espere uns segundos e tente de novo.'});
          const v = d.viagens.get(e.viagem);
          if (!v || !conferente.pendentesDoEnvio(d, v, n).length) return enviarJson(res, 200, {ok: false, erro: 'Este envio não espera o resultado da importação.'});
          if (e.importacao && e.importacao.estado === 'enviando' && Date.now() - e.importacao.quando < 3 * 60000) return enviarJson(res, 409, {ok: false, erro: 'A importação deste envio está sendo feita agora.'});
          e.estado = 'importacao';
          buscandoCentral = true;
          let r;
          try { r = await importarNoJms(dia, d, e, v); } finally { buscandoCentral = false; }
          if (r.ok) conferente.aoEsperar();
          return enviarJson(res, 200, r.ok ? r : {ok: false, erro: r.msg});
        }
        if (b.acao === 'central') {
          if (!credenciais().fonte) return enviarJson(res, 200, {ok: false, erro: 'Falta o AuthToken do JMS para olhar a Central de Downloads (Configurações). Ou baixe o arquivo lá e anexe aqui.'});
          if (conferente.emAndamento(dia, n)) return enviarJson(res, 409, {ok: false, erro: 'O envio ' + n + ' está sendo conferido agora: espere terminar.'});
          const v = d.viagens.get(e.viagem);
          if (!v || !conferente.pendentesDoEnvio(d, v, n).length) return enviarJson(res, 200, {ok: false, erro: 'Este envio não espera o resultado da importação.'});
          Object.assign(e, {estado: 'importacao', modeloEm: Date.now()}); // procura de novo por mais 6 h
          const r = await buscarCentral(dia, d, e, v);
          armazem.salvar(dia);
          return enviarJson(res, 200, r.ok ? r : {ok: false, erro: r.msg});
        }
        if (conferente.emAndamento(dia, n)) return enviarJson(res, 200, {ok: true, msg: 'O envio ' + n + ' já está sendo conferido.'});
        Object.assign(e, {estado: 'aguardando', msg: ''});
        armazem.marcar(d);
        conferente.pedir(dia, n).catch(err => log('erro', 'Fila: ' + err.message));
        return enviarJson(res, 200, {ok: true, msg: 'Conferindo o envio ' + n + ' de novo.'});
      }
    }
    if (rota === '/api/operador' && metodo === 'POST') {
      const b = await lerCorpo(req, 2048), c = celula(b.codigo).toUpperCase().replace(/\s+/g, '');
      if (c && !/^[A-Z0-9_-]{3,30}$/.test(c)) return enviarJson(res, 400, {ok: false, erro: 'Código inválido (só letras e números, ex.: 0201xxxxSPE).'});
      armazem.set('codigoOperador', c);
      log('info', c ? 'Código do usuário do JMS salvo (Central de Downloads).' : 'Código do usuário do JMS apagado.');
      if (c) conferente.aoEsperar();
      return enviarJson(res, 200, {ok: true, msg: c ? 'Código salvo.' : 'Código apagado.'});
    }
    return rotearResto(req, res, url, rota, metodo);
  }

  async function rotearResto(req, res, url, rota, metodo) {
    if (rota === '/api/painel' && metodo === 'GET') {
      const p = montarPainel(armazem, cfg, url.searchParams);
      if (p.semTabela) return enviarJson(res, 200, {estado: estadoPublico(), semTabela: true});
      return enviarJson(res, 200, Object.assign({estado: estadoPublico()}, p));
    }
    if (rota === '/api/exportar' && metodo === 'GET') return exportarCsv(armazem, cfg, url.searchParams, res);
    if (rota === '/api/rotas' && metodo === 'GET') {
      const R = rotas();
      return enviarJson(res, 200, {erro: ROTAS.erro, atualizacao: R ? R.atualizacao : {}, avisos: R ? R.avisos : [], duplos: R ? Array.from(R.duplos) : [],
        valeDesde: R ? R.desde : '', anteriores: ROTAS.anteriores.map(t => ({desde: t.desde, troncal: t.atualizacao.troncal, secundaria: t.atualizacao.secundaria})),
        rotas: R ? R.lista.map(r => ({nome: r.nome, linha: r.linha, esteira: r.esteira, docas: r.docas.join(', '), obs: r.obs.join(' · '), primeiro: r.primeiro,
          segundo: Object.keys(r.segundo).map(k => ({c1: k, c2: r.segundo[k]}))})) : []});
    }
    if (rota === '/api/estado' && metodo === 'GET') return enviarJson(res, 200, {estado: estadoPublico()});
    if (rota === '/api/config' && metodo === 'GET') {
      const c = credenciais();
      return enviarJson(res, 200, {local: local(req), codigoOperador: armazem.get('codigoOperador') || '', token: {fonte: c.fonte, proprio: !!tokenProprio(), dashmaster: !!credenciaisDashmaster(cfg)},
        registro: local(req) ? REGISTRO.slice(-60) : [], diasGravados: armazem.diasGravados(), estado: estadoPublico()});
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
        jms.novaRodada();
        // Teste na Info de carga e descarga (a consulta de "quem bipou"), com um ID que não existe: só interessa se o JMS aceita o AuthToken.
        try { await jms.registros('troncal', 'TESTE00000000'); }
        catch (err) { if (err && (err.auth || err.rede || err.bloqueio)) throw err; }
        Object.assign(conferente.estado, {auth: false, authMsg: ''});
        const n = retomar(false);
        return enviarJson(res, 200, {ok: true, msg: 'AuthToken salvo e aceito pelo JMS.' + (n ? ' Conferindo ' + n + ' envio(s) que estavam esperando.' : '')});
      } catch (e) {
        return enviarJson(res, 200, {ok: false, salvo: true, erro: 'AuthToken salvo, mas o teste no JMS falhou: ' + e.message});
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
  servidor.requestTimeout = 180000;
  return {servidor, armazem, conferente, jms, credenciais, retomar};
}

// ===================================================================================================== início
function iniciar() {
  fs.mkdirSync(PASTA_DADOS, {recursive: true});
  const cfg = lerConfig();
  log('info', 'J&T · Conferência de remessas na rota errada · ' + cfg.nomeBase + ' · versão ' + VERSAO);
  AVISOS_CONFIG.forEach(a => log('aviso', a));
  rotas();
  const app = criarApp(cfg);
  const {servidor, armazem} = app;
  const manutencao = setInterval(() => {
    const hoje = hojeSp();
    try {
      armazem.aliviar([hoje, somaDias(hoje, -1)]);
      if (new Date().getMinutes() === 7) armazem.limpar(somaDias(hoje, -(cfg.diasGuardados - 1)));
    } catch (e) { log('erro', 'Manutenção: ' + e.message); }
  }, 60000);
  manutencao.unref();

  servidor.on('error', e => {
    if (e.code === 'EADDRINUSE') log('erro', 'A porta ' + cfg.porta + ' já está em uso: o app já está aberto em outra janela (ou mude "porta" no config.json).');
    else log('erro', 'O servidor não abriu: ' + e.message);
    process.exitCode = 1;
    setTimeout(() => process.exit(1), 300);
  });
  servidor.listen(cfg.porta, cfg.escutar, () => {
    log('info', 'Painel no ar: http://localhost:' + cfg.porta);
    if (!app.credenciais().fonte) log('aviso', 'Falta o AuthToken do JMS: abra o painel neste computador › Configurações.');
    armazem.limpar(somaDias(hojeSp(), -(cfg.diasGuardados - 1)));
    const n = app.retomar(false);
    if (n) log('info', n + ' envio(s) sem terminar voltaram para a fila.');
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
  escolherTabela, somaDias, listaDias, diaValido, hojeSp, limparToken, celulaCsv, paginaJms, q, horarioNorm, lerXlsx, lerResultadoJms, remessasDoArquivo,
  CABECALHO_MODELO, CABECALHOS_MODELO, LIMITE_ENVIO, SITUACOES, NOME_SITUACAO};
