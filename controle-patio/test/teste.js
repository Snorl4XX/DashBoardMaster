#!/usr/bin/env node
'use strict';
/**
 * Testes do Controle de Pátio (Node.js) com um Feishu DE MENTIRA (dados fictícios: placas TST…, "Motorista Teste").
 * Uso: node test/teste.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const {spawn, execFile, execFileSync} = require('child_process');

const APP = path.join(__dirname, '..');
const SEGREDO = 'segredo-de-teste-NAO-MOSTRAR';
let certos = 0, errados = 0;
function confere(cond, nome) {
  if (cond) { certos++; console.log('  ok   ' + nome); } else { errados++; console.log('  ERRO ' + nome); }
}

// ------------------------------------------------------------------ Feishu de mentira
const contagem = {auth: 0, lista: 0};
const tokensValidos = new Set();
let ultimoToken = 0;
const agora = Date.now();
const patio = Array.from({length: 150}, (_, i) => ({record_id: 'recPatio' + i, fields: {
  PLACA: [{text: 'TST' + String(1000 + i), type: 'text'}],
  TIPO_VEICULO: i % 3 === 0 ? 'CARRETA' : 'TRUCK',
  MOTORISTA: [{text: 'Motorista Teste ' + i, type: 'text'}],
  TRANSPORTADORA: 'Transportadora Teste',
  FLUXO: 'RECEBIMENTO',
  'STATUS PATIO': i % 2 ? 'AGUARDANDO DOCA' : 'EM DOCA',
  CONTROLE_DOCAS: i % 2 ? undefined : {link_record_ids: ['recDoca' + (i % 3)]},
  CHECK_IN: agora - (i + 10) * 60000,
  HORA_DOCAGEM: i % 2 ? undefined : agora - i * 60000,
  FIM_DESCARGA: i % 4 === 0 ? agora - 60000 : undefined,
  CHECK_OUT: i === 1 ? agora : undefined
}}));
const docas = [0, 1, 2].map(i => ({record_id: 'recDoca' + i, fields: {DOCA: String(i + 1).padStart(2, '0'), STATUS_DOCA: i ? 'OCUPADA' : '🟢 Livre',
  VEICULO_VINCULADO: i ? {link_record_ids: ['recPatio' + i]} : undefined}}));
const expedicao = [1, 2].map(i => ({record_id: 'recExp' + i, fields: {ID_VIAGEM: 'TESTE-EXP-' + i, TIPO_EXPEDICAO: i === 1 ? 'PRINCIPAL' : 'SECUNDARIA',
  DESTINO: 'DESTINO TESTE ' + i, STATUS: 'PLANEJADO', SAIDA_PROGRAMADA: agora + i * 3600000, 'PLACA CAVALO': 'TST1000', 'PACOTES EXPEDIDOS': 100 * i}}));
// Campos em outros formatos do Feishu: data como texto, data por fórmula/consulta, número por fórmula, tipo "DC".
patio[3].fields.CHECK_IN = [{text: '08/11/2026 14:30', type: 'text'}];
patio[4].fields.HORA_DOCAGEM = {type: 5, value: [agora - 4 * 60000]};
expedicao[1].fields['PACOTES EXPEDIDOS'] = {type: 2, value: [200]};
const TABELAS = {tbl_patio: patio, tbl_docas: docas, tbl_exped: expedicao};
// V2.5: mensagens do bot (avisos de saída) e telefone → open_id. Pessoas fictícias (domínio .invalid, ou_teste…).
const mensagens = [];
contagem.telefone = 0;
const lerJson = req => new Promise(ok => { let c = ''; req.on('data', d => { c += d; }).on('end', () => { try { ok(JSON.parse(c || '{}')); } catch (e) { ok({}); } }); });

const feishu = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const responder = (code, obj) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)); };
  if (u.pathname === '/open-apis/auth/v3/tenant_access_token/internal' && req.method === 'POST') {
    let corpo = '';
    req.on('data', c => { corpo += c; }).on('end', () => {
      contagem.auth++;
      const b = JSON.parse(corpo || '{}');
      if (b.app_id !== 'cli_teste' || b.app_secret !== SEGREDO) { responder(200, {code: 10014, msg: 'app secret invalid'}); return; }
      const t = 't-' + (++ultimoToken);
      tokensValidos.add(t);
      responder(200, {code: 0, msg: 'ok', tenant_access_token: t, expire: 7200});
    });
    return;
  }
  if (u.pathname === '/open-apis/im/v1/messages' && req.method === 'POST') {
    lerJson(req).then(b => {
      if (!tokensValidos.has(String(req.headers.authorization || '').replace(/^Bearer /, ''))) { responder(400, {code: 99991663, msg: 'Invalid access token'}); return; }
      if (b.receive_id === 'semacesso@teste.invalid') { mensagens.push({erro: true, tipo: u.searchParams.get('receive_id_type'), id: b.receive_id}); responder(400, {code: 230013, msg: 'Bot has NO availability to this user.'}); return; }
      let card = null;
      try { card = JSON.parse(b.content); } catch (e) { card = null; }
      mensagens.push({tipo: u.searchParams.get('receive_id_type'), id: b.receive_id, msgType: b.msg_type, card});
      responder(200, {code: 0, msg: 'success', data: {message_id: 'om_teste' + mensagens.length}});
    });
    return;
  }
  if (u.pathname === '/open-apis/contact/v3/users/batch_get_id' && req.method === 'POST') {
    lerJson(req).then(b => {
      contagem.telefone++;
      const conhecidos = {'+5511900000001': 'ou_testetel1'};
      responder(200, {code: 0, msg: 'success', data: {user_list: (b.mobiles || []).map(mob => (conhecidos[mob] ? {mobile: mob, user_id: conhecidos[mob]} : {mobile: mob}))}});
    });
    return;
  }
  const m = u.pathname.match(/^\/open-apis\/bitable\/v1\/apps\/([^/]+)\/tables\/([^/]+)\/records$/);
  if (m && req.method === 'GET') {
    contagem.lista++;
    if (!tokensValidos.has(String(req.headers.authorization || '').replace(/^Bearer /, ''))) { responder(400, {code: 99991663, msg: 'Invalid access token'}); return; }
    if (m[1] !== 'app_teste' || !TABELAS[m[2]]) { responder(200, {code: 91402, msg: 'NOTEXIST'}); return; }
    const todos = TABELAS[m[2]], tam = Number(u.searchParams.get('page_size')) || 20;
    const ini = Number(u.searchParams.get('page_token') || 0), fim = ini + tam;
    responder(200, {code: 0, msg: 'success', data: {items: todos.slice(ini, fim), has_more: fim < todos.length,
      page_token: fim < todos.length ? String(fim) : undefined, total: todos.length}});
    return;
  }
  responder(404, {code: 404, msg: 'not found'});
});

// ------------------------------------------------------------------ servidores do Controle de Pátio
const pastaTeste = fs.mkdtempSync(path.join(os.tmpdir(), 'patio-teste-'));
const saidas = [];
function iniciar(nome, config, feishuUrl) {
  const dir = path.join(pastaTeste, nome);
  fs.mkdirSync(path.join(dir, 'dados'), {recursive: true});
  // Avisos de saída (V2.5) desligados nos servidores que não testam os avisos: não mexem nas contagens de consultas ao Feishu.
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(Object.assign({host: '127.0.0.1', avisos: {ativo: false}}, config)));
  const env = Object.assign({}, process.env, {PATIO_CONFIG: path.join(dir, 'config.json'), PATIO_DADOS: path.join(dir, 'dados'), PATIO_FEISHU_URL: feishuUrl});
  const filho = spawn(process.execPath, [path.join(APP, 'server.js')], {env, stdio: ['ignore', 'pipe', 'pipe']});
  const s = {nome, dir, env, filho, saida: '', url: 'http://127.0.0.1:' + config.porta};
  filho.stdout.on('data', d => { s.saida += d; });
  filho.stderr.on('data', d => { s.saida += d; });
  saidas.push(s);
  return s;
}
async function noAr(s) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(s.url + '/saude'); if (r.ok) return; } catch (e) { /* ainda subindo */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('servidor ' + s.nome + ' não subiu: ' + s.saida);
}
const chamar = (s, fn, cab, prefixo) => fetch(s.url + (prefixo || '') + '/api/' + fn, {method: 'POST', headers: cab || {}});
// Assíncrono: o Feishu de mentira roda neste mesmo processo e precisa responder enquanto o comando espera.
const cli = (s, args, extra, entrada) => new Promise(ok => {
  const f = execFile(process.execPath, [path.join(APP, 'patio.js')].concat(args), {env: Object.assign({}, s.env, extra || {}), encoding: 'utf8', timeout: 60000},
    (e, out, err) => ok({codigo: e ? (e.code || 1) : 0, saida: String(out || '') + String(err || '')}));
  f.stdin.end(entrada || '');
});
const DADOS = {PATIO_SET_FEISHU_APP_ID: 'cli_teste', PATIO_SET_FEISHU_APP_SECRET: SEGREDO, PATIO_SET_FEISHU_APP_TOKEN: 'app_teste',
  PATIO_SET_FEISHU_TABLE_PATIO: 'tbl_patio', PATIO_SET_FEISHU_TABLE_DOCAS: 'tbl_docas', PATIO_SET_FEISHU_TABLE_EXPEDICAO: 'tbl_exped'};
const espera = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => feishu.listen(0, '127.0.0.1', r));
  const feishuUrl = 'http://127.0.0.1:' + feishu.address().port;
  const textos = [];

  console.log('\n[1] Sem os dados do Feishu');
  const A = iniciar('a', {porta: 3791, cacheSegundos: 30}, feishuUrl);
  await noAr(A);
  let j = await (await fetch(A.url + '/saude')).json();
  confere(j.ok && j.feishuConfigurado === false && j.falta.length === 6, '/saude avisa que faltam os 6 dados do Feishu');
  j = await (await chamar(A, 'buscarVeiculosPatio')).json();
  confere(!j.ok && /Faltam os dados do Feishu/.test(j.error) && /configurar\.sh/.test(j.error), 'painel mostra o que fazer (bash configurar.sh)');
  confere((await cli(A, ['testar'])).codigo === 1 && (await cli(A, ['pronto'])).codigo === 1, 'patio.js testar / pronto sem dados: saem com erro');

  console.log('\n[2] Gravar os dados do Feishu');
  let r = await cli(A, ['configurar'], {}, ['cli_teste', SEGREDO, 'app_teste', 'tbl_patio', 'tbl_docas', 'tbl_exped'].join('\n') + '\n');
  textos.push(r.saida);
  confere(r.codigo === 0 && /FEISHU_APP_SECRET \(não aparece na tela\)/.test(r.saida) && /open\.feishu\.cn\/app/.test(r.saida) &&
    /CONEXÃO COM FEISHU REALIZADA COM SUCESSO!/.test(r.saida) && /Tudo certo com o Feishu/.test(r.saida) && r.saida.indexOf(SEGREDO) < 0,
  'patio.js configurar: pergunta os 6, grava e testa (sem mostrar o App Secret)');
  const arq = path.join(A.dir, 'dados', 'feishu.json');
  confere(fs.existsSync(arq) && (fs.statSync(arq).mode & 0o777) === 0o600, 'dados/feishu.json só o dono lê (600)');
  confere((await cli(A, ['pronto'])).codigo === 0, 'patio.js pronto: tudo gravado');
  r = await cli(A, ['configurar'], {}, '\n\n\n\n\n\n');
  confere(/Nada mudou/.test(r.saida) && JSON.parse(fs.readFileSync(arq, 'utf8')).FEISHU_APP_SECRET === SEGREDO, 'Enter vazio mantém o que já está gravado');
  r = await cli(A, ['status']);
  textos.push(r.saida);
  confere(/FEISHU_APP_SECRET\s+cadastrado \(não aparece\)/.test(r.saida) && r.saida.indexOf(SEGREDO) < 0 && /tbl_patio/.test(r.saida), 'status não mostra o App Secret');
  const E = {env: Object.assign({}, A.env, {PATIO_DADOS: path.join(pastaTeste, 'e-dados')})};
  r = await cli(E, ['gravar'], DADOS);
  confere(/Gravado: FEISHU_APP_ID, FEISHU_APP_SECRET/.test(r.saida) && r.saida.indexOf(SEGREDO) < 0 && (await cli(E, ['tem', 'FEISHU_APP_SECRET'])).saida.trim() === 'sim',
    'patio.js gravar / tem');
  // Versão 1.x guardava em dados/propriedades.json: passa a valer como dados/feishu.json.
  const M = {env: Object.assign({}, A.env, {PATIO_DADOS: path.join(pastaTeste, 'm-dados')})};
  fs.mkdirSync(path.join(pastaTeste, 'm-dados'));
  fs.copyFileSync(arq, path.join(pastaTeste, 'm-dados', 'propriedades.json'));
  confere((await cli(M, ['pronto'])).codigo === 0 && fs.existsSync(path.join(pastaTeste, 'm-dados', 'feishu.json')) &&
    !fs.existsSync(path.join(pastaTeste, 'm-dados', 'propriedades.json')), 'veio da 1.x: dados/propriedades.json vira dados/feishu.json');

  console.log('\n[3] Conferência pelo terminal');
  r = await cli(A, ['testar']);
  textos.push(r.saida);
  confere(r.codigo === 0 && /CONEXÃO COM FEISHU REALIZADA COM SUCESSO!/.test(r.saida), 'testar: conexão');
  confere(['PATIO_VEICULO', 'CONTROLE_DOCAS', 'PROGRAMACAO_EXPEDICAO'].every(t => r.saida.indexOf('TABELA: ' + t) >= 0) &&
    /REGISTROS NA PRIMEIRA PÁGINA: 100/.test(r.saida) && /EXISTEM MAIS PÁGINAS: true/.test(r.saida) && /CAMPOS: PLACA, TIPO_VEICULO/.test(r.saida),
  'testar: 1ª página das 3 tabelas (só os nomes dos campos)');
  confere(r.saida.indexOf('Motorista Teste') < 0 && r.saida.indexOf('TST1000') < 0, 'testar não mostra placas nem motoristas');
  r = await cli(A, ['diagnosticar']);
  textos.push(r.saida);
  confere(r.codigo === 0 && /TABELA PATIO_VEICULO: 150 registros/.test(r.saida) && /Registros com horário de conclusão: 38/.test(r.saida) &&
    /TABELA CONTROLE_DOCAS: 3 registros/.test(r.saida) && /TABELA PROGRAMACAO_EXPEDICAO: 2 registros/.test(r.saida) &&
    /Nenhum registro foi alterado/.test(r.saida), 'diagnosticar: as 3 tabelas, todas as páginas, somente leitura');
  confere(/CHECK_IN: 150 com valor · .* · data OK/.test(r.saida) && /FIM_OPERACAO: NÃO EXISTE na tabela/.test(r.saida) &&
    /Valores de STATUS PATIO: AGUARDANDO DOCA \(75\) · EM DOCA \(75\)/.test(r.saida) && /Valores de TIPO_EXPEDICAO: PRINCIPAL \(1\) · SECUNDARIA \(1\)/.test(r.saida) &&
    /PACOTES EXPEDIDOS: 2 com valor · número/.test(r.saida) && r.saida.indexOf('TST1000') < 0 && r.saida.indexOf('Motorista Teste') < 0,
  'diagnosticar: campos, formato, datas e categorias (sem placas nem nomes)');

  console.log('\n[4] Painel');
  let pagina = await (await fetch(A.url + '/')).text();
  confere(pagina.indexOf("fetch('api/' + fn,{method:'POST',credentials:'same-origin'})") > 0 && pagina.indexOf('google.script') < 0,
    'Index.html pede os dados ao servidor Node.js (sem google.script.run)');
  confere(pagina.indexOf('<title>SP GRU | Controle de Pátio</title>') > 0 && pagina.indexOf('Feito por Marcelo Wesley') > 0 &&
    pagina.indexOf("api('buscarVeiculosPatio'") > 0, 'Index.html: mesmo título, crédito e telas');
  confere(pagina.indexOf('.content>section{display:grid;gap:12px') > 0 && pagina.indexOf('border:1px solid var(--red)}') < 0 &&
    pagina.indexOf('.card {\n  background:var(--card);border:1px solid var(--line);') > 0 && pagina.indexOf('.table-wrap{border:1px solid var(--line)') > 0 &&
    pagina.indexOf('.yard-stats .stat-main{grid-row:span 1}') > 0 && pagina.indexOf('.table-wrap th,.table-wrap td{white-space:nowrap') > 0,
  'design do painel principal: borda cinza, 12 px entre os blocos, cartões sem buraco e tabelas sem quebrar palavras');
  confere(pagina.indexOf("$('dateStart').value = fmtDate(") > 0 && pagina.indexOf("openYardDetail('Destino: '+dest") > 0 &&
    pagina.indexOf('function tipoExpedicao(v)') > 0 && pagina.indexOf("$('unloadDay').value=shiftDay(Date.now());") > 0 && pagina.indexOf('CONCLUIDA(v.status)') > 0,
  'dados: datas do filtro, nome do destino, tipo SC/DC, dia do turno atual e status com emoji');
  const ini = {...contagem};
  j = await (await chamar(A, 'buscarVeiculosPatio')).json();
  confere(j.ok && j.result.length === 150, 'buscarVeiculosPatio: 150 veículos (2 páginas do Feishu)');
  const v0 = j.result[0], v1 = j.result[1], v2 = j.result[2];
  confere(v0.placa === 'TST1000' && v0.motorista === 'Motorista Teste 0' && v0.status === 'EM DOCA' && v0.docaIds[0] === 'recDoca0' &&
    v0.doca === '' && v0.fimDescarga && v0.campoFimDescarga === 'FIM_DESCARGA', 'campos do pátio (texto, vínculo sem virar nome, fim da descarga)');
  confere(v1.checkout && v1.fimDescarga === null && v1.campoFimDescarga === '' && v2.fimDescarga === null && v2.docaIds.length === 1,
    'CHECK_OUT sem docagem não conta como fim da descarga');
  confere(j.result[3].checkin === Date.UTC(2026, 10, 8, 17, 30) && j.result[4].horaDocagem === agora - 4 * 60000 &&
    typeof v0.checkin === 'number' && typeof v0.horaDocagem === 'number', 'datas do Feishu em qualquer formato (data, texto, fórmula) chegam como data');
  j = await (await chamar(A, 'buscarDocasFeishu')).json();
  confere(j.ok && j.result.total === 3 && j.result.livres === 1 && j.result.ocupadas === 2 && j.result.naoClassificadas === 0 &&
    j.result.docas[1].veiculoIds[0] === 'recPatio1', 'buscarDocasFeishu (status com emoji "🟢 Livre" conta como LIVRE)');
  j = await (await chamar(A, 'buscarProgramacaoExpedicao')).json();
  confere(j.ok && j.result.length === 2 && j.result[1].pacotes === 200 && j.result[0].viagem === 'TESTE-EXP-1' && j.result[0].tipo === 'PRINCIPAL',
    'buscarProgramacaoExpedicao');
  confere(contagem.lista - ini.lista === 4 && contagem.auth - ini.auth === 1, 'consultas: 2 páginas + 1 + 1, com um token só');

  console.log('\n[5] Várias pessoas ao mesmo tempo');
  const antes = {...contagem};
  const respostas = await Promise.all(Array.from({length: 8}, () => chamar(A, 'buscarVeiculosPatio').then(x => x.json())));
  confere(respostas.every(x => x.ok && x.result.length === 150) && contagem.lista === antes.lista && contagem.auth === antes.auth,
    'dentro de 30 s: 8 pedidos e nenhuma consulta nova ao Feishu');
  const gz = await new Promise((ok, falha) => {
    const q = http.request(A.url + '/api/buscarDocasFeishu', {method: 'POST', headers: {'Accept-Encoding': 'gzip'}}, res => {
      const partes = []; res.on('data', c => partes.push(c)).on('end', () => ok({cab: res.headers, corpo: Buffer.concat(partes)}));
    });
    q.on('error', falha); q.end();
  });
  confere(gz.cab['content-encoding'] === 'gzip' && JSON.parse(zlib.gunzipSync(gz.corpo)).result.total === 3, 'resposta comprimida (gzip)');

  const B = iniciar('b', {porta: 3792, cacheSegundos: 5}, feishuUrl);
  fs.copyFileSync(arq, path.join(B.dir, 'dados', 'feishu.json'));
  await noAr(B);
  const antesB = {...contagem};
  const juntas = await Promise.all([].concat(
    Array.from({length: 4}, () => chamar(B, 'buscarVeiculosPatio').then(x => x.json())),
    Array.from({length: 3}, () => chamar(B, 'buscarDocasFeishu').then(x => x.json()))));
  confere(juntas.every(x => x.ok) && contagem.lista - antesB.lista === 3 && contagem.auth - antesB.auth === 1,
    '7 pedidos juntos de 2 tabelas, sem nada guardado: 1 consulta por tabela e 1 token');
  await espera(5200);
  const antesB2 = {...contagem};
  j = await (await chamar(B, 'buscarVeiculosPatio')).json();
  confere(j.ok && contagem.lista - antesB2.lista === 2 && contagem.auth === antesB2.auth, 'passou o tempo (cacheSegundos): consulta de novo, com o mesmo token');
  tokensValidos.clear();
  await espera(5200);
  const antesB3 = {...contagem};
  j = await (await chamar(B, 'buscarVeiculosPatio')).json();
  confere(j.ok && j.result.length === 150 && contagem.auth - antesB3.auth === 1 && contagem.lista - antesB3.lista === 3,
    'Feishu recusou o token antes da hora: pega outro sozinho e continua');

  console.log('\n[6] Segurança');
  confere((await chamar(A, 'testar')).status === 403 && (await chamar(A, 'diagnosticar')).status === 403, 'testar e diagnosticar não abrem pelo link');
  confere((await chamar(A, 'constructor')).status === 403 && (await chamar(A, 'run')).status === 403, 'nome estranho de função: recusado');
  confere((await fetch(A.url + '/api/buscarDocasFeishu')).status === 404, 'só POST nos dados');
  confere((await fetch(A.url + '/feishu.json')).status === 404 && (await fetch(A.url + '/dados/feishu.json')).status === 404, 'arquivo do Feishu não abre pelo link');

  console.log('\n[7] Erros do Feishu');
  const C = iniciar('c', {porta: 3793}, feishuUrl);
  const certo = JSON.parse(fs.readFileSync(arq, 'utf8'));
  fs.writeFileSync(path.join(C.dir, 'dados', 'feishu.json'), JSON.stringify(Object.assign({}, certo, {FEISHU_TABLE_DOCAS: 'tbl_nao_existe'})));
  await noAr(C);
  j = await (await chamar(C, 'buscarDocasFeishu')).json();
  confere(!j.ok && j.error === 'Erro ao consultar Feishu: NOTEXIST', 'tabela errada: a mensagem do Feishu chega no painel');
  j = await (await chamar(C, 'buscarProgramacaoExpedicao')).json();
  confere(j.ok && j.result.length === 2, 'as outras tabelas continuam funcionando');
  fs.writeFileSync(path.join(C.dir, 'dados', 'feishu.json'), JSON.stringify(Object.assign({}, certo, {FEISHU_APP_SECRET: 'segredo-errado'})));
  j = await (await chamar(C, 'buscarVeiculosPatio')).json();
  confere(!j.ok && j.error === 'Falha na autenticação com Feishu: app secret invalid', 'App Secret trocado e errado: avisa na hora (sem reiniciar)');
  fs.writeFileSync(path.join(C.dir, 'dados', 'feishu.json'), JSON.stringify(certo));
  await espera(10200);
  j = await (await chamar(C, 'buscarDocasFeishu')).json();
  confere(j.ok && j.result.total === 3, 'erro guardado só 10 s: dados corrigidos voltam a funcionar sem reiniciar');
  const F = iniciar('f', {porta: 3796}, 'http://127.0.0.1:9');
  fs.writeFileSync(path.join(F.dir, 'dados', 'feishu.json'), JSON.stringify(certo));
  await noAr(F);
  j = await (await chamar(F, 'buscarDocasFeishu')).json();
  confere(!j.ok && /^Sem acesso ao Feishu/.test(j.error), 'sem internet para o Feishu: "Sem acesso ao Feishu"');

  console.log('\n[8] Senha do painel');
  const D = iniciar('d', {porta: 3794, senha: 'senha-teste-123'}, feishuUrl);
  fs.copyFileSync(arq, path.join(D.dir, 'dados', 'feishu.json'));
  await noAr(D);
  pagina = await (await fetch(D.url + '/')).text();
  confere(/type="password"/.test(pagina) && pagina.indexOf('buscarVeiculosPatio') < 0, 'sem senha: só a tela de entrar');
  confere((await chamar(D, 'buscarDocasFeishu')).status === 401, 'dados sem senha: recusado');
  r = await fetch(D.url + '/entrar', {method: 'POST', redirect: 'manual', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'senha=errada'});
  confere(r.status === 401, 'senha errada: recusada');
  r = await fetch(D.url + '/entrar', {method: 'POST', redirect: 'manual', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'senha=senha-teste-123'});
  const biscoito = String(r.headers.get('set-cookie') || '').split(';')[0];
  confere(r.status === 303 && /^jt_painel_patio=/.test(biscoito), 'senha certa: entra (cookie de 30 dias)');
  pagina = await (await fetch(D.url + '/', {headers: {Cookie: biscoito}})).text();
  j = await (await chamar(D, 'buscarDocasFeishu', {Cookie: biscoito})).json();
  confere(pagina.indexOf('buscarVeiculosPatio') > 0 && j.ok && j.result.total === 3, 'com o cookie: painel e dados');

  console.log('\n[9] Link com caminho (Windows: https://NOTEBOOK.ts.net/patio)');
  const W = iniciar('w', {porta: 3797, caminho: '/patio'}, feishuUrl);
  fs.copyFileSync(arq, path.join(W.dir, 'dados', 'feishu.json'));
  await noAr(W);
  r = await fetch(W.url + '/patio', {redirect: 'manual'});
  confere(r.status === 301 && r.headers.get('location') === '/patio/', '/patio vai para /patio/ (os pedidos api/… ficam dentro de /patio)');
  pagina = await (await fetch(W.url + '/patio/')).text();
  j = await (await chamar(W, 'buscarDocasFeishu', {}, '/patio')).json();
  confere(pagina.indexOf("fetch('api/' + fn") > 0 && j.ok && j.result.total === 3, 'painel e dados em /patio/');

  console.log('\n[10] O App Secret nunca aparece');
  saidas.forEach(s => textos.push(s.saida));
  for (const fn of ['buscarVeiculosPatio', 'buscarDocasFeishu', 'buscarProgramacaoExpedicao']) textos.push(await (await chamar(A, fn)).text());
  textos.push(await (await fetch(A.url + '/saude')).text());
  confere(textos.every(t => t.indexOf(SEGREDO) < 0), 'nem nas respostas, nem no registro do servidor, nem no terminal');

  console.log('\n[11] Pacote (Node.js puro)');
  const {gerar, ARQUIVOS} = require('../gerar-zip');
  const zipArq = gerar(path.join(pastaTeste, 'dist'));
  const lista = execFileSync('unzip', ['-Z1', zipArq], {encoding: 'utf8'}).trim().split('\n');
  confere(/CONTROLE_PATIO_V\d+_\d+(_\d+)?\.zip$/.test(zipArq) && lista.length === ARQUIVOS.length && lista.every(f => f.indexOf('controle-patio/') === 0),
    'ZIP com a pasta controle-patio/ e todos os arquivos');
  confere(!lista.some(f => /dados|config\.json|test\/|\.gs$/.test(f)), 'ZIP sem dados, config.json, testes e arquivos .gs');
  confere(ARQUIVOS.every(f => !/google\.script|PropertiesService|UrlFetchApp|HtmlService|SpreadsheetApp|CacheService/.test(fs.readFileSync(path.join(APP, f), 'utf8'))),
    'nenhum arquivo usa nada do Google Apps Script');
  confere(['iniciar.bat', 'configurar.bat', 'link-publico.bat', 'iniciar-com-windows.bat'].every(f => lista.indexOf('controle-patio/' + f) >= 0 &&
    /\r\n/.test(fs.readFileSync(path.join(APP, f), 'utf8')) && !/[^\r]\n/.test(fs.readFileSync(path.join(APP, f), 'utf8'))), 'ZIP com os .bat do Windows (linhas CRLF)');

  console.log('\n[12] Windows e servidor');
  const cfgMod = path.join(APP, 'lib', 'config.js');
  const padrao = plataforma => execFileSync(process.execPath, ['-e', "Object.defineProperty(process,'platform',{value:'" + plataforma + "'});" +
    "const {PADRAO}=require(" + JSON.stringify(cfgMod) + ");console.log(PADRAO.portaLink+' '+(PADRAO.caminho||'-'))"], {encoding: 'utf8'}).trim();
  confere(padrao('linux') === '10000 -', 'servidor (Linux): link na porta 10000');
  confere(padrao('win32') === '443 /patio', 'notebook (Windows): link na 443 com /patio (as outras portas são dos outros painéis)');
  const linkCfg = execFileSync(process.execPath, [path.join(APP, 'lib', 'link.js'), 'config'], {env: A.env, encoding: 'utf8'}).trim();
  confere(linkCfg === '3791 10000 -', 'lib/link.js config (usado pelo link-publico.bat): porta, porta do link e caminho');
  const bat = fs.readFileSync(path.join(APP, 'iniciar.bat'), 'utf8');
  confere(/patio\.js pronto/.test(bat) && /patio\.js configurar/.test(bat) && /server\.js/.test(bat) && /C:\\dashmaster\\node\\node\.exe/.test(bat),
    'iniciar.bat: usa o node.exe do DashMaster, pede o Feishu na 1ª vez e abre o servidor');

  console.log('\n[13] V2.3: dados que não apareciam (tabela sem FIM_DESCARGA nem FLUXO "RECEBIMENTO" exato)');
  const {fimOuCheckout} = require(path.join(APP, 'lib', 'feishu.js'));
  const H = Date.UTC(2026, 10, 10, 13, 0);
  const f1 = fimOuCheckout({'STATUS PATIO': 'LIBERADO', HORA_DOCAGEM: H, CHECK_OUT: H + 40 * 60000});
  const f2 = fimOuCheckout({'STATUS PATIO': 'LIBERADO', CHECK_OUT: H});
  const f3 = fimOuCheckout({'STATUS PATIO': 'LIBERADO', HORA_DOCAGEM: H, CHECK_OUT: H - 60000});
  const f4 = fimOuCheckout({'STATUS PATIO': 'CANCELADO', HORA_DOCAGEM: H, CHECK_OUT: H + 60000});
  const f5 = fimOuCheckout({FIM_DESCARGA: H + 10 * 60000, HORA_DOCAGEM: H, CHECK_OUT: H + 40 * 60000});
  confere(f1.valor === H + 40 * 60000 && f1.campo === 'CHECK_OUT' && f2.valor === null && f3.valor === null && f4.valor === null &&
    f5.valor === H + 10 * 60000 && f5.campo === 'FIM_DESCARGA',
    'sem FIM_DESCARGA: descarga concluída pelo CHECK_OUT depois da docagem (sem docagem, check-out antes da docagem ou cancelado: não conta)');
  const pg = fs.readFileSync(path.join(APP, 'Index.html'), 'utf8');
  confere(pg.indexOf("yardStatus(v.fluxo)==='RECEBIMENTO'") < 0 && /function isRecebimento\(v\)/.test(pg) && /semFluxo = !vehicles\.some/.test(pg) &&
    /RECEB\|DESCARG/.test(pg), 'FLUXO: aceita variações de "RECEBIMENTO"; tabela sem FLUXO não zera as descargas, docagens e a fila');
  // 17/11 (pedido): T3 do dia = a noite ANTERIOR (22h do dia anterior até 05h59), na Portaria e na FIFO.
  {
    const vmT = require('vm'), ctx = vmT.createContext({Intl, Date, Number, String});
    const fn = nome => { const m = pg.match(new RegExp('function ' + nome + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}')); return m ? m[0] : ''; };
    vmT.runInContext(['dateParts', 'dateKey', 'shiftDay', 't3Range', 'shiftFromTime', 'operationalDate'].map(fn).join('\n'), ctx);
    const sp = (d, h, mi) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h + 3, mi || 0); // horário de São Paulo
    const dia = (d, h, mi) => ctx.shiftDay(sp(d, h, mi)), turno = (d, h) => ctx.shiftFromTime(sp(d, h));
    confere(dia('2026-11-16', 22) === '2026-11-17' && dia('2026-11-16', 23, 59) === '2026-11-17' && dia('2026-11-17', 0) === '2026-11-17' &&
      dia('2026-11-17', 5, 59) === '2026-11-17' && dia('2026-11-17', 6) === '2026-11-17' && dia('2026-11-17', 21, 59) === '2026-11-17' &&
      dia('2026-11-17', 22) === '2026-11-18' && dia('2026-11-30', 23) === '2026-12-01' && turno('2026-11-16', 22) === 'T3' && turno('2026-11-17', 5) === 'T3' &&
      ctx.t3Range('2026-11-17') === '16/11 22h → 17/11 06h' && ctx.t3Range('2026-12-01') === '30/11 22h → 01/12 06h',
      'Portaria/FIFO: T3 de 17/11 = 16/11 22h até 17/11 05h59 (a noite anterior); 22h de 17/11 já é o T3 de 18/11');
    // A Expedição continua com a regra dela (Hoje/Amanhã pela saída da viagem).
    confere(ctx.operationalDate(sp('2026-11-17', 2)) === '2026-11-16' && /allowed\.includes\(operationalDate\(t\)\)/.test(pg) &&
      !/shiftDay\(ms\(v\.saida\)\)/.test(pg) && (pg.match(/shiftDay\(ms\(v\.horaDocagem\)\)/g) || []).length >= 4 &&
      /shiftDay\(ms\(v\.fimDescarga\)\)/.test(pg) && /\$\('unloadDay'\)\.value=shiftDay\(Date\.now\(\)\)/.test(pg),
      'Portaria (turnos, horários, docas, lista) e FIFO usam o dia do turno; a Expedição não muda');
  }
  const dg = await (await fetch(A.url + '/diagnostico')).text();
  confere(/TABELA PATIO_VEICULO: 150 registros/.test(dg) && /CHECK_OUT depois da docagem/.test(dg) && /Valores de STATUS PATIO/.test(dg) &&
    dg.indexOf('TST1000') < 0 && dg.indexOf('Motorista Teste') < 0 && dg.indexOf(SEGREDO) < 0,
    '/diagnostico pelo link: campos, quantidades e status (sem placas, nomes nem o App Secret)');

  console.log('\n[14] V2.5: Saídas próximas e avisos no Feishu pessoal dos responsáveis');
  {
    const criarAvisosT = require(path.join(APP, 'lib', 'avisos.js')).criarAvisos;
    const ag = Date.now(), min = n => ag + n * 60000;
    const viagem = (id, tipo, n, extra) => ({record_id: 'recAv' + id, fields: Object.assign({ID_VIAGEM: 'AV-' + id, TIPO_EXPEDICAO: tipo,
      DESTINO: 'DESTINO TESTE ' + id, STATUS: 'PLANEJADO', SAIDA_PROGRAMADA: min(n), 'PLACA CAVALO': 'TSA' + String(id).padStart(4, '0').slice(-4),
      MOTORISTA: [{text: 'Motorista Teste ' + id, type: 'text'}], TRANSPORTADORA: 'Transportadora Teste'}, extra || {})});
    TABELAS.tbl_exped_av = [
      viagem('15', 'PRINCIPAL', 10), viagem('30', 'SECUNDARIA', 25), viagem('60', 'PRINCIPAL', 50), viagem('90', 'PRINCIPAL', 90),
      viagem('ATR', 'SECUNDARIA', -5), viagem('ATR45', 'PRINCIPAL', -45), viagem('SAIU', 'PRINCIPAL', 10, {STATUS: '✅ Saiu'}),
      viagem('PATIO', 'PRINCIPAL', 20, {'PLACA CAVALO': 'TSP9Z99'}),
      viagem('RESP', 'SECUNDARIA', 12, {DESTINO: 'DC CAJAMAR TESTE', RESPONSAVEL: [{id: 'ou_testeviagem1', name: 'Pessoa Viagem Teste', en_name: 'Pessoa'}]})];
    TABELAS.tbl_patio_av = [
      {record_id: 'recPa1', fields: {PLACA: 'TSP-9Z99', 'STATUS PATIO': 'LIBERADO', CHECK_IN: min(-60), CHECK_OUT: min(-5)}},
      {record_id: 'recPa2', fields: {PLACA: 'TSA0015', 'STATUS PATIO': 'EM DOCA', CHECK_IN: min(-30)}}];
    TABELAS.tbl_resp = [
      {record_id: 'recR1', fields: {RESPONSAVEL: [{id: 'ou_testeresp1', name: 'Responsável Teste 1'}], EXPEDICAO: 'TODAS'}},
      {record_id: 'recR2', fields: {NOME: 'Responsável Teste 2', EMAIL: 'responsavel2@teste.invalid', 'EXPEDIÇÃO': 'DC'}},
      {record_id: 'recR3', fields: {NOME: 'Responsável Teste 3', TELEFONE: [{text: '(11) 90000-0001', type: 'text'}], AVISOS: ['15', 'Atrasado']}},
      {record_id: 'recR4', fields: {NOME: 'Inativo Teste', EMAIL: 'inativo@teste.invalid', ATIVO: false}},
      {record_id: 'recR5', fields: {NOME: 'Sem Acesso Teste', EMAIL: 'semacesso@teste.invalid'}},
      {record_id: 'recR6', fields: {NOME: 'Destino Teste', EMAIL: 'destino@teste.invalid', DESTINO: 'Cajamar'}},
      {record_id: 'recR7', fields: {NOME: 'Sem contato Teste', EXPEDICAO: 'SC'}}];
    const G = iniciar('g', {porta: 3798, avisos: {intervaloSegundos: 5, responsaveis: [{nome: 'Config Teste', email: 'config@teste.invalid', expedicao: 'SC'}]}}, feishuUrl);
    fs.writeFileSync(path.join(G.dir, 'dados', 'feishu.json'), JSON.stringify(Object.assign({}, certo,
      {FEISHU_TABLE_EXPEDICAO: 'tbl_exped_av', FEISHU_TABLE_PATIO: 'tbl_patio_av', FEISHU_TABLE_RESPONSAVEIS: 'tbl_resp'})));
    await noAr(G);
    for (let i = 0; i < 60 && mensagens.length < 20; i++) await espera(250);
    const ok = mensagens.filter(x => !x.erro), erros = mensagens.filter(x => x.erro);
    const de = id => ok.filter(x => x.id === id).map(x => (x.card.header.title.content.match(/AV-\w+/) || [''])[0]).sort().join(' ');
    confere(ok.length === 15 && erros.length === 5, '1ª conferência: 15 avisos e 5 recusados pelo Feishu (pessoa fora do alcance do app)');
    confere(de('ou_testeresp1') === 'AV-15 AV-30 AV-60 AV-ATR AV-RESP' && de('responsavel2@teste.invalid') === 'AV-30 AV-ATR AV-RESP' &&
      de('ou_testetel1') === 'AV-15 AV-ATR AV-RESP' && de('config@teste.invalid') === 'AV-15 AV-60' && de('destino@teste.invalid') === 'AV-RESP' &&
      de('ou_testeviagem1') === 'AV-RESP' && de('inativo@teste.invalid') === '',
    'quem recebe: todas, só DC, só 15 min e atraso (telefone), só SC (config.json), só o destino, o responsável da viagem; inativo não');
    confere(!ok.some(x => /AV-(90|ATR45|SAIU|PATIO)\b/.test(x.card.header.title.content)),
      'não avisa: mais de 60 min, atrasada há mais de 30 min, STATUS "Saiu" e caminhão já liberado no pátio');
    const tipoDe = id => (ok.find(x => x.id === id) || {}).tipo;
    confere(tipoDe('ou_testeresp1') === 'open_id' && tipoDe('responsavel2@teste.invalid') === 'email' && tipoDe('ou_testetel1') === 'open_id' &&
      contagem.telefone === 1 && ok.every(x => x.msgType === 'interactive'), 'pessoa (open_id), e-mail e telefone (vira open_id, 1 consulta)');
    const cartaoDe = v => (ok.find(x => x.id === 'ou_testeresp1' && x.card.header.title.content.indexOf(v) >= 0) || {}).card || {header: {title: {}}};
    const c15 = cartaoDe('AV-15'), cAtr = cartaoDe('AV-ATR');
    confere(c15.header.template === 'red' && cartaoDe('AV-30').header.template === 'orange' && cartaoDe('AV-60').header.template === 'yellow' &&
      cAtr.header.template === 'carmine' && /^🚚 Saída em (9|10) min · AV-15$/.test(c15.header.title.content) && /^⚠️ Saída ATRASADA · (5|6) min · AV-ATR$/.test(cAtr.header.title.content),
    'cartão: cor e título por etapa (15 min vermelho, 30 laranja, 60 amarelo, atrasada)');
    const corpo15 = JSON.stringify(c15.elements);
    confere(/DESTINO TESTE 15/.test(corpo15) && /Saída programada/.test(corpo15) && /\*\*Expedição\*\*\\nSC/.test(corpo15) && /TSA0015/.test(corpo15),
      'cartão: destino, horário, SC/DC e placa');
    const antes = mensagens.length, antesTel = contagem.telefone;
    await espera(6000);
    confere(mensagens.length === antes && contagem.telefone === antesTel, 'conferências seguintes: nada repetido (nem os recusados)');
    j = await (await chamar(G, 'statusAvisos')).json();
    const st = j.result || {};
    confere(j.ok && st.ativo && st.minutos.join() === '60,30,15' && st.responsaveis === 6 && st.fontes.join() === 'tabela,config,viagem' &&
      st.enviadosHoje === 15 && /230013/.test(st.ultimoErro.msg) && /Disponibilidade/.test(st.ultimoErro.msg),
    '/api/statusAvisos: ativo, 60/30/15, 6 responsáveis, enviados hoje e o último erro com a dica');
    const stTxt = JSON.stringify(j);
    confere(!/@|ou_|Teste|90000|AV-15\b/.test(stTxt.replace(/"viagem":"AV-\w+"/, '')), 'status sem e-mail, open_id, nomes nem telefones das pessoas');
    j = await (await chamar(G, 'buscarProgramacaoExpedicao')).json();
    const resp = (j.result || []).find(v => v.viagem === 'AV-RESP') || {};
    confere(j.ok && resp.responsavel === 'Pessoa Viagem Teste' && JSON.stringify(j).indexOf('ou_testeviagem1') < 0,
      'painel recebe o nome do responsável da viagem, nunca o id do Feishu');
    confere(fs.existsSync(path.join(G.dir, 'dados', 'avisos-enviados.json')) && /Avisos de saída enviados no Feishu: 15 \(5 com erro\)/.test(G.saida) &&
      /Avisos de saída: no Feishu pessoal dos responsáveis \(60, 30, 15 min antes e atraso\)/.test(G.saida), 'registro do servidor e dados/avisos-enviados.json');
    const antesT = mensagens.length;
    r = await cli(G, ['testar-avisos']);
    const teste = mensagens.slice(antesT);
    confere(r.codigo === 0 && teste.filter(x => !x.erro).length === 5 && teste.filter(x => x.erro).length === 1 &&
      teste.filter(x => !x.erro).every(x => x.card.header.title.content === '✅ Teste dos avisos de saída') && /ERRO Sem Acesso Teste \(email\): .*230013/.test(r.saida) &&
      /Responsáveis cadastrados: 6/.test(r.saida), 'patio.js testar-avisos: mensagem de teste para cada responsável (e o erro de quem não recebe)');
    r = await cli(G, ['status']);
    confere(/FEISHU_TABLE_RESPONSAVEIS\s+tbl_resp/.test(r.saida) && (await cli(A, ['status'])).saida.match(/FEISHU_TABLE_RESPONSAVEIS\s+\(opcional, não usado\)/),
      'status: tabela de responsáveis (opcional)');
    confere([G.saida, r.saida].every(t => t.indexOf(SEGREDO) < 0), 'App Secret não aparece nos avisos');
    pagina = await (await fetch(G.url + '/')).text();
    confere(/id="saidasSection"/.test(pagina) && pagina.indexOf("['Saídas próximas','即将发车','⏱']") > 0 && /api\/statusAvisos/.test(pagina) &&
      /function sxBip\(/.test(pagina) && /sxSaiuPeloPatio\(v, x\)/.test(pagina) && /\? SAIDAS : 'Portaria'/.test(pagina),
      'tela "Saídas próximas" no menu (e pelo link #saidas), com som e situação dos avisos');
    const comLink = criarAvisosT({cfg: {pastaDados: G.dir, linkPublico: 'https://painel.teste.invalid:10000'}, feishu: {}}).cartao(
      {viagem: 'AV-X', destino: 'D', saida: Date.now() + 600000, tipo: 'PRINCIPAL'}, '15');
    confere(JSON.stringify(comLink).indexOf('"url":"https://painel.teste.invalid:10000/#saidas"') > 0, 'cartão: botão "Abrir Saídas próximas" com o link do painel');
  }

  console.log('\n[15] V2.5: regras dos avisos (relógio de mentira)');
  {
    const saidasMod = require(path.join(APP, 'lib', 'saidas.js'));
    const {criarAvisos} = require(path.join(APP, 'lib', 'avisos.js'));
    const T0 = Date.UTC(2026, 11, 9, 15, 0);
    let T = T0;
    const pasta = () => fs.mkdtempSync(path.join(pastaTeste, 'av-'));
    const pessoa = (id, extra) => Object.assign({nome: id, alvos: [{tipo: id.indexOf('+') === 0 ? 'mobile' : 'open_id', id, nome: id}], expedicao: '', destinos: [], avisos: [], ativo: true}, extra || {});
    function falso(prog, resp, op) {
      op = op || {};
      const f = {env: [], tel: 0, falhas: 0,
        buscarProgramacaoExpedicao: async () => (typeof prog === 'function' ? prog() : prog),
        buscarResponsaveis: async () => resp,
        buscarVeiculosPatio: async () => op.patio || [],
        enviarMensagem: async (tipo, id, card) => {
          const erro = op.falha && op.falha(id);
          if (erro) { f.falhas++; throw erro; }
          f.env.push({tipo, id, cor: card.header.template, titulo: card.header.title.content});
          return {};
        },
        idsPorTelefone: async tels => { f.tel++; return Object.assign({}, ...tels.map(t => (op.telefones && op.telefones[t] ? {[t]: op.telefones[t]} : {}))); }};
      return f;
    }
    const cfgDe = (dir, av) => ({pastaDados: dir, avisos: Object.assign({}, av || {})});
    let saida = T0 + 70 * 60000;
    const prog1 = () => [{id: 'r1', viagem: 'U-1', tipo: 'PRINCIPAL', destino: 'DESTINO', status: 'PLANEJADO', saida}];
    const f1 = falso(prog1, [pessoa('ou_a')]);
    const a1 = criarAvisos({cfg: cfgDe(pasta()), feishu: f1, agora: () => T});
    const passo = async m => { T = T0 + m * 60000; await a1.conferir(); };
    await passo(0); const n0 = f1.env.length;
    await passo(12); const n1 = f1.env.length; await a1.conferir();
    await passo(45); await passo(69); await passo(71); await passo(75);
    saida = T0 + 100 * 60000; await passo(75);
    confere(n0 === 0 && n1 === 1 && f1.env.map(x => x.cor).join() === 'yellow,orange,red,carmine,orange' && f1.env[0].titulo === '🚚 Saída em 58 min · U-1' &&
      f1.env[3].titulo === '⚠️ Saída ATRASADA · 1 min · U-1', 'uma mensagem por etapa (60 → 30 → 15 → atrasada), sem repetir; saída reprogramada avisa de novo');
    T = T0;
    const dir2 = pasta(), prog2 = [{id: 'r2', viagem: 'U-2', tipo: 'SECUNDARIA', destino: 'X', status: '', saida: T0 + 10 * 60000}];
    const f2 = falso(prog2, [pessoa('ou_b')]);
    await criarAvisos({cfg: cfgDe(dir2), feishu: f2, agora: () => T}).conferir();
    const f2b = falso(prog2, [pessoa('ou_b')]);
    await criarAvisos({cfg: cfgDe(dir2), feishu: f2b, agora: () => T}).conferir();
    confere(f2.env.length === 1 && f2.env[0].cor === 'red' && f2b.env.length === 0, 'sem retroativo (a 10 min: só o de 15) e servidor reiniciado não repete');
    const prog3 = [
      {id: 'a', viagem: 'X-ATR40', tipo: 'PRINCIPAL', status: '', saida: T0 - 40 * 60000},
      {id: 'b', viagem: 'X-SAIU', tipo: 'PRINCIPAL', status: 'Saída realizada', saida: T0 + 5 * 60000},
      {id: 'c', viagem: 'X-TRANS', tipo: 'PRINCIPAL', status: '🚛 Em trânsito', saida: T0 + 5 * 60000},
      {id: 'd', viagem: 'X-PATIO', tipo: 'PRINCIPAL', status: 'CARREGANDO', saida: T0 + 5 * 60000, placaCavalo: 'TST-1A23'},
      {id: 'e', viagem: 'X-SEMDATA', tipo: 'PRINCIPAL', status: '', saida: null}];
    const f3 = falso(prog3, [pessoa('ou_c')], {patio: [{placa: 'TST1A23', status: '✅ Liberado', checkin: T0 - 3600000, checkout: T0 - 600000}]});
    await criarAvisos({cfg: cfgDe(pasta()), feishu: f3, agora: () => T}).conferir();
    const f3b = falso(prog3, [pessoa('ou_c')]);
    await criarAvisos({cfg: cfgDe(pasta(), {atrasado: false}), feishu: f3b, agora: () => T}).conferir();
    confere(f3.env.length === 0 && f3b.env.length === 1 && /X-PATIO/.test(f3b.env[0].titulo),
      'não avisa: atrasada há 40 min, Saída realizada, Em trânsito, liberada no pátio, sem horário (sem a leitura do pátio, avisa)');
    const f3c = falso([prog3[0]].map(v => Object.assign({}, v, {saida: T0 - 3 * 60000})), [pessoa('ou_c')]);
    await criarAvisos({cfg: cfgDe(pasta(), {atrasado: false}), feishu: f3c, agora: () => T}).conferir();
    confere(f3c.env.length === 0, 'avisos.atrasado = false: sem aviso de atraso');
    const prog4 = [{id: 's', viagem: 'F-SC', tipo: 'PRINCIPAL', destino: 'SC GUARULHOS', saida: T0 + 10 * 60000},
      {id: 'd', viagem: 'F-DC', tipo: 'SECUNDARIA', destino: 'DC CAJAMAR', saida: T0 + 25 * 60000}];
    Object.defineProperty(prog4[1], 'alvos', {value: [{tipo: 'open_id', id: 'ou_todas'}, {tipo: 'open_id', id: 'ou_viagem'}], enumerable: false});
    const f4 = falso(prog4, [pessoa('ou_dc', {expedicao: 'DC'}), pessoa('ou_dest', {destinos: ['cajamar']}), pessoa('ou_15', {avisos: ['15']}), pessoa('ou_todas', {expedicao: 'TODAS'})]);
    await criarAvisos({cfg: cfgDe(pasta()), feishu: f4, agora: () => T}).conferir();
    const quem = v => f4.env.filter(x => x.titulo.indexOf(v) >= 0).map(x => x.id).sort().join(' ');
    confere(quem('F-SC') === 'ou_15 ou_todas' && quem('F-DC') === 'ou_dc ou_dest ou_todas ou_viagem',
      'filtros: SC/DC, destino, quais avisos; quem está na tabela e na viagem recebe uma vez só');
    const f5 = falso(prog2, [pessoa('+5511999990000'), pessoa('+5511988887777')], {telefones: {'+5511988887777': 'ou_tel'}});
    const a5 = criarAvisos({cfg: cfgDe(pasta()), feishu: f5, agora: () => T});
    await a5.conferir(); await a5.conferir();
    confere(f5.env.length === 1 && f5.env[0].id === 'ou_tel' && f5.env[0].tipo === 'open_id' && f5.tel === 2 &&
      /não encontrado no Feishu/.test(a5.status().ultimoErro.msg) && a5.status().ultimoErro.msg.indexOf('99990000') < 0,
    'telefone: vira open_id; telefone que o Feishu não acha avisa o erro uma vez (sem mostrar o número)');
    let quedas = 1;
    const f6 = falso(prog2, [pessoa('ou_d')], {falha: () => (quedas-- > 0 ? new Error('rede caiu') : null)});
    const a6 = criarAvisos({cfg: cfgDe(pasta()), feishu: f6, agora: () => T});
    await a6.conferir(); await a6.conferir();
    confere(f6.falhas === 1 && f6.env.length === 1, 'queda de rede: tenta de novo na conferência seguinte');
    const f7 = falso(prog2, [pessoa('ou_e')]);
    await criarAvisos({cfg: cfgDe(pasta(), {ativo: false}), feishu: f7, agora: () => T}).conferir();
    await criarAvisos({cfg: cfgDe(pasta()), feishu: f7, agora: () => T, pronto: () => false}).conferir();
    confere(f7.env.length === 0, 'avisos desligados (avisos.ativo = false) ou Feishu sem os dados: nada');
    const f8 = falso(prog1, [pessoa('ou_f')]);
    const a8 = criarAvisos({cfg: cfgDe(pasta(), {minutos: [120, 10]}), feishu: f8, agora: () => T});
    T = saida - 100 * 60000; await a8.conferir(); T = saida - 9 * 60000; await a8.conferir();
    confere(f8.env.length === 2 && a8.status().minutos.join() === '120,10', 'minutos configuráveis (avisos.minutos no config.json)');
    // Mesma regra na tela (Index.html) e no servidor (lib/saidas.js).
    const vmS = require('vm'), ctxS = vmS.createContext({});
    const linha = re => (pg.match(re) || [''])[0];
    const bloco = nome => (pg.match(new RegExp('function ' + nome + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}')) || [''])[0];
    vmS.runInContext([bloco('norm'), bloco('yardStatus'), linha(/const SX_MIN = .*;/), linha(/const SX_SAIU = .*;/), linha(/function jaSaiu\(status\).*/), bloco('etapaSaida')]
      .join('\n') + '\nthis.e = etapaSaida; this.j = jaSaiu;', ctxS);
    const casos = [-3000, -61, -1, 0, 1, 59, 600, 899, 900, 901, 1799, 1800, 1801, 3599, 3600, 3601, 7200].map(sg => T0 + sg * 1000);
    const status = ['SAIU', '✅ Saiu', 'Saída realizada', 'EXPEDIDO', 'Concluído', 'em trânsito', 'Cancelada', 'PLANEJADO', 'CARREGANDO', 'AGUARDANDO', '', 'Saindo'];
    confere(typeof ctxS.e === 'function' && casos.every(t => ctxS.e(t, T0) === saidasMod.etapa(t, T0)) && ctxS.e(null, T0) === null &&
      status.every(x => ctxS.j(x) === saidasMod.jaSaiu(x)) && saidasMod.jaSaiu('Saída realizada') && !saidasMod.jaSaiu('Saindo'),
    'tela e servidor: mesma etapa (60/30/15/atrasada) e mesmo "já saiu"');
    confere(saidasMod.tipoSigla('PRINCIPAL') === 'SC' && saidasMod.tipoSigla('Secundária') === 'DC' && saidasMod.tipoSigla('DC') === 'DC' &&
      saidasMod.tipoSigla('SC') === 'SC' && saidasMod.minutosAviso([15, '60', 30, 30, -1]).join() === '60,30,15', 'SC/DC e minutos');
    const {pessoas} = require(path.join(APP, 'lib', 'feishu.js'));
    const ps = pessoas([{id: 'ou_x1', name: 'A'}, {text: 'Fulano@Teste.invalid; (11) 98888-7777, ou_x2, texto qualquer'}]);
    confere(ps.map(x => x.tipo + ':' + x.id).join(' ') === 'open_id:ou_x1 email:fulano@teste.invalid mobile:+5511988887777 open_id:ou_x2',
      'responsável por pessoa do Feishu, e-mail, telefone (+55) ou open_id');
  }

  console.log('\n[16] V2.6: gráficos (coluna e pizza) e modo TV');
  {
    const vmG = require('vm'), ctxG = vmG.createContext({Intl, Date, Number, String, Math});
    const linha = re => (pg.match(re) || [''])[0];
    const bloco = nome => (pg.match(new RegExp('function ' + nome + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}')) || [''])[0];
    vmG.runInContext([bloco('dateParts'), bloco('dateKey'), bloco('operationalDate'), bloco('norm'), bloco('yardStatus'), bloco('tipoExpedicao'),
      linha(/const SX_SAIU = .*;/), linha(/function jaSaiu\(status\).*/), linha(/function sxSigla\(tipo\).*/), linha(/function sxCancelada\(v\).*/),
      linha(/const sxHoraIdx = .*;/), bloco('sxDoDia'),
      'var trips = []; var ms = x => (x == null ? null : Number(x)); var tripPatio = () => ({}); var sxSaiuPeloPatio = (v) => v.placaCavalo === "LIBERADA";',
      'this.doDia = (t, a) => { trips = t; return sxDoDia(a); }; this.horaIdx = sxHoraIdx;'].join('\n'), ctxG);
    const sp = (d, h, mi) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h + 3, mi || 0); // horário de São Paulo
    const agoraG = sp('2026-12-09', 14, 0);
    const dia = ctxG.doDia([
      {id: 'a', saida: sp('2026-12-09', 6, 0), status: 'SAIU', tipo: 'PRINCIPAL'},
      {id: 'b', saida: sp('2026-12-09', 13, 30), status: 'CARREGANDO', tipo: 'SECUNDARIA'},
      {id: 'c', saida: sp('2026-12-09', 23, 59), status: 'PLANEJADO', tipo: 'PRINCIPAL'},
      {id: 'd', saida: sp('2026-12-10', 2, 0), status: '', tipo: 'DC'},
      {id: 'e', saida: sp('2026-12-10', 7, 0), status: '', tipo: 'PRINCIPAL'},
      {id: 'f', saida: sp('2026-12-09', 9, 0), status: 'Cancelada', tipo: 'PRINCIPAL'},
      {id: 'g', saida: sp('2026-12-09', 5, 59), status: '', tipo: 'PRINCIPAL'},
      {id: 'h', saida: sp('2026-12-09', 10, 0), status: 'CARREGANDO', tipo: 'PRINCIPAL', placaCavalo: 'LIBERADA'},
      {id: 'i', saida: null, status: '', tipo: 'PRINCIPAL'}], agoraG);
    const res = dia.map(x => x.v.id + ':' + x.sit + ':' + x.h + ':' + x.tipo).join(' ');
    confere(res === 'a:saiu:0:SC h:saiu:4:SC b:atrasada:7:DC c:asair:17:SC d:asair:20:DC',
      'dia operacional 06h → 05h59 (sem cancelada, sem a de amanhã); Saíram (status ou pátio), Atrasadas e A sair; hora 06h = 1ª coluna');
    confere(ctxG.horaIdx(sp('2026-12-09', 6, 0)) === 0 && ctxG.horaIdx(sp('2026-12-09', 5, 59)) === 23 && ctxG.horaIdx(sp('2026-12-10', 0, 0)) === 18,
      'colunas por hora: 06h … 23h, 00h … 05h');
    confere(/<canvas id="sxColChart"/.test(pg) && /<canvas id="sxSitChart"/.test(pg) && /<canvas id="sxTipoChart"/.test(pg) &&
      /new Chart\(\$\('sxColChart'\), \{type:'bar'/.test(pg) && /type:'pie', plugins:\[sxPluginPizza\]/.test(pg) && /stacked:true/.test(pg),
      'coluna empilhada por hora e 2 pizzas (situação e SC × DC)');
    confere(/sxCharts\.col\.update\('none'\)/.test(pg) && /sxCharts\[nome\]\.update\('none'\)/.test(pg) && /sxAbrir\(/.test(pg),
      'atualiza sem piscar (sem recriar) e o clique abre as viagens');
    confere(/body\.sx-tv\{--u:calc\(100vh \/ 1080\)/.test(pg) && /body\.sx-tv \.sidebar/.test(pg) && /grid-template-areas:"top top top" "hero sit tipo" "col col col" "lanes lanes lanes"/.test(pg) &&
      /tvIni = hashIni\.match\(\/\^#tv\(\?:-\(sc\|dc\)\)\?\$\/i\)/.test(pg) && /navigator\.wakeLock/.test(pg) && /fetch\('saude'/.test(pg) &&
      /class="jt">J&amp;T<\/div><div><div class="logo-name">EXPRESS/.test(pg) && /function sxCaber\(\)/.test(pg),
    'modo TV: link #tv/#tv-sc/#tv-dc, tela inteira na altura da TV, logo J&T, cartões que cabem, tela acesa e recarga com versão nova');
    const vers = await (await fetch(A.url + '/saude')).json();
    confere(vers.versao === require('../package.json').version, '/saude diz a versão (a TV recarrega quando ela muda)');
  }

  saidas.forEach(s => s.filho.kill());
  feishu.close();
  fs.rmSync(pastaTeste, {recursive: true, force: true});
  console.log('\n' + (errados ? 'FALHOU: ' + errados + ' com problema, ' + certos + ' certas.' : 'OK: ' + certos + ' conferências certas, 0 com problema.'));
  process.exit(errados ? 1 : 0);
})().catch(e => {
  console.error(e);
  saidas.forEach(s => s.filho.kill());
  process.exit(1);
});
