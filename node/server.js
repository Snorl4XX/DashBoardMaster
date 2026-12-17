#!/usr/bin/env node
'use strict';
/**
 * J&T DashMaster — servidor Node.js (no lugar do Google Apps Script, sem cota diária).
 * Uso: node server.js   (ou iniciar.bat no Windows). Configuração em node/config.json.
 */
process.env.TZ = 'America/Sao_Paulo';

/**
 * Erro que impede o painel de abrir. Pelo atalho do Windows (node.exe server.js), a janela fecharia na hora, sem dar para
 * ler o motivo: ali ela fica aberta (até o X ou 30 min). Pelo iniciar.bat (DASHMASTER_SEM_PAUSA) e fora do Windows, sai na hora.
 */
function stopOnError(message, log) {
  if (log) log('erro', message);
  else console.error('[erro] ' + message);
  if (process.platform === 'win32' && process.stdout.isTTY && !process.env.DASHMASTER_SEM_PAUSA) {
    console.error('\nO painel NÃO está no ar. Tire um print desta janela para pedir ajuda (sem o AuthToken).\n' +
      'Esta janela fica aberta para você ler: feche no X.');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30 * 60000);
  }
  process.exit(1);
}

const [MAJOR, MINOR] = process.versions.node.split('.').map(Number);
if (MAJOR < 22 || (MAJOR === 22 && MINOR < 13)) {
  stopOnError('Este servidor precisa do Node.js 22.13 ou mais novo (você tem ' + process.version + ').\n' +
    'Baixe a versão LTS em https://nodejs.org e rode de novo.');
}
require('./lib/quiet');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {loadConfig} = require('./lib/config');
const {makeLogger} = require('./lib/log');
const {GasRuntime} = require('./lib/gas');
const {Pool} = require('./lib/pool');
const {Auth, isLocal, viaTunnel} = require('./lib/auth');
const pages = require('./lib/pages');
const importar = require('./lib/importar');
const {safeId} = require('./lib/drive');
const SERVER_VERSION = require('./package.json').version;

// ------------------------------------------------------------------ início
let cfg;
try { cfg = loadConfig(); } catch (e) { stopOnError('Não consegui iniciar: ' + (e && e.message || e)); }
const log = makeLogger(cfg.dataDir);
let main;
try {
  main = new GasRuntime(cfg);
  const setup = main.bootstrap();
  if (setup) log('info', 'Banco criado em ' + cfg.dbFile);
} catch (e) {
  stopOnError('Não consegui iniciar: ' + (e && e.stack || e), log);
}
const props = main.props();
// V4.40: painel que saiu do principal (Sem Movimentação): traz do banco do principal, no mesmo computador, os dias já salvos
// (uma vez) e o AuthToken do JMS (na 1ª vez e sempre que for trocado lá). config.json / padrao.json: "importarDoPrincipal".
if (cfg.importarDoPrincipal) {
  try {
    const r = importar.importDays(cfg, main.db, log);
    if (r.pulado && !/já importado|desligado/.test(r.pulado)) log('info', 'Dias do painel principal: ' + r.pulado + '.');
  } catch (e) { log('aviso', 'Não consegui trazer os dias do painel principal: ' + String(e && e.message || e).slice(0, 200)); }
  importar.syncToken(cfg, main.db, log);
  setInterval(() => importar.syncToken(cfg, main.db, log), 10 * 60000).unref();
}
const web = new Pool(cfg, cfg.trabalhadores, 'painel', main.db, log);
const jobs = new Pool(cfg, 1, 'fila', main.db, log);
const auth = new Auth(cfg);

// Textos do painel que falam do Apps Script: na versão Node.js, apontam para a tela Configurações.
const NODE_TEXT = [
  // V4.29: token vencido → a página /token do mesmo link (qualquer um da equipe troca; o painel testa no JMS antes de salvar).
  [/e atualizar JMS_AUTHTOKEN nas Propriedades do script/g, 'e colar na página /token deste mesmo link (ou em Configurações)'],
  [/并在脚本属性中更新 JMS_AUTHTOKEN/g, '并粘贴到本链接的 /token 页面（或设置页面）'],
  [/O responsável deve abrir o Apps Script, executar setupProject e iniciar a importação com startFullHistory\./g,
    'O responsável deve abrir Configurações (endereço /config no computador do servidor), cadastrar o AuthToken do JMS e clicar em Baixar histórico.'],
  [/请管理员在 Apps Script 中运行 setupProject，并用 startFullHistory 开始导入。/g, '请管理员打开设置页面（服务器上的 /config），填写 JMS AuthToken 并开始导入历史数据。'],
  [/nas Propriedades do script/g, 'em Configurações (/config)'],
  [/Propriedades do script/g, 'Configurações (/config)'],
  [/no editor do Apps Script/g, 'em Configurações → Executar função (/config)'],
  [/pelo botão ▶ Executar do editor/g, 'em Configurações → Executar função'],
  [/请在 Apps Script 编辑器中运行/g, '请在设置页面 (/config) 运行'],
  [/Apps Script 编辑器/g, '设置页面 (/config)'],
  [/'Abrir no Drive'/g, "'Baixar arquivo'"],
  [/'在 Drive 中打开'/g, "'下载文件'"],
  [/detalhes arquivados no Google Drive/g, 'detalhes arquivados neste servidor'],
  [/明细存档于 Google Drive/g, '明细存档于本服务器'],
  [/Para não estourar a cota do Google \(~500 mil remessas por dia\)/g, 'Para a página não ficar pesada (~500 mil remessas por dia)'],
  [/为避免超出 Google 配额（每天约50万票）/g, '为避免页面过重（每天约50万票）']
];
function nodeText(s) { let out = String(s); NODE_TEXT.forEach(([re, to]) => { out = out.replace(re, to); }); return out; }

// google.script.run do navegador → POST api/run neste servidor (o Client.html não muda).
const POLYFILL = `<script>
(function () {
  function runner(ok, fail) {
    return new Proxy({}, {get: function (_, name) {
      if (name === 'withSuccessHandler') return function (fn) { return runner(fn, fail); };
      if (name === 'withFailureHandler') return function (fn) { return runner(ok, fn); };
      if (name === 'withUserObject') return function () { return runner(ok, fail); };
      if (typeof name !== 'string') return undefined;
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var onFail = function (e) { if (fail) fail(e); else if (window.console) console.error(e); };
        fetch('api/run', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({fn: name, args: args})})
          .then(function (r) {
            if (r.status === 401) throw new Error('Sessão expirada: recarregue a página e entre com a senha.');
            return r.json().catch(function () { throw new Error('Resposta inválida do servidor (HTTP ' + r.status + ').'); });
          })
          .then(function (j) { done(j, 0); })
          .catch(function (e) { onFail(e instanceof Error ? e : new Error(String(e))); });
        // Chamada demorada: o servidor responde {pendente} e a página pergunta de novo até ter o resultado.
        function done(j, falhas) {
          if (j && j.ok && j.pendente) { wait(j.pendente, falhas); return; }
          if (j && j.ok) { if (ok) ok(j.result); } else onFail(new Error(j && j.error || 'Erro no servidor.'));
        }
        function wait(id, falhas) {
          fetch('api/resultado?id=' + encodeURIComponent(id), {credentials: 'same-origin', cache: 'no-store'})
            .then(function (r) {
              if (r.status === 401) throw new Error('Sessão expirada: recarregue a página e entre com a senha.');
              if (r.status >= 500) throw Object.assign(new Error('O painel demorou para responder (HTTP ' + r.status + ').'), {retry: true});
              return r.json();
            })
            .then(function (j) { done(j, 0); })
            .catch(function (e) {
              if (e && e.retry && falhas < 5) setTimeout(function () { wait(id, falhas + 1); }, 3000);
              else onFail(e instanceof Error ? e : new Error(String(e)));
            });
        }
      };
    }});
  }
  window.google = window.google || {};
  window.google.script = {run: runner(null, null), host: {close: function () {}, setHeight: function () {}, setWidth: function () {}}};
  window.__PLATAFORMA__ = 'node';
})();
</script>`;

// ------------------------------------------------------------------ funções liberadas
const ALLOW = {stamp: '', names: new Set()};
/** Só as funções que a página chama (call('…') no Client.html) podem ser chamadas pela rede. */
function allowed(fn) {
  const file = path.join(cfg.codeDir, 'Client.html');
  let stamp = '';
  try { stamp = String(fs.statSync(file).mtimeMs); } catch (e) { /* sem arquivo */ }
  if (stamp !== ALLOW.stamp) {
    ALLOW.stamp = stamp;
    ALLOW.names = new Set();
    try {
      const re = /call\('([A-Za-z0-9]+)'/g, text = fs.readFileSync(file, 'utf8');
      let m;
      while ((m = re.exec(text))) ALLOW.names.add(m[1]);
    } catch (e) { /* nenhuma */ }
  }
  return typeof fn === 'string' && !/_$/.test(fn) && ALLOW.names.has(fn);
}

const FN_HELP = {
  diagnosticarConexaoJms: 'testa o AuthToken e as rotas do JMS',
  diagnosticoCompleto: 'situação geral: fila, erros e cobertura',
  startFullHistory: 'baixa o histórico desde a data inicial',
  processSyncQueue: 'roda a fila de downloads agora',
  syncHourly: 'revalida os últimos dias e roda a fila',
  retryFailedJobs: 'tenta de novo os downloads com erro',
  retomarImportacao: 'retoma downloads parados',
  getSyncStatus: 'contagem da fila',
  diagnosticarDashboard: 'confere os números do painel',
  diagnosticarTodosOsErros: 'lista os erros recentes',
  diagnosticarViagensSCDC: 'SC → DC: ID de viagem de saída (data opcional)',
  diagnosticarLotes: 'Fluxo de Lotes (data opcional)',
  diagnosticarAvaria: 'Avaria (data opcional)',
  diagnosticarSemMovimentacao: 'Sem Movimentação',
  diagnosticarSorter: 'Produção do Sorter: endereço, Sorter A/B e os números de hoje',
  testarFeishu: 'Bot do Feishu: manda agora a última hora para todos os grupos (ou a hora do parâmetro, ex.: "16" = 16:00 às 16:59 de hoje)',
  testarFeishuTurno: 'Bot do fechamento do turno: manda agora o último turno que fechou no grupo principal (ou o do parâmetro: "T1", "T2", "T3" ou "2026-11-24 T2")',
  baixarHistoricoAvaria: 'Avaria: baixa o histórico agora',
  testarPlanilhasFeishu: 'Eficiência: lê as duas planilhas da matriz no Feishu e mostra as abas, as categorias e os últimos dias (sem tokens)',
  statusPlanilhasFeishu: 'Eficiência: situação da conta do Feishu conectada (sem tokens)',
  desconectarFeishu: 'Eficiência: apaga o acesso da conta do Feishu guardado no painel (os dias já lidos continuam)',
  testarBaseFeishu: 'Eficiência: o mesmo que testarPlanilhasFeishu (nome antigo)',
  diagnosticarEficiencia: 'Eficiência: um dia — volume do JMS, números das planilhas da matriz e a eficiência que vale (data opcional, padrão ontem)',
  testProjectInstallation: 'confere se os arquivos do painel carregaram'
};
function publicFunctions() {
  try { main.maybeReload(); } catch (e) { /* arquivo com erro: segue com a versão carregada */ }
  const names = new Set();
  const re = /^function ([A-Za-z0-9]+)\s*\(/gm;
  let m;
  while ((m = re.exec(main.source))) if (!/_$/.test(m[1]) && m[1] !== 'doGet' && m[1] !== 'doPost' && m[1] !== 'include') names.add(m[1]);
  const first = Object.keys(FN_HELP).filter(n => names.has(n));
  const rest = Array.from(names).filter(n => !FN_HELP[n]).sort();
  return first.concat(rest).map(n => ({nome: n, desc: FN_HELP[n] || ''}));
}
function panelVersion() { const m = String(main.source).match(/VERSION:\s*'([^']+)'/); return m ? m[1] : '?'; }
/**
 * V4.35: a Eficiência SP GRU também vai no pacote principal (Config.gs → PACOTE_PAINEIS_: so ou mais com "efficiency"). Com ela, a
 * tela Configurações pede a base do Feishu (App ID, App Secret e link), como no pacote próprio da Eficiência (padrao.json).
 */
function pacoteTemEficiencia() {
  const m = /^const PACOTE_PAINEIS_ = (\{[^\n]*\});$/m.exec(String(main.source));
  if (!m) return false;
  const campo = k => { const x = new RegExp('\\b' + k + ":\\s*'([^']*)'").exec(m[1]); return x ? x[1] : ''; };
  return (campo('so') + ',' + campo('mais')).split(/[\s,;]+/).indexOf('efficiency') >= 0;
}

// ------------------------------------------------------------------ agendador (os gatilhos do Apps Script)
const sched = {pending: [], running: null, startedAt: 0, last: {}, lastSummary: '', lastLogged: ''};
function enqueue(name) {
  if (sched.running === name || sched.pending.indexOf(name) >= 0) return;
  sched.pending.push(name);
  kick();
}
function kick() {
  if (sched.running || !sched.pending.length) return;
  const name = sched.pending.shift();
  sched.running = name;
  sched.startedAt = Date.now();
  jobs.run({fn: name, args: []}, {timeoutMs: name === 'processSyncQueue' ? 10 * 60000 : 20 * 60000}).then(out => {
    let r = null;
    try { r = JSON.parse(out.json); } catch (e) { /* sem resumo */ }
    const w = r && r.worker ? r.worker : r;
    const summary = w ? ['done', 'failed', 'partial', 'waiting', 'paused'].filter(k => Number(w[k]) > 0).map(k => k + '=' + w[k]).join(' ') : '';
    sched.lastSummary = summary || (w && w.idle ? 'nada na fila' : w && w.busy ? 'outra execução em andamento' : 'ok');
    // Na janela: o que baixou, ou quando a situação muda (ex.: fila pausada sem AuthToken aparece uma vez, não a cada minuto).
    const worked = w && ['done', 'failed', 'partial'].some(k => Number(w[k]) > 0);
    if (name !== 'processSyncQueue' || worked || (summary && summary !== sched.lastLogged)) {
      log('info', name + ': ' + (summary || 'ok') + ' (' + Math.round(out.ms / 1000) + ' s, ' + (out.fetches || 0) + ' consultas ao JMS)' +
        (w && Number(w.paused) > 0 && !worked ? ' · fila pausada: confira o AuthToken em Configurações' : ''));
    }
    if (name === 'processSyncQueue') sched.lastLogged = summary;
  }).catch(e => {
    sched.lastSummary = 'erro: ' + String(e.message).slice(0, 200);
    log('erro', name + ': ' + nodeText(e.message));
  }).then(() => {
    sched.last[name] = Date.now();
    sched.running = null;
    kick();
  });
}
function hourKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() + ' ' + d.getHours(); }
function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function clock() {
  const now = new Date();
  // De hora em hora (minuto 5 em diante): revalida os 3 últimos dias e roda a fila.
  if (now.getMinutes() >= 5 && props.getProperty('NODE_ULTIMA_HORA') !== hourKey(now)) {
    props.setProperty('NODE_ULTIMA_HORA', hourKey(now));
    enqueue('syncHourly');
  }
  // Todo dia às 7h: auditoria do dia anterior.
  if (now.getHours() >= 7 && props.getProperty('NODE_ULTIMA_AUDITORIA') !== dayKey(now)) {
    props.setProperty('NODE_ULTIMA_AUDITORIA', dayKey(now));
    enqueue('auditYesterday');
  }
}
if (cfg.agendador !== false) {
  setTimeout(() => enqueue('processSyncQueue'), 3000);
  setInterval(() => enqueue('processSyncQueue'), cfg.filaCadaSegundos * 1000);
  setInterval(clock, 30000);
  setTimeout(clock, 8000);
}

// ------------------------------------------------------------------ HTTP
function send(res, code, body, headers) {
  const h = Object.assign({'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'SAMEORIGIN'}, headers || {});
  res.writeHead(code, h);
  res.end(body);
}
function sendJson(res, code, obj) { send(res, code, JSON.stringify(obj), {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}); }
function sendHtml(req, res, code, html, extra) {
  // V4.21.5: painel num caminho do link (ex.: /lotes): os endereços relativos da página (api/run, entrar…) ficam dentro dele.
  if (req.jtBaseHref) {
    const tag = '<base href="' + req.jtBaseHref + '">';
    html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + tag) : tag + html;
  }
  const body = Buffer.from(html, 'utf8');
  const headers = Object.assign({'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}, extra || {});
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) && body.length > 2048) {
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
    send(res, code, zlib.gzipSync(body, {level: 6}), headers);
  } else send(res, code, body, headers);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Pedido grande demais.'), {status: 413})); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  if (!/application\/json/i.test(String(req.headers['content-type'] || ''))) throw Object.assign(new Error('Envie JSON.'), {status: 415});
  const text = await readBody(req, 20 * 1024 * 1024);
  try { return text ? JSON.parse(text) : {}; } catch (e) { throw Object.assign(new Error('JSON inválido.'), {status: 400}); }
}
async function readForm(req) { return Object.fromEntries(new URLSearchParams(await readBody(req, 64 * 1024))); }
function baseUrl(req) {
  // Pelo Netlify, os links de arquivo (relatórios) ficam no endereço do Netlify. V4.21.5: com o caminho do painel (ex.: /lotes).
  if (req.headers.origin && sameOrigin(req)) {
    try { return new URL(String(req.headers.origin)).origin + (req.jtBase || ''); } catch (e) { /* segue abaixo */ }
  }
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
  return proto + '://' + String(req.headers['x-forwarded-host'] || req.headers.host || ('localhost:' + cfg.porta)).split(',')[0].trim() + (req.jtBase || '');
}
/**
 * POST de outro site (CSRF): o navegador manda Origin; tem que ser este mesmo painel. Pelo link público, o túnel pode trocar
 * o Host por localhost: valem também o endereço original que ele informa (X-Forwarded-Host) e o "linkPublico" do config.json.
 */
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  let host;
  try { host = new URL(o).host.toLowerCase(); } catch (e) { return false; }
  const first = v => String(v || '').split(',')[0].trim().toLowerCase();
  const ok = [first(req.headers.host), first(req.headers['x-forwarded-host'])];
  [cfg.linkPublico, cfg.linkNetlify].forEach(link => {
    if (link) { try { ok.push(new URL(link).host.toLowerCase()); } catch (e) { /* link inválido no config */ } }
  });
  return ok.some(h => h && h === host);
}
/** Mensagem de "origem não permitida": pelo Netlify sem o linkNetlify no config.json, diz o que fazer. */
function originError(req) {
  let host = '';
  try { host = new URL(String(req.headers.origin || '')).host.toLowerCase(); } catch (e) { /* sem Origin */ }
  return /\.netlify\.app$/.test(host)
    ? 'Origem não permitida: coloque "linkNetlify": "https://' + host + '" no config.json e abra o painel de novo (feche a janela preta e abra o atalho DashMaster).'
    : 'Origem não permitida.';
}
/**
 * Endereço de quem tenta a senha (limite de tentativas). Direto da rede: o do próprio socket. Pelo túnel (socket local):
 * o que o túnel informa — o último da lista X-Forwarded-For é o que ele acrescentou (o começo pode ter sido forjado).
 */
function clientIp(req) {
  const a = String(req.socket.remoteAddress || '');
  if (a !== '127.0.0.1' && a !== '::1' && a !== '::ffff:127.0.0.1') return a;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  return String(req.headers['cf-connecting-ip'] || xff[xff.length - 1] || a);
}
function isSecure(req) { return String(req.headers['x-forwarded-proto'] || '').indexOf('https') === 0 || !!req.socket.encrypted; }
function safeBack(v, def) { const s = String(v || ''); return /^\/(?!\/)[^\s]*$/.test(s) ? s : def; }

function addresses() {
  const out = [cfg.linkNetlify, cfg.linkPublico].filter(Boolean).concat(['http://localhost:' + cfg.porta]);
  if (cfg.host === '127.0.0.1' || cfg.host === 'localhost') return out;
  Object.values(os.networkInterfaces()).forEach(list => (list || []).forEach(a => {
    if (a.family === 'IPv4' && !a.internal) out.push('http://' + a.address + ':' + cfg.porta);
  }));
  return out;
}

function maskProp(k, v) {
  // V4.23: o webhook do bot do Feishu e o segredo também (quem tem o endereço manda mensagem no grupo).
  const secret = /^JMS_(AUTHTOKEN|COOKIE|AUTHORIZATION)$/.test(k) || /TOKEN|COOKIE|SENHA|SECRET|PASSWORD|AUTHORIZATION|WEBHOOK|SEGREDO/i.test(k);
  const interna = !USER_PROP.test(k);
  if (secret) return {k, v: '•••••• (' + String(v).length + ' caracteres)', secret: true, interna};
  const s = String(v);
  return {k, v: s.length > 400 ? s.slice(0, 400) + '… (' + s.length + ' caracteres)' : s, secret: false, interna};
}
const INTERNAL_PROPS = ['DB_SPREADSHEET_ID', 'DATA_FOLDER_ID', 'REPORT_FOLDER_ID', 'PLATAFORMA'];
/** Propriedades de configuração (as que o LEIA_PRIMEIRO/DIAGNOSTICO mandam ajustar); o resto é controle interno do painel. */
const USER_PROP = /^(JMS_|DATA_START_DATE$|ATUALIZACAO_MIN$|DETAIL_|DASHBOARD_MAX_ROWS$|MAX_CLIENT_ROWS$|GROUPED_CLIENT_ROWS$|EXPEDICAO_IDS_|DOCKS_|PAGE_SIZE$|ARRIVAL_CAP$|[A-Z_]+_MIN_POR_DIA$|SORTER_URL$|SORTER_TROCA_[A-Z]$|FEISHU_(WEBHOOK|SEGREDO)(_[2-5])?$|FEISHU_TURNO_(WEBHOOK|SEGREDO)$|FEISHU_(MINUTO|ESPERA|TURNO_MINUTO)$|FEISHU_(APP_ID|APP_SECRET|BASE_LINK|LINK_PRESENCA|LINK_EFICIENCIA)$|EF_(AGENT|SITE)_CODE$)/;

/**
 * V4.36: login com a conta do Feishu (planilhas da Eficiência). /config/feishu/entrar manda para o login oficial do Feishu;
 * /config/feishu/retorno recebe o código e o painel guarda o acesso da conta (somente leitura). O "state" (aleatório, 10 min)
 * garante que o retorno é do login começado aqui.
 */
const FEISHU_STATES = new Map();
async function feishuLogin(req, res, p, url) {
  const B = req.jtBase || '', agora = Date.now();
  for (const [k, v] of FEISHU_STATES) if (v.ate < agora) FEISHU_STATES.delete(k);
  const erro = (msg, retorno) => sendHtml(req, res, 200, pages.feishuErroPage({erro: msg, retorno: retorno, voltar: B + '/config'}));
  if (p === '/config/feishu/entrar') {
    const state = require('crypto').randomBytes(16).toString('hex'), retorno = baseUrl(req) + '/config/feishu/retorno';
    if (FEISHU_STATES.size > 50) FEISHU_STATES.clear();
    FEISHU_STATES.set(state, {retorno, ate: agora + 10 * 60000});
    try {
      const out = await web.run({fn: 'efLoginUrl_', args: [retorno, state]}, {timeoutMs: 60000, baseUrl: baseUrl(req)});
      send(res, 302, '', {Location: JSON.parse(out.json)});
    } catch (e) { erro(nodeText(e.message), retorno); }
    return;
  }
  const state = String(url.searchParams.get('state') || ''), st = FEISHU_STATES.get(state);
  if (!st) { erro('O login do Feishu expirou ou não começou neste painel. Volte e clique em "Entrar com o Feishu" de novo.'); return; }
  FEISHU_STATES.delete(state);
  const code = String(url.searchParams.get('code') || '');
  if (!code) {
    erro(url.searchParams.get('error') === 'access_denied' ? 'O acesso não foi autorizado na tela do Feishu.' : 'O Feishu não devolveu o código do login.', st.retorno);
    return;
  }
  try {
    const out = await web.run({fn: 'efConectar_', args: [code, st.retorno]}, {timeoutMs: 60000, baseUrl: baseUrl(req)});
    const r = JSON.parse(out.json) || {};
    log('info', 'Conta do Feishu conectada pela tela Configurações (planilhas da Eficiência, somente leitura).');
    const faltam = (r.faltamPermissoes || []).join(',');
    send(res, 303, '', {Location: B + '/config?feishu=ok' + (faltam ? '&faltam=' + encodeURIComponent(faltam) : '')});
  } catch (e) { erro(nodeText(e.message), st.retorno); }
}

async function configApi(req, res, name) {
  if (name === 'estado' && req.method === 'GET') {
    const all = props.getProperties();
    let fila = null, filaTexto = '';
    try {
      const out = await web.run({fn: 'getSyncStatus', args: []}, {timeoutMs: 60000, baseUrl: baseUrl(req)});
      fila = JSON.parse(out.json);
      const c = fila && (fila.counts || fila.jobs || fila) || {};
      const parts = ['PENDING', 'RUNNING', 'ERROR', 'DONE'].filter(k => Number(c[k]) > 0)
        .map(k => ({PENDING: 'pendentes', RUNNING: 'rodando', ERROR: 'com erro', DONE: 'concluídos'}[k] + ': ' + c[k]));
      filaTexto = parts.join(' · ') || 'vazia';
    } catch (e) { filaTexto = 'indisponível (' + String(e.message).slice(0, 80) + ')'; }
    const last = sched.last.processSyncQueue;
    sendJson(res, 200, {
      ok: true, versaoPainel: panelVersion(), versaoServidor: SERVER_VERSION, token: !!all.JMS_AUTHTOKEN, semJms: !!cfg.semJms,
      senhaPainel: !!cfg.senha, senhaConfig: !!cfg.senhaConfig, linkPublico: cfg.linkPublico, linkNetlify: cfg.linkNetlify,
      trocaTokenPeloLink: tokenPageOn() && !cfg.semJms,
      dataInicial: all.DATA_START_DATE || '', fila, filaTexto,
      agendador: {rodando: sched.running, pendentes: sched.pending.slice(),
        ultima: last ? new Date(last).toLocaleString('pt-BR') + ' · ' + sched.lastSummary : ''},
      enderecos: addresses(),
      props: Object.keys(all).sort().filter(k => INTERNAL_PROPS.indexOf(k) < 0).map(k => maskProp(k, all[k])),
      funcoes: publicFunctions()
    });
    return;
  }
  if (req.method !== 'POST') { sendJson(res, 405, {ok: false, error: 'Use POST.'}); return; }
  const body = await readJson(req);
  if (name === 'propriedade') {
    const k = String(body.k || '').trim(), v = body.v === undefined || body.v === null ? '' : String(body.v);
    if (!/^[A-Za-z0-9_.-]{1,100}$/.test(k)) { sendJson(res, 400, {ok: false, error: 'Nome de propriedade inválido.'}); return; }
    if (INTERNAL_PROPS.indexOf(k) >= 0) { sendJson(res, 400, {ok: false, error: k + ' é interna da versão Node.js e não pode ser trocada aqui.'}); return; }
    props.setProperty(k, v);
    log('info', 'Propriedade ' + k + ' alterada em Configurações.');
    sendJson(res, 200, {ok: true});
    return;
  }
  if (name === 'remover') {
    const k = String(body.k || '');
    if (INTERNAL_PROPS.indexOf(k) >= 0) { sendJson(res, 400, {ok: false, error: k + ' é interna e não pode ser removida.'}); return; }
    props.deleteProperty(k);
    log('info', 'Propriedade ' + k + ' removida em Configurações.');
    sendJson(res, 200, {ok: true});
    return;
  }
  if (name === 'credenciais') {
    const tok = String(body.authToken || '').trim(), cookie = String(body.cookie || '').trim();
    if (tok) props.setProperty('JMS_AUTHTOKEN', tok);
    if (cookie) props.setProperty('JMS_COOKIE', cookie);
    log('info', 'Credenciais do JMS atualizadas em Configurações' + (tok ? ' (AuthToken)' : '') + (cookie ? ' (Cookie)' : '') + '.');
    setTimeout(() => enqueue('processSyncQueue'), 1000);
    sendJson(res, 200, {ok: true});
    return;
  }
  if (name === 'executar') {
    const fn = String(body.fn || '');
    if (!publicFunctions().some(f => f.nome === fn)) { sendJson(res, 400, {ok: false, error: 'Função não encontrada: ' + fn}); return; }
    const args = Array.isArray(body.args) ? body.args : [];
    log('info', 'Executando ' + fn + ' pela tela Configurações.');
    try {
      const out = await web.run({fn, args}, {timeoutMs: 15 * 60000, baseUrl: baseUrl(req)});
      sendJson(res, 200, {ok: true, result: JSON.parse(out.json), logs: (out.logs || []).map(nodeText), ms: out.ms});
    } catch (e) {
      sendJson(res, 200, {ok: false, error: nodeText(e.message), logs: e.logs || []});
    }
    return;
  }
  sendJson(res, 404, {ok: false, error: 'Não encontrado.'});
}

// ------------------------------------------------------------------ página /token (V4.29)
// Pedido "colocar a config dele como link compartilhável": a equipe troca o AuthToken pelo link público, como no Monitor de
// Recebimento. Só troca o AuthToken (Configurações continua só neste computador ou com "senhaConfig"). Se o painel tem senha,
// a página pede a mesma senha do painel. O token só é salvo se o JMS aceitar. "trocaTokenPeloLink": false desliga a página.
const tokenPageOn = () => cfg.trocaTokenPeloLink !== false;
/** O que a pessoa colou: o valor, "authtoken: valor", entre aspas ou o JSON {"authToken": "..."} → o token (ou erro). */
function tokenFromText(text) {
  let s = String(text || '').trim();
  if (!s) throw new Error('Cole o AuthToken do JMS.');
  if (s.charAt(0) === '{') {
    let o;
    try { o = JSON.parse(s); } catch (e) { throw new Error('O texto começa com { mas não é um JSON válido.'); }
    const k = o && typeof o === 'object' ? Object.keys(o).find(x => /^auth-?token$/i.test(x)) : '';
    if (!k || !o[k]) throw new Error('O JSON não tem o authToken.');
    s = String(o[k]);
  }
  s = s.replace(/^["'`]+|["'`]+$/g, '').replace(/^(auth-?token|token)\s*[:=]\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
  if (!/^[\x21-\x7e]{8,4000}$/.test(s)) throw new Error('Isso não parece um AuthToken. Copie só o valor (sem espaços).');
  return s;
}
/** Testa o AuthToken numa consulta pequena ao JMS (Consulta de Viagens, 1 registro). '' = o JMS aceitou; senão, o motivo. */
async function testTokenOnJms(token) {
  const all = props.getProperties(), hoje = new Date().toLocaleDateString('en-CA', {timeZone: 'America/Sao_Paulo'});
  const q = new URLSearchParams({current: '1', size: '1', shipmentState: '4', endCode: '30001', startDateTime: hoje + ' 00:00:00',
    endDateTime: hoje + ' 23:59:59', searchType: 'manage'});
  const url = (cfg.jmsUrl || 'https://gw.jtjms-br.com').replace(/\/+$/, '') + '/transportation/tmsShipment/page?' + q;
  const headers = {Accept: 'application/json, text/plain, */*', Lang: all.JMS_LANG || 'PT', Langtype: all.JMS_LANGTYPE || 'PT',
    Timezone: all.JMS_TIMEZONE || 'GMT-0300', AuthToken: token};
  let r;
  try { r = await fetch(url, {headers, redirect: 'manual', signal: AbortSignal.timeout(20000)}); }
  catch (e) { return 'Não consegui falar com o JMS agora (internet do computador do painel?). Tente de novo em alguns minutos.'; }
  if (r.status !== 200) return 'O JMS não aceitou esse AuthToken (HTTP ' + r.status + '). Pegue um novo no JMS.';
  let body;
  try { body = await r.json(); } catch (e) { return 'O JMS não aceitou esse AuthToken. Pegue um novo no JMS.'; }
  const code = body && body.code !== undefined && body.code !== null ? Number(body.code) : 1;
  const payload = (body && (body.data != null ? body.data : body.result != null ? body.result : body)) || {};
  const rows = Array.isArray(payload) ? payload : payload.records || payload.rows || payload.list;
  return (code === 1 || code === 200) && Array.isArray(rows) ? '' : 'O JMS não aceitou esse AuthToken (sessão vencida ou token errado). Pegue um novo no JMS.';
}
async function tokenApi(req, res, name) {
  // Só a própria página manda este cabeçalho (outro site aberto no navegador não consegue).
  if (req.headers['x-dashmaster-token'] !== '1') { sendJson(res, 403, {ok: false, error: 'Pedido sem o cabeçalho da página.'}); return; }
  if (!tokenPageOn() || cfg.semJms) { sendJson(res, 403, {ok: false, error: 'A troca do AuthToken pelo link está desligada.'}); return; }
  if (name === 'estado' && req.method === 'GET') {
    const last = sched.last.processSyncQueue;
    sendJson(res, 200, {ok: true, token: !!props.getProperty('JMS_AUTHTOKEN'), rodando: !!sched.running,
      ultima: last ? new Date(last).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}) : ''});
    return;
  }
  if (name === 'salvar' && req.method === 'POST') {
    if (!sameOrigin(req)) { sendJson(res, 403, {ok: false, error: 'Origem não permitida.'}); return; }
    if (!auth.allowAttempt('token:' + clientIp(req))) { sendJson(res, 429, {ok: false, error: 'Muitas tentativas. Espere 1 minuto.'}); return; }
    const body = await readJson(req);
    let tok;
    try { tok = tokenFromText(body.texto); } catch (e) { sendJson(res, 200, {ok: false, error: e.message}); return; }
    const recusa = await testTokenOnJms(tok);
    if (recusa) { log('aviso', 'Página /token: AuthToken recusado pelo JMS, nada mudou.'); sendJson(res, 200, {ok: false, error: recusa}); return; }
    props.setProperty('JMS_AUTHTOKEN', tok);
    log('info', 'AuthToken do JMS trocado pela página /token (aceito pelo JMS).');
    setTimeout(() => enqueue('processSyncQueue'), 1000);
    sendJson(res, 200, {ok: true});
    return;
  }
  sendJson(res, 404, {ok: false, error: 'Não encontrado.'});
}

// ------------------------------------------------------------------ chamadas demoradas
// O Netlify (e outros proxies) cortam a resposta em ~30 s, mas "Atualizar" pode levar minutos. Depois de esperaApiMs sem
// terminar, a página recebe {pendente: id} e pergunta de novo em /api/resultado (cada pergunta espera mais um pouco).
const PENDING = new Map();
const PENDING_TTL = 15 * 60000;
async function answerOrWait(res, job, id) {
  let timer;
  const wait = new Promise(resolve => { timer = setTimeout(() => resolve(null), cfg.esperaApiMs); });
  const r = await Promise.race([job, wait]);
  clearTimeout(timer);
  if (r) {
    if (id) PENDING.delete(id);
    if (r.ok) send(res, 200, '{"ok":true,"result":' + r.json + '}', {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
    else sendJson(res, 200, {ok: false, error: r.error});
    return;
  }
  if (!id) {
    id = require('crypto').randomBytes(16).toString('hex');
    PENDING.set(id, {id, job, exp: Date.now() + PENDING_TTL});
    PENDING.forEach((v, k) => { if (v.exp < Date.now()) PENDING.delete(k); });
  }
  sendJson(res, 202, {ok: true, pendente: id});
}

/** V4.21.5: cookie do painel com nome próprio quando ele fica num caminho (ex.: jt_painel_lotes), para não brigar com o principal. */
const SCOPE_SUFFIX = cfg.caminho ? cfg.caminho.replace(/[^A-Za-z0-9]/g, '_') : '';
const PANEL_SCOPE = 'painel' + SCOPE_SUFFIX;
const CONFIG_SCOPE = 'config' + SCOPE_SUFFIX;

async function handle(req, res) {
  let url = new URL(req.url, 'http://localhost');
  // V4.21.5: painel num caminho do link público (config "caminho", ex.: /lotes → https://NOME.ts.net/lotes). O Tailscale repassa
  // com o caminho (destino http://127.0.0.1:PORTA/lotes) ou sem ele (versões que tiram o caminho): os dois funcionam.
  req.jtBase = '';
  if (cfg.caminho) {
    if (url.pathname === cfg.caminho) { send(res, 301, '', {Location: cfg.caminho + '/' + url.search}); return; }
    if (url.pathname.indexOf(cfg.caminho + '/') === 0) {
      url = new URL(url.pathname.slice(cfg.caminho.length) + url.search, 'http://localhost');
      req.jtBase = cfg.caminho;
    } else if (viaTunnel(req)) req.jtBase = cfg.caminho;
  }
  const B = req.jtBase;
  // Pasta da página no link público: os endereços relativos (api/run, entrar…) continuam certos mesmo se o Tailscale tirar o caminho.
  req.jtBaseHref = B ? B + url.pathname.replace(/[^/]*$/, '') : '';
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const panelOk = auth.valid(req, PANEL_SCOPE, cfg.senha);
  const configOk = cfg.senhaConfig ? auth.valid(req, CONFIG_SCOPE, cfg.senhaConfig) : isLocal(req);

  // "/config/" → "/config" (os endereços relativos da tela dependem disso).
  if (url.pathname !== p && (p === '/config' || p === '/entrar' || p === '/token')) { send(res, 301, '', {Location: B + p + url.search}); return; }
  if (p === '/saude') {
    sendJson(res, 200, {ok: true, versao: panelVersion(), servidor: SERVER_VERSION, fila: {rodando: sched.running, pendentes: sched.pending}});
    return;
  }
  if (p === '/favicon.ico') { send(res, 204, ''); return; }

  // ----- entrar / sair do painel
  if (p === '/entrar') {
    if (req.method === 'POST') {
      if (!sameOrigin(req)) { send(res, 403, originError(req), {'Content-Type': 'text/plain; charset=utf-8'}); return; }
      const f = await readForm(req);
      if (!auth.allowAttempt(clientIp(req))) { sendHtml(req, res, 429, pages.loginPage({title: 'Painel J&T', text: 'Muitas tentativas. Espere 1 minuto.', action: 'entrar', back: f.volta})); return; }
      if (auth.check(cfg.senha, f.senha || '')) {
        send(res, 303, '', {Location: B + safeBack(f.volta, '/'), 'Set-Cookie': auth.cookie(PANEL_SCOPE, cfg.senha, 24 * 30, isSecure(req))});
      } else sendHtml(req, res, 401, pages.loginPage({title: 'Painel J&T', text: 'Digite a senha do painel.', error: 'Senha incorreta.', action: 'entrar', back: f.volta}));
      return;
    }
    sendHtml(req, res, 200, pages.loginPage({title: 'Painel J&T', text: 'Digite a senha do painel.', action: 'entrar', back: url.searchParams.get('volta') || '/'}));
    return;
  }
  if (p === '/sair') { send(res, 303, '', {Location: B + '/', 'Set-Cookie': 'jt_' + PANEL_SCOPE + '=; Path=/; Max-Age=0'}); return; }

  // ----- página /token (V4.29): troca do AuthToken pelo link; com senha no painel, pede a mesma senha
  if (p === '/token' || p.indexOf('/token/') === 0) {
    if (!panelOk) {
      if (p !== '/token') { sendJson(res, 401, {ok: false, error: 'Sessão expirada: recarregue a página e entre com a senha do painel.'}); return; }
      send(res, 303, '', {Location: B + '/entrar?volta=' + encodeURIComponent('/token')});
      return;
    }
    if (p === '/token') { sendHtml(req, res, 200, pages.tokenPage({on: tokenPageOn(), semJms: !!cfg.semJms})); return; }
    await tokenApi(req, res, p.slice('/token/'.length));
    return;
  }

  // ----- Configurações
  if (p === '/config/entrar') {
    if (!cfg.senhaConfig) { send(res, 303, '', {Location: B + '/config'}); return; }
    if (req.method === 'POST') {
      if (!sameOrigin(req)) { send(res, 403, 'Origem não permitida.'); return; }
      const f = await readForm(req);
      if (!auth.allowAttempt(clientIp(req))) { sendHtml(req, res, 429, pages.loginPage({title: 'Configurações', text: 'Muitas tentativas. Espere 1 minuto.', action: 'entrar'})); return; }
      if (auth.check(cfg.senhaConfig, f.senha || '')) send(res, 303, '', {Location: B + '/config', 'Set-Cookie': auth.cookie(CONFIG_SCOPE, cfg.senhaConfig, 12, isSecure(req))});
      else sendHtml(req, res, 401, pages.loginPage({title: 'Configurações', text: 'Senha da tela Configurações.', error: 'Senha incorreta.', action: 'entrar'}));
      return;
    }
    sendHtml(req, res, 200, pages.loginPage({title: 'Configurações', text: 'Senha da tela Configurações.', action: 'entrar'}));
    return;
  }
  if (p === '/config' || p.indexOf('/config/') === 0) {
    if (!configOk) {
      if (p.indexOf('/config/api/') === 0) { sendJson(res, 401, {ok: false, error: 'Acesso negado às Configurações.'}); return; }
      if (cfg.senhaConfig) { send(res, 303, '', {Location: B + '/config/entrar'}); return; }
      sendHtml(req, res, 403, pages.deniedPage());
      return;
    }
    if (p === '/config') { sendHtml(req, res, 200, pages.configPage({version: SERVER_VERSION, dataDir: cfg.dataDir, semJms: !!cfg.semJms, feishuBase: !!cfg.feishuBase || pacoteTemEficiencia()})); return; }
    if (p === '/config/feishu/entrar' || p === '/config/feishu/retorno') { await feishuLogin(req, res, p, url); return; }
    if (p.indexOf('/config/api/') === 0) {
      if (req.method === 'POST' && !sameOrigin(req)) { sendJson(res, 403, {ok: false, error: 'Origem não permitida.'}); return; }
      await configApi(req, res, p.slice('/config/api/'.length));
      return;
    }
    sendJson(res, 404, {ok: false, error: 'Não encontrado.'});
    return;
  }

  // ----- painel (com senha, se houver)
  // Painel aberto pela internet sem senha: avisa uma vez na janela (o link do Google também era aberto, mas vale proteger).
  if (!cfg.senha && !sched.warnedOpen && viaTunnel(req)) {
    sched.warnedOpen = true;
    log('aviso', 'O painel foi aberto por um link público e está SEM senha. Defina "senha" no config.json para pedir senha a quem abrir de fora.');
  }
  if (!panelOk) {
    if (p === '/api/run') { sendJson(res, 401, {ok: false, error: 'Sessão expirada: recarregue a página e entre com a senha.'}); return; }
    send(res, 303, '', {Location: B + '/entrar?volta=' + encodeURIComponent(url.pathname + url.search)});
    return;
  }
  if (p === '/' || p === '/index.html' || p === '/exec') {
    const query = {};
    url.searchParams.forEach((v, k) => { query[k] = v; });
    try {
      const out = await web.run({page: true, query}, {timeoutMs: 120000, baseUrl: baseUrl(req)});
      const page = out.page;
      const metas = page.metas.map(m => '<meta name="' + pages.esc(m.name) + '" content="' + pages.esc(m.content) + '">').join('');
      let html = nodeText(page.html);
      const head = '\n' + metas + '<title>' + pages.esc(page.title) + '</title>\n' + POLYFILL;
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + head) : head + html;
      sendHtml(req, res, 200, html);
    } catch (e) {
      log('erro', 'Página: ' + e.message);
      sendHtml(req, res, 500, pages.loginPage({title: 'Painel indisponível', text: nodeText(e.message), action: 'entrar'}).replace(/<form[\s\S]*<\/form>/, ''));
    }
    return;
  }
  if (p === '/api/run') {
    if (req.method !== 'POST') { sendJson(res, 405, {ok: false, error: 'Use POST.'}); return; }
    if (!sameOrigin(req)) { sendJson(res, 403, {ok: false, error: originError(req)}); return; }
    const body = await readJson(req);
    const fn = String(body.fn || '');
    if (!allowed(fn)) { sendJson(res, 403, {ok: false, error: 'Função não permitida: ' + fn}); return; }
    const job = web.run({fn, args: Array.isArray(body.args) ? body.args : []}, {timeoutMs: 6 * 60000, baseUrl: baseUrl(req)})
      .then(out => ({ok: true, json: out.json}), e => ({ok: false, error: nodeText(e.message)}));
    await answerOrWait(res, job, null);
    return;
  }
  if (p === '/api/resultado') {
    const item = PENDING.get(String(url.searchParams.get('id') || ''));
    if (!item) { sendJson(res, 404, {ok: false, error: 'O resultado expirou. Clique de novo.'}); return; }
    await answerOrWait(res, item.job, item.id);
    return;
  }
  const file = p.match(/^\/arquivo\/([A-Za-z0-9_-]+)$/);
  if (file) {
    let id;
    try { id = safeId(file[1]); } catch (e) { send(res, 404, 'Arquivo não encontrado.'); return; }
    const row = main.db.prepare('SELECT id, name, type FROM files WHERE id = ?').get(id);
    const full = path.join(cfg.filesDir, id);
    if (!row || !fs.existsSync(full)) { send(res, 404, 'Arquivo não encontrado.'); return; }
    const name = String(row.name || id).replace(/[^\w.\- ]+/g, '_');
    res.writeHead(200, {'Content-Type': row.type || 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + name + '"',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'});
    fs.createReadStream(full).pipe(res);
    return;
  }
  send(res, 404, 'Não encontrado.', {'Content-Type': 'text/plain; charset=utf-8'});
}

/**
 * Pasta para o Netlify (grátis): arrastada em app.netlify.com/drop, vira um link https://….netlify.app que repassa tudo para
 * o linkPublico (Tailscale Funnel). O painel continua rodando aqui; o Netlify só repassa.
 */
function writeNetlifyFolder() {
  if (!/^https:\/\//.test(cfg.linkPublico)) return '';
  const dir = path.join(cfg.configDir, 'link-netlify');
  try {
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, '_redirects'), '# Gerado pelo J&T DashMaster: o link do Netlify repassa tudo para o painel neste computador (Tailscale).\n' +
      '/*  ' + cfg.linkPublico + '/:splat  200!\n');
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><meta charset="utf-8"><title>Painel J&amp;T</title>' +
      '<p>O Netlify não está repassando para o painel. Arraste de novo a pasta link-netlify no projeto do Netlify.</p>\n');
    return dir;
  } catch (e) {
    log('aviso', 'Não consegui criar a pasta link-netlify: ' + e.message);
    return '';
  }
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    const status = e && e.status || 500;
    if (status === 500) log('erro', req.method + ' ' + req.url + ': ' + (e && e.stack || e));
    if (!res.headersSent) sendJson(res, status, {ok: false, error: nodeText(e && e.message || e)});
    else res.end();
  });
});
server.keepAliveTimeout = 65000;
server.on('error', e => {
  stopOnError(e.code === 'EADDRINUSE'
    ? 'A porta ' + cfg.porta + ' já está em uso: o servidor já está aberto em outra janela? Feche-a ou troque "porta" no config.json.'
    : 'Servidor: ' + (e && e.stack || e), log);
});
server.listen(cfg.porta, cfg.host, () => {
  const netlifyDir = writeNetlifyFolder();
  log('info', 'J&T DashMaster (Node.js ' + SERVER_VERSION + ', painel ' + panelVersion() + ') no ar.');
  addresses().forEach(a => log('info', '  Painel: ' + a + (a === cfg.linkPublico ? '  (link público)' : a === cfg.linkNetlify ? '  (link do Netlify)' : '')));
  if (cfg.linkPublico && !cfg.senha) log('aviso', 'Há link público e o painel está sem senha: defina "senha" no config.json.');
  if (netlifyDir && !cfg.linkNetlify) {
    log('info', '  Link no Netlify (grátis): arraste a pasta ' + netlifyDir + ' em https://app.netlify.com/drop e coloque o link que ' +
      'aparecer em "linkNetlify" no config.json.');
  }
  log('info', '  Configurações (AuthToken, histórico, diagnósticos): http://localhost:' + cfg.porta + '/config');
  // V4.22: o pacote da Produção do Sorter (semJms) não usa o JMS: sem aviso de AuthToken.
  if (!cfg.semJms && !props.getProperty('JMS_AUTHTOKEN')) log('aviso', 'AuthToken do JMS ainda não cadastrado: abra Configurações.');
  if (cfg.agendador === false) log('aviso', 'Agendador desligado: a fila do JMS só roda pela tela Configurações.');
  else log('info', 'A fila do JMS roda a cada ' + cfg.filaCadaSegundos + ' s, sem limite diário. Deixe esta janela aberta.');
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  log('info', 'Encerrando…');
  server.close();
  Promise.all([web.close(), jobs.close()]).finally(() => { main.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', e => log('erro', 'Erro inesperado: ' + (e && e.stack || e)));
process.on('unhandledRejection', e => log('erro', 'Erro inesperado: ' + (e && e.stack || e)));

module.exports = {server, sched, enqueue};
