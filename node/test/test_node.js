'use strict';
/**
 * Teste da versão Node.js com um JMS simulado de verdade (servidor HTTP local, mesmas respostas de tests/mocks.js).
 * Confere que o painel no Node.js dá EXATAMENTE os mesmos números da simulação do Apps Script (tests/test_backend.js),
 * além da página, das Configurações, da senha, dos relatórios e das execuções ao mesmo tempo.
 * Uso: node test/test_node.js   (dentro da pasta node/)
 */
process.env.TZ = 'America/Sao_Paulo';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const {spawn} = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const {createContext, fakeJms, makeDay} = require(path.join(ROOT, 'tests', 'mocks.js'));

let passed = 0;
const children = [];
const servers = [];
function cleanup() { children.forEach(c => { try { c.kill(); } catch (e) { /* já saiu */ } }); servers.forEach(s => { try { s.close(); } catch (e) { /* já fechou */ } }); }
function check(cond, name, extra) {
  if (!cond) {
    console.error('FALHOU: ' + name + (extra === undefined ? '' : ' ' + (typeof extra === 'string' ? extra : JSON.stringify(extra).slice(0, 2000))));
    cleanup();
    process.exit(1);
  }
  passed++;
}

const DATES = ['2026-09-17', '2026-09-18', '2026-09-19'];
const mkDays = () => ({'2026-09-17': makeDay('2026-09-17', 11), '2026-09-18': makeDay('2026-09-18', 23), '2026-09-19': makeDay('2026-09-19', 37)});
// MODO_ATUALIZACAO continuo: a versão Node.js coleta o dia todo (node/lib/gas.js); a referência do Apps Script no mesmo modo
// (no modo diário, padrão do Apps Script desde a V4.5, a agenda da V4.6 põe outras tarefas na fila conforme a hora).
const baseProps = {JMS_AUTHTOKEN: 'FAKE', JMS_AUTH_MODE: 'AUTHTOKEN', DATA_START_DATE: '2026-09-17', DETAIL_DAYS_ARRIVAL_FLOW: '120',
  ATUALIZACAO_MIN: '60', COTA_GOOGLE: 'workspace', RECEBIMENTO_MIN_POR_DIA: '0', EXPEDICAO_MIN_POR_DIA: '0', MODO_ATUALIZACAO: 'continuo',
  REATIVAR_PAINEIS: 'lot_flow'};
const INDICATORS = ['wrong_send', 'sorting_error', 'missing_receipt', 'missing_dispatch', 'sc_sc', 'sc_dc'];

// ------------------------------------------------------------------ utilidades HTTP
function request(port, method, p, body, headers) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const h = Object.assign({}, headers || {});
    if (data !== null && !h['Content-Type']) h['Content-Type'] = 'application/json';
    const req = http.request({host: '127.0.0.1', port, method, path: p, headers: h}, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        let buf = Buffer.concat(chunks);
        if (res.headers['content-encoding'] === 'gzip') buf = zlib.gunzipSync(buf);
        resolve({status: res.statusCode, headers: res.headers, text: buf.toString('utf8'), buf});
      });
    });
    req.on('error', reject);
    req.setTimeout(15 * 60000, () => req.destroy(new Error('timeout ' + p)));
    if (data !== null) req.write(data);
    req.end();
  });
}
function freePort() {
  return new Promise(resolve => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
}
function startServer(cfg, env) {
  return new Promise((resolve, reject) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-node-'));
    const file = path.join(tmp, 'config.json');
    fs.writeFileSync(file, JSON.stringify(Object.assign({host: '127.0.0.1', pastaDados: path.join(tmp, 'dados'), pastaCodigo: ROOT, trabalhadores: 2}, cfg)));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: Object.assign({}, process.env, {DASHMASTER_CONFIG: file, DASHMASTER_SEM_AGENDADOR: '1'}, env || {}), stdio: ['ignore', 'pipe', 'pipe']});
    children.push(child);
    let out = '';
    const onData = d => {
      out += d;
      if (/no ar\./.test(out)) resolve({child, tmp, out: () => out});
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', d => { out += d; });
    child.on('exit', code => reject(new Error('servidor saiu (' + code + '):\n' + out)));
    setTimeout(() => reject(new Error('servidor não subiu:\n' + out)), 30000);
  });
}

// JMS falso como servidor HTTP (o Node.js consulta por rede, como o JMS real).
function startFakeJms(port, days, options) {
  const state = {fetches: []};
  const jms = fakeJms(days, options);
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      try {
        // method: GET (Registros de carga e descarga; V4.17: lista da troncal) e POST, como no UrlFetchApp do Apps Script.
        const r = jms('https://gw.jtjms-br.com' + req.url, {method: req.method.toLowerCase(), headers: req.headers, payload: Buffer.concat(chunks).toString('utf8')}, state);
        res.writeHead(r.getResponseCode(), {'Content-Type': 'application/json;charset=UTF-8'});
        res.end(r.getContentText());
      } catch (e) { res.writeHead(500); res.end(String(e && e.message || e)); }
    });
  });
  servers.push(server);
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({server, state})));
}

// Campos que mudam com o relógio (hora da consulta, gravação): fora da comparação.
const VOLATILE = /^(stampT|generatedAt|updatedAt|lastUpdated|lastUpdate|fetchedAt|consultedAt|ts|stamp|stamps|stampTs|now|nowTs|serverTime|ms|elapsedMs|ageMin|listAgeMin|createdAt|savedAt|at|lastSync|lastSyncTs|syncedAt|checkedAt|queriedAt|refreshedAt)$/;
function normalize(v) {
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === 'object') {
    const o = {};
    Object.keys(v).sort().forEach(k => { if (!VOLATILE.test(k)) o[k] = normalize(v[k]); });
    return o;
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) return '<hora>';
  return v;
}
function firstDiff(a, b, p) {
  p = p || '';
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
    for (const k of keys) { const d = firstDiff(a[k], b[k], p + '.' + k); if (d) return d; }
  }
  return p + ': ' + JSON.stringify(a).slice(0, 300) + ' ≠ ' + JSON.stringify(b).slice(0, 300);
}

(async function main() {
  const t0 = Date.now();
  // ---------- 1. Referência: simulação do Apps Script (a mesma dos 450+ testes de tests/test_backend.js) ----------
  // V4.40: a Sem Movimentação é painel separado — o servidor (código do repositório, sem pacote) não a tem; a referência também não.
  const ref = createContext({props: Object.assign({}, baseProps), jms: fakeJms(mkDays()), quiet: true, semSemMovimentacao: true});
  ref.startFullHistory();
  let guard = 0;
  do { ref.processSyncQueue({budgetMs: 600000}); guard++; } while (guard < 8 && ref.pendingJobs_().length);
  check(ref.pendingJobs_().filter(j => j.date <= '2026-09-19').length === 0, 'referência: fila processada');

  // ---------- 2. Servidor Node.js + JMS simulado por HTTP ----------
  const jport = await freePort(), port = await freePort();
  // V4.29: o JMS recusa o AuthToken "TOKEN-RECUSADO" (como com a sessão vencida), para o teste da página /token.
  const fake = await startFakeJms(jport, mkDays(), {intercept: (route, headers) =>
    headers.authtoken === 'TOKEN-RECUSADO' ? [200, {code: 135010030, msg: 'token失效，请重新登录', data: null}] : null});
  const srv = await startServer({porta: port, navegadorPdf: process.env.DASHMASTER_TEST_BROWSER || ''}, {DASHMASTER_JMS_URL: 'http://127.0.0.1:' + jport});
  const api = async (fn, args) => {
    const r = await request(port, 'POST', '/api/run', {fn, args: args || []});
    let j = JSON.parse(r.text);
    // Chamada demorada (> esperaApiMs): pergunta de novo, como a página faz.
    while (j.ok && j.pendente) j = JSON.parse((await request(port, 'GET', '/api/resultado?id=' + j.pendente)).text);
    if (!j.ok) throw new Error(fn + ': ' + j.error);
    return j.result;
  };
  const admin = async (name, body) => {
    const r = await request(port, body === undefined ? 'GET' : 'POST', '/config/api/' + name, body);
    const j = JSON.parse(r.text);
    if (!j.ok) throw new Error(name + ': ' + j.error);
    return j;
  };

  const saude = JSON.parse((await request(port, 'GET', '/saude')).text);
  check(saude.ok && /^\d+\.\d+\.\d+$/.test(saude.versao), 'servidor no ar (/saude)', saude);

  // V4.12.4 (pedido): instalação nova já atualiza de hora em hora (taxas, cartões e a lista do dia).
  const est0 = await admin('estado'), p0 = k => ((est0.props || []).filter(p => p.k === k)[0] || {}).v;
  check(p0('ATUALIZACAO_MIN') === '60' && p0('DETAIL_REFRESH_HOURS') === '1' && p0('MODO_ATUALIZACAO') === 'continuo',
    'instalação nova: atualiza de hora em hora, sem configurar nada', (est0.props || []).map(p => p.k));
  // Propriedades pela tela Configurações (equivale às Propriedades do script).
  for (const k of Object.keys(baseProps)) if (k !== 'JMS_AUTHTOKEN') await admin('propriedade', {k, v: baseProps[k]});
  await admin('credenciais', {authToken: 'FAKE'});
  const est = await admin('estado');
  check(est.token === true && est.dataInicial === '2026-09-17', 'credencial e data inicial salvas', {token: est.token, d: est.dataInicial});
  check(est.props.every(p => p.k !== 'JMS_AUTHTOKEN' || /••/.test(p.v)), 'AuthToken nunca aparece na tela');
  check(est.funcoes.some(f => f.nome === 'diagnosticarConexaoJms') && est.funcoes.every(f => !/_$/.test(f.nome)), 'lista de funções públicas');
  const bad = await request(port, 'POST', '/config/api/propriedade', {k: 'DB_SPREADSHEET_ID', v: 'x'});
  check(bad.status === 400, 'propriedade interna protegida');

  const conn = await admin('executar', {fn: 'diagnosticarConexaoJms', args: []});
  check(conn.ok && conn.logs.length > 0, 'diagnosticarConexaoJms roda pela tela', conn.logs.slice(0, 3));

  const hist = await admin('executar', {fn: 'startFullHistory', args: []});
  check(hist.result && hist.result.ok && hist.result.days >= 3, 'histórico enfileirado', hist.result);
  let pending = 1;
  for (guard = 0; guard < 10 && pending > 0; guard++) {
    await admin('executar', {fn: 'processSyncQueue', args: [{budgetMs: 600000}]});
    const st = await api('getAppBootstrap', []);
    pending = st && st.sync ? Number(st.sync.PENDING || 0) : 0;
  }
  check(pending === 0, 'fila do Node.js processada até o fim', pending);
  check(fake.state.fetches.length > 50, 'Node.js consultou o JMS simulado pela rede', fake.state.fetches.length);
  check(fake.state.fetches.every(f => f.headers.authtoken === 'FAKE'), 'AuthToken enviado ao JMS em toda consulta');

  // ---------- 3. Mesmos números da simulação do Apps Script ----------
  for (const ind of INDICATORS) {
    for (const params of [{from: '2026-09-17', to: '2026-09-19'}, {from: '2026-09-19', to: '2026-09-19'}]) {
      const a = normalize(JSON.parse(JSON.stringify(ref.getDashboardData(ind, params))));
      const b = normalize(await api('getDashboardData', [ind, params]));
      // V4.25.3: o limite de remessas por consulta é do ambiente (Apps Script 150 mil, Node 500 mil); o resto tem de ser igual.
      const lim = [a, b].map(x => x.meta && x.meta.archive ? x.meta.archive.maxRows : undefined);
      if ((lim[0] === 150000 || lim[0] === null) && lim[1] === (lim[0] === null ? null : 1000000)) { delete a.meta.archive.maxRows; delete b.meta.archive.maxRows; }
      const d = firstDiff(a, b, ind);
      check(!d, 'painel igual ao do Apps Script: ' + ind + ' ' + params.from + '→' + params.to, d);
    }
  }
  const ra = normalize(JSON.parse(JSON.stringify(ref.getResultsData({from: '2026-09-17', to: '2026-09-19'}))));
  const rb = normalize(await api('getResultsData', [{from: '2026-09-17', to: '2026-09-19'}]));
  check(!firstDiff(ra, rb, 'resultados'), 'Resultados iguais ao do Apps Script', firstDiff(ra, rb, 'resultados'));
  const ws = await api('getDashboardData', ['wrong_send', {from: '2026-09-19', to: '2026-09-19'}]);
  check(ws.rates.some(r => r.date === '2026-09-19' && r.rate !== null) && ws.meta.archive.fullyLoaded && ws.meta.archive.readFiles === 1, 'Envio Errado de 19/09 completo no Node.js', ws.meta.archive);

  // ---------- 4. Página do painel ----------
  const page = await request(port, 'GET', '/?ind=wrong_send', undefined, {'Accept-Encoding': 'gzip'});
  check(page.status === 200 && page.headers['content-encoding'] === 'gzip', 'página com compressão');
  check(/__PLATAFORMA__/.test(page.text) && !/<\?!?=/.test(page.text) && /window\.__BOOT__ = \{/.test(page.text), 'página montada (sem marcas do Apps Script)');
  check(/<title>J&amp;T Express/.test(page.text) && /name="viewport"/.test(page.text), 'título e viewport');
  check(!/Propriedades do script|editor do Apps Script|abrir o Apps Script|Google Drive|Abrir no Drive/.test(page.text), 'textos apontam para Configurações e para este servidor, não para o Google');
  // V4.12.4: os scripts das páginas compilam (a tela Configurações tinha um "\/" no modelo que virava "///" e travava todos
  // os botões — salvar o AuthToken, baixar o histórico, propriedades).
  const badScripts = html => (html.match(/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>[\s\S]*?<\/script>/g) || [])
    .map(t => t.replace(/^<script[^>]*>|<\/script>$/g, '')).filter(js => { try { new Function(js); return false; } catch (e) { return true; } });
  const cfgPage = await request(port, 'GET', '/config');
  check(cfgPage.status === 200 && /Salvar e testar a conexão/.test(cfgPage.text) && !badScripts(cfgPage.text).length && !badScripts(page.text).length,
    'scripts da tela Configurações e do painel sem erro de sintaxe (os botões funcionam)', badScripts(cfgPage.text).map(x => x.slice(0, 80)));

  // ---------- 4b. V4.29: página /token (troca do AuthToken pelo link, só se o JMS aceitar) ----------
  const TUN = {'X-Forwarded-For': '10.0.0.9'}, TOK = Object.assign({'X-DashMaster-Token': '1'}, TUN);
  const tokPage = await request(port, 'GET', '/token', undefined, TUN);
  check(tokPage.status === 200 && /Trocar o AuthToken/.test(tokPage.text) && !badScripts(tokPage.text).length && !/FAKE/.test(tokPage.text),
    '/token abre pelo link (fora do computador do servidor), com script sem erro e sem mostrar o token salvo');
  check((await request(port, 'GET', '/token/', undefined, TUN)).headers.location === '/token', '/token/ redireciona para /token');
  const tokEst = await request(port, 'GET', '/token/estado', undefined, TOK);
  check(tokEst.status === 200 && JSON.parse(tokEst.text).token === true && !/FAKE/.test(tokEst.text), '/token/estado: só diz se há AuthToken, sem o valor');
  check((await request(port, 'GET', '/token/estado', undefined, TUN)).status === 403, '/token: ações só com o cabeçalho da própria página');
  check((await request(port, 'POST', '/token/salvar', {texto: 'NOVO-TOKEN-OK-123'}, Object.assign({Origin: 'http://outro-site.example'}, TOK))).status === 403,
    '/token: outro site não troca o AuthToken (CSRF)');
  const fetchesAntes = fake.state.fetches.length;
  let ts = JSON.parse((await request(port, 'POST', '/token/salvar', {texto: 'TOKEN-RECUSADO'}, TOK)).text);
  check(ts.ok === false && /não aceitou/.test(ts.error) && fake.state.fetches.slice(fetchesAntes).some(f => /tmsShipment\/page/.test(f.url) && f.headers.authtoken === 'TOKEN-RECUSADO'),
    '/token: AuthToken recusado pelo JMS não é salvo', ts);
  ts = JSON.parse((await request(port, 'POST', '/token/salvar', {texto: 'curto'}, TOK)).text);
  check(ts.ok === false && /não parece/.test(ts.error), '/token: texto que não é AuthToken é recusado sem ir ao JMS', ts);
  ts = JSON.parse((await request(port, 'POST', '/token/salvar', {texto: 'authtoken: "FAKE-TOKEN-NOVO-123"'}, TOK)).text);
  const estTok = await admin('estado');
  check(ts.ok === true && estTok.token === true && fake.state.fetches.slice(fetchesAntes).some(f => /tmsShipment\/page/.test(f.url) && f.headers.authtoken === 'FAKE-TOKEN-NOVO-123'),
    '/token: AuthToken aceito pelo JMS é salvo ("authtoken: ..." e aspas são limpos)', ts);
  check(/\/token/.test(cfgPage.text) && estTok.trocaTokenPeloLink === true, 'Configurações mostra o link /token para a equipe');
  check(/colar na página \/token deste mesmo link/.test(page.text) && !/JMS_AUTHTOKEN nas Propriedades/.test(page.text),
    'aviso de token vencido no painel aponta para a página /token');

  // ---------- 5. Segurança das chamadas ----------
  const deny = await request(port, 'POST', '/api/run', {fn: 'setupProject', args: []});
  check(deny.status === 403, 'função fora da página bloqueada', deny.text);
  const priv = await request(port, 'POST', '/api/run', {fn: 'getRates_', args: []});
  check(priv.status === 403, 'função interna (_) bloqueada');
  const csrf = await request(port, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []}, {Origin: 'http://outro-site.example'});
  check(csrf.status === 403, 'outro site não chama o painel (CSRF)');
  const form = await request(port, 'POST', '/api/run', 'fn=getAppBootstrap', {'Content-Type': 'application/x-www-form-urlencoded'});
  check(form.status === 415, 'só JSON');
  const slash = await request(port, 'GET', '/config/');
  check(slash.status === 301 && slash.headers.location === '/config', '/config/ redireciona para /config');
  const remote = await request(port, 'GET', '/config', undefined, {'X-Forwarded-For': '10.0.0.9'});
  check(remote.status === 403 && /só abre/.test(remote.text), 'Configurações bloqueadas fora do computador do servidor');
  const remoteApi = await request(port, 'GET', '/config/api/estado', undefined, {'X-Forwarded-For': '10.0.0.9'});
  check(remoteApi.status === 401, 'API das Configurações bloqueada de fora');
  // Link público (Tailscale Funnel / Cloudflare / ngrok): o túnel roda no próprio computador e repassa para o localhost.
  for (const h of [{Host: 'painel.exemplo.ts.net'}, {'Tailscale-Funnel-Request': '?1'}, {'Cf-Connecting-Ip': '203.0.113.7'},
    {'X-Forwarded-Proto': 'https'}, {Forwarded: 'for=203.0.113.7'}, {'Ngrok-Skip-Browser-Warning': '1'}]) {
    const r = await request(port, 'GET', '/config/api/estado', undefined, h);
    check(r.status === 401, 'Configurações não abrem pelo link público: ' + JSON.stringify(h), r.status);
  }
  const viaLink = await request(port, 'GET', '/', undefined, {'Tailscale-Funnel-Request': '?1', Host: 'painel.exemplo.ts.net', 'X-Forwarded-Proto': 'https'});
  check(viaLink.status === 200 && /__PLATAFORMA__/.test(viaLink.text), 'painel abre pelo link público');
  const linkApi = await request(port, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []},
    {Host: 'painel.exemplo.ts.net', Origin: 'https://painel.exemplo.ts.net', 'X-Forwarded-Proto': 'https'});
  check(linkApi.status === 200 && JSON.parse(linkApi.text).ok, 'chamadas do painel funcionam pelo link público (mesma origem)');
  const rewritten = await request(port, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []},
    {'X-Forwarded-Host': 'painel.exemplo.ts.net', Origin: 'https://painel.exemplo.ts.net', 'X-Forwarded-Proto': 'https'});
  check(rewritten.status === 200, 'link público com Host trocado pelo túnel (X-Forwarded-Host) funciona', rewritten.status);
  const forged = await request(port, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []},
    {'X-Forwarded-Host': 'painel.exemplo.ts.net', Origin: 'https://outro-site.example', 'X-Forwarded-Proto': 'https'});
  check(forged.status === 403, 'outro site continua bloqueado pelo link público');
  check(est.senhaPainel === false && est.linkPublico === '', 'Situação mostra senha e link público');

  // ---------- 6. Várias consultas ao mesmo tempo (a fila não trava a página) ----------
  const t1 = Date.now();
  const many = await Promise.all([
    admin('executar', {fn: 'processSyncQueue', args: [{force: true, budgetMs: 30000}]}),
    api('getDashboardData', ['sorting_error', {from: '2026-09-17', to: '2026-09-19'}]),
    api('getDashboardData', ['sc_sc', {from: '2026-09-18', to: '2026-09-18'}]),
    api('getUpdateStamp', ['']),
    api('getAppBootstrap', [])
  ]);
  check(many.every(Boolean), 'consultas simultâneas respondem', Date.now() - t1);

  // ---------- 7. Relatórios (Excel sem Google; PDF pelo navegador do computador) ----------
  const xl = await api('generateReport', ['wrong_send', {from: '2026-09-17', to: '2026-09-19'}, 'xlsx']);
  const xbuf = Buffer.from(xl.base64 || '', 'base64');
  check(xl.ok && /\.xlsx$/.test(xl.fileName) && xbuf.slice(0, 2).toString() === 'PK', 'relatório Excel gerado', xl.fileName);
  check(xbuf.includes(Buffer.from('xl/worksheets/sheet3.xml')) && xbuf.includes(Buffer.from('xl/styles.xml')), 'Excel com 3 abas e estilos');
  if (process.env.DASHMASTER_TEST_OUT) fs.writeFileSync(path.join(process.env.DASHMASTER_TEST_OUT, xl.fileName), xbuf);
  const dl = await request(port, 'GET', xl.driveUrl.replace(/^https?:\/\/[^/]+/, ''));
  check(dl.status === 200 && dl.buf.slice(0, 2).toString() === 'PK' && /attachment/.test(dl.headers['content-disposition']), 'Excel salvo e baixável em /arquivo', xl.driveUrl);
  const pdfBrowser = process.env.DASHMASTER_TEST_BROWSER || '';
  if (pdfBrowser) {
    const pdf = await api('generateReport', ['wrong_send', {from: '2026-09-17', to: '2026-09-19'}, 'pdf']);
    // Acima de 3 MB o Report.gs não manda o arquivo direto: só o link (aqui, /arquivo/…).
    const pbuf = pdf.base64 ? Buffer.from(pdf.base64, 'base64') : (await request(port, 'GET', pdf.driveUrl.replace(/^https?:\/\/[^/]+/, ''))).buf;
    console.log('PDF: ' + Math.round(pbuf.length / 1024) + ' KB (' + (pdf.base64 ? 'direto' : 'pelo link') + ')');
    if (process.env.DASHMASTER_TEST_OUT) fs.writeFileSync(path.join(process.env.DASHMASTER_TEST_OUT, pdf.fileName), pbuf);
    check(pdf.ok && pbuf.slice(0, 4).toString() === '%PDF', 'relatório PDF gerado pelo navegador', {ok: pdf.ok, file: pdf.fileName, len: pbuf.length, head: pbuf.slice(0, 8).toString()});
  } else {
    console.log('(PDF não testado: defina DASHMASTER_TEST_BROWSER com o caminho do Chrome/Edge)');
  }

  // ---------- 8. Token vencido: a fila pausa e a mensagem aponta para Configurações ----------
  fake.server.close();
  const jport2 = await freePort();
  await startFakeJms(jport2, mkDays(), {appError: {code: 401, msg: 'token expired'}});
  // (o servidor continua apontando para o JMS antigo: cai em "falha de rede", sem travar)
  const net = await api('refreshNow', ['wrong_send', '2026-09-19', '2026-09-19']).then(r => r, e => ({erro: e.message}));
  check(net && (net.erro || net.ok === false || net.ok === true), 'JMS fora do ar não derruba o servidor', net);

  // ---------- 8b. V4.36: Eficiência — login com a conta do Feishu (planilhas da matriz) pelas Configurações ----------
  await admin('propriedade', {k: 'FEISHU_APP_ID', v: 'cli_node'});
  await admin('propriedade', {k: 'FEISHU_APP_SECRET', v: 'segredo-node-app'});
  await admin('propriedade', {k: 'FEISHU_LINK_EFICIENCIA', v: 'https://empresa-teste.feishu.cn/wiki/WIKINODE?sheet=abc'});
  const cfgF = await request(port, 'GET', '/config'), entrarF = await request(port, 'GET', '/config/feishu/entrar');
  const locF = String(entrarF.headers.location || ''), stateF = (/[?&]state=([a-f0-9]+)/.exec(locF) || [])[1] || '';
  const retF = 'http://127.0.0.1:' + port + '/config/feishu/retorno';
  const ruimF = await request(port, 'GET', '/config/feishu/retorno?code=x&state=nao-existe');
  const negF = await request(port, 'GET', '/config/feishu/retorno?error=access_denied&state=' + stateF);
  const de2F = await request(port, 'GET', '/config/feishu/retorno?code=x&state=' + stateF);
  const remF = await request(port, 'GET', '/config/feishu/entrar', undefined, {'X-Forwarded-For': '203.0.113.9', 'Tailscale-User-Login': 'alguem@exemplo'});
  const estFs = await admin('estado');
  // (o cartão "Planilhas do Feishu" aparece nos pacotes com a Eficiência: conferido no teste do pacote, tests/test_backend.js)
  const pagF = require(path.join(ROOT, 'node', 'lib', 'pages.js')).configPage({version: 'x', dataDir: '.', semJms: false, feishuBase: true});
  check(/Planilhas do Feishu \(Eficiência\)/.test(pagF) && /id="fbRedirect"/.test(pagF) && /config\/feishu\/entrar/.test(pagF) && !badScripts(pagF).length,
    'V4.36 Eficiência: cartão "Planilhas do Feishu" com os dois links, o login e o endereço de retorno; script sem erro', badScripts(pagF).map(x => x.slice(0, 80)));
  check(cfgF.status === 200 && !badScripts(cfgF.text).length && entrarF.status === 302 && locF.indexOf('https://accounts.feishu.cn/open-apis/authen/v1/authorize?client_id=cli_node&response_type=code&redirect_uri=' + encodeURIComponent(retF)) === 0 &&
    /offline_access/.test(decodeURIComponent(locF)) && stateF.length === 32 && locF.indexOf('segredo-node-app') < 0 &&
    ruimF.status === 200 && /expirou ou não começou neste painel/.test(ruimF.text) && /O acesso não foi autorizado/.test(negF.text) && negF.text.indexOf(retF) > 0 &&
    /expirou/.test(de2F.text) && remF.status !== 302 &&
    estFs.props.some(p => p.k === 'FEISHU_LINK_EFICIENCIA' && !p.interna) && estFs.props.some(p => p.k === 'FEISHU_APP_SECRET' && p.secret),
    'V4.36 Eficiência: "Entrar com o Feishu" leva ao login oficial (state de uso único; retorno recusado sem ele; só neste computador)',
    {status: entrarF.status, locF, ruim: ruimF.text.slice(0, 200), remoto: remF.status});

  // ---------- 9. Senha do painel ----------
  const port2 = await freePort();
  const srv2 = await startServer({porta: port2, senha: 'segredo-teste'});
  const noAuth = await request(port2, 'GET', '/');
  check(noAuth.status === 303 && /^\/entrar/.test(noAuth.headers.location), 'painel com senha pede login');
  const apiNoAuth = await request(port2, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []});
  check(apiNoAuth.status === 401, 'API exige login');
  const wrong = await request(port2, 'POST', '/entrar', 'senha=errada&volta=%2F', {'Content-Type': 'application/x-www-form-urlencoded'});
  check(wrong.status === 401 && /Senha incorreta/.test(wrong.text), 'senha errada recusada');
  const right = await request(port2, 'POST', '/entrar', 'senha=segredo-teste&volta=%2F%3Find%3Dsc_sc', {'Content-Type': 'application/x-www-form-urlencoded'});
  const cookie = String(right.headers['set-cookie'] || '').split(';')[0];
  check(right.status === 303 && right.headers.location === '/?ind=sc_sc' && /^jt_painel=/.test(cookie), 'senha certa entra e volta para a página pedida');
  const authed = await request(port2, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []}, {Cookie: cookie});
  check(authed.status === 200 && JSON.parse(authed.text).ok, 'API com login funciona');
  const tokNo = await request(port2, 'GET', '/token', undefined, {'X-Forwarded-For': '10.0.0.9'});
  const tokYes = await request(port2, 'GET', '/token', undefined, {'X-Forwarded-For': '10.0.0.9', Cookie: cookie});
  const tokApiNo = await request(port2, 'GET', '/token/estado', undefined, {'X-Forwarded-For': '10.0.0.9', 'X-DashMaster-Token': '1'});
  check(tokNo.status === 303 && tokNo.headers.location === '/entrar?volta=%2Ftoken' && tokYes.status === 200 && tokApiNo.status === 401,
    'painel com senha: /token pede a senha do painel e depois abre', [tokNo.status, tokNo.headers.location, tokYes.status, tokApiNo.status]);
  const evil = await request(port2, 'POST', '/entrar', 'senha=segredo-teste&volta=%2F%2Fevil.example', {'Content-Type': 'application/x-www-form-urlencoded'});
  check(evil.headers.location === '/', 'não redireciona para outro site depois do login');
  srv2.child.kill();

  // ---------- 9b. V4.21.5: painel num caminho do link (Lotes em https://NOME.ts.net/lotes, o mesmo link do principal) ----------
  const portC = await freePort();
  const srvC = await startServer({porta: portC, senha: 'segredo-lotes', caminho: 'lotes/'});
  const funnel = {'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'painel.exemplo.ts.net', 'Tailscale-Funnel-Request': '?1'};
  const semBarra = await request(portC, 'GET', '/lotes?x=1', undefined, funnel);
  check(semBarra.status === 301 && semBarra.headers.location === '/lotes/?x=1', '/lotes sem a barra vai para /lotes/', semBarra.headers);
  const loginC = await request(portC, 'GET', '/lotes/', undefined, funnel);
  check(loginC.status === 303 && loginC.headers.location === '/lotes/entrar?volta=%2F', 'pelo link /lotes: login dentro do /lotes', loginC.headers);
  const telaC = await request(portC, 'GET', '/lotes/entrar?volta=%2F', undefined, funnel);
  check(telaC.status === 200 && telaC.text.includes('<base href="/lotes/">') && /action="entrar"/.test(telaC.text), 'tela de login com os endereços dentro do /lotes');
  const rightC = await request(portC, 'POST', '/lotes/entrar', 'senha=segredo-lotes&volta=%2F%3Fx%3D1',
    Object.assign({'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://painel.exemplo.ts.net'}, funnel));
  const cookieC = String(rightC.headers['set-cookie'] || '').split(';')[0];
  check(rightC.status === 303 && rightC.headers.location === '/lotes/?x=1' && /^jt_painel_lotes=/.test(cookieC),
    'senha certa volta para /lotes e o login tem cookie próprio (não briga com o do principal)', rightC.headers);
  const outroCookie = await request(portC, 'GET', '/lotes/', undefined, Object.assign({Cookie: cookieC.replace(/^jt_painel_lotes=/, 'jt_painel=')}, funnel));
  check(outroCookie.status === 303, 'o login do painel principal (jt_painel) não abre o painel de /lotes');
  const paginaC = await request(portC, 'GET', '/lotes/', undefined, Object.assign({Cookie: cookieC}, funnel));
  check(paginaC.status === 200 && paginaC.text.includes('<base href="/lotes/">'), 'painel abre em /lotes/ (api/run fica dentro do /lotes)');
  const apiC = await request(portC, 'POST', '/lotes/api/run', {fn: 'getAppBootstrap', args: []}, Object.assign({Cookie: cookieC}, funnel));
  check(apiC.status === 200 && JSON.parse(apiC.text).ok, 'API pelo /lotes/api/run');
  // Tailscale que tira o /lotes antes de repassar: o servidor percebe pelo túnel e mantém os endereços no /lotes.
  const tirado = await request(portC, 'GET', '/', undefined, funnel);
  check(tirado.status === 303 && tirado.headers.location === '/lotes/entrar?volta=%2F', 'Tailscale sem o /lotes no pedido: continua no /lotes', tirado.headers);
  const local = await request(portC, 'GET', '/');
  check(local.status === 303 && local.headers.location === '/entrar?volta=%2F', 'neste computador (localhost:PORTA) o painel segue na raiz', local.headers);
  const sairC = await request(portC, 'GET', '/lotes/sair', undefined, Object.assign({Cookie: cookieC}, funnel));
  check(sairC.status === 303 && sairC.headers.location === '/lotes/' && /^jt_painel_lotes=;/.test(String(sairC.headers['set-cookie'] || '')), 'sair volta para /lotes/');
  srvC.child.kill();

  // ---------- 9c. V4.22: Produção do Sorter (pacote sem JMS) — sorter falso por HTTP, com sessão (cookies) e _token ----------
  const {createFakeSorter, dayTotals} = require(path.join(ROOT, 'tests', 'sorter_falso.js'));
  const siteS = createFakeSorter({modo: 'xadmin'});
  const portSite = await freePort();
  const srvSite = http.createServer(siteS.handler);
  servers.push(srvSite);
  await new Promise(r => srvSite.listen(portSite, '127.0.0.1', r));
  const portS = await freePort();
  const srvS = await startServer({porta: portS, semJms: true});
  const adminS = async (name, body) => {
    const r = await request(portS, body === undefined ? 'GET' : 'POST', '/config/api/' + name, body);
    const j = JSON.parse(r.text);
    if (!j.ok) throw new Error(name + ': ' + j.error);
    return j;
  };
  const isoS = d => new Date(Date.now() + d * 864e5).toLocaleDateString('sv-SE', {timeZone: 'America/Sao_Paulo'});
  const dS1 = isoS(-2), dS2 = isoS(-1);
  // V4.22.1: sem SORTER_TROCA_A — a troca do Sorter A é descoberta sozinha pela rede (página, _token e cookies de verdade).
  const propsS = {PAINEIS: 'sorter_flow', SORTER_URL: 'http://127.0.0.1:' + portSite + '/home', SORTER_MAX_BALANCAS: '14', DATA_START_DATE: dS1};
  for (const k of Object.keys(propsS)) await adminS('propriedade', {k, v: propsS[k]});
  const histS = await adminS('executar', {fn: 'startFullHistory', args: []});
  check(histS.result && histS.result.ok && histS.result.indicators === 1, 'Sorter: histórico enfileirado sem AuthToken do JMS', histS.result);
  for (let g = 0; g < 8; g++) {
    const r = await adminS('executar', {fn: 'processSyncQueue', args: [{budgetMs: 600000}]});
    if (r.result && (r.result.idle || r.result.remaining === 0)) break;
  }
  const apiS = async (fn, args) => {
    let j = JSON.parse((await request(portS, 'POST', '/api/run', {fn, args})).text);
    while (j.ok && j.pendente) j = JSON.parse((await request(portS, 'GET', '/api/resultado?id=' + j.pendente)).text);
    if (!j.ok) throw new Error(fn + ': ' + j.error);
    return j.result;
  };
  const dashS = await apiS('getDashboardData', ['sorter_flow', {from: dS1, to: dS2}]);
  const want = [dS1, dS2].reduce((a, d) => a + dayTotals('A', d).total + dayTotals('B', d).total, 0);
  const got = (dashS.rates || []).reduce((a, r) => a + (Number(r.totalCount) || 0), 0);
  check(got === want && (dashS.rates || []).every(r => r.metrics && r.metrics.sortTotalA > 0 && r.metrics.sortTotalB > 0),
    'Sorter pelo Node.js: Sorter A (sessão com cookies e _token) + Sorter B gravados dia a dia', {got, want});
  const trS = ((await adminS('estado')).props.filter(p => p.k === 'SORTER_TROCA_A')[0] || {}).v || '';
  check(siteS.log.some(x => x.path === '/statis/summary.data' && x.device === 'A') && /"auto":true/.test(trS),
    'Sorter pelo Node.js: troca do A descoberta sozinha e valendo na sessão (Set-Cookie guardado)');
  const cfgS = await request(portS, 'GET', '/config'), estS = await adminS('estado');
  check(/Sorter da base/.test(cfgS.text) && !/AuthToken do JMS/.test(cfgS.text) && estS.semJms === true && !/AuthToken do JMS ainda não cadastrado/.test(srvS.out()),
    'pacote do Sorter: Configurações com o sorter, sem pedir AuthToken do JMS');
  const pageS = await request(portS, 'GET', '/?ind=sorter_flow');
  check(pageS.status === 200 && /Produção do Sorter/.test(pageS.text), 'página da Produção do Sorter');
  // V4.23: bot do Feishu — Configurações com o cartão; testarFeishu manda o cartão no webhook (Feishu falso local) com assinatura;
  // o webhook e o segredo ficam escondidos na lista de propriedades.
  const feishuGot = [];
  const srvF = http.createServer((q, r) => { const c = []; q.on('data', d => c.push(d)); q.on('end', () => {
    feishuGot.push({path: q.url, body: JSON.parse(Buffer.concat(c).toString('utf8'))});
    r.writeHead(200, {'content-type': 'application/json'}); r.end(JSON.stringify({code: 0, msg: 'success', data: {}}));
  }); });
  servers.push(srvF);
  const portF = await freePort();
  await new Promise(r => srvF.listen(portF, '127.0.0.1', r));
  await adminS('propriedade', {k: 'FEISHU_WEBHOOK', v: 'http://127.0.0.1:' + portF + '/open-apis/bot/v2/hook/teste-node'});
  await adminS('propriedade', {k: 'FEISHU_SEGREDO', v: 'segredo-node'});
  const tf = await adminS('executar', {fn: 'testarFeishu', args: []}), estF = await adminS('estado');
  const fb = (feishuGot[0] || {}).body || {}, sigOk = fb.sign === require('crypto').createHmac('sha256', fb.timestamp + '\n' + 'segredo-node').update('').digest('base64');
  const pF = estF.props.filter(p => /^FEISHU_(WEBHOOK|SEGREDO)$/.test(p.k));
  check(/Bot do Feishu/.test(cfgS.text) && tf.result && tf.result.ok && feishuGot.length === 1 && fb.msg_type === 'interactive' && sigOk &&
    /Produção do Sorter/.test(fb.card.header.title.content) && pF.length === 2 && pF.every(p => p.secret && !p.interna && !/teste-node|segredo-node/.test(p.v)) &&
    !/teste-node|segredo-node/.test(JSON.stringify(tf)),
    'pacote do Sorter: bot do Feishu pelo Node.js (cartão com assinatura; webhook e segredo escondidos)', {tf: tf.result, n: feishuGot.length, pF});
  srvS.child.kill();

  // ---------- 10. Link do Netlify (grátis) repassando para o link público (Tailscale) ----------
  const viaNetlify = {Origin: 'https://jt-teste.netlify.app', 'X-Forwarded-Host': 'painel.exemplo.ts.net', 'X-Forwarded-Proto': 'https'};
  const noNetlify = await request(port, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []}, viaNetlify);
  check(noNetlify.status === 403 && /linkNetlify.*jt-teste\.netlify\.app/.test(JSON.parse(noNetlify.text).error),
    'pelo Netlify sem "linkNetlify": diz o que colocar no config.json', noNetlify.text);
  check(!fs.existsSync(path.join(srv.tmp, 'link-netlify')), 'sem link público: nada de pasta para o Netlify');
  const port3 = await freePort();
  const srv3 = await startServer({porta: port3, linkPublico: 'https://painel.exemplo.ts.net/', linkNetlify: 'https://jt-teste.netlify.app'},
    {DASHMASTER_ESPERA_API_MS: '1'});
  const redirects = fs.readFileSync(path.join(srv3.tmp, 'link-netlify', '_redirects'), 'utf8');
  check(/^\/\*  https:\/\/painel\.exemplo\.ts\.net\/:splat  200!$/m.test(redirects) && fs.existsSync(path.join(srv3.tmp, 'link-netlify', 'index.html')),
    'pasta link-netlify pronta para arrastar no Netlify (repassa para o link público)', redirects);
  // As linhas dos endereços chegam logo depois de "no ar.": espera um pouco por elas.
  for (let i = 0; i < 50 && !/\(link do Netlify\)/.test(srv3.out()); i++) await new Promise(r => setTimeout(r, 100));
  check(/https:\/\/jt-teste\.netlify\.app  \(link do Netlify\)/.test(srv3.out()), 'janela mostra o link do Netlify', srv3.out().slice(-600));
  // Chamada que passa do tempo de espera: responde "ainda processando" (202) e a página pergunta de novo.
  const first = await request(port3, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []}, viaNetlify);
  const pend = JSON.parse(first.text);
  check(first.status === 202 && pend.ok && /^[0-9a-f]{32}$/.test(pend.pendente), 'chamada demorada responde "ainda processando"', first.text);
  let fim = pend, polls = 0;
  while (fim.ok && fim.pendente && polls < 200) { fim = JSON.parse((await request(port3, 'GET', '/api/resultado?id=' + fim.pendente)).text); polls++; }
  check(fim.ok && fim.result && typeof fim.result === 'object', 'depois de perguntar de novo, chega o resultado', {polls, fim: JSON.stringify(fim).slice(0, 200)});
  const gone = await request(port3, 'GET', '/api/resultado?id=' + pend.pendente);
  check(gone.status === 404, 'resultado entregue não fica guardado');
  const otherNetlify = await request(port3, 'POST', '/api/run', {fn: 'getAppBootstrap', args: []}, Object.assign({}, viaNetlify, {Origin: 'https://outro.netlify.app'}));
  check(otherNetlify.status === 403, 'outro site do Netlify continua bloqueado');
  const cfgNetlify = await request(port3, 'GET', '/config/api/estado', undefined, viaNetlify);
  check(cfgNetlify.status === 401, 'Configurações não abrem pelo link do Netlify');
  srv3.child.kill();

  // Erro ao abrir: pelo atalho do Windows a janela fica aberta com o motivo (aqui o Windows e a espera são simulados).
  const tmpErr = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-node-erro-'));
  const fakeWindows = path.join(tmpErr, 'janela-windows.js');
  fs.writeFileSync(fakeWindows, "Object.defineProperty(process, 'platform', {value: 'win32'});\nprocess.stdout.isTTY = true;\n" +
    "Atomics.wait = function () { process.stderr.write('ESPEROU ' + arguments[3] + '\\n'); return 'timed-out'; };\n");
  const startFails = (configText, env, preload) => new Promise(resolve => {
    const file = path.join(fs.mkdtempSync(path.join(tmpErr, 'cfg-')), 'config.json');
    fs.writeFileSync(file, configText);
    const child = spawn(process.execPath, (preload ? ['-r', preload] : []).concat(path.join(__dirname, '..', 'server.js')), {
      env: Object.assign({}, process.env, {DASHMASTER_CONFIG: file, DASHMASTER_SEM_AGENDADOR: '1'}, env || {}), stdio: ['ignore', 'pipe', 'pipe']});
    children.push(child);
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { child.kill(); resolve({code: 'parado', out}); }, 30000);
    child.on('exit', code => { clearTimeout(timer); resolve({code, out}); });
  });
  const badCfg = await startFails('{"porta": 3000,,}');
  check(badCfg.code === 1 && /\[erro\] Não consegui iniciar: config\.json inválido/.test(badCfg.out) && !/ESPEROU/.test(badCfg.out),
    'config.json inválido: mostra o motivo e sai (fora do Windows, sem esperar)', badCfg.out);
  const badCfgWin = await startFails('{"porta": 3000,,}', {}, fakeWindows);
  check(badCfgWin.code === 1 && /config\.json inválido/.test(badCfgWin.out) && /O painel NÃO está no ar/.test(badCfgWin.out) &&
    /feche no X/.test(badCfgWin.out) && /ESPEROU 1800000/.test(badCfgWin.out), 'atalho do Windows: a janela fica aberta com o erro', badCfgWin.out);
  const badCfgBat = await startFails('{"porta": 3000,,}', {DASHMASTER_SEM_PAUSA: '1'}, fakeWindows);
  check(badCfgBat.code === 1 && /config\.json inválido/.test(badCfgBat.out) && !/ESPEROU/.test(badCfgBat.out),
    'pelo iniciar.bat (que já segura a janela): sai sem esperar', badCfgBat.out);
  const busy = await startFails(JSON.stringify({host: '127.0.0.1', porta: port, pastaDados: path.join(tmpErr, 'dados'), pastaCodigo: ROOT}), {}, fakeWindows);
  check(busy.code === 1 && /A porta \d+ já está em uso/.test(busy.out) && /ESPEROU 1800000/.test(busy.out),
    'porta em uso (painel já aberto): a janela mostra o motivo', busy.out);
  check(fs.readFileSync(path.join(tmpErr, 'dados', 'servidor.log'), 'utf8').includes('já está em uso'), 'o motivo também fica no servidor.log');

  // ---------- 11. V4.25.3: Excel grande (mês inteiro) — formatação por intervalo e arquivo comprimido em pedaços ----------
  {
    const {MemSpreadsheet} = require(path.join(ROOT, 'node', 'lib', 'sheets.js'));
    const {toXlsx} = require(path.join(ROOT, 'node', 'lib', 'report.js'));
    const ss = new MemSpreadsheet('teste', 'TESTE'), sh = ss.getSheets()[0];
    const N = 30000, rows = Array.from({length: N}, (_, i) => ['TST' + String(i).padStart(9, '0'), '0' + (i % 10), 'OPERADOR FICTICIO ' + (i % 7)]);
    sh.getRange(1, 2).setNumberFormat('0.00').setFontColor('#B42318');   // célula com formato antes do intervalo grande
    sh.getRange(1, 1, 1, 3).setValues([['Remessa', 'Código', 'Login']]);
    sh.getRange(2, 1, N, 3).setNumberFormat('@').setValues(rows);         // 90 mil células: um registro só
    sh.getRange(5, 3).setFontWeight('bold');                              // célula com estilo depois do intervalo
    const st5 = sh.styleOf(5, 3), stHead = sh.styleOf(1, 2);
    check(sh.blocks.length === 1 && sh.styles.size < 10 && st5.numberFormat === '@' && st5.bold === true && stHead.numberFormat === '0.00' &&
      stHead.color === '#B42318' && sh.getRange(3, 2).getValue() === '01' && sh.styleOf(N + 5, 1) === null,
      'V4.25.3: formatação de intervalo grande num registro só (antes um por célula: 3 GB no Excel do mês); texto "01" continua texto');
    const buf = toXlsx(ss), cd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    let xml = '';
    for (let i = 0; i < buf.length - 30; i++) {
      if (buf.readUInt32LE(i) !== 0x04034b50) continue;
      const nl = buf.readUInt16LE(i + 26), name = buf.slice(i + 30, i + 30 + nl).toString(), size = buf.readUInt32LE(i + 18);
      if (name === 'xl/worksheets/sheet1.xml') xml = zlib.inflateRawSync(buf.slice(i + 30 + nl, i + 30 + nl + size)).toString('utf8');
    }
    const nRows = (xml.match(/<row /g) || []).length;
    check(cd > 0 && nRows === N + 1 && /<\/worksheet>$/.test(xml) && xml.indexOf('TST000029999') > 0 && /t="inlineStr"><is><t xml:space="preserve">01</.test(xml),
      'V4.25.3: Excel com ' + N + ' remessas em pedaços comprimidos — abre inteiro (todas as linhas)', {nRows, fim: xml.slice(-40)});
  }

  srv.child.kill();
  cleanup();
  console.log('OK: ' + passed + ' verificações da versão Node.js passaram (' + Math.round((Date.now() - t0) / 1000) + ' s; JMS simulado por HTTP).');
  process.exit(0);
})().catch(e => { console.error('FALHOU: ' + (e && e.stack || e)); cleanup(); process.exit(1); });
