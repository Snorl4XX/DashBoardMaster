'use strict';
/**
 * JMS de mentira para os testes (dados fictícios: placas TST…, "Motorista Teste", CPFs 9000000000x que não existem):
 *   GET  /transportation/tmsShipment/page                   programação Troncal (e o filtro shipmentNos dos pendentes)
 *   GET  /transportation/tmsShipment/traceDetail            motorista/CPF da Troncal
 *   GET  /transportation/trackingDeatil/locking/scan/page   lacres
 *   POST /transportation/tmsBranchTrackingDetail/page       programação Secundária
 *   GET  /transportation/tmsnewBranchShipment/detail        motorista/CPF da Secundária
 * AuthToken errado → {code: 135010030, succ: false, data: null}, como o JMS com a sessão vencida.
 */
const http = require('http');

function diaSp(desloc) {
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(Date.now() + (desloc || 0) * 86400000));
}

function criarJmsFalso(token) {
  const hoje = diaSp(0), amanha = diaSp(1), ontem = diaSp(-1);
  const cpf = n => '9000000000' + n;
  const troncal = [
    {shipmentNo: 'TSTGO0001', endName: 'GO-GYN', shipmentState: 1, plannedDepartureTime: hoje + ' 14:00:00', driverName: 'Motorista Teste A', plateNumber: 'TST1A11',
      plateNumberTwo: 'TST2B22', carrierName: 'Transportadora Teste &amp; Cia', scanMainWaybillNum: 1200, vehicleTypegroup: 'CARRETA', actuallockTime: hoje + ' 12:30:00',
      startCode: '30001', updateTime: hoje + ' 10:00:00', cpf: cpf(1)},
    {shipmentNo: 'TSTCE0002', endName: 'CE-FOR', shipmentState: 2, plannedDepartureTime: amanha + ' 08:00:00', driverName: 'Motorista Teste B', plateNumber: 'TST3C33',
      carrierName: 'Transportadora Teste', scanMainWaybillNum: 800, vehicleTypegroup: 'TRUCK', startCode: '30001', updateTime: hoje + ' 10:00:00', cpf: cpf(2)},
    {shipmentNo: 'TSTES0003', endName: 'ES-SRR', shipmentState: 3, plannedDepartureTime: ontem + ' 22:00:00', driverName: 'Motorista Teste C', plateNumber: 'TST4D44',
      carrierName: 'Transportadora Teste', actualDepartureTime: ontem + ' 22:15:00', startCode: '30001', updateTime: hoje + ' 01:00:00', cpf: cpf(3)},
    {shipmentNo: 'TSTXX0004', endName: 'XYZ-TST', shipmentState: 0, plannedDepartureTime: hoje + ' 18:00:00', startCode: '30001', updateTime: hoje + ' 09:00:00'},
    {shipmentNo: 'TSTDF0005', endName: 'DF-BSB', shipmentState: 4, plannedDepartureTime: ontem + ' 10:00:00', driverName: 'Motorista Teste E', plateNumber: 'TST5E55',
      startCode: '30001', updateTime: hoje + ' 02:00:00', cpf: cpf(5)},
    {shipmentNo: 'TSTOUTRA06', endName: 'GO-GYN', shipmentState: 1, plannedDepartureTime: hoje + ' 15:00:00', startCode: '99999', updateTime: hoje + ' 09:00:00'}
  ];
  const secundaria = [
    {id: 9001, shipmentNo: 'SPETST001', endName: 'DC BAU-SP', shipmentState: 1, plannedDepartureTime: hoje + ' 16:00:00', driverName: 'Motorista Teste S1',
      plateNumber: 'TST6F66', carrierName: 'Transportadora Teste', lockTime: hoje + ' 15:00:00', startCode: '30001', updateTime: hoje + ' 10:00:00', cpf: cpf(6)},
    {id: 9002, shipmentNo: 'SPETST002', endName: 'DC OSASCO TESTE', shipmentState: 2, plannedDepartureTime: amanha + ' 07:00:00', driverName: 'Motorista Teste S2',
      plateNumber: 'TST7G77', carrierName: 'Transportadora Teste', startCode: '30001', updateTime: hoje + ' 10:00:00', cpf: cpf(7)}
  ];
  const est = {token, pedidos: 0, porCaminho: {}, troncal, secundaria, hoje, amanha, ontem};
  const semCpf = x => { const o = Object.assign({}, x); delete o.cpf; return o; };
  const pagina = (lista, atual, tam) => ({code: 1, succ: true, data: {records: lista.slice((atual - 1) * tam, atual * tam).map(semCpf), total: lista.length,
    pages: Math.max(1, Math.ceil(lista.length / tam)), current: atual, size: tam}});

  const servidor = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let corpo = '';
    req.on('data', d => { corpo += d; }).on('end', () => {
      est.pedidos++;
      est.porCaminho[u.pathname] = (est.porCaminho[u.pathname] || 0) + 1;
      const responder = obj => { res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)); };
      if (String(req.headers.authtoken || '') !== est.token) { responder({code: 135010030, succ: false, fail: true, msg: 'token expirado', data: null}); return; }
      const q = u.searchParams;
      if (u.pathname === '/transportation/tmsShipment/page') {
        let lista = est.troncal;
        if (q.get('shipmentNos')) lista = lista.filter(x => x.shipmentNo === q.get('shipmentNos'));
        else {
          const ini = q.get('startDateTime'), fim = q.get('endDateTime');
          lista = lista.filter(x => x.plannedDepartureTime >= ini && x.plannedDepartureTime <= fim);
        }
        responder(pagina(lista, Number(q.get('current')) || 1, Number(q.get('size')) || 100));
        return;
      }
      if (u.pathname === '/transportation/tmsShipment/traceDetail') {
        const v = est.troncal.find(x => x.shipmentNo === q.get('shipmentNo'));
        responder({code: 1, succ: true, data: {details: v && v.cpf ? [{driverName: v.driverName, driveCpf: v.cpf, sortNum: 1}] : []}});
        return;
      }
      if (u.pathname === '/transportation/trackingDeatil/locking/scan/page') {
        responder({code: 1, succ: true, data: {records: [{billCode: 'LACRE-' + q.get('shipmentNo')}], total: 1, pages: 1}});
        return;
      }
      if (u.pathname === '/transportation/tmsBranchTrackingDetail/page' && req.method === 'POST') {
        const b = JSON.parse(corpo || '{}');
        const lista = est.secundaria.filter(x => x.plannedDepartureTime >= b.startDepartureTime && x.plannedDepartureTime <= b.endDepartureTime);
        responder(pagina(lista, b.current || 1, b.size || 100));
        return;
      }
      if (u.pathname === '/transportation/tmsnewBranchShipment/detail') {
        const v = est.secundaria.find(x => String(x.id) === q.get('id'));
        responder({code: 1, succ: true, data: {driverList: v ? [{driverName: v.driverName, driveCpf: v.cpf, sortNum: 1}] : []}});
        return;
      }
      res.writeHead(404); res.end('{}');
    });
  });
  return {servidor, est};
}

module.exports = {criarJmsFalso};
