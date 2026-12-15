#!/usr/bin/env node
'use strict';
/**
 * Testes da Expedição GRU no servidor com um Google e um JMS DE MENTIRA (dados fictícios).
 * Uso: node test/teste.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {execFile, execFileSync} = require('child_process');
const {criarGoogleFalso} = require('./google_falso');
const {criarJmsFalso} = require('./jms_falso');

const APP = path.join(__dirname, '..');
let certos = 0, errados = 0;
function confere(c, nome) { if (c) { certos++; console.log('  ok   ' + nome); } else { errados++; console.log('  ERRO ' + nome); } }

const PLANILHA = 'PLANILHATESTE0000000000000001';
const EMAIL = 'robo-teste@projeto-teste.iam.gserviceaccount.com';
const TOKEN = 'token-jms-teste-123456';
const {privateKey, publicKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
const PRIV = privateKey.export({type: 'pkcs8', format: 'pem'});

(async () => {
  let urlGoogle = '';
  const g = criarGoogleFalso({chavePublica: publicKey, email: EMAIL, url: () => urlGoogle});
  const j = criarJmsFalso(TOKEN);
  await new Promise(r => g.servidor.listen(0, '127.0.0.1', r));
  await new Promise(r => j.servidor.listen(0, '127.0.0.1', r));
  urlGoogle = 'http://127.0.0.1:' + g.servidor.address().port;
  const urlJms = 'http://127.0.0.1:' + j.servidor.address().port;
  g.novaPlanilha(PLANILHA, 'Expedição GRU (teste)');

  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-gru-'));
  const dados = path.join(pasta, 'dados');
  fs.mkdirSync(dados);
  const chaveArq = path.join(pasta, 'chave-enviada.json');
  fs.writeFileSync(chaveArq, JSON.stringify({type: 'service_account', project_id: 'projeto-teste', private_key_id: 'abc', private_key: PRIV,
    client_email: EMAIL, token_uri: urlGoogle + '/token'}));
  const env = Object.assign({}, process.env, {EXP_CONFIG: path.join(pasta, 'config.json'), EXP_DADOS: dados, EXP_SHEETS_URL: urlGoogle,
    EXP_JMS_URL: urlJms, EXP_INTERVALO_GOOGLE_MS: '0'});
  const saidas = [];
  const cli = (args, entrada, extra) => new Promise(ok => {
    const f = execFile(process.execPath, [path.join(APP, 'expedicao.js')].concat(args), {env: Object.assign({}, env, extra || {}), encoding: 'utf8', timeout: 120000},
      (e, out, err) => { const s = String(out || '') + String(err || ''); saidas.push(s); ok({codigo: e ? (e.code || 1) : 0, saida: s}); });
    f.stdin.end(entrada || '');
  });
  const cel = (aba, r, c) => g.celula(PLANILHA, aba, r, c);
  const linhaDe = (aba, id) => g.linhas(PLANILHA, aba).findIndex(l => l[0] === id) + 1;

  console.log('\n[1] Configuração');
  let r = await cli(['rodar', 'tudo']);
  confere(r.codigo === 1 && /Falta configurar/.test(r.saida), 'sem configurar: avisa o que falta');
  r = await cli(['configurar'], 'https://docs.google.com/spreadsheets/d/' + PLANILHA + '/edit#gid=0\n' + chaveArq + '\n\n');
  const cfgGravada = JSON.parse(fs.readFileSync(path.join(pasta, 'config.json'), 'utf8'));
  confere(r.codigo === 0 && cfgGravada.planilhaId === PLANILHA && r.saida.indexOf(EMAIL) >= 0 && r.saida.indexOf('PRIVATE KEY') < 0,
    'configurar: ID tirado do link, chave gravada e e-mail da conta de serviço para compartilhar');
  confere((fs.statSync(path.join(dados, 'google.json')).mode & 0o777) === 0o600, 'dados/google.json só o dono lê (600)');
  fs.writeFileSync(path.join(dados, 'jms.json'), JSON.stringify({authtoken: TOKEN}));

  console.log('\n[2] Teste de conexão');
  r = await cli(['testar']);
  confere(r.codigo === 0 && /login no Google/.test(r.saida) && /planilha aberta/.test(r.saida) && /gravação na planilha/.test(r.saida) && /JMS respondeu/.test(r.saida),
    'testar: Google (login, abrir, gravar na aba SERVIDOR) e JMS');
  confere(g.abaDe(PLANILHA, 'SERVIDOR') && g.abaDe(PLANILHA, 'SERVIDOR').properties.hidden === true, 'aba SERVIDOR criada e oculta');

  console.log('\n[3] Atualização completa (Troncal + Secundária)');
  r = await cli(['rodar', 'tudo']);
  confere(r.codigo === 0 && /Troncal: atualizada/.test(r.saida) && /Secundária: atualizada/.test(r.saida), 'rodar tudo: as duas atualizadas');
  const t = g.linhas(PLANILHA, 'PROGRAMACAO_EXPEDICAO');
  confere(t[0][0] === 'ID DE VIAGEM' && t[0][17] === 'CORTE ORIGINAL', 'cabeçalho da Troncal (18 colunas)');
  confere(t.some(l => /^PROGRAMAÇÃO — \d{2}\/\d{2}\/\d{4}$/.test(l[2])) && t.some(l => l[1] === 'LADO A') && t.some(l => l[1] === 'SEM LADO DEFINIDO'),
    'faixas de data e de lado');
  const iGo = linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTGO0001');
  confere(iGo > 0 && cel('PROGRAMACAO_EXPEDICAO', iGo, 2).f === 'GO-GYN' && cel('PROGRAMACAO_EXPEDICAO', iGo, 5).f === 'PROGRAMADO' &&
    cel('PROGRAMACAO_EXPEDICAO', iGo, 7).f === 'DOCA 05' && cel('PROGRAMACAO_EXPEDICAO', iGo, 9).f === '90000000001' &&
    cel('PROGRAMACAO_EXPEDICAO', iGo, 16).f === 'LACRE-TSTGO0001' && cel('PROGRAMACAO_EXPEDICAO', iGo, 13).f === 'Transportadora Teste & Cia',
  'viagem completa: destino, status, doca padrão, CPF do detalhe, lacre e transportadora');
  confere(/^\d{2}\/\d{2}\/\d{4} - 14:00$/.test(cel('PROGRAMACAO_EXPEDICAO', iGo, 3).f) && typeof cel('PROGRAMACAO_EXPEDICAO', iGo, 3).v === 'number',
    'corte gravado como data de verdade (14:00 em São Paulo)');
  confere(linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTOUTRA06') === 0, 'viagem de outra origem fica de fora');
  const iBau = linhaDe('PROGRAMACAO_EXPEDICAO', 'SPETST001');
  confere(iBau > 0 && /Secundária/.test(cel('PROGRAMACAO_EXPEDICAO', iBau, 1).note), 'DC BAU da Secundária espelhado na Troncal (ESTEIRA)');
  const iS2 = linhaDe('PROGRAMACAO_SECUNDARIA', 'SPETST002');
  confere(iS2 > 0 && cel('PROGRAMACAO_SECUNDARIA', iS2, 9).f === '90000000007' && cel('PROGRAMACAO_SECUNDARIA', 1, 21).f === 'CORTE ORIGINAL',
    'Secundária com CPF do detalhe e coluna U');
  const aT = g.abaDe(PLANILHA, 'PROGRAMACAO_EXPEDICAO');
  confere(aT.cf.length >= 10 && aT.validacoes.size > 0 && aT.properties.gridProperties.frozenColumnCount === 3 && aT.properties.gridProperties.frozenRowCount === 1,
    'regras de cor (alertas de saída), validações, A:C e cabeçalho congelados');
  confere(cel('PROGRAMACAO_EXPEDICAO', 1, 1).fmt.backgroundColor && Math.round(cel('PROGRAMACAO_EXPEDICAO', 1, 1).fmt.backgroundColor.red * 255) === 230,
    'cabeçalho vermelho J&T');
  confere(['CONTROLE_VERSOES', 'HISTORICO_EXPEDICAO', 'Página1', 'SERVIDOR'].every(n => g.abaDe(PLANILHA, n) && g.abaDe(PLANILHA, n).properties.hidden) &&
    !g.abaDe(PLANILHA, 'PROGRAMACAO_EXPEDICAO').properties.hidden, 'abas auxiliares ocultas, programações visíveis');
  confere(cel('CONTROLE_VERSOES', 8, 1).f === 'Última atualização' && /^\d{2}\/\d{2}\/\d{4}/.test(cel('CONTROLE_VERSOES', 8, 2).f), 'CONTROLE_VERSOES com a última atualização');
  confere(cel('SERVIDOR', 2, 2).f === 'OK' && /^OK em/.test(cel('SERVIDOR', 3, 3).f), 'aba SERVIDOR: situação OK');

  console.log('\n[3b] V1.5: layout fixo (linhas e colunas alinhadas)');
  const alt = (aba, lin) => g.abaDe(PLANILHA, aba).alturas[lin - 1];
  const larg = (aba, col) => g.abaDe(PLANILHA, aba).larguras[col - 1];
  const PT = 'PROGRAMACAO_EXPEDICAO', PS = 'PROGRAMACAO_SECUNDARIA';
  const iData = t.findIndex(l => /^PROGRAMAÇÃO — /.test(l[2])) + 1, iLado = t.findIndex(l => l[1] === 'LADO A') + 1;
  confere(alt(PT, 1) === 42 && alt(PT, iData) === 38 && alt(PT, iLado) === 34 && alt(PT, iGo) === 28,
    'alturas fixas: cabeçalho 42, data 38, lado 34, viagem 28 (antes o autoResize deixava ~65)');
  const viagensT = t.map((l, i) => i + 1).filter(n => n > 1 && t[n - 1][0]);
  const ts = g.linhas(PLANILHA, PS), viagensS = ts.map((l, i) => i + 1).filter(n => n > 1 && ts[n - 1][0]);
  confere(viagensT.length > 3 && viagensT.every(n => alt(PT, n) === 28) && viagensS.length > 0 && viagensS.every(n => alt(PS, n) === 28) && alt(PS, 1) === 42,
    'todas as viagens com a mesma altura nas duas programações');
  confere(larg(PT, 1) === 185 && larg(PT, 3) === 260 && larg(PT, 6) === 160 && larg(PT, 12) === 280 && larg(PT, 13) === 260 && larg(PT, 18) === 190 &&
    larg(PS, 18) === 175 && larg(PS, 20) === 280 && larg(PS, 21) === 190, 'larguras padrão (C cabe o título da data; motorista 280, transportadora 260)');
  confere(cel(PT, iGo, 13).fmt.wrapStrategy === 'CLIP' && cel(PT, iGo, 16).fmt.wrapStrategy === 'CLIP' && cel(PS, iS2, 20).fmt.wrapStrategy === 'CLIP' &&
    cel(PT, iData, 3).fmt.wrapStrategy === 'OVERFLOW_CELL' && cel(PT, iData, 3).fmt.textFormat.fontSize === 12 && cel(PT, 1, 1).fmt.wrapStrategy === 'WRAP',
  'dados em 1 linha (sem quebrar e aumentar a linha); título da data inteiro; cabeçalho pode quebrar');
  confere(cel(PT, iGo, 1).fmt.verticalAlignment === 'MIDDLE' && cel(PT, iGo, 12).fmt.horizontalAlignment === 'CENTER', 'alinhado no meio e centralizado');
  const prog = ['PROGRAMACAO_EXPEDICAO', 'PROGRAMACAO_SECUNDARIA', 'HISTORICO_EXPEDICAO', 'HISTORICO_SECUNDARIA'];
  confere(!g.est.autoResize.some(x => prog.includes(x.aba)), 'nenhum ajuste automático de tamanho nas programações e históricos');
  g.abaDe(PLANILHA, PT).larguras[11] = 333;
  r = await cli(['rodar', 'tudo']);
  confere(r.codigo === 0 && larg(PT, 12) === 333 && larg(PT, 3) === 260 && alt(PT, linhaDe(PT, 'TSTGO0001')) === 28,
    'largura ajustada à mão na planilha continua depois da atualização');
  r = await cli(['colunas']);
  const r2 = await cli(['rodar', 'troncal']);
  confere(r.codigo === 0 && r2.codigo === 0 && larg(PT, 12) === 280, 'comando colunas: volta as colunas à largura padrão');

  console.log('\n[4] Campos manuais preservados');
  const lin = linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTCE0002');
  g.editar(PLANILHA, 'PROGRAMACAO_EXPEDICAO', lin, 4, 'FALTA CIOT');
  g.editar(PLANILHA, 'PROGRAMACAO_EXPEDICAO', lin, 7, 'DOCA 12');
  const antesBatch = g.est.n.batch;
  r = await cli(['rodar', 'troncal']);
  const lin2 = linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTCE0002');
  confere(r.codigo === 0 && cel('PROGRAMACAO_EXPEDICAO', lin2, 4).f === 'FALTA CIOT' && cel('PROGRAMACAO_EXPEDICAO', lin2, 7).f === 'DOCA 12',
    'status operacional e doca digitados pela equipe continuam depois da atualização');
  confere(g.est.n.batch - antesBatch <= 20, 'poucas gravações por atualização (' + (g.est.n.batch - antesBatch) + ' pacotes)');

  console.log('\n[4b] V1.3: o que travava hoje, amanhã e depois');
  // alguém digita um ID numa linha sem corte (coluna C vazia): antes parava TODAS as atualizações (Troncal e Secundária)
  const ultima = g.linhas(PLANILHA, 'PROGRAMACAO_EXPEDICAO').length;
  g.editar(PLANILHA, 'PROGRAMACAO_EXPEDICAO', ultima + 1, 1, 'TSTDIGITADO1');
  j.est.troncal.push({shipmentNo: 'TSTNOVA0009', endName: 'GO-GYN', shipmentState: 0, plannedDepartureTime: j.est.amanha + ' 20:00:00', startCode: '30001', updateTime: j.est.hoje + ' 11:00:00'});
  r = await cli(['rodar', 'tudo']);
  confere(r.codigo === 0 && linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTNOVA0009') > 0 && linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTDIGITADO1') > 0,
    'linha com ID e sem corte não trava mais: viagem nova de amanhã entrou e a linha digitada ficou no dia dela');
  confere(/^✅ Atualizada/.test(cel('PROGRAMACAO_EXPEDICAO', 1, 21).f) && /hoje \d+ · \d{2}\/\d{2} \d+ · \d{2}\/\d{2} \d+/.test(cel('PROGRAMACAO_EXPEDICAO', 1, 21).f) &&
    /^✅ Atualizada/.test(cel('PROGRAMACAO_SECUNDARIA', 1, 24).f), 'resultado da atualização à vista ao lado do botão ATUALIZAR (hoje, amanhã e depois)');
  r = await cli(['diagnosticar']);
  confere(r.codigo === 0 && /JMS — Troncal/.test(r.saida) && /só PLANEJADO/.test(r.saida) && /TSTDIGITADO1/.test(r.saida) && r.saida.indexOf(TOKEN) < 0,
    'diagnosticar: JMS por dia e status, e a linha sem corte apontada (sem o token)');

  console.log('\n[4c] V1.4: trocar o token do JMS pela planilha (aba TOKEN JMS)');
  {
    const vm = require('vm');
    // o mesmo código que vai na planilha (apps-script/Servidor.gs), com o Utilities do Apps Script
    const ctxGs = vm.createContext({Utilities: {DigestAlgorithm: {SHA_256: 'sha256'}, getUuid: () => crypto.randomUUID(),
      computeDigest: (alg, v) => Array.from(crypto.createHash(alg).update(Buffer.from(v.map(b => b & 255))).digest()).map(b => (b > 127 ? b - 256 : b)),
      base64Encode: v => Buffer.from(v.map(b => b & 255)).toString('base64')}});
    vm.runInContext(fs.readFileSync(path.join(APP, 'apps-script', 'Servidor.gs'), 'utf8'), ctxGs);
    {
      // V1.2: o menu instala mesmo num projeto do Apps Script SEM o código da Central
      const so = vm.createContext({SpreadsheetApp: {getActiveSpreadsheet: () => 'planilha-aberta'}});
      vm.runInContext(fs.readFileSync(path.join(APP, 'apps-script', 'Servidor.gs'), 'utf8'), so);
      const semCentral = so.planilhaServidorGRU_();
      vm.runInContext('function planilhaExp_(){ return "planilha-da-central"; }', so);
      confere(semCentral === 'planilha-aberta' && so.planilhaServidorGRU_() === 'planilha-da-central',
        'Servidor.gs funciona com ou sem a Central no mesmo projeto do Apps Script');
    }
    const chave = JSON.parse(cel('SERVIDOR', 10, 2).f || '{}');
    confere(chave.n && chave.n.length >= 500 && chave.e && chave.id && (fs.statSync(path.join(dados, 'chave-token.pem')).mode & 0o777) === 0o600,
      'servidor publica a chave PÚBLICA na aba SERVIDOR e guarda a privada só para o dono (600)');
    const NOVO = 'token-novo-pela-planilha-' + crypto.randomBytes(120).toString('hex'); // longo: vai em vários blocos
    const cifra = ctxGs.cifrarTokenGRU_(NOVO, chave);
    confere(/^v1\.[0-9a-f]{8}(\.[A-Za-z0-9+/=]+){2,}$/.test(cifra) && cifra.indexOf('token-novo') < 0, 'a planilha grava só o texto embaralhado (sem o token)');
    j.est.token = NOVO; // o token antigo venceu; o JMS só aceita o novo
    g.editar(PLANILHA, 'SERVIDOR', 11, 2, cifra);
    r = await cli(['ciclo']);
    const salvo = JSON.parse(fs.readFileSync(path.join(dados, 'jms.json'), 'utf8'));
    confere(r.codigo === 0 && salvo.authtoken === NOVO && salvo.origem === 'planilha' && /token novo colado pela planilha/.test(r.saida),
      'servidor abre, confere no JMS, troca o token e já atualiza as programações');
    confere(cel('SERVIDOR', 11, 2).f === '' && /^✅ O JMS aceitou o token novo/.test(cel('TOKEN JMS', 3, 2).f) && /colado aqui pela planilha/.test(cel('TOKEN JMS', 2, 2).f) &&
      !g.abaDe(PLANILHA, 'TOKEN JMS').properties.hidden, 'célula limpa e aba TOKEN JMS (visível) mostra que o JMS aceitou');
    g.editar(PLANILHA, 'SERVIDOR', 11, 2, ctxGs.cifrarTokenGRU_('token-errado-12345678', chave));
    r = await cli(['ciclo']);
    confere(JSON.parse(fs.readFileSync(path.join(dados, 'jms.json'), 'utf8')).authtoken === NOVO && /^❌ O JMS RECUSOU/.test(cel('TOKEN JMS', 3, 2).f) &&
      cel('SERVIDOR', 11, 2).f === '', 'token errado pela planilha: o bom continua em uso e a aba avisa que foi recusado');
    const todasCelulas = g.est.planilhas[PLANILHA].sheets.map(sh => [...sh.cells.values()].map(c => JSON.stringify(c.userEnteredValue || '')).join('|')).join('|');
    const reg = saidas.join('\n') + fs.readFileSync(path.join(dados, 'expedicao.log'), 'utf8');
    confere(todasCelulas.indexOf(NOVO) < 0 && todasCelulas.indexOf('token-errado') < 0 && reg.indexOf(NOVO) < 0 && reg.indexOf('token-errado') < 0,
      'o token não aparece em nenhuma célula da planilha nem no registro');
    // aviso ao abrir a planilha (Apps Script): só quando o servidor marcou o token como desatualizado
    const alertas = [];
    let marca = '';
    ctxGs.SpreadsheetApp = {getActive: () => ({getSheetByName: () => ({getRange: () => ({getDisplayValue: () => marca})})}),
      getUi: () => ({alert: (t, m) => alertas.push(t + ' | ' + m), ButtonSet: {OK: 'OK'}})};
    ctxGs.avisoTokenGRU_();
    marca = '11/12/2026 15:35';
    ctxGs.avisoTokenGRU_();
    confere(alertas.length === 1 && /TOKEN DO JMS DESATUALIZADO/.test(alertas[0]) && /Desde 11\/12\/2026 15:35/.test(alertas[0]) && /Trocar token do JMS/.test(alertas[0]),
      'ao abrir a planilha com o token vencido aparece o aviso "TOKEN DO JMS DESATUALIZADO" (e nada quando está ok)');
    j.est.token = TOKEN; fs.writeFileSync(path.join(dados, 'jms.json'), JSON.stringify({authtoken: TOKEN}));
  }

  console.log('\n[4d] V1.6: cabeçalho fora do lugar não trava mais as atualizações');
  {
    // mexe na aba como a equipe faria na planilha: inserir/apagar linha, inserir/apagar coluna
    const mover = (aba, eixo, desde, delta) => {
      const s = g.abaDe(PLANILHA, aba);
      for (const campo of ['cells', 'validacoes']) {
        const novo = new Map();
        s[campo].forEach((v, key) => {
          const p = key.split(',').map(Number), i = eixo === 'linha' ? 0 : 1;
          if (p[i] >= desde) { if (delta < 0 && p[i] === desde) return; p[i] += delta; }
          novo.set(p.join(','), v);
        });
        s[campo] = novo;
      }
    };
    const ids = aba => g.linhas(PLANILHA, aba).map(l => l[0]).filter(x => x && x !== 'ID DE VIAGEM').sort().join(' ');
    const manuais = () => { const l = linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTCE0002'); return [4, 7, 17].map(c => cel('PROGRAMACAO_EXPEDICAO', l, c).f).join('|'); };
    const T = 'PROGRAMACAO_EXPEDICAO', S = 'PROGRAMACAO_SECUNDARIA';
    g.editar(PLANILHA, T, linhaDe(T, 'TSTCE0002'), 17, '80%');
    const idsT = ids(T), idsS = ids(S), man = manuais();
    confere(man === 'FALTA CIOT|DOCA 12|80%' && idsT.split(' ').length > 3 && idsS.length > 0, 'antes: campos manuais e viagens nas duas abas');

    // 1) linha inserida acima do cabeçalho, com um título digitado (o erro do print: "Aba PROGRAMACAO_EXPEDICAO incompatível")
    mover(T, 'linha', 0, 1);
    g.editar(PLANILHA, T, 1, 1, 'TORRE DE CONTROLE DE EXPEDIÇÃO');
    r = await cli(['rodar', 'tudo']);
    confere(r.codigo === 0 && /Troncal: atualizada/.test(r.saida) && /Secundária: atualizada/.test(r.saida) && !/incompatível/.test(r.saida),
      'linha inserida em cima do cabeçalho: Troncal e Secundária voltam a atualizar');
    confere(cel(T, 1, 1).f === 'ID DE VIAGEM' && cel(T, 1, 3).f === 'CORTE' && ids(T) === idsT && manuais() === man,
      'cabeçalho volta para a linha 1, com as mesmas viagens e os campos manuais (status operacional, doca, ocupação)');
    confere(cel(T, 1, 19).v === false && /ATUALIZAR/.test(cel(T, 1, 20).f) && !/ATUALIZAR/.test(cel(T, 2, 20).f) && !g.abaDe(PLANILHA, T).validacoes.get('1,18'),
      'botão ATUALIZAR fica só na linha 1 (o que desceu junto com o cabeçalho é retirado)');
    confere(/cabeçalho achado na linha 2/.test(r.saida), 'o registro avisa que a aba foi arrumada');

    // 2) linha do cabeçalho apagada
    mover(T, 'linha', 0, -1);
    r = await cli(['rodar', 'troncal']);
    confere(r.codigo === 0 && cel(T, 1, 1).f === 'ID DE VIAGEM' && ids(T) === idsT && manuais() === man, 'linha do cabeçalho apagada: volta sozinha, sem perder nada');

    // 3) A1 digitado por cima
    g.editar(PLANILHA, T, 1, 1, 'x');
    r = await cli(['rodar', 'tudo']);
    confere(r.codigo === 0 && cel(T, 1, 1).f === 'ID DE VIAGEM' && ids(T) === idsT && manuais() === man, 'A1 digitado por cima: volta a ser "ID DE VIAGEM"');

    // 4) o mesmo na Secundária
    mover(S, 'linha', 0, -1);
    r = await cli(['rodar', 'secundaria']);
    confere(r.codigo === 0 && cel(S, 1, 1).f === 'ID DE VIAGEM' && ids(S) === idsS, 'Secundária com a linha do cabeçalho apagada: volta sozinha');

    // 5) coluna inserida (campos deslocados): NÃO grava, para não misturar doca/status/lacre, e explica como desfazer
    const antes = g.est.n.batch;
    mover(T, 'coluna', 3, 1);
    r = await cli(['rodar', 'troncal']);
    confere(r.codigo !== 0 && /colunas estão fora do lugar/.test(r.saida) && /Histórico de versões/.test(r.saida) && cel(T, 1, 5).f === 'STATUS OPERACIONAL',
      'coluna inserida: recusa com explicação e não regrava a aba');
    mover(T, 'coluna', 3, -1);
    r = await cli(['rodar', 'tudo']);
    confere(r.codigo === 0 && ids(T) === idsT && manuais() === man && g.est.n.batch > antes, 'desfeita a coluna: atualiza de novo normalmente');
  }

  console.log('\n[5] Agendamento e pedido pelo menu');
  let b = g.est.n.batch;
  r = await cli(['ciclo']);
  confere(r.codigo === 0 && g.est.n.batch === b, 'ciclo logo depois: nada a fazer');
  g.editar(PLANILHA, 'SERVIDOR', 9, 2, Date.now());
  r = await cli(['ciclo']);
  confere(r.codigo === 0 && /pedido pelo menu/.test(r.saida) && g.est.n.batch > b && /^\d{2}\/\d{2}/.test(cel('SERVIDOR', 8, 2).f), 'pedido do menu: atualiza as duas e marca o atendimento');
  b = g.est.n.batch;
  r = await cli(['ciclo']);
  confere(g.est.n.batch === b, 'pedido já atendido não roda de novo');
  const vS1 = g.abaDe(PLANILHA, 'PROGRAMACAO_EXPEDICAO').validacoes.get('0,18');
  confere(vS1 && vS1.condition.type === 'BOOLEAN' && cel('PROGRAMACAO_EXPEDICAO', 1, 19).v === false && /ATUALIZAR/.test(cel('PROGRAMACAO_EXPEDICAO', 1, 20).f) &&
    /ATUALIZAR/.test(cel('PROGRAMACAO_SECUNDARIA', 1, 23).f), 'botão ATUALIZAR (caixa) no cabeçalho das duas programações');
  g.editar(PLANILHA, 'PROGRAMACAO_EXPEDICAO', 1, 19, true);
  r = await cli(['ciclo']);
  confere(/botão ATUALIZAR/.test(r.saida) && /Troncal: atualizada/.test(r.saida) && /Secundária: atualizada/.test(r.saida) && cel('PROGRAMACAO_EXPEDICAO', 1, 19).v === false,
    'marcou o botão: atualiza as duas e desmarca');
  b = g.est.n.batch;
  r = await cli(['ciclo']);
  confere(g.est.n.batch === b, 'botão desmarcado: não roda de novo');
  fs.unlinkSync(path.join(dados, 'estado.json'));
  r = await cli(['ciclo']);
  confere(/horário agendado|pedido pelo menu/.test(r.saida) && /Troncal: atualizada/.test(r.saida), 'sem histórico (estado apagado): roda de novo');
  const {ultimoHorario, proximoHorario} = require('../expedicao');
  const base = Date.UTC(2026, 11, 9, 13, 7, 30); // 10:07:30 em SP
  confere(ultimoHorario(base, [5, 35]) === Date.UTC(2026, 11, 9, 13, 5) && proximoHorario(base, [5, 35]) === Date.UTC(2026, 11, 9, 13, 35) &&
    ultimoHorario(base, [20, 50]) === Date.UTC(2026, 11, 9, 12, 50), 'horários :05/:35 e :20/:50');

  console.log('\n[6] Erros');
  g.est.rejeitarFormulaId = true;
  r = await cli(['rodar', 'troncal']);
  confere(r.codigo === 0 && /recusou um pedido \(setDataValidation\)/.test(r.saida) && linhaDe('PROGRAMACAO_EXPEDICAO', 'TSTGO0001') > 0,
    'Google recusa um pedido: só ele é descartado, o resto grava');
  g.est.rejeitarFormulaId = false;
  g.est.protegida = 'PROGRAMACAO_EXPEDICAO';
  r = await cli(['rodar', 'troncal']);
  confere(r.codigo === 1 && /PROTEGIDOS/.test(r.saida) && !/recusou um pedido \(updateCells\)/.test(r.saida),
    'aba protegida: a gravação dos dados não é descartada em silêncio — para e diz como liberar o robô');
  g.est.protegida = '';
  fs.writeFileSync(path.join(dados, 'jms.json'), JSON.stringify({authtoken: 'token-vencido-999'}));
  r = await cli(['rodar', 'troncal']);
  confere(r.codigo === 1 && /O JMS recusou o token/.test(r.saida) && /ERRO/.test(cel('SERVIDOR', 2, 2).f + cel('SERVIDOR', 3, 3).f), 'token vencido: avisa no terminal e na aba SERVIDOR');
  confere(/^🔴 TOKEN DO JMS DESATUALIZADO desde .* NÃO estão atualizando[\s\S]*Trocar token do JMS/.test(cel('PROGRAMACAO_EXPEDICAO', 1, 21).f) &&
    /^🔴 TOKEN DO JMS DESATUALIZADO/.test(cel('TOKEN JMS', 3, 2).f) && /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(cel('SERVIDOR', 12, 2).f),
    'token vencido: mensagem "TOKEN DO JMS DESATUALIZADO" no topo da programação, na aba TOKEN JMS e a marca para o aviso ao abrir');
  fs.unlinkSync(path.join(dados, 'jms.json'));
  r = await cli(['rodar', 'troncal'], '', {});
  confere(r.codigo === 1 && /Falta o token do JMS/.test(r.saida), 'sem token: diz onde atualizar');

  console.log('\n[7] Token do Monitor de Recebimento');
  const mon = path.join(pasta, 'monitor-recebimento');
  fs.mkdirSync(path.join(mon, 'dados'), {recursive: true});
  const {DatabaseSync} = require('node:sqlite');
  const db = new DatabaseSync(path.join(mon, 'dados', 'recebimento.db'));
  db.exec('CREATE TABLE props (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  db.prepare('INSERT INTO props VALUES (?, ?)').run('JMS_HEADERS_JSON', JSON.stringify({Accept: '*/*', AuthToken: TOKEN}));
  db.close();
  fs.writeFileSync(path.join(pasta, 'config.json'), JSON.stringify(Object.assign(cfgGravada, {monitorPasta: mon})));
  r = await cli(['rodar', 'secundaria']);
  confere(r.codigo === 0 && cel('SERVIDOR', 12, 2).f === '' && !/DESATUALIZADO/.test(cel('TOKEN JMS', 3, 2).f), 'sem token próprio: usa o do Monitor (e a mensagem de desatualizado some)');
  fs.writeFileSync(path.join(dados, 'jms.json'), JSON.stringify({authtoken: 'token-proprio-vencido-1', origem: 'planilha'}));
  r = await cli(['rodar', 'troncal']);
  confere(r.codigo === 0 && /voltei a usar o do Monitor/.test(r.saida) && !fs.existsSync(path.join(dados, 'jms.json')),
    'token colado venceu e o do Monitor funciona: volta sozinho para o do Monitor e atualiza');
  r = await cli(['status']);
  confere(/o do Monitor de Recebimento/.test(r.saida) && r.saida.indexOf(EMAIL) >= 0, 'status: conta de serviço e origem do token');

  console.log('\n[8] Nada sensível no registro');
  const tudo = saidas.join('\n') + fs.readFileSync(path.join(dados, 'expedicao.log'), 'utf8');
  confere(!/9000000000\d/.test(tudo) && tudo.indexOf(TOKEN) < 0 && tudo.indexOf('PRIVATE KEY') < 0 && tudo.indexOf('Motorista Teste') < 0, 'sem CPF, nome, token ou chave');

  console.log('\n[9] Pacote');
  const {gerar, ARQUIVOS} = require('../gerar-zip');
  const zipArq = gerar(path.join(pasta, 'dist'));
  const lista = execFileSync('unzip', ['-Z1', zipArq], {encoding: 'utf8'}).trim().split('\n');
  confere(/EXPEDICAO_GRU_V\d+_\d+(_\d+)?\.zip$/.test(zipArq) && lista.length === ARQUIVOS.length && !lista.some(f => /dados|config\.json|test\//.test(f)),
    'ZIP sem dados, chave, config e testes');

  g.servidor.close(); j.servidor.close();
  fs.rmSync(pasta, {recursive: true, force: true});
  console.log('\n' + (errados ? 'FALHOU: ' + errados + ' com problema, ' + certos + ' certas.' : 'OK: ' + certos + ' conferências certas, 0 com problema.'));
  process.exit(errados ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
