/** SERVIDOR ORACLE V1.0 — a atualização automática da Troncal e da Secundária passa a ser feita pelo servidor da Oracle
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
 * IMPORTANTE: não use mais "Ativar automático — 1 hora (ambas)" do menu EXPEDIÇÃO J&T (voltaria a gastar a cota).
 * "Atualizar tudo" desse menu ainda funciona, mas roda aqui no Apps Script (gasta cota); prefira o menu do servidor.
 */
const SERVIDOR_GRU_ = Object.freeze({ABA: 'SERVIDOR', PEDIDO: 'B9'});

function instalarServidorGRU() {
  const ss = planilhaExp_();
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
    .addItem('Ver situação do servidor', 'situacaoServidorGRU')
    .addToUi();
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
  const ss = planilhaExp_(), sh = abaServidorGRU_(ss);
  sh.getRange(SERVIDOR_GRU_.PEDIDO).setValue(Date.now());
  ss.toast('Pedido enviado ao servidor. A planilha se atualiza em 1 a 3 minutos (Troncal e depois Secundária).', 'SERVIDOR ORACLE', 10);
}

function situacaoServidorGRU() {
  const ss = planilhaExp_(), ui = SpreadsheetApp.getUi(), sh = ss.getSheetByName(SERVIDOR_GRU_.ABA);
  if (!sh || !sh.getRange('B2').getDisplayValue()) {
    ui.alert('Servidor Oracle', 'O servidor ainda não gravou a situação nesta planilha. No servidor, rode: node expedicao.js testar', ui.ButtonSet.OK);
    return;
  }
  const linhas = sh.getRange('A2:C8').getDisplayValues().filter(r => r[0]).map(r => r[0] + ': ' + [r[1], r[2]].filter(Boolean).join(' — '));
  ui.alert('Servidor Oracle', linhas.join('\n'), ui.ButtonSet.OK);
}
