#!/usr/bin/env node
'use strict';
/**
 * Teste do app (sem JMS de verdade): regras da tabela de rotas, leitura dos arquivos do JMS (o modelo com as remessas e o
 * resultado da Central de Downloads: .xlsx, .csv, .zip), envios contra o JMS de mentira (o modelo esperando o resultado na
 * Central de Downloads, o arquivo da Central, quem bipou, remessas repetidas, rota trocada, apagar, envios de versões
 * antigas), histórico, filtros, planilha, AuthToken, senha, segurança, gravação no disco e bloqueio do JMS.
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
  // Troncal (30/11)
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
  caso('GRU,378-04,1', 'DC GRU-SP', 'incorreta', 'DC SSZ-SP'); // 30/11: GRU 378-04 saiu do DC GRU-SP
  caso('GRU,378-04,1', 'DC SSZ-SP', 'correta', 'DC SSZ-SP');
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
  caso('PPB,1,1', 'SP BRE', 'incorreta', 'DC BAU-SP'); // 30/11: PPB (DC PPB-SP) vai no DC BAU-SP
  caso('PPB,1,1', 'DC BAU-SP', 'correta', 'DC BAU-SP');
  const doca = nome => R.lista[app.rotaPorNome(R, nome)].docas.join(' / ');
  igual([doca('SP BRE'), doca('RJ SJM'), doca('DC SSZ-SP'), doca('DC BAU-SP')], ['18', '21, 22', '07', '22'], 'docas de 30/11 (SP BRE e RJ SJM trocaram)');
  igual(R.desde, '2026-11-30', 'a tabela atual vale desde 30/11');
  // A tabela anterior (23/11 a 29/11): os envios desses dias continuam conferidos com ela
  const A = app.montarRotas(fs.readFileSync(path.join(PASTA_APP, 'rotas_anteriores', 'rotas-2026-11-23.json'), 'utf8'));
  const casoA = (codigo, caminhao, st) => igual(app.conferir(A, [app.rotaPorNome(A, caminhao)], {c: codigo, f: ''}).st, st, 'tabela de 23/11: ' + codigo + ' no ' + caminhao);
  casoA('GRU,378-04,1', 'DC GRU-SP', 'correta');
  casoA('PPB,1,1', 'SP BRE', 'fora_tabela');
  igual([A.desde, A.lista[app.rotaPorNome(A, 'SP BRE')].docas.join(', ')], ['2026-11-23', '21, 22'], 'tabela de 23/11: vale desde 23/11, SP BRE nas docas 21, 22');
  const t1 = {desde: '2026-11-23'}, t2 = {desde: '2026-11-30'}, t3 = {desde: '2026-12-07'};
  igual([app.escolherTabela([t1, t2, t3], '2026-11-29'), app.escolherTabela([t1, t2, t3], '2026-11-30'), app.escolherTabela([t3, t1, t2], '2026-12-31'),
    app.escolherTabela([t2, t1], '2026-11-01')], [t1, t2, t3, t1], 'cada dia com a tabela que valia nele (antes de todas: a mais velha)');
  assert.throws(() => app.montarRotas('{"valeDesde": "30/11", "rotas": [{"rota": "X", "primeiro": ["X"]}]}'), /valeDesde/);
  verificacoes++;
  // Secundária (30/11)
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
  igual(app.conferir(R, [0], {c: '', f: 'nfi'}).st, 'sem_segmento', 'não veio no resultado da importação');
  igual(app.conferir(R, [0], {c: '', f: 'nf'}).st, 'aguardando', '"não encontrada" da consulta automática antiga: sem o arquivo do JMS');
  igual(app.conferir(R, [0], null).st, 'aguardando', 'sem o 3 Segmentos (envio antigo sem o arquivo do JMS)');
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

// ============================================================================================ 2. leitura das remessas enviadas
function testarLeitura() {
  igual(app.horarioNorm('29/11/2026 23:10'), '2026-11-29 23:10:00', 'data brasileira');
  igual(app.horarioNorm(46355.5), '2026-11-29 12:00:00', 'data do Excel');
  igual(app.horarioNorm('ontem'), '', 'texto que não é data');
  assert.throws(() => app.lerResultadoJms(Buffer.from([0xD0, 0xCF, 0x11, 0xE0])), /\.xls antiga/);
  assert.throws(() => app.lerResultadoJms(Buffer.from('PK\u0003\u0004 quebrado')), /não é (um )?\.xlsx|danificado/);
  verificacoes += 2;
  // O arquivo do JMS (Central de Downloads, depois da Consultas por importação)
  const res = app.lerResultadoJms(planilha([['运单号Número de pedido JMS', '三段码3 Segmentos', 'Horário da última operação', 'Base de entrega', 'Tempo de digitação'],
    ['888700000001', 'BAU,412-02,015', '2026-11-29 07:19:16', 'F BASE-SP', '2026-11-29 06:00:00'], [888700000002, '--', '', '', ''], ['888700000002', '', '', '', '']]));
  igual([res.linhas, res.semCodigo, res.mapa.get('888700000001'), res.mapa.get('888700000002').c], [3, 2, {c: 'BAU,412-02,015', o: '2026-11-29 07:19:16', e: 'F BASE-SP'}, ''],
    'resultado da importação (cabeçalho em chinês e português, número na célula, "--")');
  igual(app.lerResultadoJms(Buffer.from('Número de pedido JMS;3 Segmentos\n888700000003;GRU,404-06,1\n')).mapa.get('888700000003').c, 'GRU,404-06,1', 'resultado em CSV');
  assert.throws(() => app.lerResultadoJms(planilha([['Número de pedido JMS', 'Base de entrega'], ['888700000001', 'X']])), /só tem as remessas, sem a coluna "3 Segmentos"/);
  assert.throws(() => app.lerResultadoJms(planilha([app.CABECALHOS_MODELO, ['888700000001'], ['888700000002']])), /arquivo MODELO da importação.*Central de Downloads/);
  assert.throws(() => app.lerResultadoJms(Buffer.from('888700000001\n888700000002\n')), /só tem as remessas/);
  verificacoes += 2;
  igual(app.remessasDoArquivo(planilha([app.CABECALHOS_MODELO, ['888700000001'], [888700000002], ['888700000001'], ['888700000003-001']])),
    {itens: ['888700000001', '888700000002', '888700000003'], repetidas: 1, cientificas: 0}, 'modelo do JMS: as remessas da coluna A (número, repetida e volume)');
  igual(app.remessasDoArquivo(planilha([['Remessa'], ['8,88003E+14']])).cientificas, 1, 'modelo com número cortado pelo Excel');
  assert.throws(() => app.lerResultadoJms(planilha([['qualquer'], ['coisa']])), /Não achei as colunas/);
  assert.throws(() => app.lerResultadoJms(Buffer.alloc(0)), /vazio/);
  verificacoes += 3;

  // Planilhas "difíceis" do resultado (o JMS de verdade pode gerar qualquer uma delas)
  const {zip} = require('../gerar-zip.js');
  const xlsxCru = linhasXml => zip([
    {name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets><sheet name="Export" sheetId="1" r:id="rId1"/></sheets></workbook>')},
    {name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/></Relationships>')},
    {name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData>' + linhasXml + '</sheetData></worksheet>')}]);
  const cel = v => '<c t="inlineStr"><is><t>' + v + '</t></is></c>';
  let x = app.lerResultadoJms(xlsxCru('<row>' + cel('Número de pedido JMS') + cel('3 Segmentos') + '</row><row>' + cel('888700000001') + cel('SP,397-00,1') +
    '</row><row/><row>' + cel('888700000002') + '<c/>' + '</row>'));
  igual([x.mapa.get('888700000001').c, x.mapa.get('888700000002').c, x.linhas], ['SP,397-00,1', '', 2], 'células e linhas sem a posição (r="…")');
  x = app.lerResultadoJms(planilha([['单号', '目的地', '分拣码'], ['888700000001', 'X', 'BAU,412-02,015'], ['888700000002', 'Y', 'GRU,404-06,1']]));
  igual([x.mapa.get('888700000001').c, x.como], ['BAU,412-02,015', 'conteúdo'], 'cabeçalho em outra língua: acha as colunas pelo conteúdo');
  x = app.lerResultadoJms(planilha([['888700000001', 'SP,397-00,1'], ['888700000002', 'VCP,362-28,203']]));
  igual(x.mapa.size, 2, 'sem cabeçalho: acha pelo conteúdo');
  x = app.lerResultadoJms(planilha([['Número de pedido JMS', '3 Segmentos', 'Outro'], ['888700000001', 'Sim', 'SP,397-00,1'], ['888700000002', 'Não', 'GRU,404-06,1']]));
  igual(x.mapa.get('888700000002').c, 'GRU,404-06,1', 'cabeçalho "3 Segmentos" na coluna errada: vale o conteúdo');
  x = app.lerResultadoJms(Buffer.from('Número de pedido JMS,3 Segmentos,Base de entrega\r\n888700000001,"SP,397-00,1",F A\r\n888700000002,"LDB,E311-00,001",F B\r\n'));
  igual([x.mapa.get('888700000001').c, x.mapa.get('888700000002').c, x.mapa.get('888700000002').e], ['SP,397-00,1', 'LDB,E311-00,001', 'F B'], 'CSV com vírgula dentro das aspas');
  x = app.lerResultadoJms(zip([{name: 'export/寄件运单导入查询导出.xlsx', data: planilha([['运单号', '三段码'], ['888700000001', 'SP,397-00,1']])}]));
  igual(x.mapa.get('888700000001').c, 'SP,397-00,1', 'planilha dentro de um .zip');
  assert.throws(() => app.lerResultadoJms(Buffer.from('<!DOCTYPE html><html><body>login</body></html>')), /página \(HTML\)/);
  verificacoes++;
  let msgErro = '';
  try { app.lerResultadoJms(planilha([['Pedido do cliente', 'Valor'], ['ABC', '10']])); } catch (e) { msgErro = e.message; }
  ok(/Começo da planilha: "Remessas": \[Pedido do cliente\] \[Valor\]/.test(msgErro), 'erro mostra o começo da planilha (para achar o problema)');
}
/** Planilha .xlsx mínima (texto como inlineStr, número como número). */
function planilha(linhas) {
  const {zip} = require('../gerar-zip.js');
  const col = i => String.fromCharCode(65 + i);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const xmlLinhas = linhas.map((l, r) => '<row r="' + (r + 1) + '">' + l.map((v, c) => typeof v === 'number'
    ? '<c r="' + col(c) + (r + 1) + '"><v>' + v + '</v></c>'
    : '<c r="' + col(c) + (r + 1) + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>').join('') + '</row>').join('');
  return zip([
    {name: '[Content_Types].xml', data: Buffer.from('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')},
    {name: 'xl/workbook.xml', data: Buffer.from('<?xml version="1.0"?><workbook xmlns:r="r"><sheets><sheet name="Remessas" sheetId="1" r:id="rId1"/></sheets></workbook>')},
    {name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')},
    {name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<?xml version="1.0"?><worksheet><sheetData>' + xmlLinhas + '</sheetData></worksheet>')}
  ]);
}

// ============================================================================================ 3. app rodando contra o JMS de mentira
async function http(porta, caminho, opcoes) {
  const o = Object.assign({}, opcoes || {});
  o.headers = Object.assign({}, o.headers || {});
  if (o.json !== undefined) { o.method = o.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.json); delete o.json; }
  const r = await fetch('http://127.0.0.1:' + porta + caminho, o);
  const tipo = r.headers.get('content-type') || '';
  const corpo = /json/.test(tipo) ? await r.json() : await r.text();
  return {status: r.status, corpo, headers: r.headers};
}
/** Espera o envio terminar (pronto ou erro). → resultado do envio */
async function esperarEnvio(porta, dia, n, limiteMs) {
  const fim = Date.now() + (limiteMs || 30000);
  for (;;) {
    const r = await http(porta, '/api/envio?dia=' + dia + '&n=' + n);
    if (r.status === 200 && (r.corpo.envio.estado === 'pronto' || r.corpo.envio.estado === 'erro')) return r.corpo;
    if (Date.now() > fim) throw new Error('O envio ' + n + ' não terminou a tempo: ' + JSON.stringify(r.corpo && r.corpo.envio));
    await esperar(150);
  }
}
/** Espera o envio chegar a um destes estados. */
async function esperarEstado(porta, dia, n, estados, limiteMs) {
  const fim = Date.now() + (limiteMs || 20000);
  for (;;) {
    const r = await http(porta, '/api/envio?dia=' + dia + '&n=' + n);
    if (r.status === 200 && estados.indexOf(r.corpo.envio.estado) >= 0) return r.corpo;
    if (Date.now() > fim) throw new Error('O envio ' + n + ' não chegou a ' + estados.join('/') + ': ' + JSON.stringify(r.corpo && r.corpo.envio));
    await esperar(150);
  }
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
const contarSit = (esperado, lista) => {
  const c = {correta: 0, incorreta: 0, fora_tabela: 0, sem_segmento: 0};
  lista.forEach(r => { c[esperado[r]]++; });
  return c;
};

async function testarApp() {
  const jms = falso.criar();
  await new Promise(r => jms.servidor.listen(0, '127.0.0.1', r));
  const portaJms = jms.servidor.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rre-teste-'));
  const porta = 39000 + Math.floor(Math.random() * 900);
  const rotasArq = path.join(tmp, 'rotas.json');
  fs.copyFileSync(path.join(PASTA_APP, 'rotas.json'), rotasArq);
  fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({versaoConfig: 2, porta, escutar: '127.0.0.1', dashmaster: 'nao', consultasPorSegundo: 20,
    segundosEntreConsultas: 0, senha: 'segredo-123', maxRemessasPorEnvio: 500, importarNoJms: false}));
  const env = {RRE_DADOS: path.join(tmp, 'dados'), RRE_CONFIG: path.join(tmp, 'config.json'), RRE_ROTAS: rotasArq, RRE_JMS_URL: 'http://127.0.0.1:' + portaJms,
    RRE_SILENCIO: '1', RRE_TOKEN: ''};
  const E = jms.dados.esperado, R = falso.R;
  const lista = (prefixo, ini, fim) => Array.from({length: fim - ini + 1}, (_, k) => R(prefixo, ini + k));
  let filho = await subir(env, porta);
  try {
    let r = await http(porta, '/api/painel');
    igual(r.status, 200, 'painel abre');
    const hoje = r.corpo.estado.hoje;
    jms.estado.dia = hoje;
    igual(r.corpo.kpis.remessas, 0, 'sem envios');

    // ---------------------------------------------------------------- validação do envio
    const conferir = (corpo, extra) => http(porta, '/api/conferir', Object.assign({json: corpo}, extra || {}));
    // O arquivo que o JMS gera na Central de Downloads depois da Consultas por importação: as remessas com o 3 Segmentos
    // (a que o JMS não tem vem com o 3 Segmentos vazio) e colunas com dados pessoais, que o app não pode guardar.
    const CAB_JMS = ['运单号Número de pedido JMS', '三段码3 Segmentos', 'Horário da última operação', 'Base de entrega', 'Nome do destinatário', 'Telefone'];
    const arquivoDe = linhas => planilha([CAB_JMS].concat(linhas.map(l => [l[0], l[1] || '', l[2] || '2026-11-29 07:00:00', l[3] || 'F BASE-SP', 'CLIENTE SIGILOSO', '99999888']))).toString('base64');
    const arquivoJms = ids => arquivoDe(ids.map(w => [w, jms.dados.remessas.get(w) || '']));
    const enviar = (viagem, rota, ids, extra) => conferir({viagem, rota, arquivo: arquivoJms(ids), nomeArquivo: '寄件运单导入查询导出_teste.xlsx'}, extra);
    r = await conferir({viagem: '', rota: 'SP BRE', arquivo: arquivoJms(['888500000001'])});
    ok(r.status === 400 && /ID de viagem/.test(r.corpo.erro), 'sem ID de viagem');
    r = await conferir({viagem: 'DKGX900', rota: 'ROTA QUE NAO EXISTE', arquivo: arquivoJms(['888500000001'])});
    ok(r.status === 400 && /rota/.test(r.corpo.erro), 'rota fora da tabela');
    r = await conferir({viagem: 'DKGX900', rota: 'SP BRE', texto: '888500000001'});
    ok(r.status === 400 && /Anexe o arquivo do JMS/.test(r.corpo.erro), 'sem o arquivo do JMS (remessas coladas não valem mais)');
    r = await conferir({viagem: 'DKGX900', rota: 'SP BRE', arquivo: planilha([['Pedido do cliente', 'Valor'], ['ABC', '10']]).toString('base64')});
    ok(r.status === 400 && /Nenhuma remessa nesse arquivo.*Começo da planilha/.test(r.corpo.erro), 'arquivo sem remessa: recusado, mostrando o começo da planilha');
    r = await enviar('DKGX900', 'SP BRE', lista('888800', 1, 501));
    ok(r.status === 400 && /máximo por envio é 500/.test(r.corpo.erro), 'limite de remessas por envio');
    r = await enviar('<script>', 'SP BRE', ['888500000001']);
    igual(r.status, 400, 'ID com caracteres inválidos');
    igual((await http(porta, '/api/painel')).corpo.kpis.envios, 0, 'envio recusado não fica guardado (nada de envio travado)');

    // ---------------------------------------------------------------- segurança
    r = await http(porta, '/api/painel', {headers: {'X-Forwarded-For': '10.0.0.9'}});
    ok(r.status === 401 && r.corpo.senha, 'pelo link pede a senha');
    r = await enviar('DKGX900', 'SP BRE', ['888500000001'], {headers: {'X-Forwarded-For': '10.0.0.9'}});
    igual(r.status, 401, 'pelo link, sem senha, não envia');
    r = await http(porta, '/api/entrar', {json: {senha: 'errada'}, headers: {'X-Forwarded-For': '10.0.0.9'}});
    igual(r.status, 401, 'senha errada');
    r = await http(porta, '/api/entrar', {json: {senha: 'segredo-123'}, headers: {'X-Forwarded-For': '10.0.0.9'}});
    const cookie = String(r.headers.get('set-cookie') || '').split(';')[0];
    ok(r.status === 200 && /^rre_sessao=/.test(cookie), 'senha certa: cookie');
    r = await http(porta, '/api/painel', {headers: {'X-Forwarded-For': '10.0.0.9', Cookie: cookie}});
    igual(r.status, 200, 'com a senha o painel abre pelo link');
    r = await http(porta, '/api/token', {json: {token: falso.TOKEN_BOM}, headers: {'X-Forwarded-For': '10.0.0.9', Cookie: cookie}});
    igual(r.status, 403, 'AuthToken só muda no computador do app');
    for (const c of ['/scraper.js', '/config.json', '/rotas.json', '/dados/registro.log', '/../scraper.js', '/%2e%2e/scraper.js', '/package.json']) {
      igual((await http(porta, c)).status, 404, 'arquivo do servidor não é servido: ' + c);
    }
    for (const c of ['/api/modelo?dia=' + hoje + '&n=1', '/api/resultado']) igual((await http(porta, c)).status, 404, 'rota antiga da importação não existe mais: ' + c);
    r = await http(porta, '/');
    ok(r.status === 200 && /<title>Rota Errada/.test(r.corpo) && /formEnvio/.test(r.corpo) && !/eRemessas/.test(r.corpo), 'página inicial com o envio (sem campo de remessas)');
    ok(/script-src 'self' https:\/\/cdn.jsdelivr.net/.test(r.headers.get('content-security-policy') || ''), 'CSP');

    // ---------------------------------------------------------------- envio 1 sem AuthToken: conferido na hora, só "quem bipou" espera
    const ids1 = lista('888500', 1, 60);
    r = await enviar(' dkgx900 ', 'SP BRE', ids1);
    ok(r.status === 200 && r.corpo.ok && r.corpo.n === 1 && r.corpo.viagem === 'DKGX900', 'envio 1 recebido (ID em minúsculas e com espaço)');
    igual([r.corpo.lidas, r.corpo.novas, r.corpo.jaConferidas, r.corpo.semCodigo], [60, 60, 0, 1], 'envio 1: 60 remessas do arquivo (1 sem 3 Segmentos)');
    let ev = await esperarEnvio(porta, hoje, 1);
    const esp1 = contarSit(E.DKGX900, ids1);
    igual([ev.envio.estado, ev.faltam, ev.envio.incorretas, ev.envio.situacoes.correta, ev.envio.situacoes.fora_tabela || 0, ev.envio.situacoes.sem_segmento],
      ['pronto', 0, esp1.incorreta, esp1.correta, esp1.fora_tabela, esp1.sem_segmento], 'envio 1 conferido na hora, sem AuthToken: certas, erradas, fora da tabela e sem 3 Segmentos');
    ok(ev.erradas.every(l => l.login === 'Não informado') && ev.envio.avisos.some(a => /^Quem bipou: sem acesso ao JMS/.test(a)), 'sem AuthToken: quem bipou fica "Não informado", com aviso');

    // ---------------------------------------------------------------- AuthToken certo: quem bipou é procurado sozinho
    r = await http(porta, '/api/token', {json: {token: 'TOKEN-ERRADO-000'}});
    ok(r.corpo.ok === false && r.corpo.salvo && /recusou/.test(r.corpo.erro), 'AuthToken errado: salvo, mas o teste avisa');
    r = await http(porta, '/api/token', {json: {token: 'authToken: ' + falso.TOKEN_BOM}});
    ok(r.corpo.ok === true && /Conferindo 1 envio/.test(r.corpo.msg), 'AuthToken certo aceito: o envio sem "quem bipou" é conferido de novo');
    const fimEspera = Date.now() + 20000;
    do { ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=1')).corpo; if (ev.envio.estado === 'pronto' && ev.erradas.some(l => l.login !== 'Não informado')) break; await esperar(150); } while (Date.now() < fimEspera);
    igual(ev.totalErradas, esp1.incorreta, 'lista das erradas do ID');
    const porLogin = {};
    ev.erradas.forEach(l => { porLogin[l.login] = (porLogin[l.login] || 0) + 1; });
    igual(porLogin, {'ANA SOUZA': 10, 'BRUNO LIMA': 9, 'CARLA DIAS': 10, 'Não informado': 1}, 'quem bipou (pelo bipe de carregamento do ID no JMS)');
    ok(ev.erradas.every(l => l.login === 'Não informado' || l.loginFonte === 'Bipe de carregamento (JMS)'), 'origem do nome: bipe do JMS');
    ok(ev.envio.avisos.some(a => /1 remessa\(s\) errada\(s\) não estão no bipe/.test(a)) && !ev.envio.avisos.some(a => /sem acesso ao JMS/.test(a)), 'aviso: errada fora do bipe (o de sem acesso saiu)');
    const bau = ev.erradas.find(l => l.remessa === R('888500', 1));
    igual([bau.destinoCorreto, bau.docaCorreta, bau.segmento, bau.turno, bau.horario.slice(11, 16)], ['DC BAU-SP', '22', 'BAU', 'T2', '15:59'], 'BAU no SP BRE (2º volume: bipe mais recente)');
    const gru = ev.erradas.find(l => l.remessa === R('888500', 3));
    igual([gru.destinoCorreto, gru.docaCorreta, gru.turno, gru.login], ['F S-PENHA 03-SP', '13', 'T1', 'BRUNO LIMA'], 'GRU,404-06 no SP BRE');
    igual(ev.erradas.length + ev.envio.situacoes.correta + (ev.envio.situacoes.fora_tabela || 0) + ev.envio.situacoes.sem_segmento, 60, 'todas as 60 com situação');

    // ---------------------------------------------------------------- envio 2: secundária (quem bipou pelo "unloading")
    const ids2 = lista('888600', 1, 12);
    r = await enviar('SRTR900', 'F S-PENHA 03-SP', ids2);
    ok(r.corpo.ok && r.corpo.n === 2, 'envio 2 (secundária)');
    ev = await esperarEnvio(porta, hoje, 2);
    igual([ev.envio.incorretas, ev.envio.situacoes.correta], [6, 6], 'envio 2: 6 erradas e 6 certas');
    ok(ev.erradas.every(l => l.login === 'DIEGO' && l.loginFonte === 'Bipe de carregamento (JMS)' && l.turno === 'T3'), 'quem bipou e turno pelo bipe da secundária');
    igual(ev.erradas.find(l => l.remessa === R('888600', 2)).destinoCorreto, 'DC TBT-SP', 'SP,402-01 → DC TBT-SP');

    // ---------------------------------------------------------------- envio 3: mesmo ID, remessas repetidas + novas
    const ids3 = lista('888500', 55, 70);
    const paginasAntes = jms.chamadas.paginas.DKGX900;
    r = await enviar('DKGX900', 'SP BRE', ids3);
    igual([r.corpo.lidas, r.corpo.novas, r.corpo.jaConferidas], [16, 10, 6], 'envio 3: 10 novas, 6 já enviadas');
    ok(r.corpo.avisos.some(a => /6 remessa\(s\) já tinham sido enviadas/.test(a)), 'aviso das já enviadas');
    ev = await esperarEnvio(porta, hoje, 3);
    igual([ev.envio.remessas, ev.envio.incorretas], [10, 1], 'envio 3: conta só as novas (1 errada: MG)');
    igual([ev.viagem.remessas, ev.viagem.incorretas, ev.viagem.envios], [70, 31, 2], 'o ID até agora: 70 remessas, 31 erradas, 2 envios');
    ok((jms.chamadas.paginas.DKGX900 || 0) > paginasAntes, 'a errada nova não estava no bipe guardado: busca o bipe de novo');
    igual(ev.erradas.find(l => l.remessa === R('888500', 65)).login, 'ANA SOUZA', 'quem bipou a errada nova');

    // ---------------------------------------------------------------- envio 4 e 5: rota trocada no mesmo ID (e ID que o JMS não tem)
    r = await enviar('DKGX777', 'SP BRE', [R('888500', 1), R('888500', 2)]);
    ev = await esperarEnvio(porta, hoje, 4);
    igual([ev.envio.estado, ev.envio.incorretas], ['pronto', 1], 'envio 4: BAU no SP BRE');
    ok(ev.envio.avisos.some(a => /Quem bipou: o JMS não achou o ID DKGX777/.test(a)), 'ID que o JMS não tem: aviso, e "Não informado"');
    r = await enviar('DKGX777', 'DC BAU-SP', [R('888500', 1)]);
    ok(r.corpo.avisos.some(a => /estava com a rota SP BRE: agora todas as remessas dele são conferidas com DC BAU-SP/.test(a)), 'rota trocada: aviso');
    ev = await esperarEnvio(porta, hoje, 5);
    igual([ev.viagem.rota, ev.viagem.incorretas], ['DC BAU-SP', 1], 'rota trocada: o ID todo é conferido de novo (agora o VCP está errado)');
    igual(ev.erradas.map(l => l.remessa), [R('888500', 2)], 'a errada agora é a VCP');

    // ---------------------------------------------------------------- histórico (painel)
    let p = (await http(porta, '/api/painel?situacao=todas&tamanho=200')).corpo;
    const totalErradas = 31 + 6 + 1;
    igual([p.kpis.remessas, p.kpis.incorretas, p.kpis.envios, p.kpis.viagens, p.kpis.viagensComErro], [70 + 12 + 2, totalErradas, 5, 3, 3], 'cartões do histórico');
    igual(p.graficos.logins.slice(0, 4).map(o => [o.k, o.n]), [['ANA SOUZA', 11], ['CARLA DIAS', 10], ['BRUNO LIMA', 9], ['DIEGO', 6]], 'quem fez mais erros');
    const ana = p.graficos.logins.find(o => o.k === 'ANA SOUZA');
    igual(ana.total, 11, 'ANA SOUZA: 11 erradas de 11 bipadas (o nome vem do bipe do ID para todas as remessas)');
    igual(p.graficos.turnos.reduce((a, t) => a + t.n, 0), totalErradas, 'turnos somam o total');
    igual(p.envios.map(e => e.n), [5, 4, 3, 2, 1], 'envios do mais novo para o mais velho');
    igual(p.envios.find(e => e.n === 1).incorretas, 30, 'erradas do envio 1');
    ok(p.opcoes.login.some(o => o.k === 'DIEGO'), 'filtro quem bipou');
    let q = (await http(porta, '/api/painel?login=' + encodeURIComponent('BRUNO LIMA'))).corpo;
    igual(q.kpis.incorretas, 9, 'filtro quem bipou');
    q = (await http(porta, '/api/painel?envio=2')).corpo;
    igual(q.kpis.incorretas, 6, 'filtro envio');
    q = (await http(porta, '/api/painel?viagem=dkgx900&situacao=todas')).corpo;
    igual(q.tabela.total, 70, 'filtro ID (minúsculas)');
    q = (await http(porta, '/api/painel?linha=secundaria')).corpo;
    igual(q.kpis.incorretas, 7, 'filtro linha secundária (SRTR900 e o DKGX777, que agora é DC BAU-SP, da tabela secundária)');
    q = (await http(porta, '/api/painel?turno=T2&viagem=DKGX900&login=' + encodeURIComponent('ANA SOUZA'))).corpo;
    igual(q.kpis.incorretas, 11, 'filtro turno T2');
    q = (await http(porta, '/api/painel?turno=T1&viagem=DKGX900&login=' + encodeURIComponent('ANA SOUZA'))).corpo;
    igual(q.kpis.incorretas, 0, 'filtro turno T1 (nenhuma da ANA)');
    q = (await http(porta, '/api/painel?ordem=__proto__&situacao=qualquer&tamanho=7&envio=abc')).corpo;
    igual([q.f.ordem, q.f.situacao, q.f.tamanho], ['', 'incorreta', 50], 'parâmetros inválidos ignorados');
    q = (await http(porta, '/api/painel?ini=2020-01-01&fim=' + hoje)).corpo;
    ok(/até 31 dias/.test(q.f.aviso), 'período longo limitado');

    // ---------------------------------------------------------------- planilha
    r = await http(porta, '/api/exportar');
    igual(r.corpo.trim().split('\r\n').length, totalErradas + 1, 'planilha só com as erradas (+ cabeçalho)');
    const bruto = Buffer.from(await (await fetch('http://127.0.0.1:' + porta + '/api/exportar?viagem=DKGX900')).arrayBuffer());
    ok(bruto[0] === 0xEF && bruto[1] === 0xBB && bruto[2] === 0xBF && /^Dia do envio;Envio nº;/.test(bruto.slice(3).toString('utf8')), 'planilha com BOM e cabeçalho');
    ok(/Digitalizado por \(quem bipou\)/.test(bruto.toString('utf8')), 'planilha com quem bipou');

    // ---------------------------------------------------------------- envio 6: arquivo em CSV, com o nome guardado
    r = await conferir({viagem: 'DKGX300', rota: 'SP BRE', nomeArquivo: 'export.csv',
      arquivo: Buffer.from('Número de pedido JMS;3 Segmentos\n' + R('888700', 1) + ';RJ,123-00,001\n' + R('888700', 2) + ';RJ,123-00,001\n').toString('base64')});
    ok(r.corpo.ok && r.corpo.lidas === 2, 'envio pelo arquivo do JMS em CSV');
    ev = await esperarEnvio(porta, hoje, 6);
    ok(ev.envio.incorretas === 2 && ev.erradas.every(l => l.destinoCorreto === 'RJ SJM'), 'RJ no SP BRE');
    igual(ev.envio.arquivo, 'export.csv', 'nome do arquivo guardado');

    // ---------------------------------------------------------------- apagar envio
    r = await http(porta, '/api/envio?dia=' + hoje + '&n=3', {method: 'DELETE'});
    ok(r.corpo.ok && /10 remessas/.test(r.corpo.msg), 'apagar envio 3');
    ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=1')).corpo;
    igual([ev.viagem.remessas, ev.viagem.incorretas], [60, 30], 'o ID volta ao que era antes do envio 3');
    igual((await http(porta, '/api/envio?dia=' + hoje + '&n=3')).status, 404, 'envio apagado não existe mais');

    // ---------------------------------------------------------------- dados pessoais e AuthToken fora do disco
    await esperar(5600);
    const arquivoDia = path.join(tmp, 'dados', 'envios-' + hoje + '.json');
    ok(fs.existsSync(arquivoDia), 'envios gravados no disco');
    const gravado = fs.readFileSync(arquivoDia, 'utf8');
    ok(!/SIGILOSO|99999888/.test(gravado), 'nome e telefone do cliente (colunas do arquivo do JMS) não são gravados');
    ok(!/TOKEN-OK/.test(gravado) && !/TOKEN-OK/.test(fs.readFileSync(path.join(tmp, 'dados', 'registro.log'), 'utf8')), 'AuthToken fora dos dados e do registro');

    // ---------------------------------------------------------------- reinicia: tudo continua
    await parar(filho);
    filho = await subir(env, porta);
    p = (await http(porta, '/api/painel?situacao=todas')).corpo;
    igual([p.kpis.remessas, p.kpis.incorretas, p.kpis.envios], [60 + 12 + 2 + 2, 30 + 6 + 1 + 2, 5], 'depois de reiniciar, os números continuam');
    r = await enviar('DKGX301', 'SP BRE', [R('888700', 3)]);
    igual(r.corpo.n, 7, 'o número dos envios continua depois de reiniciar');
    await esperarEnvio(porta, hoje, 7);

    // ---------------------------------------------------------------- JMS bloqueou (página em vez de dados)
    jms.estado.modo = 'html';
    r = await enviar('DKGX302', 'SP BRE', [R('888700', 4)]);
    ev = await esperarEnvio(porta, hoje, 8);
    ok(ev.envio.estado === 'pronto' && ev.envio.avisos.some(a => /Quem bipou: .*página em vez de dados/.test(a) && /Acesso negado/.test(a)),
      'JMS bloqueado: o envio é conferido e só "quem bipou" avisa (com o título da página)');
    ok(ev.estado.pausaAte > Date.now() + 14 * 60000, 'bloqueio: pausa de 15 min');
    r = await http(porta, '/api/envio?dia=' + hoje + '&n=8', {method: 'POST', json: {}});
    ev = await esperarEnvio(porta, hoje, 8);
    ok(ev.envio.avisos.some(a => /sem acesso ao JMS agora/.test(a)), 'em pausa, "Tentar de novo" não vai ao JMS e avisa');
    igual((await http(porta, '/api/painel')).status, 200, 'painel no ar com o JMS bloqueado');

    // ---------------------------------------------------------------- AuthToken vencido; arquivo do dia corrompido
    await parar(filho);
    jms.estado.modo = 'normal';
    fs.writeFileSync(path.join(tmp, 'dados', 'authtoken.json'), JSON.stringify({authToken: 'VENCIDO-123456'}));
    filho = await subir(env, porta);
    r = await enviar('DKGX303', 'SP BRE', [R('888700', 5)]);
    ev = await esperarEnvio(porta, hoje, r.corpo.n);
    ok(ev.envio.estado === 'pronto' && ev.envio.avisos.some(a => /Quem bipou: .*AuthToken novo/.test(a)) && ev.estado.auth,
      'AuthToken vencido: conferido pelo arquivo; só "quem bipou" avisa');
    await parar(filho);
    fs.writeFileSync(arquivoDia, '{"formato":2, quebrado');
    filho = await subir(env, porta);
    p = (await http(porta, '/api/painel?situacao=todas')).corpo;
    igual(p.kpis.remessas, 0, 'arquivo corrompido: o dia fica vazio (sem derrubar o painel)');
    ok(fs.readdirSync(path.join(tmp, 'dados')).some(f => /com-erro/.test(f)), 'arquivo corrompido separado');

    // ---------------------------------------------------------------- arquivo com remessa sem 3 Segmentos, linha repetida e o horário da operação
    const linhas9 = [[R('888700', 6), 'SP,397-00,1', '2026-11-29 07:00:00', 'F A'], [R('888700', 7), 'BAU,412-02,015'], [R('888700', 8), ''], [R('888700', 6), 'SP,397-00,1']]
      .concat(lista('888700', 10, 15).map(w => [w, 'VCP,362-28,203']));
    r = await conferir({viagem: 'DKGX950', rota: 'SP BRE', arquivo: arquivoDe(linhas9), nomeArquivo: 'resultado.xlsx'});
    igual([r.corpo.ok, r.corpo.lidas, r.corpo.semCodigo, r.corpo.repetidas], [true, 9, 1, 1], 'arquivo lido: 9 remessas, 1 sem 3 Segmentos, 1 linha repetida');
    ev = await esperarEnvio(porta, hoje, r.corpo.n);
    igual([ev.envio.estado, ev.envio.incorretas, ev.envio.situacoes.correta, ev.envio.situacoes.sem_segmento], ['pronto', 1, 7, 1], 'conferido pelo arquivo do JMS');
    igual(ev.erradas.map(l => [l.remessa, l.destinoCorreto]), [[R('888700', 7), 'DC BAU-SP']], 'a errada do arquivo');
    ok(ev.envio.avisos.some(a => /1 remessa\(s\) vieram sem o 3 Segmentos/.test(a)) && ev.envio.resultado.arquivo === 'resultado.xlsx', 'aviso da sem 3 Segmentos e nome do arquivo');
    igual([jms.chamadas.gestaoTentativas || 0, jms.chamadas.gestaoRemessas, jms.chamadas.pageBalance.length], [0, 0, 0],
      'nenhuma busca remessa por remessa na Gestão de pedido e nada de Central de Downloads (nem para testar o AuthToken)');

    // ---------------------------------------------------------------- envio de versão antiga, parado em "Esperando a importação"
    const ids10 = lista('888700', 18, 25);
    r = await conferir({viagem: 'DKGX960', rota: 'SP BRE', arquivo: arquivoDe(ids10.map(w => [w, 'SP,397-00,1']))});
    const nL = r.corpo.n;
    await esperarEnvio(porta, hoje, nL);
    await esperar(5600);
    await parar(filho);
    const arqDia = path.join(tmp, 'dados', 'envios-' + hoje + '.json');
    const salvo = JSON.parse(fs.readFileSync(arqDia, 'utf8'));
    salvo.seg[ids10[1]] = ['', '', '', Date.now(), 'nf', 1]; // "não encontrada" da consulta automática antiga
    delete salvo.seg[ids10[2]]; // nunca teve o 3 Segmentos
    salvo.envios.find(x => x.n === nL).estado = 'importacao';
    fs.writeFileSync(arqDia, JSON.stringify(salvo));
    filho = await subir(env, porta);
    ev = await esperarEnvio(porta, hoje, nL);
    igual([ev.envio.estado, ev.faltam, ev.envio.situacoes.aguardando || 0], ['pronto', 2, 2], 'envio antigo "Esperando a importação": não fica travado, vira "Conferido"');
    ok(ev.envio.avisos.some(a => /^Sem o arquivo do JMS: 2 remessa\(s\)/.test(a)), 'aviso das 2 que ficaram sem o arquivo do JMS');
    r = await conferir({viagem: 'DKGX960', rota: 'SP BRE', arquivo: arquivoDe([[ids10[1], 'SP,397-00,1'], [ids10[2], 'MG,555-01,010']])});
    igual([r.corpo.ok, r.corpo.modo, r.corpo.n], [true, 'completou', nL], 'o arquivo do JMS com as 2 que faltavam, no mesmo ID, completa o envio antigo');
    const fimL = Date.now() + 15000;
    do { ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=' + nL)).corpo; if (ev.envio.estado === 'pronto' && !ev.faltam) break; await esperar(150); } while (Date.now() < fimL);
    igual([ev.faltam, ev.envio.situacoes.aguardando || 0, ev.envio.incorretas], [0, 0, 1], 'o envio antigo é completado (a MG errada aparece)');
    ok(!ev.envio.avisos.some(a => /^Sem o arquivo do JMS/.test(a)), 'o aviso de "sem o arquivo do JMS" sai');
    igual((await http(porta, '/api/painel')).corpo.envios.filter(x => x.viagem === 'DKGX960').length, 1, 'completar o envio antigo não cria outro envio');

    // ---------------------------------------------------------------- envio pelo MODELO: o app acha o resultado na Central de Downloads
    await parar(filho);
    fs.writeFileSync(path.join(tmp, 'dados', 'authtoken.json'), JSON.stringify({authToken: falso.TOKEN_BOM}));
    filho = await subir(Object.assign({}, env, {RRE_CENTRAL_SEGUNDOS: '1'}), porta);
    const modelo = ids => planilha([app.CABECALHOS_MODELO].concat(ids.map(w => [w]))).toString('base64');
    const ids11 = lista('888700', 26, 30);
    r = await conferir({viagem: 'DKGX970', rota: 'SP BRE', arquivo: modelo(ids11), nomeArquivo: '运单号导入查询模板 (8).xlsx'});
    igual([r.corpo.ok, r.corpo.modo, r.corpo.lidas, r.corpo.faltam], [true, 'modelo', 5, 5], 'o modelo do JMS (só as remessas) é aceito: 5 remessas esperando o resultado');
    const nM = r.corpo.n;
    const esperarCentral = async (n, re) => {
      const fim = Date.now() + 15000;
      for (;;) {
        const x = (await http(porta, '/api/envio?dia=' + hoje + '&n=' + n)).corpo;
        if (x.envio.central && re.test(x.envio.central.msg)) return x;
        if (Date.now() > fim) throw new Error('Central de Downloads: ' + JSON.stringify(x.envio));
        await esperar(150);
      }
    };
    ev = await esperarCentral(nM, /veio vazia.*código do seu usuário/);
    igual([ev.envio.estado, ev.faltam, ev.envio.situacoes.aguardando], ['importacao', 5, 5], 'esperando o resultado da importação (a Central de Downloads está vazia)');
    igual(jms.chamadas.pageBalance.slice(-1)[0], '', 'sem o código do usuário: pede sem operatorCode');
    r = await http(porta, '/api/operador', {json: {codigo: ' 0201teste '}});
    ok(r.corpo.ok, 'código do usuário do JMS salvo');
    igual((await http(porta, '/api/operador', {json: {codigo: '<x>'}})).status, 400, 'código inválido recusado');
    igual((await http(porta, '/api/config')).corpo.codigoOperador, '0201TESTE', 'código em Configurações');
    const resArq = linhas => planilha([['运单号Número de pedido JMS', '三段码3 Segmentos']].concat(linhas));
    jms.estado.exportacoes = [{id: 'X1', modelType: 'WAYBILL_IMPORT_QUERY_EXPORT', statusType: 0, createTime: hoje + ' 23:59:00', fileUrl: '', jobName: 'EXP_ESTA'}];
    await esperarCentral(nM, /ainda está gerando 1 arquivo/);
    igual(jms.chamadas.pageBalance.slice(-1)[0], '0201TESTE', 'pede com o código do usuário (operatorCode)');
    jms.estado.blobs.set('pasta/outra.xlsx', resArq([['888999999998', 'SP,1,1']]));
    jms.estado.blobs.set('pasta/esta.xlsx', resArq(ids11.map((w, k) => [w, k === 0 ? 'BAU,412-02,015' : 'SP,397-00,1'])));
    jms.estado.exportacoes = [
      {id: 'X2', modelType: 'WAYBILL_IMPORT_QUERY_EXPORT', statusType: 1, createTime: hoje + ' 23:59:30', fileUrl: 'pasta/outra.xlsx', jobName: 'EXP_OUTRA'},
      {id: 'X1', modelType: 'WAYBILL_IMPORT_QUERY_EXPORT', statusType: 1, createTime: hoje + ' 23:59:00', fileUrl: 'pasta/esta.xlsx', jobName: 'EXP_ESTA'},
      {id: 'X3', modelType: 'OUTRO_EXPORT', statusType: 1, createTime: hoje + ' 23:59:40', fileUrl: 'pasta/outra.xlsx', jobName: 'OUTRO'}];
    ev = await esperarEstado(porta, hoje, nM, ['pronto'], 15000);
    igual([ev.envio.incorretas, ev.envio.situacoes.correta, ev.envio.resultado.arquivo], [1, 4, 'EXP_ESTA'],
      'achou sozinho, na Central de Downloads, o resultado da importação do modelo (e pulou o de outra importação)');
    ok(/Resultado achado na Central de Downloads/.test(ev.envio.central.msg), 'mensagem da Central de Downloads no envio');
    ok(jms.chamadas.blob >= 2 && jms.chamadas.blobComToken === 0, 'baixa pelo link assinado, sem mandar o AuthToken para o armazenamento');

    // a importação foi feita no JMS ANTES de anexar o modelo no app (e o código do usuário não está salvo): acha e aprende o código
    await http(porta, '/api/operador', {json: {codigo: ''}});
    const horaSp = ms => new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
      minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).format(ms);
    const ids12 = [R('888700', 31), R('888700', 32), R('888700', 33)];
    jms.estado.blobs.set('pasta/antes-0201AUTO.xlsx', resArq([[ids12[0], 'SP,397-00,1'], [ids12[1], 'MG,555-01,010'], [ids12[2], 'SP,397-00,1']]));
    jms.estado.exportacoes.push({id: 'A1', modelType: 'WAYBILL_IMPORT_QUERY_EXPORT', statusType: 1, createTime: horaSp(Date.now() - 30 * 60000),
      fileUrl: 'pasta/antes-0201AUTO.xlsx', jobName: 'EXP_ANTES'});
    r = await conferir({viagem: 'DKGX971', rota: 'SP BRE', arquivo: planilha([['888700000031'], ['888700000032'], ['888700000033']]).toString('base64'), nomeArquivo: 'lista.xlsx'});
    igual([r.corpo.modo, r.corpo.faltam], ['modelo', 3], 'lista de remessas sem cabeçalho também vale como modelo');
    ev = await esperarEstado(porta, hoje, r.corpo.n, ['pronto'], 15000);
    igual([ev.faltam, ev.envio.incorretas, ev.envio.resultado.arquivo], [0, 1, 'EXP_ANTES'], 'achou o resultado de uma importação feita antes do envio');
    igual((await http(porta, '/api/config')).corpo.codigoOperador, '0201AUTO', 'aprendeu o código do usuário pelo nome do arquivo');

    // sem o resultado na Central: o arquivo da Central anexado no envio que espera completa o envio (sem criar outro)
    const ids13 = [R('888700', 34), R('888700', 35)];
    r = await conferir({viagem: 'DKGX972', rota: 'SP BRE', arquivo: modelo(ids13)});
    const nE = r.corpo.n;
    await esperarCentral(nE, /não têm as remessas que faltam|Nenhum arquivo da importação/);
    const enviosAntes = (await http(porta, '/api/painel')).corpo.kpis.envios;
    r = await conferir({viagem: 'DKGX972', rota: 'SP BRE', arquivo: resArq([[ids13[0], 'BAU,412-02,015'], [ids13[1], 'SP,397-00,1']]).toString('base64'), nomeArquivo: 'baixado.xlsx'});
    igual([r.corpo.ok, r.corpo.modo, r.corpo.n], [true, 'completou', nE], 'o arquivo da Central completa o envio que esperava');
    ev = await esperarEstado(porta, hoje, nE, ['pronto'], 15000);
    igual([ev.envio.incorretas, ev.envio.resultado.arquivo], [1, 'baixado.xlsx'], 'envio do modelo conferido pelo arquivo anexado');
    igual((await http(porta, '/api/painel')).corpo.kpis.envios, enviosAntes, 'não criou outro envio');
    r = await conferir({viagem: 'DKGX973', rota: 'SP BRE', arquivo: planilha([['Remessa'], ['8,88003E+14']]).toString('base64')});
    ok(r.status === 400 && /cortou/.test(r.corpo.erro), 'número cortado pelo Excel no modelo: recusado com o motivo');

    // ---------------------------------------------------------------- tabela de rotas com "valeDesde": cada dia com a tabela que valia nele
    const amanha = app.somaDias(hoje, 1), original = fs.readFileSync(rotasArq, 'utf8');
    ok(fs.existsSync(path.join(tmp, 'rotas_anteriores', 'rotas-2026-11-30.json')), 'o app guarda uma cópia da tabela atual em rotas_anteriores');
    const semBau = JSON.parse(original);
    semBau.rotas.find(x => x.rota === 'DC BAU-SP').primeiro = ['PPB'];
    const esperarTabela = async desde => {
      const fim = Date.now() + 15000;
      for (;;) { const j = (await http(porta, '/api/rotas')).corpo; if (j.valeDesde === desde) return j; if (Date.now() > fim) throw new Error('tabela não recarregou'); await esperar(300); }
    };
    fs.writeFileSync(rotasArq, JSON.stringify(Object.assign({}, semBau, {valeDesde: amanha})));
    const jr = await esperarTabela(amanha);
    ok(jr.anteriores.some(t => t.desde === '2026-11-30'), 'tabela nova a partir de amanhã: a de hoje fica como anterior');
    ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=' + nM)).corpo;
    igual(ev.envio.incorretas, 1, 'tabela nova a partir de amanhã: o resultado de hoje não muda (BAU continua errada no SP BRE)');
    fs.writeFileSync(rotasArq, JSON.stringify(Object.assign({}, semBau, {valeDesde: '2026-11-30'})));
    await esperarTabela('2026-11-30');
    await esperar(300);
    ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=' + nM)).corpo;
    igual([ev.envio.incorretas, ev.envio.situacoes.fora_tabela], [0, 1], 'corrigindo a tabela atual (mesmo "valeDesde"): o resultado muda (BAU sem rota)');
    ok(!fs.existsSync(path.join(tmp, 'rotas_anteriores', 'rotas-' + amanha + '.json')), 'a cópia com data depois da tabela atual sai');
    fs.writeFileSync(rotasArq, original);
    // ---------------------------------------------------------------- o app faz a importação no JMS sozinho (upload + Confirmação de importação)
    igual([jms.chamadas.uploadFile.length, jms.chamadas.importQuery.length], [0, 0], 'com "importarNoJms": false, o app não importa nada no JMS');
    await parar(filho);
    const cfgArq = path.join(tmp, 'config.json');
    fs.writeFileSync(cfgArq, JSON.stringify(Object.assign(JSON.parse(fs.readFileSync(cfgArq, 'utf8')), {importarNoJms: true})));
    filho = await subir(Object.assign({}, env, {RRE_CENTRAL_SEGUNDOS: '1'}), porta);
    jms.estado.exportacoes = [];
    const ids14 = lista('888700', 36, 40);
    ids14.forEach((w, k) => jms.estado.codigos.set(w, k === 0 ? 'BAU,412-02,015' : 'SP,397-00,1'));
    r = await conferir({viagem: 'DKGX990', rota: 'SP BRE', arquivo: modelo(ids14), nomeArquivo: '运单号导入查询模板 (9).xlsx'});
    igual([r.corpo.modo, r.corpo.faltam], ['modelo', 5], 'envio pelo modelo, com o app importando no JMS');
    ev = await esperarEstado(porta, hoje, r.corpo.n, ['pronto'], 20000);
    igual([ev.envio.incorretas, ev.envio.situacoes.correta, ev.envio.importacao.estado, ev.envio.importacao.remessas], [1, 4, 'ok', 5],
      'o app fez a importação no JMS, achou o resultado na Central de Downloads e conferiu (BAU errada no SP BRE)');
    ok(/^寄件运单导入查询导出_IMP/.test(ev.envio.resultado.arquivo), 'o resultado veio do arquivo que a importação gerou');
    const up = jms.chamadas.uploadFile[0], put = jms.chamadas.upload[0], iq = jms.chamadas.importQuery[0];
    ok(jms.chamadas.uploadFile.length === 1 && up.metodo === 'GET' && up.projectName === 'jmsweb' && up.moduleName === 'network' && /^运单号导入查询模板.*\.xlsx$/.test(up.nome),
      'uploadFile (GET) com projectName, moduleName e o nome do modelo');
    ok(put.metodo === 'PUT' && put.blobType === 'BlockBlob' && put.versao === '2023-11-03' && put.assinado && !put.comToken,
      'a planilha vai pelo link assinado (PUT BlockBlob), sem mandar o AuthToken para o armazenamento');
    igual(up.tamanho, jms.estado.enviados.get(put.caminho).length, 'o tamanho informado no uploadFile é o da planilha enviada');
    igual(iq, {importPath: put.caminho, countryId: '1'}, 'Confirmação de importação: importQuery com o path da planilha e countryId 1');
    igual(app.lerXlsx(jms.estado.enviados.get(put.caminho))[0].linhas, [app.CABECALHOS_MODELO].concat(ids14.map(w => [w])),
      'a planilha enviada é o modelo do JMS com as remessas do envio');

    // a importação falha: uma tentativa só (sem repetir sozinho); "Importar no JMS de novo" tenta outra vez
    jms.estado.importarFalha = true;
    const ids15 = lista('888700', 41, 42);
    ids15.forEach(w => jms.estado.codigos.set(w, 'SP,397-00,1'));
    r = await conferir({viagem: 'DKGX991', rota: 'SP BRE', arquivo: modelo(ids15)});
    const nF = r.corpo.n, antesIq = jms.chamadas.importQuery.length;
    const fimF = Date.now() + 15000;
    do { ev = (await http(porta, '/api/envio?dia=' + hoje + '&n=' + nF)).corpo; if (ev.envio.importacao && ev.envio.importacao.estado === 'erro') break; await esperar(150); } while (Date.now() < fimF);
    ok(ev.envio.estado === 'importacao' && /Não consegui fazer a importação no JMS: .*Falha de teste/.test(ev.envio.importacao.msg), 'importação recusada pelo JMS: o envio mostra o motivo');
    igual(jms.chamadas.importQuery.length, antesIq + 1, 'uma tentativa de importação');
    await esperar(3500);
    igual(jms.chamadas.importQuery.length, antesIq + 1, 'a importação recusada não é repetida sozinha (cada pedido cria uma importação no JMS)');
    jms.estado.importarFalha = false;
    r = await http(porta, '/api/envio?dia=' + hoje + '&n=' + nF, {method: 'POST', json: {acao: 'importar'}});
    ok(r.corpo.ok && /Importação feita no JMS/.test(r.corpo.msg), '"Importar no JMS de novo" faz a importação');
    ev = await esperarEstado(porta, hoje, nF, ['pronto'], 20000);
    igual([ev.envio.incorretas, ev.envio.situacoes.correta, jms.chamadas.importQuery.length], [0, 2, antesIq + 2], 'conferido depois da nova importação');

    const telaJs = fs.readFileSync(path.join(PASTA_APP, 'dashboard.js'), 'utf8');
    igual((/const VERSAO_TELA = '([^']+)'/.exec(telaJs) || [])[1], require('../package.json').version, 'a tela sabe a própria versão (avisa quando a janela preta roda outra)');
  } catch (e) {
    if (filho && filho.saida) console.error('--- saída do app ---\n' + filho.saida.slice(-3000));
    throw e;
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
  testarLeitura();
  console.log('Leitura do arquivo do JMS: ok (' + verificacoes + ' verificações)');
  await testarApp();
  console.log('TUDO CERTO: ' + verificacoes + ' verificações em ' + Math.round((Date.now() - t0) / 1000) + ' s.');
})().catch(e => { console.error('FALHOU:', e && e.stack || e); process.exit(1); });
