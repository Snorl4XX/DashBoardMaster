'use strict';
/**
 * JMS de mentira para o teste: as mesmas rotas e respostas do gw.jtjms-br.com (PDFs de 26/10 a 13/11), com remessas cuja
 * situação esperada já vem marcada ("esperado": correta | incorreta | fora_tabela | sem_segmento), escrita à mão a partir das
 * tabelas do SC (troncal 23/11, secundária 16/11) — independente das regras do app.
 */
const http = require('http');

const TOKEN_BOM = 'TOKEN-OK-1234567890';
const z = n => String(n).padStart(2, '0');

/** Viagens: as que valem (saem do SP GRU, Concluído 4 ou Em Trânsito 3) e as que o app tem de ignorar. */
function viagens() {
  return {
    troncal: [
      {shipmentNo: 'DKGX001', startCode: '30001', startName: 'SP GRU', endName: 'SP BRE', shipmentState: 4, shipmentName: 'GRU-BRE-0600-1', plateNumber: 'AAA1A11'},
      {shipmentNo: 'DKGX002', startCode: '30001', startName: 'SP GRU', endName: 'RJ SJM', shipmentState: 3, shipmentName: 'GRU-SJM-0700-1', plateNumber: 'BBB2B22'},
      {shipmentNo: 'DKGX003', startCode: '62101', startName: 'RJ SJM', endName: 'SP GRU', shipmentState: 4, shipmentName: 'SJM-GRU-0600-1'}, // chega no SP GRU: fora
      {shipmentNo: 'DKGX004', startCode: '30001', startName: 'SP GRU', endName: 'SP BRE', shipmentState: 1, shipmentName: 'GRU-BRE-2300-9'}, // Planejado: fora
      {shipmentNo: 'DKGX005', startCode: '30001', startName: 'SP GRU', endName: 'PA SHOPEE-GRU-SP', shipmentState: 4, shipmentName: 'GRU-SHOPEE'} // rota fora da tabela
    ],
    secundaria: [
      {shipmentNo: 'SRTR001', startCode: '30001', startName: 'SP GRU', endName: 'F S-PENHA 03-SP', shipmentState: 4, shipmentName: 'GRU-S5690500(1)'},
      {shipmentNo: 'SRTR002', startCode: '311036', startName: 'DC SBN-SP', endName: 'F SDR 03-SP', shipmentState: 4, shipmentName: 'S18-S327'}, // outra base
      {shipmentNo: 'SRTR003', startCode: '30001', startName: 'SP GRU', endName: 'DC GRU-SP', shipmentState: 3, shipmentName: 'GRU-S371-0500'}
    ]
  };
}

/** Remessas do bipe de carregamento de cada viagem, com o 3 Segmentos e a situação esperada. */
function remessas(dia) {
  const out = {DKGX001: [], DKGX002: [], SRTR001: [], SRTR003: [], DKGX005: []};
  for (let i = 1; i <= 250; i++) {
    const r = i % 10;
    let codigo, esperado;
    if (r <= 4) { codigo = 'SP,397-00,0' + z(i % 100); esperado = 'correta'; }
    else if (r === 5) { codigo = 'BAU,412-02,015'; esperado = 'incorreta'; }       // BAU saiu do SP BRE → DC BAU-SP
    else if (r === 6) { codigo = 'VCP,362-28,203'; esperado = 'correta'; }
    else if (r === 7) { codigo = 'GRU,404-06,001'; esperado = 'incorreta'; }       // → F S-PENHA 03-SP
    else if (r === 8) { codigo = 'PPB,100-00,001'; esperado = 'fora_tabela'; }      // PPB saiu do SP BRE e não entrou em outra rota
    else { codigo = 'SP1,200-01,002'; esperado = 'correta'; }
    if (i === 250) { codigo = null; esperado = 'sem_segmento'; }                    // a Gestão não devolve
    if (i === 249) { codigo = ''; esperado = 'sem_segmento'; }                      // sem 3 Segmentos
    const h = [8, 15, 23][i % 3];
    out.DKGX001.push({billCode: '8880000' + String(i).padStart(5, '0'), codigo, esperado, scanTime: dia + ' ' + z(h) + ':' + z(i % 60) + ':10', turno: ['T1', 'T2', 'T3'][i % 3]});
  }
  for (let i = 1; i <= 30; i++) {
    const r = i % 3;
    const codigo = r === 0 ? 'RJ,123-00,001' : r === 1 ? 'MG,555-01,010' : 'RJ2,777-00,003';
    out.DKGX002.push({billCode: '8881000' + String(i).padStart(5, '0'), codigo, esperado: r === 1 ? 'incorreta' : 'correta', scanTime: dia + ' 03:' + z(i) + ':00', turno: 'T3'});
  }
  for (let i = 1; i <= 12; i++) {
    const r = i % 4;
    const codigo = r === 0 ? 'GRU,404-06,100' : r === 1 ? 'GRU,404-05,101' : r === 2 ? 'SP,402-01,102' : 'GRU,404-06,103';
    out.SRTR001.push({billCode: '8882000' + String(i).padStart(5, '0'), codigo, esperado: r === 1 || r === 2 ? 'incorreta' : 'correta', scanTime: dia + ' 14:' + z(i) + ':00', turno: 'T2'});
  }
  for (let i = 1; i <= 8; i++) {
    const r = i % 4;
    const codigo = r === 0 ? 'SP,395-05,1' : r === 1 ? 'GRU,381-18,1' : r === 2 ? 'GRU,378-04,1' : 'GRU,378-00,1';
    out.SRTR003.push({billCode: '8883000' + String(i).padStart(5, '0'), codigo, esperado: r === 3 ? 'incorreta' : 'correta', scanTime: dia + ' 06:' + z(i) + ':00', turno: 'T1'});
  }
  out.DKGX005.push({billCode: '888900000001', codigo: 'PA,1,1', esperado: 'nao_baixar', scanTime: dia + ' 10:00:00', turno: 'T1'});
  return out;
}

function criar() {
  const chamadas = {lista: 0, bipes: {}, paginas: {}, gestao: 0, gestaoRemessas: 0, semToken: 0};
  const estado = {modo: 'normal'};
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
    if (req.headers.authtoken !== TOKEN_BOM) { chamadas.semToken++; return responder(res, {code: 401, msg: 'token失效，请重新登录', succ: false, fail: true}); }
    if (estado.modo === 'html') { res.writeHead(200, {'Content-Type': 'text/html'}); res.end('<html><head><title>Acesso negado</title></head><body>bloqueado</body></html>'); return; }
    const hoje = (p.get('startDateTime') || '').slice(0, 10);
    if (caminho === '/transportation/tmsShipment/page') {
      chamadas.lista++;
      return responder(res, ok(paginar(viagens().troncal, p.get('current'), p.get('size'))));
    }
    if (caminho === '/transportation/tmsBranchTrackingDetail/page' && req.method === 'POST') {
      chamadas.lista++;
      const b = JSON.parse(corpo.toString('utf8') || '{}');
      estado.dia = String(b.startDepartureTime || '').slice(0, 10);
      return responder(res, ok(paginar(viagens().secundaria, b.current, b.size))); // ignora o startCode, como o JMS pode fazer
    }
    const dia = estado.dia || hoje || new Date().toISOString().slice(0, 10);
    const m = /^\/transportation\/(trackingDeatil|tmsBranchTrackingDetail)\/(loading|unloading)\/scan\/(list|page)$/.exec(caminho);
    if (m) {
      const id = p.get('shipmentNo'), lista = remessas(dia)[id] || [];
      if (m[3] === 'list') {
        chamadas.bipes[id] = (chamadas.bipes[id] || 0) + 1;
        return responder(res, ok([
          {jobCode: id, loadingTypeName: '2', scanNetworkCode: '14804', scanNetworkName: 'SC BLU', scanWaybillNum: 999},
          {jobCode: id, loadingTypeName: '1', scanNetworkCode: '30001', scanNetworkName: 'SP GRU', scanWaybillNum: lista.length + (id === 'DKGX002' ? 5 : 0)}
        ]));
      }
      chamadas.paginas[id] = (chamadas.paginas[id] || 0) + 1;
      if (id === 'SRTR003' && m[2] === 'loading') return responder(res, ok(paginar([], 1, 100))); // só responde pelo "unloading"
      let regs = lista.map(x => ({billCode: x.billCode, networkName: 'SP GRU', networkCode: '30001', nextStation: viagemDestino(id), packageCode: 'BR' + x.billCode.slice(-6),
        scanTime: x.scanTime + '.0', scanType: '1', scanUser: 'OPERADOR ' + (Number(x.billCode.slice(-1)) % 3), destsite: 'F DESTINO-SP', destsiteCity: 'São Paulo'}));
      if (id === 'DKGX002') {
        // 5 remessas com um 2º volume (billCode com -001) e 3 bipes de outra base (devem ser ignorados).
        regs = regs.concat(lista.slice(0, 5).map(x => ({billCode: x.billCode + '-001', networkCode: '30001', nextStation: 'RJ SJM', scanTime: x.scanTime.replace(/:00$/, ':30'), scanUser: 'OPERADOR 9'})));
        regs = regs.concat([1, 2, 3].map(i => ({billCode: '88819999990' + i, networkCode: '14804', nextStation: 'SP GRU', scanTime: dia + ' 01:00:00'})));
      }
      return responder(res, ok(paginar(regs, p.get('current'), p.get('size'))));
    }
    if (caminho === '/networkmanagement/omsWaybill/shippingWaybillList' && req.method === 'POST') {
      chamadas.gestao++;
      const form = await new Request('http://x', {method: 'POST', headers: {'content-type': req.headers['content-type']}, body: corpo}).formData();
      const pedidas = String(form.get('waybillNos') || '').split(',').filter(Boolean);
      chamadas.gestaoRemessas += pedidas.length;
      const todas = new Map();
      Object.values(remessas(dia)).forEach(l => l.forEach(x => todas.set(x.billCode, x)));
      // Como a tela: no máximo 100 por resposta (o app pede o resto em seguida).
      const data = pedidas.map(w => todas.get(w)).filter(x => x && x.codigo !== null).slice(0, 100).map(x => ({
        waybillNo: x.billCode, terminalDispatchCode: x.codigo, latestScanTime: '2026-11-29 07:19:16', latestScanTypeName: 'Envio do centro',
        dispatchNetworkName: 'F BASE-SP', receiverName: 'NOME SIGILOSO DO CLIENTE', receiverMobilePhone: '11999998888'}));
      return responder(res, ok(data));
    }
    return responder(res, {code: 404, msg: 'não existe: ' + caminho, succ: false, fail: true}, 404);
  });
  return {servidor, chamadas, estado, TOKEN_BOM};
}
function viagemDestino(id) {
  const v = viagens();
  const t = v.troncal.concat(v.secundaria).find(x => x.shipmentNo === id);
  return t ? t.endName : '';
}

module.exports = {criar, remessas, viagens, TOKEN_BOM};
