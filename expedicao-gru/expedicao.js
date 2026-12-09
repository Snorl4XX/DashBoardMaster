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
 *
 * A planilha continua sendo a mesma: menus, "Ir para hoje", alertas e a proteção de ID seguem no Apps Script dela.
 */
const fs = require('fs');
const path = require('path');
const {carregarConfig, salvarConfig, idDaPlanilha} = require('./lib/config');
const {criarGoogle, lerChave} = require('./lib/google');
const {carregarScript, lerJson, gravarJson} = require('./lib/script');
const {tokenJms, gravarToken} = require('./lib/token');
const {fetchAllSync} = require('./lib/syncfetch');
const VERSAO = require('./package.json').version;

const ABA_SERVIDOR = 'SERVIDOR';
const CELULA_PEDIDO = 'B9';
const MODULOS = {troncal: {nome: 'Troncal', fn: 'atualizarExpedicaoGRU'}, secundaria: {nome: 'Secundária', fn: 'atualizarSecundariaGRU'}};

// ------------------------------------------------------------------ registro (sem CPF, token ou chave)
let cfgGlobal = null;
function horaSp(t) { return new Date(t === undefined ? Date.now() : t).toLocaleString('pt-BR', {timeZone: 'America/Sao_Paulo'}); }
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
  if (/Configure JMS_AUTHTOKEN/i.test(m)) return 'Falta o token do JMS: atualize o token no Monitor de Recebimento (página /recebimento/token) ou rode bash token.sh.';
  if (/sessão expirada|Resposta JMS inválida|HTTP 401|HTTP 403/i.test(m)) return 'O JMS recusou o token (sessão expirada): pegue um token novo e atualize no Monitor de Recebimento (ou bash token.sh). Detalhe: ' + m.slice(0, 160);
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
function rodarModulos(cfg, mods, motivo) {
  const g = google(cfg);
  const {ctx, app} = motor(cfg, g);
  const res = {};
  log('info', 'Atualizando ' + mods.map(m => MODULOS[m].nome).join(' + ') + ' (' + motivo + ').');
  for (const m of mods) {
    const inicio = Date.now();
    try {
      ctx[MODULOS[m].fn]();
      app.flush();
      res[m] = {ok: true, em: inicio, s: Math.round((Date.now() - inicio) / 1000)};
      log('info', MODULOS[m].nome + ': atualizada em ' + res[m].s + ' s.');
    } catch (e) {
      try { app.flush(); } catch (e2) { /* o erro principal é o que importa */ }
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
  try {
    const ss = app.openById(cfg.planilhaId);
    let sh = ss.getSheetByName(ABA_SERVIDOR);
    if (!sh) { sh = ss.insertSheet(ABA_SERVIDOR); sh.hideSheet(); }
    const agora = Date.now(), d = t => (t ? new Date(t) : '');
    const linha = m => {
      const r = estado[m] || {};
      return [MODULOS[m].nome + ' — última', d(r.em), r.em ? (r.ok ? 'OK em ' + r.s + ' s' : 'ERRO: ' + r.erro) : 'ainda não rodou'];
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
    sh.getRange(3, 2, 6, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
    sh.getRange(1, 1, 9, 1).setFontWeight('bold');
    app.flush();
  } catch (e) { log('aviso', 'Não consegui gravar a situação na aba SERVIDOR: ' + String(e.message).slice(0, 200)); }
}

/** Pedido do menu "Atualizar agora pelo servidor": número (data em ms) em SERVIDOR!B9. */
function lerPedido(cfg, g) {
  try {
    const j = g.chamar('GET', '/v4/spreadsheets/' + encodeURIComponent(cfg.planilhaId) + '/values/' + encodeURIComponent("'" + ABA_SERVIDOR + "'!" + CELULA_PEDIDO) +
      '?valueRenderOption=UNFORMATTED_VALUE');
    const v = Number(((j.values || [])[0] || [])[0]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch (e) {
    if (e.status === 400) return 0; // ainda não existe a aba SERVIDOR
    throw e;
  }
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
    let pedido = 0;
    try { pedido = lerPedido(cfg, g); estado.avisoPedido = ''; } catch (e) {
      const aviso = String(e.message).slice(0, 200);
      if (estado.avisoPedido !== aviso) { log('aviso', 'Não consegui ler o pedido do menu: ' + aviso); estado.avisoPedido = aviso; gravarJson(cfg.arq.estado, estado); }
    }
    const porPedido = pedido && pedido > (estado.pedidoAtendido || 0);
    const mods = porPedido ? Object.keys(MODULOS) : devidos;
    if (!mods.length) return 0;
    if (porPedido) estado.pedidoAtendido = pedido;
    const {res, app} = rodarModulos(cfg, mods, porPedido ? 'pedido pelo menu da planilha' : 'horário agendado');
    mods.forEach(m => { estado[m] = Object.assign({tentativa: agora}, res[m]); });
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
  console.log('  Token do JMS:      ' + (t.fonte === 'monitor' ? 'o do Monitor de Recebimento' : t.fonte === 'proprio' ? 'deste app (dados/jms.json)' : 'FALTA'));
  console.log('  Automático:        ' + (cfg.ativo === false ? 'DESLIGADO (config.json "ativo": false)' : 'ligado'));
  Object.keys(MODULOS).forEach(m => {
    const r = estado[m] || {};
    console.log('  ' + (MODULOS[m].nome + ':').padEnd(19) + (r.em ? horaSp(r.em) + ' — ' + (r.ok ? 'OK (' + r.s + ' s)' : 'ERRO: ' + r.erro) : 'ainda não rodou') +
      ' · próxima ' + horaSp(proximoHorario(agora, cfg[m + 'Minutos'])));
  });
  if (estado.pedidoAtendidoEm) console.log('  Último pedido do menu atendido: ' + horaSp(estado.pedidoAtendidoEm));
  return 0;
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
  if (cmd === 'ciclo') return ciclo(cfg);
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
      gravarJson(cfg.arq.estado, estado);
      gravarSituacao(cfg, app, estado);
      return mods.every(m => res[m].ok) ? 0 : 1;
    } finally { destravar(cfg); }
  }
  console.log('Comandos: configurar | token | testar | rodar [troncal|secundaria|tudo] | ciclo | status');
  return 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then(c => process.exit(c || 0), e => { log('erro', (e && e.message) || e); process.exit(1); });
}

module.exports = {ultimoHorario, proximoHorario, amigavel};
