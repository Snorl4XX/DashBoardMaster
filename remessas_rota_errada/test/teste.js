#!/usr/bin/env node
'use strict';
/**
 * Teste do app (sem JMS de verdade): regras da tabela de rotas, coleta completa contra o JMS de mentira, painel, filtros,
 * planilha, AuthToken, senha, segurança, gravação no disco, troca da tabela e bloqueio do JMS.
 * Uso: node test/teste.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawn} = require('child_process');
const falso = require('./jms_falso');

const PASTA_APP = path.join(__dirname, '..');
const app = require('../scraper.js');
let verificacoes = 0;
function ok(cond, msg) { assert.ok(cond, msg); verificacoes++; }
function igual(a, b, msg) { assert.deepStrictEqual(a, b, msg + ' (veio ' + JSON.stringify(a) + ', esperado ' + JSON.stringify(b) + ')'); verificacoes++; }
const esperar = ms => new Promise(r => setTimeout(r, ms));

// ============================================================================================ 1. regras (funções puras)
function testarRegras() {
  const R = app.montarRotas(fs.readFileSync(path.join(PASTA_APP, 'rotas.json'), 'utf8'));
  igual(R.avisos, [], 'tabela sem códigos repetidos em rotas diferentes');
  const caso = (codigo, caminhao, st, destino) => {
    const i = app.rotaPorNome(R, caminhao), r = app.conferir(R, i >= 0 ? [i] : [], {c: codigo, f: ''});
    igual(r.st, st, codigo + ' no caminhão ' + caminhao);
    if (destino !== undefined) igual(r.corretas.map(k => R.lista[k].nome).join(' / '), destino, 'destino correto de ' + codigo);
  };
  // Troncal (23/11)
  caso('GO,1,1', 'GO GYN', 'correta', 'GO GYN');
  caso('XAP,1,1', 'SC BNU', 'correta', 'SC BNU');
  caso('XAP,1,1', 'SP BRE', 'incorreta', 'SC BNU');
  caso('SP,402-01,9', 'DC TBT-SP', 'correta', 'DC TBT-SP');
  caso('GRU,402-09,9', 'DC TBT-SP', 'correta', 'DC TBT-SP');
  caso('GRU,402-02,9', 'DC TBT-SP', 'correta', 'DC TBT-SP');
  caso('SNS,1,1', 'BA FEC', 'correta', 'BA FEC');
  caso('CHV,1,1', 'MG CGE', 'correta', 'MG CGE');
  caso('NAT,1,1', 'CE FOR', 'correta', 'CE FOR');
  caso('NAT,1,1', 'SP BRE', 'incorreta', 'CE FOR');
  caso('LDB,1,1', 'PR SJS', 'correta', 'PR SJS');
  caso('MIA,1,1', 'PR SJS', 'correta', 'PR SJS');
  caso('BYE,1,1', 'PE JGS', 'correta', 'PE JGS');
  caso('RJ2,1,1', 'RJ SJM', 'correta', 'RJ SJM');
  caso('CDG,1,1', 'RJ SJM', 'correta', 'RJ SJM');
  caso('AL,1,1', 'SE AJU', 'correta', 'SE AJU');
  caso('BVB,1,1', 'AM MAO', 'correta', 'AM MAO');
  caso('AM,1,1', 'SP BRE', 'incorreta', 'AM MAO');
  caso('SOD,1,1', 'SP BRE', 'correta', 'SP BRE');
  caso('STM,1,1', 'SP BRE', 'correta', 'SP BRE');
  caso('SP,397-00,1', 'SP BRE', 'correta', 'SP BRE'); // SP com 2º segmento fora das outras rotas = SP BRE
  caso('SP,395-05,1', 'SP BRE', 'incorreta', 'DC GRU-SP'); // a rota que cita o 2º segmento vence a geral
  caso('GRU,381-21,1', 'DC GRU-SP', 'correta', 'DC GRU-SP');
  caso('GRU,378-04,1', 'DC GRU-SP', 'correta', 'DC GRU-SP');
  caso('GRU,378-04,1', 'DC SSZ-SP', 'incorreta', 'DC GRU-SP');
  caso('MRB,1,1', 'DF BSB', 'correta', 'DF BSB');
  caso('MRB,1,1', 'SP BRE', 'incorreta', 'DF BSB');
  caso('SBN,375-11,1', 'DC SBN-SP', 'correta', 'DC SBN-SP');
  caso('SBN,375-11,1', 'SBN', 'correta', 'DC SBN-SP'); // apelido
  caso('SBN,376-00,1', 'DC SBN-SP', 'fora_tabela', '');
  caso('BJE,1,1', 'PI THE', 'correta', 'PI THE');
  caso('MA,1,1', 'THE', 'correta', 'PI THE');
  caso('PA,1,1', 'PA ANA', 'correta', 'PA ANA');
  caso('SJP,1,1', 'SP RBP', 'correta', 'SP RBP');
  caso('JPN,1,1', 'MT CGB', 'correta', 'MT CGB');
  caso('ES,1,1', 'ES SRR', 'correta', 'ES SRR');
  caso('PPB,1,1', 'SP BRE', 'fora_tabela', '');
  // Secundária (16/11)
  caso('VLANA,1,1', 'DC S-VLANA-SP', 'correta', 'DC S-VLANA-SP');
  caso('GRU,404-09,1', 'F S-PQBOTU-SP', 'correta', 'F S-PQBOTU-SP');
  caso('GRU,404-08,1', 'F S-MGUE 02-SP', 'correta', 'F S-MGUE 02-SP');
  caso('GRU,404-10,1', 'F VLMT-SP', 'correta', 'F VLMT-SP');
  caso('GRU,404-01,1', 'S-MGUE-SP', 'correta', 'S-MGUE-SP');
  caso('GRU,404-11,1', 'F S-JBO-SP', 'correta', 'F S-JBO-SP');
  caso('GRU,378-06,1', 'DC SSZ-SP', 'correta', 'DC SSZ-SP');
  caso('GRU,404-13,1', 'S-MGUE 02-SP', 'correta', 'S-MGUE 02-SP');
  caso('SP,381-12,1', 'DC S-MOO 02-SP', 'correta', 'DC S-MOO 02-SP');
  caso('MOO,430-09,1', 'DC S-MOO 02-SP', 'correta', 'DC S-MOO 02-SP');
  caso('GRU,404-12,1', 'F S-SAP 02-SP', 'correta', 'F S-SAP 02-SP');
  caso('GRU,404-06,1', 'F S-PENHA 03-SP', 'correta', 'F S-PENHA 03-SP');
  caso('GRU,404-00,1', 'S-SRAF-SP', 'correta', 'S-SRAF-SP');
  caso('GRU,404-05,1', 'F S-PENHA-SP', 'correta', 'F S-PENHA-SP');
  caso('GRU,404-05,1', 'F S-PENHA 03-SP', 'incorreta', 'F S-PENHA-SP');
  caso('NOD,1,1', 'DC NOD-SP', 'correta', 'DC NOD-SP');
  caso('GRU,404-04,1', 'F S-MGUE-SP', 'correta', 'F S-MGUE-SP');
  caso('GRU,404-03,1', 'S-SAPOP-SP', 'correta', 'S-SAPOP-SP');
  caso('JDF,1,1', 'DC JDF-MG', 'correta', 'DC JDF-MG');
  caso('BAU,412-02,015', 'DC BAU-SP', 'correta', 'DC BAU-SP');
  caso('BAU,412-02,015', 'SP BRE', 'incorreta', 'DC BAU-SP');
  caso('MS,1,1', 'MS CGR', 'correta', 'MS CGR');
  caso('GRU,404-02,1', 'S-PENHA-SP', 'correta', 'S-PENHA-SP');
  caso('GRU,404-07,1', 'F S-PENHA 02-SP', 'correta', 'F S-PENHA 02-SP');
  caso('GRU,999-99,1', 'S-SRAF-SP', 'fora_tabela', '');
  caso('GRU', 'S-SRAF-SP', 'fora_tabela', '');
  // Escritas diferentes do mesmo código e do mesmo nome
  caso(' gru , 404—06 , 1', 'f s-penha 03 - sp', 'correta', 'F S-PENHA 03-SP');
  caso('GRU，404-06，1', 'F S-PENHA 03-SP', 'correta', 'F S-PENHA 03-SP');
  // Sem 3 Segmentos / não encontrada / aguardando / caminhão fora da tabela
  igual(app.conferir(R, [0], {c: '', f: ''}).st, 'sem_segmento', 'código vazio');
  igual(app.conferir(R, [0], {c: '--', f: ''}).st, 'sem_segmento', 'código "--"');
  igual(app.conferir(R, [0], {c: null, f: ''}).st, 'sem_segmento', 'código null');
  igual(app.conferir(R, [0], {c: '', f: 'nf'}).st, 'sem_segmento', 'não encontrada');
  igual(app.conferir(R, [0], null).st, 'aguardando', 'ainda não consultada');
  igual(app.conferir(R, [], {c: 'GO,1,1', f: ''}).st, 'sem_rota', 'caminhão fora da tabela');
  // Segmento conferido (chave dos gráficos)
  igual(app.conferir(R, [0], {c: 'BAU,412-02,015', f: ''}).sk, 'BAU', 'troncal: só o 1º');
  igual(app.conferir(R, [0], {c: 'GRU,404-06,1', f: ''}).sk, 'GRU,404-06', 'secundária: 1º e 2º');
  igual(app.conferir(R, [0], {c: 'SP,397-00,1', f: ''}).sk, 'SP,397-00', 'SP: 1º e 2º');
  // Turnos
  igual(app.turnoDe('2026-11-13 05:59:59'), 'T3', '05:59 = T3');
  igual(app.turnoDe('2026-11-13 06:00:00'), 'T1', '06:00 = T1');
  igual(app.turnoDe('2026-11-13 13:59:59'), 'T1', '13:59 = T1');
  igual(app.turnoDe('2026-11-13 14:00:00'), 'T2', '14:00 = T2');
  igual(app.turnoDe('2026-11-13 21:59:00'), 'T2', '21:59 = T2');
  igual(app.turnoDe('2026-11-13 22:00:00'), 'T3', '22:00 = T3');
  igual(app.turnoDe('2026-11-13 00:10:00.0'), 'T3', '00:10 = T3');
  igual(app.turnoDe(''), '', 'sem horário');
  igual(app.turnoDe(null), '', 'horário null');
  igual(app.horaDe('2026-11-13 00:10:00'), 0, 'hora 0');
  // Outros
  igual(app.remessaBase('888002719738926-001'), '888002719738926', 'volume sai da remessa');
  igual(app.listaCodigos('SC、SC1, XAP'), ['SC', 'SC1', 'XAP'], 'lista de códigos com 、');
  igual(app.celulaCsv('=1+1'), "'=1+1", 'CSV sem fórmula');
  igual(app.celulaCsv('a;b'), '"a;b"', 'CSV com ;');
  igual(app.limparToken(' authToken: "abc123" '), 'abc123', 'AuthToken colado com o nome');
  igual(app.limparToken('{"authToken":"xyz"}'), 'xyz', 'AuthToken em JSON');
  igual(app.paginaJms({data: null}).registros, [], 'data null vira lista vazia');
  igual(app.paginaJms({data: {records: [null, {a: 1}], pages: '2', total: '5'}}), {registros: [{a: 1}], paginas: 2, total: 5}, 'página com item nulo');
  igual(app.statusDe(4, app.codigosStatus({concluido: [4], emTransito: [3]})), 'concluido', 'status 4');
  igual(app.statusDe('3', app.codigosStatus({})), 'em_transito', 'status 3');
  igual(app.statusDe(1, app.codigosStatus({})), '', 'status 1 fora');
  igual(app.listaDias('2026-11-28', '2026-12-01'), ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'], 'dias do período');
  ok(!app.diaValido('2026-02-30') && app.diaValido('2026-02-28'), 'data inválida');
  // Tabela com erro: mensagem clara
  assert.throws(() => app.montarRotas('{rotas: ['), /não é um JSON válido/);
  assert.throws(() => app.montarRotas('{"rotas": [{"rota": ""}]}'), /sem o nome/);
  assert.throws(() => app.montarRotas('{"rotas": [{"rota": "X", "segundo": {"GRU": []}}]}'), /sem nenhum 2º segmento/);
  assert.throws(() => app.montarRotas('{"rotas": []}'), /sem a lista/);
  verificacoes += 4;
  const conflito = app.montarRotas('{"rotas": [{"rota": "A", "primeiro": ["X"]}, {"rota": "B", "primeiro": ["X"]}]}');
  ok(conflito.avisos.length === 1 && /X/.test(conflito.avisos[0]), 'código em duas rotas vira aviso');
  igual(app.conferir(conflito, [1], {c: 'X,1', f: ''}).st, 'correta', 'código em duas rotas: qualquer uma vale');
  const juntas = app.montarRotas('{"rotas": [{"rota": "SP BRE", "doca": "21", "primeiro": ["SP"]}, {"rota": "sp bre", "doca": "22", "primeiro": ["SP1"]}]}');
  igual(juntas.lista.length, 1, 'duas linhas da mesma rota viram uma');
  igual(juntas.lista[0].docas, ['21', '22'], 'docas das duas linhas');
}

// ============================================================================================ 2. app rodando contra o JMS de mentira
async function http(porta, caminho, opcoes) {
  const o = Object.assign({}, opcoes || {});
  o.headers = Object.assign({}, o.headers || {});
  if (o.json !== undefined) { o.method = o.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.json); delete o.json; }
  const r = await fetch('http://127.0.0.1:' + porta + caminho, o);
  const tipo = r.headers.get('content-type') || '';
  const corpo = /json/.test(tipo) ? await r.json() : await r.text();
  return {status: r.status, corpo, headers: r.headers};
}
async function esperarBusca(porta, limiteMs) {
  const fim = Date.now() + (limiteMs || 60000);
  await esperar(300);
  while (Date.now() < fim) {
    const e = (await http(porta, '/api/estado')).corpo.estado;
    if (!e.rodando && (!e.fila || !e.fila.length) && e.ultimo) return e;
    await esperar(250);
  }
  throw new Error('A busca não terminou a tempo.');
}
function subir(env, porta) {
  const filho = spawn(process.execPath, [path.join(PASTA_APP, 'scraper.js')], {env: Object.assign({}, process.env, env), stdio: ['ignore', 'pipe', 'pipe']});
  filho.saida = '';
  filho.stdout.on('data', d => { filho.saida += d; });
  filho.stderr.on('data', d => { filho.saida += d; });
  return (async () => {
    for (let i = 0; i < 80; i++) {
      try { if ((await http(porta, '/api/saude')).status === 200) return filho; } catch (e) { /* subindo */ }
      if (filho.exitCode !== null) throw new Error('O app não subiu:\n' + filho.saida);
      await esperar(150);
    }
    throw new Error('O app não respondeu:\n' + filho.saida);
  })();
}
async function parar(filho) {
  if (!filho || filho.exitCode !== null) return;
  const fim = new Promise(r => filho.once('exit', r));
  filho.kill('SIGTERM');
  await fim;
}

async function testarApp() {
  const jms = falso.criar();
  await new Promise(r => jms.servidor.listen(0, '127.0.0.1', r));
  const portaJms = jms.servidor.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rre-teste-'));
  const porta = 39000 + Math.floor(Math.random() * 900);
  const rotasArq = path.join(tmp, 'rotas.json');
  fs.copyFileSync(path.join(PASTA_APP, 'rotas.json'), rotasArq);
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({porta, escutar: '127.0.0.1', dashmaster: 'nao', consultasPorSegundo: 20,
    segundosEntreConsultas: 0, senha: 'segredo-123'}));
  const env = {RRE_DADOS: path.join(tmp, 'dados'), RRE_CONFIG: path.join(tmp, 'config.json'), RRE_ROTAS: rotasArq, RRE_JMS_URL: 'http://127.0.0.1:' + portaJms,
    RRE_SEM_AGENDA: '1', RRE_SILENCIO: '1', RRE_TOKEN: ''};
  let filho = await subir(env, porta);
  try {
    // ---------------------------------------------------------------- sem AuthToken
    let r = await http(porta, '/api/painel');
    igual(r.status, 200, 'painel abre sem AuthToken');
    igual(r.corpo.estado.token, '', 'sem AuthToken');
    const hoje = r.corpo.estado.hoje;
    ok(r.corpo.periodo.faltando.indexOf(hoje) >= 0, 'hoje ainda não buscado');
    igual(r.corpo.kpis.incorretas, 0, 'sem dados: zero erros');
    r = await http(porta, '/api/atualizar', {method: 'POST'});
    await esperar(400);
    r = await http(porta, '/api/estado');
    ok(r.corpo.estado.auth && /AuthToken/.test(r.corpo.estado.authMsg), 'sem AuthToken: aviso no painel');

    // ---------------------------------------------------------------- segurança
    r = await http(porta, '/api/token', {json: {token: falso.TOKEN_BOM}, headers: {'X-Forwarded-For': '10.0.0.9'}});
    igual(r.status, 401, 'pelo link (sem senha) não troca o AuthToken');
    r = await http(porta, '/api/painel', {headers: {'X-Forwarded-For': '10.0.0.9'}});
    ok(r.status === 401 && r.corpo.senha, 'pelo link pede a senha');
    r = await http(porta, '/api/entrar', {json: {senha: 'errada'}, headers: {'X-Forwarded-For': '10.0.0.9'}});
    igual(r.status, 401, 'senha errada');
    r = await http(porta, '/api/entrar', {json: {senha: 'segredo-123'}, headers: {'X-Forwarded-For': '10.0.0.9'}});
    igual(r.status, 200, 'senha certa');
    const cookie = String(r.headers.get('set-cookie') || '').split(';')[0];
    ok(/^rre_sessao=/.test(cookie), 'cookie da sessão');
    r = await http(porta, '/api/painel', {headers: {'X-Forwarded-For': '10.0.0.9', Cookie: cookie}});
    igual(r.status, 200, 'com a senha o painel abre pelo link');
    r = await http(porta, '/api/token', {json: {token: falso.TOKEN_BOM}, headers: {'X-Forwarded-For': '10.0.0.9', Cookie: cookie}});
    igual(r.status, 403, 'mesmo com senha, o AuthToken só muda no computador do app');
    for (const c of ['/scraper.js', '/config.json', '/rotas.json', '/dados/registro.log', '/../scraper.js', '/%2e%2e/scraper.js', '/package.json']) {
      igual((await http(porta, c)).status, 404, 'arquivo do servidor não é servido: ' + c);
    }
    r = await http(porta, '/');
    ok(r.status === 200 && /<title>Rota Errada/.test(r.corpo), 'página inicial');
    ok(/script-src 'self' https:\/\/cdn.jsdelivr.net/.test(r.headers.get('content-security-policy') || ''), 'CSP');
    igual((await http(porta, '/dashboard.js')).status, 200, 'dashboard.js');
    igual((await http(porta, '/style.css')).status, 200, 'style.css');

    // ---------------------------------------------------------------- AuthToken errado e certo
    r = await http(porta, '/api/token', {json: {token: 'TOKEN-ERRADO-000'}});
    ok(r.corpo.ok === false && r.corpo.salvo && /recusou/.test(r.corpo.erro), 'AuthToken errado: salvo, mas o teste avisa');
    r = await http(porta, '/api/token', {json: {token: 'authToken: ' + falso.TOKEN_BOM}});
    ok(r.corpo.ok === true, 'AuthToken certo aceito (colado com o nome)');
    let e = await esperarBusca(porta);
    ok(e.ultimo.ok, 'busca terminou bem: ' + e.ultimo.msg);
    ok(!e.auth, 'sem aviso de AuthToken');
    igual(e.token, 'app', 'usa o AuthToken do app');

    // ---------------------------------------------------------------- números
    const esperado = {correta: 0, incorreta: 0, fora_tabela: 0, sem_segmento: 0};
    const porTurno = {T1: 0, T2: 0, T3: 0}, porViagem = {}, todas = falso.remessas(hoje);
    ['DKGX001', 'DKGX002', 'SRTR001', 'SRTR003'].forEach(id => todas[id].forEach(x => {
      esperado[x.esperado]++;
      if (x.esperado === 'incorreta') { porTurno[x.turno]++; porViagem[id] = (porViagem[id] || 0) + 1; }
    }));
    r = await http(porta, '/api/painel?situacao=todas&tamanho=200');
    const k = r.corpo.kpis;
    igual(k.bipadas, 300, 'remessas bipadas (sem volume repetido nem bipe de outra base)');
    igual(k.incorretas, esperado.incorreta, 'remessas na rota errada');
    igual(k.corretas, esperado.correta, 'remessas na rota certa');
    igual(k.situacoes.fora_tabela, esperado.fora_tabela, 'código fora da tabela');
    igual(k.situacoes.sem_segmento, esperado.sem_segmento, 'sem 3 Segmentos');
    igual(k.situacoes.aguardando, 0, 'nada aguardando');
    igual(k.conferidas, esperado.correta + esperado.incorreta, 'conferidas');
    igual(k.viagensComErro, 4, 'viagens com erro');
    igual(k.viagensConferidas, 4, 'viagens conferidas');
    igual(r.corpo.graficos.turnos.map(t => t.n), [porTurno.T1, porTurno.T2, porTurno.T3], 'erros por turno');
    igual(r.corpo.graficos.viagens.map(v => [v.k, v.n]).sort(), Object.keys(porViagem).map(id => [id, porViagem[id]]).sort(), 'erros por viagem');
    igual(r.corpo.graficos.destinos[0].k, 'SP BRE', 'destino mais ofensor');
    ok(r.corpo.graficos.segmentos.some(s => s.k === 'BAU' && s.extra === 'DC BAU-SP'), 'segmento BAU deveria ir para DC BAU-SP');
    ok(r.corpo.graficos.segmentos.some(s => s.k === 'GRU,404-05' && s.extra === 'F S-PENHA-SP'), 'GRU,404-05 deveria ir para F S-PENHA-SP');
    igual(r.corpo.graficos.horas.reduce((a, h) => a + h.n, 0), esperado.incorreta, 'erros por hora somam o total');
    igual(r.corpo.periodo.faltando, [], 'hoje buscado');
    igual(r.corpo.periodo.semRota, [{k: 'PA SHOPEE-GRU-SP', n: 1}], 'viagem com destino fora da tabela aparece no aviso');
    ok(!jms.chamadas.bipes.DKGX005 && !jms.chamadas.paginas.DKGX005, 'viagem fora da tabela não vai ao JMS');
    ok(!jms.chamadas.bipes.DKGX003 && !jms.chamadas.bipes.DKGX004 && !jms.chamadas.bipes.SRTR002, 'viagens de outra base / planejadas não vão ao JMS');
    igual(r.corpo.tabela.total, 300, 'tabela com todas');
    igual(r.corpo.tabela.linhas.length, 200, 'página de 200');
    igual(r.corpo.tabela.paginas, 2, 'duas páginas');

    // Remessas específicas
    const achar = async busca => (await http(porta, '/api/painel?situacao=todas&busca=' + encodeURIComponent(busca))).corpo.tabela.linhas;
    let l = await achar('888000000005');
    igual(l.length, 1, 'busca por remessa');
    igual([l[0].situacao, l[0].destinoCorreto, l[0].docaCorreta, l[0].rota, l[0].doca, l[0].segmento], ['incorreta', 'DC BAU-SP', '22', 'SP BRE', '21, 22', 'BAU'], 'BAU no SP BRE');
    igual(l[0].status, 'Concluído', 'status da viagem por nome');
    l = await achar('888000000250');
    igual([l[0].situacao, l[0].detalhe], ['sem_segmento', 'Não encontrada na Gestão de pedido'], 'remessa que a Gestão não devolveu');
    l = await achar('888000000249');
    igual([l[0].situacao, l[0].detalhe], ['sem_segmento', 'O JMS não tem o 3 Segmentos'], 'remessa sem 3 Segmentos');
    l = await achar('888100000001');
    igual(l[0].bipes, 2, 'dois volumes da mesma remessa = uma linha com 2 bipes');
    igual(l[0].horario.slice(11), '03:01:30', 'vale o bipe mais recente');
    l = await achar('888199999901');
    igual(l.length, 0, 'bipe de outra base fica de fora');
    l = await achar('888300000003');
    igual([l[0].situacao, l[0].destinoCorreto, l[0].linha], ['incorreta', 'DC SSZ-SP', 'Secundária'], 'GRU,378-00 no DC GRU-SP (pelo "unloading")');

    // Dados pessoais da Gestão de pedido não são guardados
    const arquivoDia = path.join(tmp, 'dados', 'dia-' + hoje + '.json');
    await esperar(200);
    await http(porta, '/api/atualizar', {method: 'POST'});
    await esperarBusca(porta);
    ok(fs.existsSync(arquivoDia), 'dia gravado no disco');
    const gravado = fs.readFileSync(arquivoDia, 'utf8');
    ok(!/SIGILOSO|99999888/.test(gravado), 'nome e telefone do cliente não são gravados');
    ok(!/TOKEN-OK/.test(gravado) && !/TOKEN-OK/.test(fs.readFileSync(path.join(tmp, 'dados', 'registro.log'), 'utf8')), 'AuthToken fora dos dados e do registro');

    // ---------------------------------------------------------------- filtros
    const painel = async q => (await http(porta, '/api/painel?' + q)).corpo;
    let p = await painel('rota=' + encodeURIComponent('SP BRE') + '&situacao=todas');
    ok(p.tabela.total === 250 && p.kpis.incorretas === 50, 'filtro rota do caminhão');
    p = await painel('seg1=GRU&seg2=404-05');
    igual(p.kpis.incorretas, 3, 'filtro 1º e 2º segmento');
    ok(p.opcoes.seg2.some(o => o.k === '404-05'), 'opções do 2º segmento seguem o 1º');
    p = await painel('turno=T2');
    igual(p.kpis.incorretas, porTurno.T2, 'filtro turno');
    p = await painel('viagem=srtr001');
    igual(p.kpis.incorretas, porViagem.SRTR001, 'filtro ID de viagem (minúsculas)');
    p = await painel('linha=secundaria&situacao=todas');
    igual(p.tabela.total, 20, 'filtro linha secundária');
    p = await painel('correto=' + encodeURIComponent('DC TBT-SP'));
    igual(p.kpis.incorretas, 3, 'filtro destino correto');
    igual(p.opcoes.rota.map(o => o.k), ['F S-PENHA 03-SP'], 'opções de rota seguem os outros filtros (só o caminhão com remessas do DC TBT-SP)');
    p = await painel('ordem=remessa&dir=asc&situacao=todas&tamanho=25');
    igual(p.tabela.linhas[0].remessa, '888000000001', 'ordenação crescente');
    p = await painel('ordem=remessa&dir=desc&situacao=todas&tamanho=25&pagina=99');
    igual(p.tabela.pagina, 12, 'página além do fim vai para a última');
    p = await painel('ini=2020-01-01&fim=' + hoje);
    ok(/até 7 dias/.test(p.f.aviso), 'período longo é limitado');
    p = await painel('ini=xx&fim=<script>');
    igual([p.f.ini, p.f.fim], [hoje, hoje], 'datas inválidas viram hoje');
    p = await painel('situacao=qualquer&tamanho=7&ordem=__proto__');
    igual([p.f.situacao, p.f.tamanho, p.f.ordem], ['incorreta', 50, ''], 'parâmetros inválidos ignorados');

    // ---------------------------------------------------------------- planilha
    r = await http(porta, '/api/exportar');
    ok(/attachment; filename="remessas_rota_errada_/.test(r.headers.get('content-disposition')), 'planilha com nome');
    const linhasCsv = r.corpo.replace(/^﻿/, '').trim().split('\r\n');
    igual(linhasCsv.length, esperado.incorreta + 1, 'planilha só com os erros (+ cabeçalho)');
    const bruto = Buffer.from(await (await fetch('http://127.0.0.1:' + porta + '/api/exportar')).arrayBuffer());
    ok(bruto[0] === 0xEF && bruto[1] === 0xBB && bruto[2] === 0xBF && /^Dia;ID de viagem;/.test(bruto.slice(3).toString('utf8')), 'planilha com BOM (acentos no Excel) e cabeçalho');
    r = await http(porta, '/api/exportar?situacao=todas');
    igual(r.corpo.trim().split('\r\n').length, 301, 'planilha com todas');

    // ---------------------------------------------------------------- segunda busca: não baixa de novo
    const antes = JSON.parse(JSON.stringify(jms.chamadas));
    await http(porta, '/api/atualizar', {method: 'POST'});
    e = await esperarBusca(porta);
    ok(e.ultimo.ok, 'segunda busca ok');
    igual(jms.chamadas.paginas.DKGX001 || 0, antes.paginas.DKGX001 || 0, 'viagem concluída não baixa de novo');
    igual(jms.chamadas.bipes.DKGX001 || 0, antes.bipes.DKGX001 || 0, 'viagem concluída nem consulta o bipe');
    ok((jms.chamadas.bipes.DKGX002 || 0) > (antes.bipes.DKGX002 || 0), 'viagem em trânsito confere o número de bipes');
    igual(jms.chamadas.paginas.DKGX002 || 0, antes.paginas.DKGX002 || 0, 'em trânsito com o mesmo número de bipes não baixa de novo');
    igual(jms.chamadas.gestaoRemessas, antes.gestaoRemessas, 'remessa já consultada não vai à Gestão de pedido de novo');

    // ---------------------------------------------------------------- tabela de rotas trocada (sem ir ao JMS)
    const consultasAntes = JSON.stringify(jms.chamadas);
    const t = JSON.parse(fs.readFileSync(rotasArq, 'utf8'));
    t.rotas.find(x => x.rota === 'SP BRE').primeiro.push('BAU');
    t.rotas.find(x => x.rota === 'DC BAU-SP').primeiro = ['BAUX'];
    fs.writeFileSync(rotasArq, JSON.stringify(t));
    const futuro = new Date(Date.now() + 2000);
    fs.utimesSync(rotasArq, futuro, futuro);
    await esperar(5600);
    p = await painel('rota=' + encodeURIComponent('SP BRE'));
    igual(p.kpis.incorretas, 25, 'tabela nova: BAU passa a ser do SP BRE (só o GRU,404-06 fica errado)');
    igual(JSON.stringify(jms.chamadas), consultasAntes, 'trocar a tabela não consulta o JMS');
    fs.writeFileSync(rotasArq, '{ "rotas": [ quebrado');
    const futuro2 = new Date(Date.now() + 4000);
    fs.utimesSync(rotasArq, futuro2, futuro2);
    await esperar(5600);
    p = await painel('rota=' + encodeURIComponent('SP BRE'));
    ok(/não é um JSON válido/.test(p.estado.rotas.erro) && /tabela anterior/.test(p.estado.rotas.erro), 'tabela quebrada: aviso e continua com a anterior');
    igual(p.kpis.incorretas, 25, 'tabela quebrada não derruba o painel');

    // ---------------------------------------------------------------- gravação: reinicia e continua igual
    await parar(filho);
    fs.copyFileSync(path.join(PASTA_APP, 'rotas.json'), rotasArq);
    filho = await subir(env, porta);
    p = await painel('situacao=todas');
    igual([p.kpis.incorretas, p.kpis.bipadas, p.kpis.situacoes.sem_segmento], [esperado.incorreta, 300, esperado.sem_segmento], 'depois de reiniciar, os números continuam');
    ok(p.estado.ultimo === null || p.estado.ultimo === undefined, 'reiniciado: ainda sem busca nova');
    // arquivo do dia corrompido não derruba
    await parar(filho);
    fs.writeFileSync(arquivoDia, '{"formato":1, quebrado');
    filho = await subir(env, porta);
    p = await painel('situacao=todas');
    igual(p.kpis.bipadas, 0, 'arquivo corrompido: dia vazio (será buscado de novo)');
    ok(fs.readdirSync(path.join(tmp, 'dados')).some(f => /com-erro/.test(f)), 'arquivo corrompido separado');

    // ---------------------------------------------------------------- JMS bloqueou (página em vez de dados)
    jms.estado.modo = 'html';
    await http(porta, '/api/atualizar', {method: 'POST'});
    e = await esperarBusca(porta);
    ok(!e.ultimo.ok && /página em vez de dados/.test(e.ultimo.msg) && /Acesso negado/.test(e.ultimo.msg), 'bloqueio: mensagem com o título da página');
    ok(e.pausaAte > Date.now() + 14 * 60000, 'bloqueio: pausa de 15 min');
    r = await http(porta, '/api/painel');
    igual(r.status, 200, 'painel continua no ar com o JMS bloqueado');
    const ch = jms.chamadas.lista;
    await http(porta, '/api/atualizar', {method: 'POST'});
    await esperar(600);
    igual(jms.chamadas.lista, ch, 'em pausa, não consulta o JMS');

    // ---------------------------------------------------------------- AuthToken vencido
    await parar(filho);
    jms.estado.modo = 'normal';
    fs.writeFileSync(path.join(tmp, 'dados', 'authtoken.json'), JSON.stringify({authToken: 'VENCIDO-123456'}));
    filho = await subir(env, porta);
    await http(porta, '/api/atualizar', {method: 'POST'});
    e = await esperarBusca(porta);
    ok(e.auth && /AuthToken novo/.test(e.authMsg), 'AuthToken vencido: aviso para trocar');
  } finally {
    await parar(filho);
    jms.servidor.close();
    try { fs.rmSync(tmp, {recursive: true, force: true}); } catch (e) { /* fica */ }
  }
}

(async () => {
  const t0 = Date.now();
  testarRegras();
  console.log('Regras: ok (' + verificacoes + ' verificações)');
  await testarApp();
  console.log('TUDO CERTO: ' + verificacoes + ' verificações em ' + Math.round((Date.now() - t0) / 1000) + ' s.');
})().catch(e => { console.error('FALHOU:', e && e.stack || e); process.exit(1); });
