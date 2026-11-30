'use strict';
/**
 * JMS de mentira para o teste: as mesmas rotas e respostas do gw.jtjms-br.com (PDFs de 26/10 a 13/11).
 * - 3 Segmentos de cada remessa: o que o arquivo da Central de Downloads traria (o teste monta o arquivo com eles).
 * - Gestão de pedido (shippingWaybillList) e Central de Downloads (pageBalance): só contam as chamadas (o app não usa mais).
 * - Info de carga e descarga + Digitalização de carregamento: quem bipou cada remessa no SP GRU (Digitalizado por).
 * A situação esperada de cada remessa vem escrita à mão, a partir das tabelas do SC (troncal 23/11, secundária 16/11).
 */
const http = require('http');

const TOKEN_BOM = 'TOKEN-OK-1234567890';
const z = n => String(n).padStart(2, '0');
const R = (prefixo, i) => prefixo + String(i).padStart(6, '0');

/**
 * ID DKGX900 (rota SP BRE, troncal): 70 remessas 888500000001…070.
 *   i%6: 0 SP,397-00 certa · 1 BAU errada (DC BAU-SP) · 2 VCP certa · 3 GRU,404-06 errada (F S-PENHA 03-SP) · 4 PPB errada (DC BAU-SP, desde 30/11)
 *   · 5 SOD certa
 *   i = 60: a Gestão não devolve (sem 3 Segmentos). 61…70: SP,397-00 certa, menos 65: MG errada (MG CGE).
 *   Quem bipou (bipe do SP GRU): BAU → ANA SOUZA (15h, T2); GRU,404-06 → BRUNO LIMA (08h, T1); as outras → CARLA DIAS (10h, T1);
 *   a 57 não está no bipe; a 65 → ANA SOUZA.
 * ID SRTR900 (rota F S-PENHA 03-SP, secundária): 12 remessas 888600000001…012, bipadas por DIEGO às 23:10 (T3), só no "unloading".
 *   i%4: 0 GRU,404-06 certa · 1 GRU,404-05 errada (F S-PENHA-SP) · 2 SP,402-01 errada (DC TBT-SP) · 3 GRU,404-06 certa
 */
function base() {
  const remessas = new Map(), esperado = {DKGX900: {}, SRTR900: {}};
  for (let i = 1; i <= 70; i++) {
    let c, s;
    if (i <= 60) {
      const r = i % 6;
      [c, s] = [['SP,397-00,001', 'correta'], ['BAU,412-02,015', 'incorreta'], ['VCP,362-28,203', 'correta'], ['GRU,404-06,001', 'incorreta'],
        ['PPB,100-00,001', 'incorreta'], ['SOD,100-00,002', 'correta']][r];
      if (i === 60) { c = null; s = 'sem_segmento'; }
    } else { c = i === 65 ? 'MG,555-01,010' : 'SP,397-00,003'; s = i === 65 ? 'incorreta' : 'correta'; }
    remessas.set(R('888500', i), c);
    esperado.DKGX900[R('888500', i)] = s;
  }
  for (let i = 1; i <= 12; i++) {
    const r = i % 4;
    const c = r === 0 ? 'GRU,404-06,100' : r === 1 ? 'GRU,404-05,101' : r === 2 ? 'SP,402-01,102' : 'GRU,404-06,103';
    remessas.set(R('888600', i), c);
    esperado.SRTR900[R('888600', i)] = r === 1 || r === 2 ? 'incorreta' : 'correta';
  }
  for (let i = 1; i <= 30; i++) remessas.set(R('888700', i), 'RJ,123-00,001'); // reservas para outros testes
  return {remessas, esperado};
}
/** Bipe de carregamento do SP GRU de cada ID (o que a tela Digitalização de carregamento mostra). */
function bipes(dia) {
  const out = {DKGX900: [], SRTR900: []};
  for (let i = 1; i <= 70; i++) {
    if (i === 57) continue;
    const r = i % 6;
    let login = 'CARLA DIAS', h = 10;
    if (i <= 60 && r === 1) { login = 'ANA SOUZA'; h = 15; }
    if (i <= 60 && r === 3) { login = 'BRUNO LIMA'; h = 8; }
    if (i === 65) { login = 'ANA SOUZA'; h = 16; }
    out.DKGX900.push({billCode: R('888500', i), scanUser: login, scanTime: dia + ' ' + z(h) + ':' + z(i % 60) + ':00.0', packageCode: 'BR1050000' + z(i % 7)});
  }
  for (let i = 1; i <= 12; i++) out.SRTR900.push({billCode: R('888600', i), scanUser: 'DIEGO', scanTime: dia + ' 23:10:00.0', packageCode: 'BR77'});
  return out;
}

function criar() {
  const chamadas = {bipes: {}, paginas: {}, gestao: 0, gestaoRemessas: 0, semToken: 0, pageBalance: [], blob: 0, blobComToken: 0};
  // Central de Downloads: os arquivos exportados (como /networkmanagement/ft/ftExport/pageBalance devolve) e o conteúdo de cada um.
  const estado = {modo: 'normal', dia: new Date().toISOString().slice(0, 10), exportacoes: [], blobs: new Map()};
  const dados = base();
  const responder = (res, obj, status) => { res.writeHead(status || 200, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)); };
  const ok = data => ({code: 1, msg: '请求成功', data, succ: true, fail: false});
  const paginar = (lista, current, size) => {
    const c = Math.max(1, Number(current) || 1), s = Math.max(1, Number(size) || 20);
    return {records: lista.slice((c - 1) * s, c * s), total: lista.length, size: s, current: c, searchCount: true, pages: Math.ceil(lista.length / s)};
  };
  const servidor = http.createServer(async (req, res) => {
    const partes = [];
    for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes);
    const url = new URL(req.url, 'http://x'), p = url.searchParams, caminho = url.pathname;
    if (caminho === '/networkmanagement/omsWaybill/shippingWaybillList') chamadas.gestaoTentativas = (chamadas.gestaoTentativas || 0) + 1;
    // Armazenamento de arquivos (pro-jmsbr-file): link assinado, sem AuthToken.
    if (caminho.startsWith('/blob/')) {
      chamadas.blob++;
      if (req.headers.authtoken) chamadas.blobComToken++;
      const b = estado.blobs.get(decodeURIComponent(caminho.slice(6)));
      if (!b) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, {'Content-Type': 'application/octet-stream'});
      res.end(b);
      return;
    }
    if (req.headers.authtoken !== TOKEN_BOM) { chamadas.semToken++; return responder(res, {code: 401, msg: 'token失效，请重新登录', succ: false, fail: true}); }
    if (estado.modo === 'html') { res.writeHead(200, {'Content-Type': 'text/html'}); res.end('<html><head><title>Acesso negado</title></head><body>bloqueado</body></html>'); return; }
    const m = /^\/transportation\/(trackingDeatil|tmsBranchTrackingDetail)\/(loading|unloading)\/scan\/(list|page)$/.exec(caminho);
    if (m) {
      const id = p.get('shipmentNo'), linha = m[1] === 'trackingDeatil' ? 'troncal' : 'secundaria';
      const daLinha = (id === 'DKGX900' && linha === 'troncal') || (id === 'SRTR900' && linha === 'secundaria');
      const lista = daLinha ? bipes(estado.dia)[id] : [];
      if (m[3] === 'list') {
        chamadas.bipes[id] = (chamadas.bipes[id] || 0) + 1;
        if (!daLinha) return responder(res, ok([]));
        return responder(res, ok([
          {jobCode: id, loadingTypeName: '2', scanNetworkCode: '14804', scanNetworkName: 'SC BLU', scanWaybillNum: 999},
          {jobCode: id, loadingTypeName: '1', scanNetworkCode: '30001', scanNetworkName: 'SP GRU', scanWaybillNum: lista.length + 2}
        ]));
      }
      chamadas.paginas[id] = (chamadas.paginas[id] || 0) + 1;
      if (id === 'SRTR900' && m[2] === 'loading') return responder(res, ok(paginar([], 1, 100))); // secundária: só pelo "unloading"
      let regs = lista.map(x => ({billCode: x.billCode, networkName: 'SP GRU', networkCode: '30001', nextStation: id === 'DKGX900' ? 'SP BRE' : 'F S-PENHA 03-SP',
        packageCode: x.packageCode, scanTime: x.scanTime, scanType: '1', scanUser: x.scanUser, destsite: 'F DESTINO-SP', destsiteCity: 'São Paulo'}));
      // um bipe de outra base (deve ser ignorado) e o 2º volume de uma remessa
      if (id === 'DKGX900') regs = regs.concat([{billCode: '888599999999', networkCode: '14804', scanUser: 'OUTRA BASE', scanTime: estado.dia + ' 01:00:00'},
        {billCode: R('888500', 1) + '-001', networkCode: '30001', scanUser: 'ANA SOUZA', scanTime: estado.dia + ' 15:59:00.0', nextStation: 'SP BRE'}]);
      return responder(res, ok(paginar(regs, p.get('current'), p.get('size'))));
    }
    if (caminho === '/networkmanagement/ft/ftExport/pageBalance') {
      chamadas.pageBalance.push(p.get('operatorCode') || '');
      return responder(res, ok(paginar(estado.exportacoes, p.get('current'), p.get('size'))));
    }
    if (caminho === '/networkmanagement/file/downloadFile') {
      return responder(res, ok('http://127.0.0.1:' + servidor.address().port + '/blob/' + encodeURIComponent(p.get('path') || '') + '?sv=2023-11-03&sig=x'));
    }
    if (caminho === '/networkmanagement/omsWaybill/shippingWaybillList' && req.method === 'POST') {
      chamadas.gestao++;
      const form = await new Request('http://x', {method: 'POST', headers: {'content-type': req.headers['content-type']}, body: corpo}).formData();
      const pedidas = String(form.get('waybillNos') || '').split(',').filter(Boolean);
      chamadas.gestaoRemessas += pedidas.length;
      if (estado.gestaoVazia) return responder(res, ok([])); // como o JMS sem o período da tela: não devolve nada
      const data = pedidas.filter(w => dados.remessas.has(w) && dados.remessas.get(w) !== null).slice(0, 100).map(w => ({
        waybillNo: w, terminalDispatchCode: dados.remessas.get(w), latestScanTime: estado.dia + ' 07:19:16', latestScanTypeName: 'Envio do centro',
        dispatchNetworkName: 'F BASE-SP', receiverName: 'NOME SIGILOSO DO CLIENTE', receiverMobilePhone: '11999998888'}));
      return responder(res, ok(data));
    }
    return responder(res, {code: 404, msg: 'não existe: ' + caminho, succ: false, fail: true}, 404);
  });
  return {servidor, chamadas, estado, dados, TOKEN_BOM};
}

module.exports = {criar, base, bipes, TOKEN_BOM, R};
