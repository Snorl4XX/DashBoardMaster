#!/usr/bin/env node
'use strict';
/**
 * Expedição GRU no servidor (Oracle): roda a Central (Troncal) e a Secundária da planilha do Google SEM o limite do Apps Script.
 *
 *   node expedicao.js configurar          planilha, chave do Google (conta de serviço) e token do JMS
 *   node expedicao.js token               cola um token do JMS só para este app (sem ele, usa o do Monitor de Recebimento)
 *   node expedicao.js testar              confere Google (abre e grava na aba SERVIDOR) e JMS — não mexe nas programações
 *   node expedicao.js rodar [troncal|secundaria|tudo]   atualiza agora
 *   node expedicao.js ciclo               o que o agendamento roda a cada minuto (horários do config.json + pedido do menu)
 *   node expedicao.js status              situação: últimas atualizações, próximas, token e conta de serviço
 *   node expedicao.js diagnosticar        SÓ LÊ: viagens do JMS por dia/status (hoje e 2 dias) e linhas da planilha sem corte
 *   node expedicao.js colunas             a próxima atualização volta as colunas das programações à largura padrão
 *
 * V1.4: o token do JMS também pode ser trocado PELA PLANILHA (menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS, aba TOKEN JMS):
 * vai criptografado com a chave pública do servidor (lib/cofre.js) — o token nunca fica visível na planilha.
 *
 * V1.6: cabeçalho fora do lugar (linha inserida/apagada, A1 trocado) não trava mais: a aba é lida e regravada arrumada.
 * V1.5: layout FIXO nas programações e históricos — larguras padrão (uma vez por aba; depois vale o ajuste feito à mão),
 * alturas sempre iguais e dados em 1 linha. Acabou o autoResize que deixava linhas altas e colunas mudando a cada hora.
 *
 * A planilha continua sendo a mesma: menus, "Ir para hoje", alertas e a proteção de ID seguem no Apps Script dela.
 */
const fs = require('fs');
const path = require('path');
const {carregarConfig, salvarConfig, idDaPlanilha} = require('./lib/config');
const {criarGoogle, lerChave} = require('./lib/google');
const {carregarScript, lerJson, gravarJson} = require('./lib/script');
const {tokenJms, gravarToken, limparToken, infoTokenProprio, tokenDoMonitor} = require('./lib/token');
const cofre = require('./lib/cofre');
const {fetchAllSync} = require('./lib/syncfetch');
const VERSAO = require('./package.json').version;

const ABA_SERVIDOR = 'SERVIDOR';
const CELULA_PEDIDO = 'B9';
const CELULA_CHAVE = 'B10';  // chave PÚBLICA do servidor (não é segredo)
const CELULA_TOKEN = 'B11';  // token novo, criptografado pelo menu da planilha
const ABA_TOKEN = 'TOKEN JMS';
const MODULOS = {troncal: {nome: 'Troncal', fn: 'atualizarExpedicaoGRU'}, secundaria: {nome: 'Secundária', fn: 'atualizarSecundariaGRU'}};

// ------------------------------------------------------------------ registro (sem CPF, token ou chave)
let cfgGlobal = null;
function horaSp(t) { return new Date(t === undefined ? Date.now() : t).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}); }
/** dd/mm/aaaa hh:mm (sem vírgula e sem segundos) — o mesmo formato em todas as mensagens da planilha. */
const hmSp = t => horaSp(t).replace(',', '').replace(/:\d{2}$/, '');
function log(nivel, texto) {
  const linha = horaSp() + ' [' + nivel + '] ' + String(texto).replace(/\s+$/, '');
  (nivel === 'erro' ? console.error : console.log)(linha);
  if (!cfgGlobal) return;
  try {
    const arq = cfgGlobal.arq.registro;
    if (fs.existsSync(arq) && fs.statSync(arq).size > 5 * 1024 * 1024) fs.renameSync(arq, arq + '.1');
    fs.appendFileSync(arq, linha + '\n');
  } catch (e) { /* sem disco: só na tela */ }
}

// ------------------------------------------------------------------ peças
function google(cfg) {
  return criarGoogle({arquivoChave: cfg.arq.chave, arquivoToken: cfg.arq.tokenGoogle, sheetsUrl: cfg.sheetsUrl, intervaloMs: cfg.intervaloGoogleMs, log});
}
/** As migrações de uma vez só que o Apps Script já fez nesta planilha não são refeitas pelo servidor. */
function semearPropriedades(cfg) {
  const p = lerJson(cfg.arq.propriedades, {}) || {};
  let mudou = false;
  ['EXP_GRU_ABA_UNICA', 'EXP_GRU_VISUAL_HIST_V011', 'EXP_GRU_DOCA_V011'].forEach(k => { if (!p[k]) { p[k] = cfg.planilhaId; mudou = true; } });
  if (mudou) gravarJson(cfg.arq.propriedades, p);
}
function motor(cfg, g) {
  semearPropriedades(cfg);
  return carregarScript({pastaGs: cfg.pastaGs, google: g, log, planilhaId: cfg.planilhaId, arquivoPropriedades: cfg.arq.propriedades,
    arquivoCache: cfg.arq.cache, tokenJms: () => tokenJms(cfg).token, jmsUrl: cfg.jmsUrl});
}
/** Erro do script em português direto, com o que fazer. */
function amigavel(msg) {
  const m = String(msg || '');
  if (/Configure JMS_AUTHTOKEN/i.test(m)) return 'Falta o token do JMS: na planilha, menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS (ou no Monitor de Recebimento / bash token.sh).';
  if (/sessão expirada|Resposta JMS inválida|HTTP 401|HTTP 403/i.test(m)) return 'O JMS recusou o token (sessão expirada): cole um token novo na planilha, menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS (veja a aba TOKEN JMS). Detalhe: ' + m.slice(0, 120);
  return m.slice(0, 400);
}
function faltando(cfg) {
  const f = [];
  if (!cfg.planilhaId) f.push('o ID da planilha');
  if (!fs.existsSync(cfg.arq.chave)) f.push('a chave do Google (conta de serviço)');
  return f;
}

// ------------------------------------------------------------------ horários
function partesSp(t) {
  const p = {};
  new Intl.DateTimeFormat('en-US', {timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'})
    .formatToParts(new Date(t)).forEach(x => { p[x.type] = Number(x.value); });
  return p;
}
/** Último horário agendado (início do minuto) até agora. minutos = [5, 35] → hh:05 ou hh:35. */
function ultimoHorario(agora, minutos) {
  const p = partesSp(agora), base = agora - p.second * 1000 - (agora % 1000);
  let melhor = 0;
  minutos.forEach(m => { const atras = ((p.minute - m) + 60) % 60; melhor = Math.max(melhor, base - atras * 60000); });
  return melhor;
}
function proximoHorario(agora, minutos) {
  const p = partesSp(agora), base = agora - p.second * 1000 - (agora % 1000);
  let melhor = Infinity;
  minutos.forEach(m => { const frente = ((m - p.minute) + 60) % 60 || 60; melhor = Math.min(melhor, base + frente * 60000); });
  return melhor;
}

// ------------------------------------------------------------------ execução
const ABAS = {troncal: 'PROGRAMACAO_EXPEDICAO', secundaria: 'PROGRAMACAO_SECUNDARIA'};
const diaSp = desloc => new Date(Date.now() + (desloc || 0) * 86400000).toLocaleDateString('sv-SE', {timeZone: 'America/Sao_Paulo'});
const tresDias = () => [diaSp(0), diaSp(1), diaSp(2)];
/** V1.3: quantas viagens a aba mostra em cada dia (pelas faixas "PROGRAMAÇÃO — dd/mm/aaaa") e IDs sem corte. */
function contarAba(app, cfg, aba) {
  const ss = app.openById(cfg.planilhaId), sh = ss.getSheetByName(aba), porDia = {}, semCorte = [];
  if (!sh || sh.getLastRow() < 2) return {porDia, semCorte};
  let atual = null;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(r => {
    const id = String(r[0] || '').trim(), m = /PROGRAMAÇÃO — (\d{2})\/(\d{2})\/(\d{4})/.exec(String(r[2] || ''));
    if (!id) { if (m) { atual = m[3] + '-' + m[2] + '-' + m[1]; porDia[atual] = porDia[atual] || 0; } return; }
    if (atual) porDia[atual] = (porDia[atual] || 0) + 1;
    if (!(r[2] && typeof r[2].getTime === 'function' && !isNaN(r[2].getTime()))) semCorte.push(id); // Date do contexto do script (outro "realm")
  });
  return {porDia, semCorte};
}
const resumoDias = porDia => tresDias().map((d, i) => (i === 0 ? 'hoje' : d.slice(8) + '/' + d.slice(5, 7)) + ' ' + (porDia[d] || 0)).join(' · ');
function rodarModulos(cfg, mods, motivo) {
  const g = google(cfg);
  const {ctx, app} = motor(cfg, g);
  const res = {};
  log('info', 'Atualizando ' + mods.map(m => MODULOS[m].nome).join(' + ') + ' (' + motivo + ').');
  const fila = mods.slice();
  let trocouToken = false;
  for (let i = 0; i < fila.length; i++) {
    const m = fila[i], inicio = Date.now();
    try {
      ctx[MODULOS[m].fn]();
      app.flush();
      res[m] = {ok: true, em: inicio, s: Math.round((Date.now() - inicio) / 1000)};
      try {
        res[m].dias = contarAba(app, cfg, ABAS[m]).porDia;
        const r = m === 'troncal' ? ctx.EXP_RESUMO_ : null, erros = r && r.erros ? Object.keys(r.erros).sort() : [];
        if (erros.length) res[m].avisoJms = 'o JMS deu erro em ' + erros.map(d => d.slice(8) + '/' + d.slice(5, 7)).join(', ') + ' (esses dias ficaram como estavam): ' + r.erros[erros[0]];
      } catch (e) { /* contagem é só informativa */ }
      log('info', MODULOS[m].nome + ': atualizada em ' + res[m].s + ' s' + (res[m].dias ? ' — na planilha: ' + resumoDias(res[m].dias) : '') + '.');
      if (res[m].avisoJms) log('aviso', MODULOS[m].nome + ': ' + res[m].avisoJms);
    } catch (e) {
      try { app.flush(); } catch (e2) { /* o erro principal é o que importa */ }
      // V1.4: o token próprio (planilha ou token.sh) venceu, mas o do Monitor de Recebimento funciona → volta a usar o do Monitor e tenta de novo
      if (!trocouToken && /sessão expirada|Resposta JMS inválida/i.test(String(e && e.message)) && tokenJms(cfg).fonte === 'proprio') {
        const mon = tokenDoMonitor(cfg);
        if (mon && mon !== tokenJms(cfg).token && conferirTokenJms(cfg, mon).ok) {
          trocouToken = true;
          try { fs.unlinkSync(cfg.arq.jms); } catch (e3) { /* já não existia */ }
          log('aviso', 'O token colado (planilha/servidor) venceu; o do Monitor de Recebimento funciona — voltei a usar o do Monitor.');
          fila.splice(i + 1, 0, m); // roda este módulo de novo, já com o token do Monitor
          continue;
        }
      }
      res[m] = {ok: false, em: inicio, s: Math.round((Date.now() - inicio) / 1000), erro: amigavel(e && e.message)};
      log('erro', MODULOS[m].nome + ': ' + res[m].erro);
    }
  }
  const est = app._estatisticas();
  log('info', 'Google: ' + g.chamadas() + ' chamadas (' + est.chamadasGravacao + ' de gravação' + (est.descartados ? ', ' + est.descartados + ' pedido(s) recusado(s)' : '') + ').');
  return {res, app, g};
}

/** Aba SERVIDOR (oculta): situação para a equipe ver pelo menu da planilha. Não mexe em B9 (pedido do menu). */
function gravarSituacao(cfg, app, estado) {
  colocarBotoes(app, cfg, estado);
  abaToken(cfg, app, estado);
  try {
    const ss = app.openById(cfg.planilhaId);
    let sh = ss.getSheetByName(ABA_SERVIDOR);
    if (!sh) { sh = ss.insertSheet(ABA_SERVIDOR); sh.hideSheet(); }
    const agora = Date.now(), d = t => (t ? new Date(t) : '');
    const linha = m => {
      const r = estado[m] || {};
      return [MODULOS[m].nome + ' — última', d(r.em), r.em ? (r.ok ? 'OK em ' + r.s + ' s' + (r.dias ? ' · ' + resumoDias(r.dias) : '') + (r.avisoJms ? ' · ' + r.avisoJms : '') : 'ERRO: ' + r.erro) : 'ainda não rodou'];
    };
    const erros = ['troncal', 'secundaria'].map(m => estado[m]).filter(r => r && !r.ok).map(r => r.erro);
    sh.getRange(1, 1, 8, 3).setValues([
      ['SERVIDOR ORACLE — EXPEDIÇÃO GRU', 'v' + VERSAO, cfg.ativo === false ? 'automático DESLIGADO (config.json)' : 'automático ligado'],
      ['Situação', erros.length ? 'COM ERRO' : 'OK', 'Troncal às :' + cfg.troncalMinutos.map(x => String(x).padStart(2, '0')).join(' e :') +
        ' · Secundária às :' + cfg.secundariaMinutos.map(x => String(x).padStart(2, '0')).join(' e :')],
      linha('troncal'), linha('secundaria'),
      ['Troncal — próxima', d(proximoHorario(agora, cfg.troncalMinutos)), ''],
      ['Secundária — próxima', d(proximoHorario(agora, cfg.secundariaMinutos)), ''],
      ['Último erro', erros[0] || '', ''],
      ['Pedido do menu atendido em', d(estado.pedidoAtendidoEm), '']]);
    sh.getRange('A9').setValue('Pedido do menu (não editar)');
    sh.getRange('A10:B10').setValues([['Chave pública do token (não é segredo; não editar)', cofre.chaves(cfg).publica]]);
    sh.getRange('A11').setValue('Token novo criptografado (não editar)');
    sh.getRange('A12:B12').setValues([['Token desatualizado desde (não editar)', estado.tokenDesatualizadoDesde ? hmSp(estado.tokenDesatualizadoDesde) : '']]);
    sh.getRange(3, 2, 6, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
    sh.getRange(1, 1, 9, 1).setFontWeight('bold');
    app.flush();
  } catch (e) { log('aviso', 'Não consegui gravar a situação na aba SERVIDOR: ' + String(e.message).slice(0, 200)); }
}

/** V1.4: token desatualizado? Marca desde quando o JMS recusa o token (limpa quando uma atualização volta a dar certo). */
const erroDeToken = r => !!(r && !r.ok && /recusou o token|Falta o token/i.test(String(r.erro || '')));
function marcarToken(estado, res) {
  const ms = Object.keys(res);
  if (ms.some(m => erroDeToken(res[m]))) estado.tokenDesatualizadoDesde = estado.tokenDesatualizadoDesde || Date.now();
  else if (ms.some(m => res[m] && res[m].ok)) delete estado.tokenDesatualizadoDesde;
}
const MSG_TOKEN = 'Troque pela planilha: menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS.';

/** V1.4: aba TOKEN JMS (visível): de onde vem o token, se o JMS aceitou e como trocar pela planilha. Nunca mostra o token. */
function abaToken(cfg, app, estado) {
  try {
    const ss = app.openById(cfg.planilhaId);
    let sh = ss.getSheetByName(ABA_TOKEN);
    if (!sh) sh = ss.insertSheet(ABA_TOKEN);
    if (sh.isSheetHidden()) sh.showSheet();
    const t = tokenJms(cfg), info = t.fonte === 'proprio' ? infoTokenProprio(cfg) : null;
    const quando = iso => (iso ? hmSp(Date.parse(iso)) : '');
    const emUso = t.fonte === 'monitor' ? 'o do Monitor de Recebimento (página /recebimento/token)'
      : t.fonte === 'proprio' ? (info && info.origem === 'planilha' ? 'colado aqui pela planilha' : 'colado no servidor (bash token.sh)') +
        (info && info.salvoEm ? ' em ' + quando(info.salvoEm) : '')
      : 'NENHUM — cole um token pelo menu';
    const tk = estado.token || {}, ult = ['troncal', 'secundaria'].map(m => estado[m]).filter(r => r && r.em).sort((a, b) => b.em - a.em)[0];
    const hm = t => hmSp(t);
    let situacao;
    if (estado.tokenDesatualizadoDesde || (ult && erroDeToken(ult) && (!tk.em || ult.em > tk.em))) {
      situacao = '🔴 TOKEN DO JMS DESATUALIZADO' + (estado.tokenDesatualizadoDesde ? ' desde ' + hm(estado.tokenDesatualizadoDesde) : '') +
        ': o JMS recusa o token e as programações NÃO estão atualizando. Cole um token novo pelo menu (passos abaixo).';
    } else if (tk.em && !tk.ok && (!ult || tk.em >= ult.em)) {
      situacao = '❌ O JMS RECUSOU o token colado em ' + hm(tk.em) + ' (' + String(tk.erro || '').slice(0, 160) + '). O token anterior continua em uso. Pegue outro e cole de novo.';
    } else if (tk.em && tk.ok && (!ult || ult.em - tk.em < 15 * 60000)) {
      situacao = '✅ O JMS aceitou o token novo em ' + hm(tk.em) + '.' + (ult && ult.em >= tk.em ? (ult.ok ? ' As programações já foram atualizadas com ele.'
        : ' A atualização seguinte deu erro: ' + String(ult.erro || '').slice(0, 140)) : ' As programações atualizam em seguida.');
    } else if (ult) {
      situacao = ult.ok ? '✅ Token funcionando (última atualização OK em ' + hm(ult.em) + ').'
        : '⚠ Token ok, mas a última atualização (' + hm(ult.em) + ') deu outro erro: ' + String(ult.erro || '').slice(0, 160);
    } else situacao = 'Aguardando a primeira atualização.';
    const ok = /^✅/.test(situacao) && !estado.tokenDesatualizadoDesde;
    const linhas = [
      ['🔑 TOKEN DO JMS — EXPEDIÇÃO GRU', ''],
      ['Token em uso', emUso],
      ['Situação', situacao],
      ['', ''],
      ['COMO TROCAR O TOKEN (sem entrar na Oracle)', ''],
      ['1', 'No Chrome em que você usa o JMS (logado): aperte F12, abra a aba Rede (Network) e atualize a página (F5).'],
      ['2', 'Clique numa linha de gw.jtjms-br.com e, em Cabeçalhos da solicitação (Request Headers), copie o valor de authToken.'],
      ['3', 'Aqui na planilha: menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS > cole o token > OK.'],
      ['4', 'Em até 1 minuto esta aba mostra se o JMS aceitou. Aceitou: o servidor já atualiza as programações na hora.'],
      ['', ''],
      ['SEGURANÇA', 'NÃO cole o token em nenhuma célula (fica no histórico de versões e qualquer editor veria). Pelo menu ele vai ' +
        'criptografado: só o servidor consegue abrir, e a planilha não guarda o token.']];
    sh.getRange(1, 1, linhas.length, 2).setValues(linhas);
    sh.getRange(1, 1, 1, 2).setBackground('#E60012').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(13);
    sh.getRange(3, 2).setBackground(ok ? '#E8F5E9' : '#FDECEC').setFontColor(ok ? '#1B5E20' : '#B71C1C').setFontWeight('bold');
    sh.getRange(5, 1).setFontWeight('bold').setFontColor('#E60012');
    sh.getRange(11, 1).setFontWeight('bold').setFontColor('#B71C1C');
    sh.getRange(2, 1, 2, 1).setFontWeight('bold');
    sh.getRange(1, 2, linhas.length, 1).setWrap(true).setVerticalAlignment('middle');
    sh.setColumnWidth(1, 230);
    sh.setColumnWidth(2, 720);
    app.flush();
  } catch (e) { log('aviso', 'Não consegui atualizar a aba ' + ABA_TOKEN + ': ' + String(e.message).slice(0, 200)); }
}

/** O JMS aceita este token? (consulta de 1 viagem de hoje) → {ok, erro} */
function conferirTokenJms(cfg, token) {
  const hoje = new Date().toLocaleDateString('sv-SE', {timeZone: 'America/Sao_Paulo'});
  const base = (cfg.jmsUrl || 'https://gw.jtjms-br.com').replace(/\/+$/, '');
  const url = base + '/transportation/tmsShipment/page?current=1&size=1&startCode=30001&startDateTime=' + encodeURIComponent(hoje + ' 00:00:00') +
    '&endDateTime=' + encodeURIComponent(hoje + ' 23:59:59') + '&searchType=manage';
  const r = fetchAllSync([{url, method: 'get', headers: {Authtoken: token, Accept: 'application/json, text/plain, */*', Lang: 'PT', Langtype: 'PT', Timezone: 'GMT-03:00'}, timeoutMs: 60000}], 70000)[0];
  let j = null;
  try { j = JSON.parse(Buffer.from(r.body || []).toString('utf8')); } catch (e) { j = null; }
  if (r.error) return {ok: false, erro: 'sem acesso ao JMS (' + r.error + ')', rede: true};
  if (r.code !== 200 || !j || j.succ === false || j.fail === true || (j.code != null && Number(j.code) !== 1)) return {ok: false, erro: 'o JMS recusou (sessão expirada ou token errado)'};
  return {ok: true, viagensHoje: (j.data && j.data.total) || 0};
}

/** V1.4: token novo vindo da planilha (SERVIDOR!B11, criptografado) → abre, confere no JMS, grava e limpa a célula. */
function tokenDaPlanilha(cfg, g, estado, cifra) {
  const agora = Date.now();
  estado.cifraTratada = cofre.marca(cifra);
  let ok = false;
  try {
    const tok = limparToken(cofre.abrir(cfg, cifra));
    if (!/^[\x21-\x7e]{8,}$/.test(tok)) throw new Error('isso não parece um AuthToken do JMS (copie só o valor)');
    const c = conferirTokenJms(cfg, tok);
    if (!c.ok) throw new Error(c.erro);
    gravarToken(cfg, tok, 'planilha');
    estado.token = {ok: true, em: agora};
    delete estado.tokenDesatualizadoDesde;
    ok = true;
    log('info', 'Token do JMS trocado pela planilha: o JMS aceitou.');
  } catch (e) {
    estado.token = {ok: false, em: agora, erro: String(e.message || e).slice(0, 200)};
    log('aviso', 'Token colado pela planilha NÃO foi usado: ' + estado.token.erro);
  }
  try { // limpa a célula (o texto embaralhado não fica parado na planilha)
    const app = motor(cfg, g).app, sh = app.openById(cfg.planilhaId).getSheetByName(ABA_SERVIDOR);
    if (sh) { sh.getRange(CELULA_TOKEN).setValue(''); app.flush(); }
  } catch (e) { log('aviso', 'Não consegui limpar a célula do token: ' + String(e.message).slice(0, 160)); }
  gravarJson(cfg.arq.estado, estado);
  return ok;
}

/** Botão "🔄 ATUALIZAR" (caixa de seleção) no cabeçalho das programações: marcou → o servidor atualiza e desmarca. */
const BOTOES = [{aba: 'PROGRAMACAO_EXPEDICAO', col: 19}, {aba: 'PROGRAMACAO_SECUNDARIA', col: 22}];
const letraCol = n => String.fromCharCode(64 + n);
function colocarBotoes(app, cfg, estado) {
  try {
    const ss = app.openById(cfg.planilhaId);
    BOTOES.forEach((b, i) => {
      const sh = ss.getSheetByName(b.aba);
      if (!sh || sh.getLastRow() < 1) return;
      // V1.6: só com o cabeçalho no lugar (A1 = ID DE VIAGEM e CORTE ORIGINAL logo antes do botão). Com uma coluna inserida, o botão
      // caía em cima dos dados e, depois do Ctrl+Z, ficava na coluna CORTE ORIGINAL e travava a atualização de novo.
      if (sh.getMaxColumns() < b.col - 1 || sh.getRange(1, 1).getDisplayValue() !== 'ID DE VIAGEM' ||
        sh.getRange(1, b.col - 1).getDisplayValue() !== 'CORTE ORIGINAL') return;
      if (sh.getMaxColumns() < b.col + 2) sh.insertColumnsAfter(sh.getMaxColumns(), b.col + 2 - sh.getMaxColumns());
      // V1.6: se a linha do cabeçalho saiu do lugar (linha inserida em cima), o botão antigo ficou numa linha de dados: tira de lá.
      if (sh.getLastRow() > 1) sh.getRange(2, b.col + 1, sh.getLastRow() - 1, 1).getDisplayValues().forEach((l, k) => {
        if (/ATUALIZAR AGORA/.test(l[0])) { const velho = sh.getRange(k + 2, b.col, 1, 3); velho.clearDataValidations(); velho.clear(); velho.clearNote(); }
      });
      // V1.3: resultado da última atualização à vista na própria aba (antes o erro ficava só na aba oculta SERVIDOR)
      const r = estado && estado[['troncal', 'secundaria'][i]];
      if (r && r.em) {
        const quando = hmSp(r.em);
        const txt = erroDeToken(r) ? '🔴 TOKEN DO JMS DESATUALIZADO' + (estado.tokenDesatualizadoDesde ? ' desde ' + hmSp(estado.tokenDesatualizadoDesde) : '') +
            ' — as programações NÃO estão atualizando.\n' + MSG_TOKEN
          : r.ok ? '✅ Atualizada ' + quando + (r.dias ? '\n' + resumoDias(r.dias) : '') + (r.avisoJms ? '\n⚠ ' + r.avisoJms.slice(0, 160) : '')
          : '⚠ NÃO ATUALIZOU (' + quando + '): ' + String(r.erro || '').slice(0, 220);
        sh.getRange(1, b.col + 2).setValue(txt).setBackground(r.ok && !r.avisoJms ? '#E8F5E9' : '#FDECEC').setFontColor(r.ok && !r.avisoJms ? '#1B5E20' : '#B71C1C')
          .setFontWeight('bold').setWrap(true).setVerticalAlignment('middle').setHorizontalAlignment('left');
        sh.setColumnWidth(b.col + 2, 380);
      }
      const caixa = sh.getRange(1, b.col), rotulo = sh.getRange(1, b.col + 1);
      const v = caixa.getValue();
      caixa.setDataValidation(app.newDataValidation().requireCheckbox().build());
      if (v !== true && v !== false) caixa.setValue(false);
      caixa.setBackground('#E60012').setHorizontalAlignment('center').setVerticalAlignment('middle')
        .setNote('Marque para o servidor atualizar a Troncal e a Secundária agora (1 a 3 minutos). Ele desmarca sozinho.');
      rotulo.setValue('◀ 🔄 ATUALIZAR AGORA').setBackground('#E60012').setFontColor('#FFFFFF').setFontWeight('bold')
        .setHorizontalAlignment('left').setVerticalAlignment('middle').setWrap(true);
      sh.setColumnWidth(b.col, 60);
      sh.setColumnWidth(b.col + 1, 190);
    });
    app.flush();
  } catch (e) { log('aviso', 'Não consegui colocar o botão ATUALIZAR: ' + String(e.message).slice(0, 200)); }
}
function desmarcarBotoes(app, cfg) {
  const ss = app.openById(cfg.planilhaId);
  BOTOES.forEach(b => { const sh = ss.getSheetByName(b.aba); if (sh && sh.getMaxColumns() >= b.col) sh.getRange(1, b.col).setValue(false); });
  app.flush();
}

/** Pedidos: menu da planilha (SERVIDOR!B9, data em ms) e o botão ATUALIZAR (caixa marcada). → {menu, botao} */
function lerPedido(cfg, g) {
  const base = '/v4/spreadsheets/' + encodeURIComponent(cfg.planilhaId) + '/values';
  const faixas = ["'" + ABA_SERVIDOR + "'!" + CELULA_PEDIDO, "'" + ABA_SERVIDOR + "'!" + CELULA_TOKEN].concat(BOTOES.map(b => "'" + b.aba + "'!" + letraCol(b.col) + '1'));
  const ler = f => {
    try {
      const j = g.chamar('GET', base + '/' + encodeURIComponent(f) + '?valueRenderOption=UNFORMATTED_VALUE');
      return ((j.values || [])[0] || [])[0];
    } catch (e) { if (e.status === 400) return undefined; throw e; }
  };
  let vals;
  try {
    const j = g.chamar('GET', base + ':batchGet?valueRenderOption=UNFORMATTED_VALUE&' + faixas.map(f => 'ranges=' + encodeURIComponent(f)).join('&'));
    vals = (j.valueRanges || []).map(x => ((x.values || [])[0] || [])[0]);
  } catch (e) {
    if (e.status !== 400) throw e;
    vals = faixas.map(ler); // alguma aba ainda não existe: lê uma por uma
  }
  const menu = Number(vals[0]), cifra = typeof vals[1] === 'string' ? vals[1].trim() : '';
  return {menu: Number.isFinite(menu) && menu > 0 ? menu : 0, cifra, botao: vals.slice(2).some(v => v === true || String(v).toUpperCase() === 'TRUE')};
}

function travar(cfg) {
  try {
    const st = fs.statSync(cfg.arq.trava);
    if (Date.now() - st.mtimeMs < 40 * 60000) return false;
    fs.unlinkSync(cfg.arq.trava); // sobrou de uma execução que caiu
  } catch (e) { /* livre */ }
  try { fs.writeFileSync(cfg.arq.trava, String(process.pid), {flag: 'wx'}); return true; } catch (e) { return false; }
}
function destravar(cfg) { try { fs.unlinkSync(cfg.arq.trava); } catch (e) { /* já saiu */ } }

function ciclo(cfg) {
  if (cfg.ativo === false || faltando(cfg).length) return 0;
  if (!travar(cfg)) return 0;
  try {
    const estado = lerJson(cfg.arq.estado, {}) || {};
    const agora = Number(process.env.EXP_AGORA) || Date.now();
    const devidos = Object.keys(MODULOS).filter(m => {
      const slot = ultimoHorario(agora, cfg[m + 'Minutos']);
      return !(estado[m] && estado[m].tentativa >= slot);
    });
    const g = google(cfg);
    let pedido = 0, botao = false, tokenNovo = false, tokenTratado = false;
    try {
      const p = lerPedido(cfg, g); pedido = p.menu; botao = p.botao; estado.avisoPedido = '';
      if (p.cifra && cofre.marca(p.cifra) !== estado.cifraTratada) { tokenTratado = true; tokenNovo = tokenDaPlanilha(cfg, g, estado, p.cifra); }
    } catch (e) {
      const aviso = String(e.message).slice(0, 200);
      if (estado.avisoPedido !== aviso) { log('aviso', 'Não consegui ler o pedido do menu: ' + aviso); estado.avisoPedido = aviso; gravarJson(cfg.arq.estado, estado); }
    }
    const porMenu = pedido && pedido > (estado.pedidoAtendido || 0);
    const porPedido = porMenu || botao || tokenNovo;
    const mods = porPedido ? Object.keys(MODULOS) : devidos;
    if (!mods.length) {
      if (tokenTratado) gravarSituacao(cfg, motor(cfg, g).app, estado); // token recusado: a aba TOKEN JMS mostra na hora
      return 0;
    }
    if (porMenu) estado.pedidoAtendido = pedido;
    if (botao) {
      try { desmarcarBotoes(motor(cfg, g).app, cfg); } catch (e) { log('aviso', 'Não consegui desmarcar o botão ATUALIZAR: ' + String(e.message).slice(0, 200)); }
    }
    const {res, app} = rodarModulos(cfg, mods, tokenNovo ? 'token novo colado pela planilha' : botao ? 'botão ATUALIZAR da planilha' : porMenu ? 'pedido pelo menu da planilha' : 'horário agendado');
    mods.forEach(m => { estado[m] = Object.assign({tentativa: agora}, res[m]); });
    marcarToken(estado, res);
    if (porPedido) estado.pedidoAtendidoEm = Date.now();
    gravarJson(cfg.arq.estado, estado);
    gravarSituacao(cfg, app, estado);
    return mods.every(m => res[m].ok) ? 0 : 1;
  } finally { destravar(cfg); }
}

// ------------------------------------------------------------------ perguntas no terminal
let linhasSemTerminal = null;
function perguntar(texto, oculto) {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    if (!linhasSemTerminal) { try { linhasSemTerminal = fs.readFileSync(0, 'utf8').split(/\r?\n/); } catch (e) { linhasSemTerminal = []; } }
    process.stdout.write(texto + '\n');
    return Promise.resolve(String(linhasSemTerminal.shift() || '').trim());
  }
  return new Promise(resolve => {
    process.stdout.write(texto);
    let valor = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const tecla = pedaco => {
      for (const c of pedaco) {
        if (c === '\r' || c === '\n') {
          stdin.removeListener('data', tecla);
          stdin.setRawMode(false);
          stdin.pause();
          process.stdout.write('\n');
          resolve(valor.replace(/\[20[01]~/g, '').trim());
          return;
        }
        if (c === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') { if (valor) { valor = valor.slice(0, -1); if (!oculto) process.stdout.write('\b \b'); } continue; }
        if (c >= ' ') { valor += c; if (!oculto) process.stdout.write(c); }
      }
    };
    stdin.on('data', tecla);
  });
}

async function configurar(cfg) {
  console.log('\n=== Expedição GRU no servidor — configuração ===');
  console.log('Enter vazio = mantém o que já está gravado.\n');
  const link = await perguntar('1) Link (ou ID) da planilha do Google' + (cfg.planilhaId ? ' [Enter = manter]' : '') + ': ');
  const id = link ? idDaPlanilha(link) : cfg.planilhaId;
  if (!id) { console.log('Não reconheci o link/ID da planilha. Copie o endereço inteiro da planilha aberta no navegador.'); return 1; }
  console.log('\n2) Chave da conta de serviço do Google (arquivo .json baixado do Google Cloud e enviado para o servidor).');
  const padrao = ['chave-google.json', 'google.json'].map(n => path.join(require('os').homedir(), n)).find(f => fs.existsSync(f)) || '';
  const caminho = await perguntar('   Caminho do arquivo' + (padrao ? ' [Enter = ' + padrao + ']' : fs.existsSync(cfg.arq.chave) ? ' [Enter = manter a atual]' : '') + ': ');
  const origem = caminho || padrao;
  if (origem) {
    const k = lerChave(origem.replace(/^~(?=\/)/, require('os').homedir()));
    fs.writeFileSync(cfg.arq.chave, JSON.stringify(k), {mode: 0o600});
    try { fs.unlinkSync(cfg.arq.tokenGoogle); } catch (e) { /* não tinha */ }
    console.log('   Chave gravada em ' + cfg.arq.chave + ' (só o seu usuário lê).');
    console.log('   >>> Apague a cópia que você enviou: rm ' + origem);
  } else if (!fs.existsSync(cfg.arq.chave)) { console.log('Falta a chave do Google. Veja o LEIA-ME (passo "Google Cloud").'); return 1; }
  salvarConfig({planilhaId: id});
  const email = lerChave(cfg.arq.chave).client_email;
  console.log('\n   Compartilhe a planilha com este e-mail como EDITOR (Compartilhar > colar > Editor > Enviar):');
  console.log('   ' + email + '\n');
  const t = tokenJms(cfg);
  if (t.fonte === 'monitor') console.log('3) Token do JMS: vou usar o mesmo do Monitor de Recebimento (atualize lá quando expirar).');
  else if (t.fonte === 'proprio') console.log('3) Token do JMS: já gravado neste app (bash token.sh para trocar).');
  else {
    const tok = await perguntar('3) Não achei o token do Monitor de Recebimento. Cole o AuthToken do JMS (não aparece na tela) ou Enter para depois: ', true);
    if (tok) { gravarToken(cfg, tok); console.log('   Token gravado (dados/jms.json).'); }
  }
  console.log('\nPronto. Agora: node expedicao.js testar');
  return 0;
}

function testar(cfg) {
  const f = faltando(cfg);
  if (f.length) { console.log('Falta configurar: ' + f.join(' e ') + '. Rode: bash configurar.sh'); return 1; }
  let ok = true;
  const g = google(cfg);
  try {
    console.log('Conta de serviço: ' + g.email());
    g.tokenAcesso(true);
    console.log('  ok   login no Google');
    const {app} = motor(cfg, g);
    const ss = app.openById(cfg.planilhaId);
    console.log('  ok   planilha aberta: "' + ss.getName() + '" — abas: ' + ss.getSheets().map(s => s.getName()).join(', '));
    const faltam = ['PROGRAMACAO_EXPEDICAO', 'PROGRAMACAO_SECUNDARIA'].filter(n => !ss.getSheetByName(n));
    if (faltam.length) console.log('  aviso  ainda não existe: ' + faltam.join(', ') + ' (o servidor cria na 1ª atualização)');
    const estado = lerJson(cfg.arq.estado, {}) || {};
    gravarSituacao(cfg, app, estado);
    const sh = ss.getSheetByName(ABA_SERVIDOR);
    if (!sh) throw new Error('não consegui criar a aba SERVIDOR');
    console.log('  ok   gravação na planilha (aba SERVIDOR, oculta)');
  } catch (e) { ok = false; console.log('  ERRO Google: ' + e.message); }
  const t = tokenJms(cfg);
  if (!t.token) { ok = false; console.log('  ERRO JMS: falta o token (atualize no Monitor de Recebimento ou rode bash token.sh)'); }
  else {
    const hoje = new Date().toLocaleDateString('sv-SE', {timeZone: 'America/Sao_Paulo'});
    const base = (cfg.jmsUrl || 'https://gw.jtjms-br.com').replace(/\/+$/, '');
    const url = base + '/transportation/tmsShipment/page?current=1&size=1&startCode=30001&startDateTime=' + encodeURIComponent(hoje + ' 00:00:00') +
      '&endDateTime=' + encodeURIComponent(hoje + ' 23:59:59') + '&searchType=manage';
    const r = fetchAllSync([{url, method: 'get', headers: {Authtoken: t.token, Accept: 'application/json, text/plain, */*', Lang: 'PT', Langtype: 'PT', Timezone: 'GMT-03:00'}, timeoutMs: 60000}], 70000)[0];
    let j = null;
    try { j = JSON.parse(Buffer.from(r.body || []).toString('utf8')); } catch (e) { j = null; }
    if (r.error) { ok = false; console.log('  ERRO JMS: sem acesso (' + r.error + ')'); }
    else if (r.code !== 200 || !j || j.succ === false || (j.code != null && Number(j.code) !== 1) || !j.data) { ok = false; console.log('  ERRO JMS: token recusado (sessão expirada?) — HTTP ' + r.code); }
    else console.log('  ok   JMS respondeu (token ' + (t.fonte === 'monitor' ? 'do Monitor de Recebimento' : 'deste app') + '; viagens hoje: ' + (j.data.total || 0) + ')');
  }
  console.log(ok ? '\nTudo certo.' : '\nCorrija o que deu ERRO acima e rode de novo.');
  return ok ? 0 : 1;
}

function status(cfg) {
  const estado = lerJson(cfg.arq.estado, {}) || {}, agora = Date.now();
  let email = '(sem chave)';
  try { email = lerChave(cfg.arq.chave).client_email; } catch (e) { /* sem chave */ }
  const t = tokenJms(cfg);
  console.log('Expedição GRU no servidor v' + VERSAO);
  console.log('  Planilha:          ' + (cfg.planilhaId || 'FALTA (bash configurar.sh)'));
  console.log('  Conta de serviço:  ' + email);
  const info = t.fonte === 'proprio' ? infoTokenProprio(cfg) : null;
  console.log('  Token do JMS:      ' + (t.fonte === 'monitor' ? 'o do Monitor de Recebimento' : t.fonte === 'proprio' ? 'deste app (dados/jms.json' +
    (info && info.origem === 'planilha' ? ', colado pela planilha em ' + horaSp(Date.parse(info.salvoEm)) : '') + ')' : 'FALTA'));
  if (estado.token && estado.token.em) console.log('  Última troca pela planilha: ' + horaSp(estado.token.em) + ' — ' + (estado.token.ok ? 'o JMS aceitou' : 'RECUSADO: ' + estado.token.erro));
  console.log('  Automático:        ' + (cfg.ativo === false ? 'DESLIGADO (config.json "ativo": false)' : 'ligado'));
  Object.keys(MODULOS).forEach(m => {
    const r = estado[m] || {};
    console.log('  ' + (MODULOS[m].nome + ':').padEnd(19) + (r.em ? horaSp(r.em) + ' — ' + (r.ok ? 'OK (' + r.s + ' s)' + (r.dias ? ' · ' + resumoDias(r.dias) : '') + (r.avisoJms ? ' · ' + r.avisoJms : '') : 'ERRO: ' + r.erro) : 'ainda não rodou') +
      ' · próxima ' + horaSp(proximoHorario(agora, cfg[m + 'Minutos'])));
  });
  if (estado.pedidoAtendidoEm) console.log('  Último pedido do menu atendido: ' + horaSp(estado.pedidoAtendidoEm));
  return 0;
}

/** V1.3 — SÓ LEITURA: o que o JMS devolve para hoje e os 2 próximos dias (sem e com status), e linhas da planilha sem corte. */
function diagnosticar(cfg) {
  const f = faltando(cfg);
  if (f.length) { console.log('Falta configurar: ' + f.join(' e ') + '. Rode: bash configurar.sh'); return 1; }
  const t = tokenJms(cfg);
  if (!t.token) { console.log('ERRO: falta o token do JMS (Monitor de Recebimento ou bash token.sh).'); return 1; }
  const g = google(cfg), {ctx, app} = motor(cfg, g);
  console.log('Diagnóstico (só leitura) — token ' + (t.fonte === 'monitor' ? 'do Monitor de Recebimento' : 'deste app'));
  const NOMES = {0: 'PLANEJADO', 1: 'PROGRAMADO', 2: 'CARREGANDO', 3: 'EM TRÂNSITO', 4: 'CONCLUÍDO', 5: 'CANCELADO'};
  let falhou = false;
  console.log('\nJMS — Troncal (Consulta de Viagens, saindo de SP GRU):');
  for (const dia of tresDias()) {
    const base = '&size=100&startCode=30001&startDateTime=' + encodeURIComponent(dia + ' 00:00:00') + '&endDateTime=' + encodeURIComponent(dia + ' 23:59:59') + '&searchType=manage';
    const linha = [];
    for (const [rot, extra] of [['sem status', ''], ['só PLANEJADO', '&shipmentState=0'], ['só PROGRAMADO', '&shipmentState=1']]) {
      try {
        const lista = ctx.paginasJmsExp_(p => '/transportation/tmsShipment/page?current=' + p + base + extra, t.token, dia);
        const daqui = lista.filter(x => x && (x.startCode == null || String(x.startCode) === '30001'));
        const porSt = {}; daqui.forEach(x => { const k = NOMES[x.shipmentState] || ('status ' + x.shipmentState); porSt[k] = (porSt[k] || 0) + 1; });
        const semCorte = daqui.filter(x => !ctx.dataExp_(x.plannedDepartureTime)).length;
        linha.push(rot + ': ' + daqui.length + (Object.keys(porSt).length ? ' (' + Object.keys(porSt).map(k => k + ' ' + porSt[k]).join(', ') + ')' : '') +
          (lista.length !== daqui.length ? ' [+' + (lista.length - daqui.length) + ' de outra origem]' : '') + (semCorte ? ' [' + semCorte + ' sem horário de corte]' : ''));
        if (rot === 'sem status' && daqui[0]) console.log('  ' + dia + ' campos de data na resposta: ' + Object.keys(daqui[0]).filter(k => /time|date/i.test(k)).join(', '));
      } catch (e) { falhou = true; linha.push(rot + ': ERRO ' + amigavel(e && e.message)); }
    }
    console.log('  ' + dia + ' → ' + linha.join(' | '));
  }
  console.log('\nPlanilha (o que está gravado agora):');
  for (const m of Object.keys(ABAS)) {
    try {
      const c = contarAba(app, cfg, ABAS[m]);
      console.log('  ' + ABAS[m] + ': ' + resumoDias(c.porDia) + (c.semCorte.length ? ' | linhas com ID e SEM corte válido: ' + c.semCorte.slice(0, 10).join(', ') +
        (c.semCorte.length > 10 ? '…' : '') + ' (até a versão 1.2 isso PARAVA todas as atualizações)' : ''));
    } catch (e) { falhou = true; console.log('  ' + ABAS[m] + ': ERRO ' + String(e.message).slice(0, 200)); }
  }
  const est = lerJson(cfg.arq.estado, {}) || {};
  Object.keys(MODULOS).forEach(m => { const r = est[m] || {}; if (r.em) console.log('\nÚltima ' + MODULOS[m].nome + ': ' + horaSp(r.em) + ' — ' + (r.ok ? 'OK' : 'ERRO: ' + r.erro)); });
  return falhou ? 1 : 0;
}

async function main(argv) {
  const cfg = carregarConfig();
  cfgGlobal = cfg;
  const cmd = argv[0] || '';
  if (cmd === 'configurar') return configurar(cfg);
  if (cmd === 'token') {
    const tok = await perguntar('Cole o AuthToken do JMS (não aparece na tela): ', true);
    if (!tok) { console.log('Nada mudou.'); return 1; }
    gravarToken(cfg, tok);
    console.log('Token gravado (dados/jms.json). Para voltar a usar o do Monitor: rm ' + cfg.arq.jms);
    return 0;
  }
  if (cmd === 'testar') return testar(cfg);
  if (cmd === 'status') return status(cfg);
  if (cmd === 'diagnosticar') return diagnosticar(cfg);
  if (cmd === 'ciclo') return ciclo(cfg);
  if (cmd === 'colunas') {
    // V1.5: as larguras padrão só são aplicadas uma vez por aba; isto libera para aplicar de novo.
    const props = lerJson(cfg.arq.propriedades, {}) || {};
    const chaves = Object.keys(props).filter(k => /^EXP_GRU_LARG_/.test(k));
    chaves.forEach(k => { delete props[k]; });
    gravarJson(cfg.arq.propriedades, props);
    console.log('Pronto. Na próxima atualização as colunas das programações e dos históricos voltam à largura padrão' +
      ' (para fazer agora: node expedicao.js rodar tudo).');
    return 0;
  }
  if (cmd === 'rodar') {
    const f = faltando(cfg);
    if (f.length) { console.log('Falta configurar: ' + f.join(' e ') + '. Rode: bash configurar.sh'); return 1; }
    const qual = (argv[1] || 'tudo').toLowerCase();
    const mods = qual === 'tudo' ? ['troncal', 'secundaria'] : MODULOS[qual] ? [qual] : null;
    if (!mods) { console.log('Use: node expedicao.js rodar troncal | secundaria | tudo'); return 1; }
    if (!travar(cfg)) { console.log('Já tem uma atualização rodando agora. Espere terminar.'); return 1; }
    try {
      const estado = lerJson(cfg.arq.estado, {}) || {};
      const {res, app} = rodarModulos(cfg, mods, 'comando no terminal');
      mods.forEach(m => { estado[m] = Object.assign({tentativa: Date.now()}, res[m]); });
      marcarToken(estado, res);
      gravarJson(cfg.arq.estado, estado);
      gravarSituacao(cfg, app, estado);
      return mods.every(m => res[m].ok) ? 0 : 1;
    } finally { destravar(cfg); }
  }
  console.log('Comandos: configurar | token | testar | rodar [troncal|secundaria|tudo] | ciclo | status | diagnosticar | colunas');
  return 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(c => process.exit(c || 0), e => { log('erro', (e && e.message) || e); process.exit(1); });
}

module.exports = {ultimoHorario, proximoHorario, amigavel};
