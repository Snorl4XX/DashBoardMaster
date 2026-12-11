/** SERVIDOR ORACLE V1.2 — a atualização automática da Troncal e da Secundária passa a ser feita pelo servidor da Oracle
 * (sem gastar a cota do Apps Script). Menus, "Ir para hoje", alertas de saída e a proteção de ID continuam aqui.
 *
 * Instalação (uma vez): Extensões > Apps Script > + (Adicionar arquivo) > Script > nome "Servidor" > cole este arquivo >
 * Salvar > no topo, escolha a função instalarServidorGRU > Executar (autorize se pedir).
 *
 * O que instalarServidorGRU faz:
 *   - apaga os acionadores de hora em hora da Troncal e da Secundária deste projeto (o servidor passa a fazer);
 *   - cria o menu 🖥️ SERVIDOR ORACLE (aparece ao reabrir a planilha):
 *       "Atualizar agora pelo servidor" — marca um pedido na aba SERVIDOR; o servidor atualiza em 1 a 3 minutos;
 *       "Ver situação do servidor"      — última atualização, próxima e último erro.
 *       Ao abrir a planilha com o token vencido, aparece o aviso "TOKEN DO JMS DESATUALIZADO" (V1.1).
 *       "🔑 Trocar token do JMS"        — (V1.1) cola o token do JMS sem entrar na Oracle. Ele vai CRIPTOGRAFADO com a chave
 *                                         pública do servidor (aba SERVIDOR, B10): a planilha não guarda o token e só o servidor
 *                                         consegue abrir. Em até 1 minuto a aba TOKEN JMS mostra se o JMS aceitou.
 * Atualizar de V1.0 para V1.1: cole este arquivo por cima do "Servidor" e Salvar. Não precisa rodar a instalação de novo.
 * V1.2: funciona mesmo se este projeto do Apps Script não tiver o código da Central (antes dava "planilhaExp_ is not defined").
 * IMPORTANTE: não use mais "Ativar automático — 1 hora (ambas)" do menu EXPEDIÇÃO J&T (voltaria a gastar a cota).
 * "Atualizar tudo" desse menu ainda funciona, mas roda aqui no Apps Script (gasta cota); prefira o menu do servidor.
 */
const SERVIDOR_GRU_ = Object.freeze({ABA: 'SERVIDOR', PEDIDO: 'B9'});

/** V1.2: a planilha deste projeto — pela Central, se ela estiver aqui; senão, a planilha onde o script está. */
function planilhaServidorGRU_() {
  if (typeof planilhaExp_ === 'function') { try { return planilhaExp_(); } catch (e) { /* Central sem configurar: usa a planilha aberta */ } }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Abra o Apps Script pela planilha (Extensões > Apps Script) e execute de novo.');
  return ss;
}

function instalarServidorGRU() {
  const ss = planilhaServidorGRU_();
  const nomes = new Set(['atualizarExpedicaoGRU', 'atualizarSecundariaGRU']);
  const gatilhos = ScriptApp.getProjectTriggers();
  let removidos = 0;
  gatilhos.filter(t => nomes.has(t.getHandlerFunction())).forEach(t => { ScriptApp.deleteTrigger(t); removidos++; });
  if (!gatilhos.some(t => t.getHandlerFunction() === 'menuServidorGRU_')) ScriptApp.newTrigger('menuServidorGRU_').forSpreadsheet(ss).onOpen().create();
  abaServidorGRU_(ss);
  ss.toast('Automático do Apps Script desligado (' + removidos + ' acionador(es)). Agora quem atualiza é o servidor Oracle. ' +
    'Recarregue a planilha para ver o menu 🖥️ SERVIDOR ORACLE.', 'SERVIDOR ORACLE', 12);
}

function menuServidorGRU_(e) {
  SpreadsheetApp.getUi().createMenu('🖥️ SERVIDOR ORACLE')
    .addItem('Atualizar agora pelo servidor (Troncal + Secundária)', 'pedirAtualizacaoServidorGRU')
    .addItem('🔑 Trocar token do JMS', 'trocarTokenJmsGRU')
    .addItem('Ver situação do servidor', 'situacaoServidorGRU')
    .addToUi();
  avisoTokenGRU_();
}

/** V1.1: ao abrir a planilha, avisa se o servidor marcou o token do JMS como DESATUALIZADO (aba SERVIDOR, B12). */
function avisoTokenGRU_() {
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SERVIDOR_GRU_.ABA);
    const desde = sh ? sh.getRange('B12').getDisplayValue() : '';
    if (!desde) return;
    SpreadsheetApp.getUi().alert('⚠️ TOKEN DO JMS DESATUALIZADO',
      'Desde ' + desde + ' o JMS recusa o token e as programações NÃO estão atualizando.\n\n' +
      'Para trocar: menu 🖥️ SERVIDOR ORACLE > 🔑 Trocar token do JMS (passo a passo na aba TOKEN JMS).',
      SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (e) { /* sem tela (acionador sem interface): o aviso fica nas abas */ }
}

function abaServidorGRU_(ss) {
  let sh = ss.getSheetByName(SERVIDOR_GRU_.ABA);
  if (!sh) {
    const atual = ss.getActiveSheet();
    sh = ss.insertSheet(SERVIDOR_GRU_.ABA);
    sh.getRange('A1').setValue('SERVIDOR ORACLE — EXPEDIÇÃO GRU');
    sh.getRange('A9').setValue('Pedido do menu (não editar)');
    if (atual) ss.setActiveSheet(atual);
    sh.hideSheet();
  }
  return sh;
}

function pedirAtualizacaoServidorGRU() {
  const ss = planilhaServidorGRU_(), sh = abaServidorGRU_(ss);
  sh.getRange(SERVIDOR_GRU_.PEDIDO).setValue(Date.now());
  ss.toast('Pedido enviado ao servidor. A planilha se atualiza em 1 a 3 minutos (Troncal e depois Secundária).', 'SERVIDOR ORACLE', 10);
}

function situacaoServidorGRU() {
  const ss = planilhaServidorGRU_(), ui = SpreadsheetApp.getUi(), sh = ss.getSheetByName(SERVIDOR_GRU_.ABA);
  if (!sh || !sh.getRange('B2').getDisplayValue()) {
    ui.alert('Servidor Oracle', 'O servidor ainda não gravou a situação nesta planilha. No servidor, rode: node expedicao.js testar', ui.ButtonSet.OK);
    return;
  }
  const linhas = sh.getRange('A2:C8').getDisplayValues().filter(r => r[0]).map(r => r[0] + ': ' + [r[1], r[2]].filter(Boolean).join(' — '));
  ui.alert('Servidor Oracle', linhas.join('\n'), ui.ButtonSet.OK);
}

// ------------------------------------------------------------------ V1.1: trocar o token do JMS pela planilha
function trocarTokenJmsGRU() {
  const ss = planilhaServidorGRU_(), ui = SpreadsheetApp.getUi(), sh = abaServidorGRU_(ss);
  let chave = null;
  try { chave = JSON.parse(String(sh.getRange('B10').getValue() || '')); } catch (e) { chave = null; }
  if (!chave || !chave.n || !chave.e || !chave.id) {
    ui.alert('🔑 Token do JMS', 'O servidor ainda não publicou a chave para receber o token. Atualize o servidor da Oracle para a versão 1.4 ' +
      '(ou espere 1 minuto depois de atualizar) e tente de novo.', ui.ButtonSet.OK);
    return;
  }
  const r = ui.prompt('🔑 Trocar token do JMS',
    'Cole o valor do authToken do JMS (F12 > Rede > linha de gw.jtjms-br.com > Cabeçalhos da solicitação > authToken).\n\n' +
    'Ele vai criptografado direto para o servidor: não fica gravado na planilha.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const tok = String(r.getResponseText() || '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^(auth-?token|token)\s*[:=]\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
  if (!/^[\x21-\x7e]{8,4000}$/.test(tok)) { ui.alert('🔑 Token do JMS', 'Isso não parece um authToken. Copie só o valor, sem espaços.', ui.ButtonSet.OK); return; }
  sh.getRange('B11').setValue(cifrarTokenGRU_(tok, chave));
  SpreadsheetApp.flush();
  const aba = ss.getSheetByName('TOKEN JMS');
  if (aba) { if (aba.isSheetHidden()) aba.showSheet(); ss.setActiveSheet(aba); }
  ss.toast('Token enviado criptografado ao servidor. Em até 1 minuto a aba TOKEN JMS mostra se o JMS aceitou.', '🔑 TOKEN DO JMS', 12);
}

/** RSA-OAEP (SHA-256) com a chave pública do servidor, em blocos: "v1.<id>.<bloco>.<bloco>…". Só o servidor abre. */
function cifrarTokenGRU_(token, chave) {
  const bytes = String(token).split('').map(ch => ch.charCodeAt(0) & 255), blocos = [];
  for (let i = 0; i < bytes.length; i += 180) blocos.push(rsaOaepGRU_(bytes.slice(i, i + 180), chave));
  return 'v1.' + chave.id + '.' + blocos.join('.');
}
function sha256GRU_(arr) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, arr.map(b => (b > 127 ? b - 256 : b))).map(b => b & 255);
}
function mgf1GRU_(semente, tamanho) {
  let out = [];
  for (let c = 0; out.length < tamanho; c++) out = out.concat(sha256GRU_(semente.concat([(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255, c & 255])));
  return out.slice(0, tamanho);
}
function aleatorioGRU_(n) {
  let out = [];
  while (out.length < n) {
    const txt = Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random();
    out = out.concat(sha256GRU_(txt.split('').map(ch => ch.charCodeAt(0) & 255)));
  }
  return out.slice(0, n);
}
function rsaOaepGRU_(msg, chave) {
  const n = BigInt('0x' + chave.n), e = BigInt('0x' + chave.e), k = Math.ceil(n.toString(16).length / 2), h = 32;
  if (msg.length > k - 2 * h - 2) throw new Error('Bloco grande demais para a chave.');
  const db = sha256GRU_([]).concat(new Array(k - msg.length - 2 * h - 2).fill(0), [1], msg);
  const semente = aleatorioGRU_(h);
  const mascaraDb = mgf1GRU_(semente, k - h - 1), dbMascarado = db.map((b, i) => b ^ mascaraDb[i]);
  const mascaraSemente = mgf1GRU_(dbMascarado, h), sementeMascarada = semente.map((b, i) => b ^ mascaraSemente[i]);
  const em = [0].concat(sementeMascarada, dbMascarado);
  let base = BigInt('0x' + em.map(b => b.toString(16).padStart(2, '0')).join('')) % n, x = e, c = BigInt(1);
  while (x > BigInt(0)) { if (x & BigInt(1)) c = (c * base) % n; base = (base * base) % n; x = x >> BigInt(1); }
  const hex = c.toString(16).padStart(k * 2, '0'), out = [];
  for (let i = 0; i < hex.length; i += 2) { const b = parseInt(hex.substr(i, 2), 16); out.push(b > 127 ? b - 256 : b); }
  return Utilities.base64Encode(out);
}
