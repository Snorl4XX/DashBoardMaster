/* Testes de regressão do servidor (Node). Uso: node tests/test_backend.js */
const {createContext, fakeJms, makeDay, bigWrongSend} = require('./mocks');
let passed = 0;
function check(cond, name, extra) { if (!cond) { console.error('FALHOU: ' + name, extra === undefined ? '' : extra); process.exit(1); } passed++; }
function hasDate(o) { if (o instanceof Date) return true; if (o && typeof o === 'object') return Object.keys(o).some(k => hasDate(o[k])); return false; }

const days = {'2026-09-17': makeDay('2026-09-17', 11), '2026-09-18': makeDay('2026-09-18', 23), '2026-09-19': makeDay('2026-09-19', 37)};
// ATUALIZACAO_MIN 60: os testes antigos contam a fila sem a atualização rápida de hoje (V3.24 tem testes próprios).
// MODO_ATUALIZACAO continuo: os testes antigos conferem a atualização contínua (opção); o modo diário (padrão da V4.5) tem os seus.
// REATIVAR_PAINEIS lot_flow: o Fluxo de Lotes (V4.7) foi retirado (pedido); os testes antigos dele continuam valendo com ele de volta.
// V4.35: o Deslacre (linha secundária e troncal) saiu do código (pedido) — os testes dele também.
const baseProps = {JMS_AUTHTOKEN: 'FAKE', JMS_AUTH_MODE: 'AUTHTOKEN', DATA_START_DATE: '2026-09-17', ATUALIZACAO_MIN: '60',
  MODO_ATUALIZACAO: 'continuo', REATIVAR_PAINEIS: 'lot_flow'};
const ctx = createContext({props: baseProps, jms: fakeJms(days), quiet: true});
const S = ctx.__state;

// ---------- 1. Payloads idênticos às capturas ----------
const wsSum = ctx.buildPayload_('wrong_send', '2026-09-19', 1, 20, false);
check(wsSum.countryId === '1' && wsSum.dateType === 'detail' && wsSum.transferCenterCode === '30001' && wsSum.startTime === '2026-09-19 00:00:00', 'payload resumo Envio Errado', wsSum);
const wsDet = ctx.buildPayload_('wrong_send', '2026-09-19', 1, 20, true);
check(wsDet.isWrong === 'Y' && wsDet.proxyAreaCode === '370000' && wsDet.countryId === '1' && !('dateType' in wsDet), 'payload detalhe Envio Errado', wsDet);
const seSum = ctx.buildPayload_('sorting_error', '2026-09-19', 1, 20, false);
check(seSum.timeType === 'sign' && seSum.transferCenterType === '1' && seSum.dateType === 'day' && !('transferCenterAgentCode' in seSum), 'payload resumo Triagem', seSum);
const seDet = ctx.buildPayload_('sorting_error', '2026-09-19', 1, 20, true);
check(seDet.detailType === 'wrongType12Count' && seDet.transferAgentCode === '370000' && seDet.timeType === 'sign' && !('dateType' in seDet), 'payload detalhe Triagem', seDet);
const mrDet = ctx.buildPayload_('missing_receipt', '2026-09-19', 1, 20, true);
check(mrDet.detailType === 'billcodeArrive' && mrDet.agentCode === '370000', 'payload detalhe Falta Recebimento');
check(ctx.buildPayload_('missing_dispatch', '2026-09-19', 1, 20, true).detailType === 'billcodeOut', 'payload detalhe Falta Expedição');
const scsc = ctx.buildPayload_('sc_sc', '2026-09-20', 1, 20, true);
check(scsc.startTime1 === '2026-09-20 14:00:00' && scsc.endTime1 === '2026-09-21 13:59:59' && scsc.arrivalTimely === 4, 'janela 14h SC→SC');
const scdc = ctx.buildPayload_('sc_dc', '2026-09-20', 1, 20, true);
check(scdc.isTimely === 2 && scdc.destinationFinanceCode === '370000', 'payload detalhe SC→DC');

// ---------- 2. Cabeçalhos ----------
const h = ctx.jmsHeaders_('https://gw.jtjms-br.com/businessindicator/bigdataReport/detail/center_wrong_send_total');
check(h.Routernamelist === '%E7%BB%8F%E8%90%A5%E6%8C%87%E6%A0%87%3E%E6%97%B6%E6%95%88%3E%E9%94%99%E5%8F%91%E7%8E%87', 'Routernamelist codificado igual à captura', h.Routernamelist);
check(h.Routename === 'ErrorSendRate' && h.AuthToken === 'FAKE' && !h.Cookie, 'Routename/AuthToken');
check(Object.keys(h).every(k => /^[\x20-\x7E]*$/.test(String(h[k]))), 'todos os cabeçalhos em ASCII');
// Routename/Routernamelist reais capturados ao vivo (DevTools) para os 4 indicadores
// que antes usavam um nome de tela "chutado" (o resumo aceitava, o detalhe rejeitava).
const hSe = ctx.jmsHeaders_('https://gw.jtjms-br.com/x/center_error_rate_new_detail');
check(hSe.Routename === 'ErrorRateStandard|biIndex', 'Routename Triagem inclui sufixo |biIndex (faltava)', hSe.Routename);
check(hSe.Routernamelist === '%E7%BB%8F%E8%90%A5%E6%8C%87%E6%A0%87%3E%E6%93%8D%E4%BD%9C%3E%E9%94%99%E5%88%86%E7%8E%87', 'Routernamelist real da Triagem Errada', hSe.Routernamelist);
const hMs = ctx.jmsHeaders_('https://gw.jtjms-br.com/x/center_missscan_next_detail');
check(hMs.Routename === 'BuildSideLeakageNewNew' &&
  hMs.Routernamelist === '%E7%BB%8F%E8%90%A5%E6%8C%87%E6%A0%87%3E%E6%93%8D%E4%BD%9C%3E%E6%BC%8F%E6%89%AB%E6%8A%A5%E8%A1%A8%3E%E4%B8%AD%E5%BF%83%E5%88%B0%E5%8F%91%E6%BC%8F%E6%89%AB%E6%8A%A5%E8%A1%A8new',
  'Routernamelist real da Falta de Bipagem', hMs.Routernamelist);
const hScSc = ctx.jmsHeaders_('https://gw.jtjms-br.com/x/departure_transport_timely_rate_verification');
check(hScSc.Routename === 'OutboundTransshipmentNew' &&
  hScSc.Routernamelist === '%E7%BB%8F%E8%90%A5%E6%8C%87%E6%A0%87%3E%E6%97%B6%E6%95%88%3E%E5%87%BA%E6%B8%AF%E8%BD%AC%E8%BF%90%E5%8F%8A%E6%97%B6%E7%8E%87(%E6%96%B0)',
  'Routernamelist real de SC→SC', hScSc.Routernamelist);
const hScDc = ctx.jmsHeaders_('https://gw.jtjms-br.com/x/inward_transport_timely_rate_detailed');
check(hScDc.Routename === 'TimelinessRatio' &&
  hScDc.Routernamelist === '%E7%BB%8F%E8%90%A5%E6%8C%87%E6%A0%87%3E%E6%97%B6%E6%95%88%3E%E8%BF%9B%E6%B8%AF%E8%BD%AC%E8%BF%90%E5%8F%8A%E6%97%B6%E7%8E%87',
  'Routernamelist real de SC→DC', hScDc.Routernamelist);
S.props.JMS_ROUTENAME_SC_DC = 'NONE';
check(!ctx.jmsHeaders_('https://gw.jtjms-br.com/x/inward_transport_timely_rate_total').Routename, 'Routename desativável com NONE');
delete S.props.JMS_ROUTENAME_SC_DC;

// ---------- 3. Núcleo ----------
const C = ctx.JTCore_;
check(C.firstSegment('BAU 484-00,200') === 'BAU' && C.firstSegment('GO,795-00,002') === 'GO' && C.firstSegment('主:MG CGE') === 'MG', 'primeiro segmento');
check(C.shiftOf('2026-09-19 05:59:59') === 'T3' && C.shiftOf('2026-09-19 06:00:00') === 'T1' && C.shiftOf('2026-09-19 13:59:00') === 'T1' &&
  C.shiftOf('2026-09-19 14:00:00') === 'T2' && C.shiftOf('2026-09-19 21:59:00') === 'T2' && C.shiftOf('2026-09-19 22:00:00') === 'T3' && C.shiftOf('') === 'N/A', 'turnos');
check(C.intervalOf('2026-09-19 02:15:00') === '02h - 03h' && C.intervalOf('23:40') === '23h - 00h', 'intervalos no formato da especificação');
check(C.bucketKey('2026-09-19', 'week') === '2026-W38' && C.bucketKey('2026-09-19', 'quarter') === '2026-Q3', 'semana ISO e trimestre');
const g = {value: 1, direction: 'max', strict: true};
check(C.goalMet(0.99, g) === true && C.goalMet(1, g) === false && C.goalMet(null, g) === null, 'meta estrita abaixo');
check(C.goalMet(94.01, {value: 94, direction: 'min', strict: true}) === true && C.goalMet(94, {value: 94, direction: 'min', strict: true}) === false, 'meta estrita acima');
const pr = C.periodRate([{rate: 0.32, errorCount: 1617, totalCount: 590067}, {rate: 1.04, errorCount: 290, totalCount: 27796}], g);
const expected = (1617 + 290) / (1617 / 0.0032 + 27796) * 100;
check(pr.method === 'weighted' && Math.abs(pr.rate - expected) < 1e-9, 'taxa do período ponderada pela base oficial', pr);
const sc = C.periodRate([{rate: 65.39, errorCount: 34455, totalCount: 114837}, {rate: 45.85, errorCount: 1461, totalCount: 2698}], {value: 94, direction: 'min'});
check(Math.abs(sc.rate - (100 - (34455 + 1461) / (34455 / 0.3461 + 2698) * 100)) < 1e-9, 'taxa do período (quanto maior melhor)');
check(C.periodRate([{rate: 1.2, errorCount: null}, {rate: 0.8, errorCount: 3}], g).method === 'mean', 'média simples quando falta contagem');
const rows = [{date: 'a', shipment: '1', shift: 'T1', login: 'X'}, {date: 'a', shipment: '2', shift: 'T2', login: 'Y'}, {date: 'a', shipment: '3', shift: 'T1', login: ''}];
check(C.applyFilters(rows, {shift: ['T1']}).length === 2 && C.applyFilters(rows, {login: ['N/A']}).length === 1, 'filtros e valor vazio = N/A');
const fac = C.facets(rows, {shift: ['T2']}, ['shift', 'login']);
check(fac.shift.map(o => o.value).join() === 'T1,T2,T3' && fac.login.find(o => o.value === 'X').count === 0 && fac.login.find(o => o.value === 'Y').count === 1, 'facetas consideram os outros filtros', fac);
const enc = C.encodeDataset(rows, ['date', 'shipment', 'shift', 'login']);
check(JSON.stringify(C.decodeDataset(JSON.parse(JSON.stringify(enc)))) === JSON.stringify(rows.map(r => ({date: r.date, shipment: r.shipment, shift: r.shift, login: r.login}))), 'codificação compacta ida e volta');
check(C.localizeValue('交叉带/翻板机错用包牌|Uso incorreto da etiqueta', 'pt') === 'Uso incorreto da etiqueta' && C.localizeValue('交叉带/翻板机错用包牌|Uso incorreto da etiqueta', 'zh') === '交叉带/翻板机错用包牌', 'valores bilíngues');
check(C.localizeValue('Prod. interno extraviado embal.avariada 内件遗失外包装破损', 'pt') === 'Prod. interno extraviado embal.avariada' &&
  C.localizeValue('Prod. interno extraviado embal.avariada 内件遗失外包装破损', 'zh') === '内件遗失外包装破损' &&
  C.localizeValue('Avaria.破损问题件', 'pt') === 'Avaria' && C.localizeValue('Avaria.破损问题件', 'zh') === '破损问题件' &&
  C.localizeValue('SP GRU', 'zh') === 'SP GRU' && C.localizeValue('分拣错误', 'pt') === (C.localizeValue('分拣错误', 'pt')), 'valores bilíngues da Avaria (português + chinês no fim)');
check(ctx.coreSource_().indexOf('</script') < 0 && ctx.coreSource_().startsWith('window.JTCore=('), 'núcleo injetável no HTML');

// ---------- 4. Pipeline completo ----------
const boot0 = ctx.getAppBootstrap();
check(boot0.initialized === false && !hasDate(boot0), 'bootstrap sem banco não cria nada');
ctx.setupProject();
const q = ctx.startFullHistory();
check(q.ok && q.days >= 3, 'fila histórica criada', q);
let guard = 0, res;
do { res = ctx.processSyncQueue({budgetMs: 10 * 60 * 1000}); guard++; } while (guard < 6 && ctx.pendingJobs_().length);
check(ctx.pendingJobs_().filter(j => j.date <= '2026-09-19').length === 0, 'fila processada até o fim', ctx.pendingJobs_().slice(0, 5));
const sheetDates = Object.values(S.spreadsheets)[0].getSheetByName('RATES').data.slice(1).map(r => r[1]);
check(sheetDates.length && sheetDates.every(d => d instanceof Date), 'simulação: Sheets converteu datas em Date');
const seRate = ctx.getRateDay_('sorting_error', '2026-09-19');
check(seRate && seRate.rate === parseFloat(days['2026-09-19'].seRate) && seRate.errorCount === days['2026-09-19'].se.length && seRate.totalCount === 27796, 'Triagem usa wrongRate2/wrongType12Count/sendCount', seRate);
const st = ctx.getDayStatus_('wrong_send', '2026-09-19');
check(st.summary === 'COMPLETE' && st.details === 'COMPLETE' && st.expectedRecords === days['2026-09-19'].ws.length, 'detalhes completos (várias páginas)', st);
check(Object.keys(ctx.dayFilesMap_('wrong_send', '2026-09-17', '2026-09-19')).length === 3, 'dias compactados em arquivo único');
const agg = ctx.getAgg_('missing_dispatch', '2026-09-17', '2026-09-19');
check(agg.length === 3 && agg.every(a => a.T1 + a.T2 + a.T3 + a.NA === a.total && a.total > 0), 'agregado diário por turno', agg);
const detailFetches = S.fetches.filter(f => /center_wrong_send_detail/.test(f.url));
check(detailFetches.length && detailFetches.every(f => f.payload.isWrong === 'Y'), 'todas as requisições de detalhe com isWrong=Y');

// ---------- 5. Dashboard ----------
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
const readsBefore = S.writes;
const dash = ctx.getDashboardData('wrong_send', {from: '2026-09-17', to: '2026-09-19'});
check(dash && !hasDate(dash), 'getDashboardData sem Date (google.script.run não devolve null)');
check(dash.rates.length === 3 && dash.meta.archive.fullyLoaded && dash.meta.archive.readFiles === 3, 'lê 1 arquivo por dia', dash.meta.archive);
const drows = C.decodeDataset(dash.dataset);
const expectRows = Object.keys(days).reduce((s, d) => s + new Set(days[d].ws.map(r => r.billcode)).size, 0);
check(drows.length === expectRows, 'remessas deduplicadas por dia', [drows.length, expectRows]);
check(drows.every(r => ['T1', 'T2', 'T3'].indexOf(r.shift) >= 0) && drows.some(r => r.lot === 'Volumosos'), 'turnos e Volumosos');
check(drows.some(r => r.segment === 'BAU') && !drows.some(r => / /.test(r.segment)), '1º segmento sem espaço');
const cfgWs = ctx.getPublicCatalog_().find(c => c.key === 'wrong_send');
check(cfgWs.hideShiftCards === false, 'cartões de turno normalmente visíveis', cfgWs.hideShiftCards);
const catalog = ctx.getPublicCatalog_();
const cfgScSc = catalog.find(c => c.key === 'sc_sc'), cfgScDc = catalog.find(c => c.key === 'sc_dc');
check(cfgScSc.hideShiftCards === true && cfgScDc.hideShiftCards === true, 'SC→SC e SC→DC escondem os cartões de turno', [cfgScSc.hideShiftCards, cfgScDc.hideShiftCards]);
check(JSON.stringify(cfgScSc.topCards) === JSON.stringify(['idealTime', 'expeditionTime']), 'SC→SC: cartões Horário ideal + Hora de partida', cfgScSc.topCards);
check(!cfgScDc.charts.some(c => c.key === 'interval'), 'SC→DC: gráfico de intervalos ofensores removido', cfgScDc.charts.map(c => c.key));
const cards = C.computeCards(cfgWs, dash.rates, drows, {}, '2026-09-19', '2026-09-19');
check(cards.mode === 'day' && cards.rate === parseFloat(days['2026-09-19'].wsRate) && cards.currentErrors === days['2026-09-19'].ws.length, 'cartão taxa/erros do dia', cards);
check(cards.prevRate === parseFloat(days['2026-09-18'].wsRate) && cards.previousErrors === days['2026-09-18'].ws.length, 'dia anterior');
const dayRows = drows.filter(r => r.date === '2026-09-19');
const c2 = C.computeCards(cfgWs, dash.rates, C.applyFilters(dayRows, {shift: ['T1']}), {shift: ['T1']}, '2026-09-19', '2026-09-19');
check(c2.filtered && c2.currentErrors === dayRows.filter(r => r.shift === 'T1').length && c2.shifts[1].qty === 0, 'erros com filtro de turno');
check(ctx.getDashboardData('wrong_send', {}).meta.to === '2026-09-19', 'período padrão = último dia com taxa');

// ---------- 6. Resultados ----------
const results = ctx.getResultsData({from: '2026-09-17', to: '2026-09-19'});
const QTY_R = {lot_flow: 'packageSum'};
// V4.17: + Deslacre troncal. V4.26: sem Recebimento e Expedição (fluxo operacional), que saíram do código = 10. V4.35: sem o Deslacre = 8.
// V4.37: + Extravio = 9.
check(results.series.length === 9 && results.series.every(s => s.rates.length === 3 && s.agg.length === 3 &&
    (QTY_R[s.key] ? s.rates.every(r => typeof r.value === 'number' && r.value === ctx.getRateDay_(s.key, r.date).metrics[QTY_R[s.key]]) &&
      s.agg.every(a => a.T1 + a.T2 + a.T3 + a.NA === a.total && a.total === s.rates.filter(r => r.date === a.date)[0].value) : s.rates.every(r => r.value === undefined))) && !hasDate(results),
  'resultados de todos os indicadores; Lotes com a quantidade do dia e os turnos dela',
  results.series.filter(s => QTY_R[s.key]).map(s => ({k: s.key, r: s.rates.map(r => r.value), a: s.agg.map(a => a.total)})));
const qtyWeek = C.aggregateQtyResults(results.series.filter(s => s.key === 'lot_flow')[0].rates, 'week', '2026-09-17', '2026-09-19');
const sfVals = results.series.filter(s => s.key === 'lot_flow')[0].rates.map(r => r.value);
check(qtyWeek.length === 1 && qtyWeek[0].value === sfVals.reduce((a, b) => a + b, 0) && qtyWeek[0].days === 3 && Math.abs(qtyWeek[0].avg - qtyWeek[0].value / 3) < 1e-9,
  'Resultados por quantidade: soma do período e média por dia', qtyWeek);
const weekly = C.aggregateResults(results.series[0].rates, cfgWs.goal, 'week', '2026-09-17', '2026-09-19');
check(weekly.length === 1 && weekly[0].key === '2026-W38' && weekly[0].method === 'weighted', 'agregação semanal', weekly);

// ---------- 7. Atualizar agora ----------
days['2026-09-19'].wsRate = '0.99%';
S.cache = {};
const r1 = ctx.refreshNow('wrong_send', '2026-09-19', '2026-09-19');
check(r1.ok && r1.updated === 1 && ctx.getRateDay_('wrong_send', '2026-09-19').rate === 0.99, 'refreshNow grava a taxa na hora', r1);
const r2 = ctx.refreshNow('wrong_send', '2026-09-19', '2026-09-19');
check(r2.cooldown === true, 'proteção contra cliques repetidos');

// ---------- 8. Proteções ----------
const ctx2 = createContext({props: baseProps, jms: fakeJms(days), quiet: true});
ctx2.setupProject();
ctx2.buildPayload_ = (function (orig) { return function (k, d, p, s, det) { const b = orig(k, d, p, s, det); if (k === 'wrong_send' && det) delete b.isWrong; return b; }; })(ctx2.buildPayload_);
ctx2.queueHistory('2026-09-19', '2026-09-19', true);
ctx2.processSyncQueue({budgetMs: 600000});
const st2 = ctx2.getDayStatus_('wrong_send', '2026-09-19');
check(st2.details === 'ERROR' && /sem filtro/.test(st2.error), 'detalhe sem filtro é bloqueado (não grava dados errados)', st2);
// V4.38.3: a mensagem diz também quantos registros o JMS mandou e quantos o resumo tem.
check(/^Detalhe bloqueado: retorno maior que o resumo \(lista do JMS: \d+; resumo: \d+\)$/.test(ctx2.publicJmsError_(st2.error)), 'mensagem amigável: detalhe maior que o resumo', ctx2.publicJmsError_(st2.error));

// Regressão: detalhe voltou 0 registros com o resumo mostrando erros (ex.: janela de
// datas/parâmetro divergente). Antes essa mensagem batia por engano no MESMO texto
// amigável do caso acima ("bloqueado: retorno maior que o resumo"), que é o diagnóstico
// oposto do real (aqui o detalhe está vazio, não maior). Também cobre o fallback
// genérico: quando nenhum padrão bate, a mensagem real (seguro, sem segredos) deve
// aparecer resumida em vez de um texto totalmente opaco.
const opts2b = {props: baseProps, jms: fakeJms(days), quiet: true};
const ctx2b = createContext(opts2b);
ctx2b.setupProject();
const origJms2b = opts2b.jms;
opts2b.jms = function (url, req, state) {
  if (String(url).indexOf('center_wrong_send_detail') >= 0) {
    return {getResponseCode: () => 200, getContentText: () => JSON.stringify({code: 1, msg: 'ok', fail: false,
      data: {records: [], total: 0, size: 20, current: 1, pages: 0}})};
  }
  return origJms2b(url, req, state);
};
ctx2b.queueHistory('2026-09-19', '2026-09-19', true);
ctx2b.processSyncQueue({budgetMs: 600000});
const st2b = ctx2b.getDayStatus_('wrong_send', '2026-09-19');
check(st2b.details === 'ERROR' && /detalhe zerado/i.test(st2b.error), 'detalhe zerado com resumo cheio de erros é detectado', st2b);
const friendly2b = ctx2b.publicJmsError_(st2b.error);
check(friendly2b === 'Detalhe veio vazio (0 registros), mas o resumo tem erros: confira janela de datas/parâmetros do detalhe',
  'mensagem amigável correta e DIFERENTE de "bloqueado: retorno maior" (diagnóstico seria invertido)', friendly2b);
check(!/bloqueado: retorno maior/i.test(friendly2b), 'não reaproveita por engano a mensagem do outro caso', friendly2b);

// Fallback genérico: erro sem padrão conhecido ainda mostra um trecho seguro do texto real.
const unmatched = ctx2b.publicJmsError_('Falha inesperada ao processar registro XYZ123 do dia');
check(/Falha inesperada ao processar registro XYZ123/.test(unmatched) && /SYNC_LOG/.test(unmatched),
  'fallback genérico mostra excerto da mensagem real (autodiagnóstico pela UI)', unmatched);

// diagnosticarDetalheJms: testa o endpoint de DETALHE ao vivo (ferramenta nova de diagnóstico).
const ctx2c = createContext({props: baseProps, jms: fakeJms(days), quiet: true});
const detOk = ctx2c.diagnosticarDetalheJms('wrong_send', '2026-09-19');
check(detOk.httpStatus === 200 && detOk.total === days['2026-09-19'].ws.length && detOk.registros === 20 && !detOk.erro, 'diagnosticarDetalheJms bate com o total real', detOk);
const ctx2d = createContext({props: baseProps, jms: fakeJms(days, {status: 401}), quiet: true});
const det401 = ctx2d.diagnosticarDetalheJms('sc_sc', '2026-09-19');
check(/401/.test(det401.erro || ''), 'diagnosticarDetalheJms propaga HTTP 401 de forma legível', det401);

// diagnosticarTodosOsErros: diagnóstico completo — TODOS os dias com erro no período (não só
// o mais recente, como diagnosticarDashboard), agrupados pela causa TÉCNICA bruta (sem passar
// pela mensagem amigável do painel, que resume/oculta detalhes como "Campos recebidos").
// (V3.7: erro de regra do JMS — credencial recusada agora pausa a rota, ver seção 11.)
const ctx2e = createContext({props: baseProps, jms: fakeJms(days, {appError: {code: 500, msg: 'Erro interno do relatório'}}), quiet: true});
ctx2e.setupProject();
ctx2e.queueHistory('2026-09-17', '2026-09-19', true);
ctx2e.processSyncQueue({budgetMs: 600000});
const diagErros = ctx2e.diagnosticarTodosOsErros('2026-09-17', '2026-09-19');
const wsErros = diagErros.indicadores.wrong_send;
check(wsErros.diasComErroNoPeriodo === 3, 'diagnosticarTodosOsErros conta TODOS os dias com erro no período, não só o último', wsErros);
const causas = Object.keys(wsErros.causas);
check(causas.length === 1 && wsErros.causas[causas[0]].ocorrencias === 3 && wsErros.causas[causas[0]].datas.length === 3,
  'diagnosticarTodosOsErros agrupa a mesma causa e lista todas as datas afetadas', wsErros.causas);
check(/JMS recusou a consulta/.test(wsErros.causas[causas[0]].textoCompletoExemplo) && /código da aplicação 500: Erro interno do relatório/.test(wsErros.causas[causas[0]].textoCompletoExemplo),
  'diagnosticarTodosOsErros mostra o texto TÉCNICO bruto (código e mensagem do JMS)', wsErros.causas[causas[0]]);
check(ctx2e.publicJmsError_(wsErros.causas[causas[0]].textoCompletoExemplo) === 'JMS recusou a consulta (código 500: Erro interno do relatório)',
  'mensagem amigável traz o código e a mensagem do JMS (antes: "ver excerto abaixo" sem excerto)', ctx2e.publicJmsError_(wsErros.causas[causas[0]].textoCompletoExemplo));
check(!hasDate(diagErros), 'diagnosticarTodosOsErros não devolve objetos Date crus (google.script.run-safe)', diagErros);

const ctx3 = createContext({props: baseProps, jms: fakeJms(days, {status: 401}), quiet: true});
ctx3.setupProject();
const r401 = ctx3.refreshNow('sorting_error', '2026-09-17', '2026-09-19');
check(r401.failed === 1 && r401.pendingDays === 2 && /401/.test(r401.errors[0].reason), 'HTTP 401 interrompe as consultas seguintes', r401);
const d401 = ctx3.getDashboardData('sorting_error', {from: '2026-09-19', to: '2026-09-19'});
check(d401 && /401/.test(d401.meta.lastError.reason) && d401.rates.length === 0, 'erro 401 chega ao painel sem quebrar', d401.meta.lastError);

// ---------- 9. Relatório ----------
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
ctx.UrlFetchApp.fetch = (url) => ({getResponseCode: () => 200, getBlob: () => ctx.Utilities.newBlob('PDF', 'application/pdf', 'x')});
const rep = ctx.generateReport('missing_dispatch', {from: '2026-09-17', to: '2026-09-19', filters: {shift: ['T2']}}, 'pdf');
check(rep.ok && rep.base64 && /missing_dispatch_2026-09-17_a_2026-09-19\.pdf$/.test(rep.fileName) && !hasDate(rep), 'relatório PDF', rep.fileName);

// ---------- 10. Regressões específicas ----------
// (a) Datas como Date na aba JOBS: reenfileirar não duplica e reabre o job existente.
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
const jobsBefore = ctx.allTabRows_('JOBS').length;
check(ctx.allTabRows_('JOBS').every(r => r[3] instanceof Date || !/^\d{4}-/.test(String(r[3]))), 'JOBS lidos do Sheets com Date');
const reopened = ctx.enqueueJobs_([['SUMMARY', 'wrong_send', '2026-09-18', 0]], {reset: true});
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
check(reopened === 1 && ctx.allTabRows_('JOBS').length === jobsBefore, 'reset reabre o job sem duplicar', [reopened, jobsBefore, ctx.allTabRows_('JOBS').length]);
check(ctx.pendingJobs_().some(j => j.type === 'SUMMARY' && j.date === '2026-09-18'), 'job reaberto aparece como pendente');
// (b) Linhas gravadas pela V2 são corrigidas na leitura.
const legacy = ctx.rederiveRow_('missing_dispatch', {date: '2026-09-19', shipment: 'X', eventTime: '2026-09-19 02:15:00', segment: 'BAU 484-00', interval: '02h–03h', shift: 'T1'});
check(legacy.segment === 'BAU' && legacy.interval === '02h - 03h' && legacy.shift === 'T3', 'linha antiga re-derivada', legacy);
const ideal = ctx.normalizeDetailRow_('sc_sc', {billCode: 'B1', actualDispatchTime: '2026-09-20 19:14:00', startTime: '2026-09-20 10:00:00', sendDate: '2026-09-20'}, '2026-09-20');
check(ideal.idealTime === '10:00' && ideal.idealTimeFull === '2026-09-20 10:00:00' && ideal.shift === 'T2', 'horário ideal agrupado por hora', ideal);
const oldWs = ctx.rederiveRow_('wrong_send', {date: 'd', shipment: 's', route: '主:GO GYN', eventTime: ''});
check(oldWs.correctDest === '主:GO GYN' && oldWs.lot === 'Volumosos' && oldWs.shift === 'N/A', 'Envio Errado V2: destino correto e Volumosos');
// (c) Busca de linha O(1) mesmo com índice grande.
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
const pagesSheet = Object.values(S.spreadsheets)[0].getSheetByName('ARCHIVE_INDEX');
for (let i = 0; i < 30000; i++) pagesSheet.data.push(['sc_sc', new Date(Date.UTC(2025, 0, 1 + (i % 300), 3)), 1 + Math.floor(i / 300), 'f' + i, 100, 100, 10000, new Date()]);
const t0 = Date.now();
for (let i = 0; i < 800; i++) ctx.findRowKey_('PAGES', 'sc_sc', '2025-03-01', 1 + (i % 100));
check(Date.now() - t0 < 3000, 'findRowKey_ rápido com 30 mil linhas', Date.now() - t0 + 'ms');
check(ctx.findRowKey_('PAGES', 'sc_sc', '2025-01-01', 1) > 1 && ctx.findRowKey_('PAGES', 'sc_sc', '2031-01-01', 1) === -1, 'findRowKey_ encontra/não encontra');
// (d) Compactação (dias com páginas soltas: V2 ou download retomado) respeita o tempo restante.
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {}; ctx.TAB_INDEX_ = {};
const legacyRows = ctx.getArchivedRange_('wrong_send', '2026-09-18', '2026-09-18').rows;
ctx.saveDetailPage_('wrong_send', '2026-09-18', 1, legacyRows.slice(0, 100), 2, legacyRows.length, 100);
ctx.saveDetailPage_('wrong_send', '2026-09-18', 2, legacyRows.slice(100), 2, legacyRows.length, legacyRows.length - 100);
ctx.updateDayStatus_('wrong_send', '2026-09-18', {detailsStatus: 'COMPLETE', expectedPages: 2, expectedRecords: legacyRows.length});
check(ctx.compactDay_('wrong_send', '2026-09-18', Date.now() + 1000).partial === true, 'compactação interrompe perto do limite');
const compacted = ctx.compactDay_('wrong_send', '2026-09-18', Date.now() + 600000);
check(compacted.rows === legacyRows.length && ctx.getArchivedRange_('wrong_send', '2026-09-18', '2026-09-18').rows.length === legacyRows.length,
  'compactação junta as páginas num arquivo diário', compacted);
// (e) Relatório Excel.
ctx.STORAGE_CACHE_ = null; ctx.TAB_CACHE_ = {};
const repX = ctx.generateReport('sorting_error', {from: '2026-09-17', to: '2026-09-19'}, 'xlsx');
check(repX.ok && /\.xlsx$/.test(repX.fileName) && repX.rows > 0, 'relatório Excel');

// ---------- 11. V3.7: diagnóstico "gráficos sem valores / fica carregando / dá erro" ----------
function runAll(c, runs) {
  let r;
  for (let i = 0; i < (runs || 8); i++) {
    c.STORAGE_CACHE_ = null; c.TAB_CACHE_ = {}; c.TAB_INDEX_ = {};
    r = c.processSyncQueue({budgetMs: 600000});
    if (r.idle || r.remaining === 0) break;
  }
  return r;
}
function freshCtx(dayData, jmsOpts, props) {
  const c = createContext({props: Object.assign({}, baseProps, props || {}), jms: fakeJms(dayData, jmsOpts), quiet: true});
  c.setupProject();
  return c;
}
function withBig(date, n, seed) { const o = {}; o[date] = makeDay(date, seed || 5); o[date].ws = bigWrongSend(date, n); return o; }
const ALL = ['wrong_send', 'sorting_error', 'missing_receipt', 'missing_dispatch', 'sc_sc', 'sc_dc', 'damage'];
const isDetailUrl = u => /_detail$|_verification$|_detailed$/.test(u) && !/total/.test(u);
const D19 = '2026-09-19';

// (a) Página de 1000 e UM arquivo por dia (antes: páginas de 100 e 1 arquivo + 1 linha por página).
const cA = freshCtx({'2026-09-19': makeDay(D19, 99)});
cA.queueHistory(D19, D19, true);
runAll(cA);
// (consultas de turno do Recebimento pedem só a 1ª página de 10: não são download do detalhe; a Sem Movimentação —
// foto de hoje, que entra na fila sozinha — tem lista de no máximo 100 por página, como a tela)
const detA = cA.__state.fetches.filter(f => isDetailUrl(f.url) && !(/arrivalbyday/.test(f.url) && f.payload.size === 10) && !/trajectory_monitor/.test(f.url));
check(detA.length && detA.every(f => f.payload.size === 1000), 'detalhe pede 1000 registros por página (antes 100)', detA.map(f => f.payload.size));
check(ALL.every(k => cA.getDayStatus_(k, D19).details === 'COMPLETE'), 'todos os indicadores completos', ALL.map(k => cA.getDayStatus_(k, D19).details));
// (a foto de hoje da Sem Movimentação entra na fila sozinha e grava o arquivo de hoje: fora da conta deste dia)
// (arquivos na lixeira não contam: o SC→DC regrava o dia com os IDs de viagem de saída e descarta o anterior)
// V4.17: + Deslacre troncal = 11 arquivos. V4.26: sem Recebimento (fluxo operacional) = 10. V4.35: sem o Deslacre = 8.
const filesA = Object.keys(cA.__state.files).filter(id => !cA.__state.files[id].trashed && !/^no_move__/.test(cA.__state.files[id].name || '') && !/__viagens/.test(cA.__state.files[id].name || ''));
// V4.37: + Extravio = 9.
check(filesA.length === 9, 'um arquivo por dia e indicador, nenhum arquivo por página', filesA.map(id => cA.__state.files[id].name));
// V4.1: o SC→DC grava também o mapa remessa → ID de viagem de saída (Rastreamento do pacote), um por dia.
check(Object.keys(cA.__state.files).filter(id => /^sc_dc__.*__viagens/.test(cA.__state.files[id].name || '')).length === 1, 'SC→DC: mapa de IDs de viagem de saída do dia');
check(cA.loadDetailFile_(cA.dayFilesMap_('wrong_send', D19, D19)[D19].fileId).kind === 'jt-day', 'arquivo diário no formato colunar');
check(cA.allTabRows_('PAGES').length === 0, 'índice de páginas não cresce no caminho normal');
// Fila vazia: depois de UMA execução de conferência, o gatilho de 5 min sai sem abrir a planilha.
let confA = cA.processSyncQueue();
if (!confA.idle) confA = cA.processSyncQueue();
check(confA.idle === true, 'fila vazia confirmada: o gatilho passa a dormir', confA);
const writesA = cA.__state.writes;
const idle = cA.processSyncQueue();
check(idle.idle === true && cA.__state.writes === writesA, 'gatilho sai na hora com a fila vazia (economiza a cota de execução)', idle);
// O painel recebe exatamente as mesmas remessas que o relatório (formato colunar).
const dashA = cA.getDashboardData('wrong_send', {from: D19, to: D19});
const rowsA = C.decodeDataset(dashA.dataset), repA = cA.getArchivedRange_('wrong_send', D19, D19).rows;
check(rowsA.length === repA.length && rowsA.length === new Set(cA.__state.fetches.length ? (function () {
  const d = makeDay(D19, 99); return d.ws.map(r => r.billcode); })() : []).size, 'painel e relatório com as mesmas remessas', [rowsA.length, repA.length]);
check(rowsA.every(r => r.login && r.shift && r.segment), 'campos derivados preservados no formato colunar');

// (b) JMS corta a página em silêncio (máx. 50): o robô aprende e baixa tudo.
const cB = freshCtx(withBig(D19, 1234), {maxPageSize: 50});
cB.queueHistory(D19, D19, true);
runAll(cB);
const stB = cB.getDayStatus_('wrong_send', D19);
check(cB.__state.props.JMS_PAGE_SIZE_WRONG_SEND === '50', 'limite silencioso de página aprendido por rota', cB.__state.props.JMS_PAGE_SIZE_WRONG_SEND);
check(stB.details === 'COMPLETE' && stB.savedRows === 1234 && cB.getArchivedRange_('wrong_send', D19, D19).rows.length === 1234, 'dia completo com página limitada', stB);

// (c) JMS recusa páginas grandes (erro da aplicação): desce para 100 e guarda.
const cC = freshCtx(withBig(D19, 777), {rejectAbove: 100});
cC.queueHistory(D19, D19, true);
runAll(cC);
check(cC.__state.props.JMS_PAGE_SIZE_WRONG_SEND === '100' && cC.getDayStatus_('wrong_send', D19).details === 'COMPLETE', 'tamanho recusado → volta para 100 sozinho', cC.getDayStatus_('wrong_send', D19));
check(ALL.every(k => cC.getDayStatus_(k, D19).details === 'COMPLETE'), 'todas as rotas se ajustam (sem erro na fila)');

// (d) Paginação profunda recusada (deslocamento ≥ 10 mil): dia grande em fatias de horário.
const cD = freshCtx(withBig(D19, 25000), {resultWindow: 10000});
cD.queueHistory(D19, D19, true);
runAll(cD);
const wsD = cD.__state.fetches.filter(f => /center_wrong_send_detail/.test(f.url));
check(wsD.every(f => (f.payload.current - 1) * f.payload.size < 10000), 'nenhuma página além do limite do JMS');
check(wsD.some(f => f.payload.startTime !== D19 + ' 00:00:00'), 'dia grande baixado em fatias de horário');
check(cD.getDayStatus_('wrong_send', D19).details === 'COMPLETE' && cD.getArchivedRange_('wrong_send', D19, D19).rows.length === 25000,
  '25 mil remessas completas (a V3 parava na página 101)', cD.getDayStatus_('wrong_send', D19));

// (e) JMS ignora a hora do filtro: o robô percebe e volta à paginação normal.
const cE = freshCtx(withBig(D19, 25000), {ignoreTime: true});
cE.queueHistory(D19, D19, true);
runAll(cE);
check(cE.__state.props.JMS_NO_SLICE_WRONG_SEND === '1', 'fatias desativadas quando a soma não bate com o total');
check(cE.getDayStatus_('wrong_send', D19).details === 'COMPLETE' && cE.getArchivedRange_('wrong_send', D19, D19).rows.length === 25000, 'dia completo sem fatias');

// (f) Dia ainda recebendo registros durante o download: sem ciclo de erro.
const cF = freshCtx(withBig(D19, 2500), {grow: {date: D19, perRequest: 3}});
cF.queueHistory(D19, D19, true);
runAll(cF);
const jobF = cF.allTabRows_('JOBS').filter(r => r[1] === 'DETAIL_INIT' && r[2] === 'wrong_send')[0];
check(cF.getDayStatus_('wrong_send', D19).details === 'COMPLETE' && jobF[5] === 'DONE' && Number(jobF[6]) === 0,
  'contagem mudando durante o download não vira erro (a V3 refazia 4× e marcava ERRO)', [cF.getDayStatus_('wrong_send', D19), jobF[5], jobF[6]]);

// (g) Token expirado com HTTP 200 + código da aplicação: pausa as rotas, sem gastar tentativas.
const optsG = {appError: {code: 135010037, msg: 'token失效，请重新登录'}};
const cG = freshCtx({'2026-09-19': makeDay(D19, 3)}, optsG);
cG.queueHistory(D19, D19, true);
cG.processSyncQueue({budgetMs: 600000});
const pausesG = cG.publicPauses_();
// V3.29: 10 rotas — a foto de hoje da Sem Movimentação também entra na fila sozinha. V4.4: + Deslacre (UNSEAL) = 11.
// V4.17: + Deslacre da linha troncal (UNSEAL_TRUNK) = 12. V4.26: sem Recebimento e Expedição (fluxo operacional) = 10.
// V4.35: sem o Deslacre (UNSEAL e UNSEAL_TRUNK) = 8. V4.37: + Extravio (LOSS) = 9.
check(pausesG.length === 9 && pausesG.every(p => p.kind === 'AUTH') && /token do JMS expirado/.test(pausesG[0].reason) && pausesG.some(p => p.route === 'NOMOVE') &&
  pausesG.some(p => p.route === 'LOSS') && !pausesG.some(p => /^UNSEAL/.test(p.route)), 'token expirado pausa as 9 rotas com aviso claro', pausesG);
check(cG.__state.fetches.length === 9, 'uma única requisição por rota até trocar o token', cG.__state.fetches.length);
// (+ o resumo de hoje de cada painel, da atualização rápida de hoje — V3.24)
check(cG.pendingJobs_().filter(j => j.date !== ctx.isoToday_()).length === 18 && /* V4.37: + Extravio (resumo e lista) */ cG.pendingJobs_().filter(j => j.date === ctx.isoToday_()).every(j => j.type === 'SUMMARY') &&
  cG.pendingJobs_().every(j => j.attempts === 0), 'jobs continuam pendentes, sem gastar tentativas');
cG.processSyncQueue({budgetMs: 600000});
check(cG.__state.fetches.length === 9, 'fila pausada não insiste no JMS');
check(cG.getDashboardData('wrong_send', {from: D19, to: D19}).meta.pauses.length === 9 && cG.getAppBootstrap().pauses.length === 9, 'pausa chega ao painel');
delete optsG.appError;
cG.__state.props.JMS_AUTHTOKEN = 'TOKEN_NOVO';
runAll(cG);
check(cG.publicPauses_().length === 0 && ALL.every(k => cG.getDayStatus_(k, D19).details === 'COMPLETE'), 'trocar o token retoma a importação sozinho');

// (h) Página HTML de login (redirecionamento do SSO) também é credencial.
const cH = freshCtx({'2026-09-19': makeDay(D19, 3)}, {html: true});
cH.queueHistory(D19, D19, true);
cH.processSyncQueue({budgetMs: 600000});
check(cH.publicPauses_().length === 9 && /Sessão\/token do JMS/.test(cH.publicPauses_()[0].reason), 'HTML no lugar de JSON = sessão expirada', cH.publicPauses_()[0]);

// (i) Cota diária do Google esgotada: pausa geral por 1 h, sem marcar erro nos jobs.
const cI = freshCtx({'2026-09-19': makeDay(D19, 3)}, {onFetch: () => { throw new Error('Service invoked too many times for one day: urlfetch.'); }});
cI.queueHistory(D19, D19, true);
cI.processSyncQueue({budgetMs: 600000});
const pI = cI.publicPauses_();
check(pI.length === 1 && pI[0].route === '*' && pI[0].kind === 'QUOTA' && /Cota diária/.test(pI[0].reason), 'cota esgotada pausa tudo', pI);
check(cI.__state.fetches.length === 1 && cI.pendingJobs_().every(j => j.attempts === 0), 'para na primeira falha de cota', cI.__state.fetches.length);

// (j) Mensagens: números com 401/403 não viram "autenticação recusada".
check(ctx.publicJmsError_('Detalhe retornou 14013 registros, mas o resumo tem 4012 erros: payload do detalhe sem filtro.') === 'Detalhe bloqueado: retorno maior que o resumo (lista do JMS: 14013; resumo: 4012)',
  'número "401" dentro da mensagem não é erro de autenticação');
check(!/HTTP 403|permissão/.test(ctx.publicJmsError_('JMS informou 4031 registros no resumo, mas entregou 4029 em sc_sc 2026-09-19')), 'número "403" idem');
// V4.15.1: a mensagem da cota vem no idioma da conta Google.
check(['Serviço chamado muitas vezes no mesmo dia: urlfetch.', 'Falha de rede ao consultar o JMS: Serviço chamado muitas vezes no mesmo dia: urlfetch.',
  'Servicio invocado demasiadas veces en un día: urlfetch.'].every(m => ctx.errorKind_(m) === 'QUOTA') &&
  /Cota diária de consultas externas do Google \(UrlFetch\) esgotada/.test(ctx.publicJmsError_('Serviço chamado muitas vezes no mesmo dia: urlfetch.')),
  'cota do Google em português/espanhol reconhecida (não vira "falha de rede")');
check(ctx.errorKind_('HTTP 401 em x') === 'AUTH' && ctx.errorKind_('Sessão do JMS expirada') === 'AUTH' && ctx.errorKind_('Service invoked too many times for one day: urlfetch.') === 'QUOTA' &&
  ctx.errorKind_('Detalhe retornou 4013 registros') === 'OTHER', 'classificação dos erros da fila');

// (k) Campos com outra grafia (MAIÚSCULAS): gráficos não ficam "N/A".
const cK = freshCtx({'2026-09-19': makeDay(D19, 99)}, {keyCase: 'upper'});
cK.queueHistory(D19, D19, true);
runAll(cK);
const rowsK = cK.getArchivedRange_('wrong_send', D19, D19).rows;
check(rowsK.length === rowsA.length && rowsK.every(r => r.login && r.segment && r.destination && r.shift !== 'N/A'), 'campos lidos sem depender de maiúsculas/minúsculas', rowsK[0]);
const rowsKdc = cK.getArchivedRange_('sc_dc', D19, D19).rows;
check(rowsKdc.every(r => r.route) && rowsKdc.filter(r => /^(JBGX|DBGX|SETR)FIC/.test(r.tripId || '')).length > rowsKdc.length * 0.9, 'idem SC→DC (ID de viagem de saída pelo rastreamento)');

// (l) Campo da remessa ausente: erro claro com os campos recebidos (antes: dia vazio, sem aviso).
const dL = {'2026-09-19': makeDay(D19, 3)};
dL[D19].ws = dL[D19].ws.map(r => { const o = Object.assign({}, r); o.waybillCode = o.billcode; delete o.billcode; return o; });
const cL = freshCtx(dL);
cL.queueHistory(D19, D19, true);
cL.processSyncQueue({budgetMs: 600000});
const stL = cL.getDayStatus_('wrong_send', D19);
check(stL.details === 'ERROR' && /Nenhuma remessa reconhecida/.test(stL.error) && /waybillCode/.test(cL.publicJmsError_(stL.error)), 'mapeamento quebrado vira erro legível', cL.publicJmsError_(stL.error));
const diagL = cL.diagnosticarDetalheJms('wrong_send', D19);
check(diagL.campos && diagL.campos.shipment.encontrado === null && diagL.campos.login.encontrado === 'scanUser' && diagL.camposRecebidos.indexOf('waybillCode') >= 0,
  'diagnosticarDetalheJms mostra o mapeamento de campos', diagL.campos && diagL.campos.shipment);

// (m) Dia retomado: tempo acabando grava os pedaços em ordem e a próxima execução continua de onde parou.
// (V4.25.4: com fatias de uma página o dia vem inteiro no planejamento; a retomada vale para a paginação — JMS_PAGINAR.)
const cM = freshCtx(withBig(D19, 1234), {maxPageSize: 50}, {JMS_PAGINAR: '1'});
cM.queueHistory(D19, D19, true);
cM.processJob_(cM.pendingJobs_().filter(j => j.type === 'SUMMARY' && j.indicator === 'wrong_send')[0], Date.now() + 600000);
const rM1 = cM.processJob_(cM.pendingJobs_().filter(j => j.type === 'DETAIL_INIT' && j.indicator === 'wrong_send')[0], Date.now() + 30000);
const stM1 = cM.getDayStatus_('wrong_send', D19), jobM1 = cM.pendingJobs_().filter(j => j.type === 'DETAIL_INIT' && j.indicator === 'wrong_send')[0];
check(rM1 === 'partial' && stM1.details === 'PARTIAL' && stM1.expectedPages === 25 && jobM1.page > 1, 'tempo acabando: grava o que baixou e guarda o cursor', [rM1, stM1, jobM1 && jobM1.page]);
const fetchesBefore = cM.__state.fetches.length;
const rM2 = cM.processJob_(jobM1, Date.now() + 600000);
const fetchedAgain = cM.__state.fetches.slice(fetchesBefore).filter(f => /center_wrong_send_detail/.test(f.url)).map(f => f.payload.current);
check(rM2 === 'done' && cM.getDayStatus_('wrong_send', D19).details === 'COMPLETE' && cM.getArchivedRange_('wrong_send', D19, D19).rows.length === 1234,
  'retomada completa o dia', cM.getDayStatus_('wrong_send', D19));
check(fetchedAgain.filter(p => p > 1).every(p => p >= jobM1.page), 'retomada não baixa de novo as páginas já gravadas', fetchedAgain);

// (n) Hoje/ontem: taxa de hora em hora, mas o detalhe só é rebaixado a cada 3 h (antes: toda hora).
const yday = ctx.lastClosedDate_('wrong_send'), today = ctx.isoToday_();
const dN = {}; dN[yday] = makeDay(yday, 41); dN[today] = makeDay(today, 43);
const cN = freshCtx(dN);
cN.queueHistory(yday, yday, true);
runAll(cN);
check(cN.getDayStatus_('wrong_send', yday).details === 'COMPLETE', 'ontem completo');
dN[yday].ws.push(Object.assign({}, dN[yday].ws[1], {billcode: 'NOVO1'}));
// (Hoje já pode ter o detalhe: a atualização rápida de hoje — V3.24 — coloca o resumo de hoje na fila. Conta só os de ontem.)
const ydayDetail = () => cN.__state.fetches.filter(f => /center_wrong_send_detail/.test(f.url) && String(f.payload.startTime || '').slice(0, 10) === yday).length;
const detailBefore = ydayDetail();
cN.queueRecentRefresh_();
runAll(cN);
const detailAfter = ydayDetail();
check(cN.getRateDay_('wrong_send', yday).errorCount === dN[yday].ws.length, 'taxa de ontem atualizada na hora');
check(detailBefore > 0 && detailAfter === detailBefore && cN.getDayStatus_('wrong_send', today).details === 'COMPLETE',
  'detalhe de ontem NÃO é rebaixado antes de 3 h (o de hoje já baixado)', [detailBefore, detailAfter]);
check(cN.getDayStatus_('wrong_send', yday).details === 'STALE' && cN.getCoverage_('wrong_send', yday, yday).incompleteDetails.length === 1,
  'dia com taxa nova e detalhe antigo fica marcado (painel mostra "parcial" e o download sai quando der 3 h)', cN.getDayStatus_('wrong_send', yday));
// Passadas as 3 h, a próxima revalidação baixa de novo mesmo sem nova mudança na taxa.
const dfN = cN.dayFilesMap_('wrong_send', yday, yday)[yday];
const dfRow = cN.findRowKey_('DAYFILES', 'wrong_send', yday);
cN.writeCells_('DAYFILES', dfRow, 7, [new Date(Date.now() - 4 * 3600000)]);
cN.queueRecentRefresh_();
runAll(cN);
check(cN.getDayStatus_('wrong_send', yday).details === 'COMPLETE' && cN.getArchivedRange_('wrong_send', yday, yday).rows.some(r => r.shipment === 'NOVO1'),
  'depois de 3 h o detalhe é rebaixado e inclui a remessa nova', [dfN.createdAt, cN.getDayStatus_('wrong_send', yday)]);
dN[yday].ws.push(Object.assign({}, dN[yday].ws[2], {billcode: 'NOVO2'}));
const manual = cN.refreshNow('wrong_send', yday, yday);
check(manual.detailsQueued === 1, 'botão Atualizar ignora o intervalo e rebaixa na hora', manual);
// O painel abre no último dia FECHADO (hoje ainda está incompleto no JMS).
check(cN.getRates_('wrong_send', today, today).length === 1 && cN.getDashboardData('wrong_send', {}).meta.to === yday && cN.getAppBootstrap().latestByIndicator.wrong_send.date === yday,
  'painel abre no último dia fechado, não no dia corrente', cN.getDashboardData('wrong_send', {}).meta.to);

// (o) Mais de 50 mil remessas no período (a V3 cortava em 50 mil: "não pega todos os dados").
const dO = Object.assign(withBig('2026-09-17', 25000, 1), withBig('2026-09-18', 25000, 2), withBig('2026-09-19', 25000, 3));
const cO = freshCtx(dO);
cO.queueHistory('2026-09-17', '2026-09-19', true);
runAll(cO, 12);
const dashO = cO.getDashboardData('wrong_send', {from: '2026-09-17', to: '2026-09-19'});
check(dashO.meta.rowsLoaded === 75000 && dashO.meta.archive.fullyLoaded && C.decodeDataset(dashO.dataset).length === 75000, '75 mil remessas no painel (3 dias)', dashO.meta.rowsLoaded);

// (p) Trava ocupada pela sincronização não derruba o botão Atualizar (antes: erro após 60 s).
const origLock = cO.LockService;
cO.LockService = {getScriptLock: () => ({tryLock: () => false, releaseLock: () => {}, hasLock: () => false})};
let lockErr = null, queuedP = 0;
try { queuedP = cO.enqueueJobs_(Array.from({length: 30}, (_, i) => ['SUMMARY', 'sc_sc', cO.addDaysIso_('2026-08-01', i), 0]), {}); } catch (e) { lockErr = e.message; }
cO.LockService = origLock;
check(!lockErr && queuedP === 30, 'fila ocupada: enfileira linha a linha em vez de falhar', lockErr);
// Job enfileirado por OUTRA execução (painel) durante o trabalho do gatilho não fica esquecido.
runAll(cO, 12); cO.processSyncQueue();
check(cO.processSyncQueue().idle === true, 'fila dormindo');
cO.STORAGE_CACHE_ = null; cO.TAB_CACHE_ = {}; cO.TAB_INDEX_ = {};
cO.enqueueJobs_([['SUMMARY', 'wrong_send', '2026-09-16', 0]], {});
const wake = cO.processSyncQueue();
check(!wake.idle && wake.done >= 1, 'job novo acorda a fila na hora', wake);

// ---------- 12. V3.7.1: resultado do diagnosticoCompleto em produção ----------
// (a) Acumulador colunar dá o mesmo resultado que dedupeDetailRows_ (1º bipe por remessa).
const accRows = [];
for (let i = 0; i < 500; i++) accRows.push(ctx.rederiveRow_('wrong_send', {date: D19, shipment: 'S' + (i % 180), eventTime: D19 + ' ' + String(23 - (i % 24)).padStart(2, '0') + ':00:' + String(i % 60).padStart(2, '0'),
  login: 'L' + (i % 7), segment: 'SP', destination: 'D' + (i % 5)}));
accRows.push(ctx.rederiveRow_('wrong_send', {date: D19, shipment: 'S1', eventTime: '', login: 'SEM-HORA'}));
const acc = ctx.DayAccumulator_();
acc.addRows(accRows);
const viaAcc = C.decodeDataset(acc.build()).sort((a, b) => a.shipment < b.shipment ? -1 : 1);
const viaSort = ctx.dedupeDetailRows_(accRows).sort((a, b) => a.shipment < b.shipment ? -1 : 1);
check(viaAcc.length === viaSort.length && viaAcc.every((r, i) => r.eventTime === viaSort[i].eventTime && r.login === viaSort[i].login),
  'acumulador colunar = deduplicação original (mesmo 1º bipe)', [viaAcc.length, viaSort.length]);
const accShift = acc.shiftCounts();
check(accShift.T1 + accShift.T2 + accShift.T3 + accShift.NA === acc.count(), 'turnos do acumulador somam o total');

// (b) 401 momentâneo do gateway (rajada): uma nova tentativa resolve, sem pausar a rota.
let flaky = 0;
const optsB2 = {};
const cB2 = freshCtx({'2026-09-19': makeDay(D19, 3)}, optsB2);
optsB2.onFetch = (url) => { if (/center_wrong_send_detail/.test(url) && flaky++ === 0) throw Object.assign(new Error('x'), {http401: true}); };
// o simulado responde 401 quando onFetch marca a requisição
const jmsB2 = cB2.UrlFetchApp.fetch;
cB2.UrlFetchApp.fetch = (url, req) => { try { return jmsB2(url, req); } catch (e) { if (e.http401) return {getResponseCode: () => 401, getContentText: () => '{}'}; throw e; } };
cB2.UrlFetchApp.fetchAll = reqs => reqs.map(r => cB2.UrlFetchApp.fetch(r.url, r));
cB2.queueHistory(D19, D19, true);
runAll(cB2);
check(flaky >= 2 && cB2.publicPauses_().length === 0 && cB2.getDayStatus_('wrong_send', D19).details === 'COMPLETE', '401 isolado não pausa a rota', [flaky, cB2.publicPauses_()]);

// (c) 401 persistente: pausa escalonada (15 min → 1 h) e sucesso depois zera o escalonamento.
const opts401 = {status: 401};
const cP = freshCtx({'2026-09-19': makeDay(D19, 3)}, opts401);
cP.queueHistory(D19, D19, true);
cP.processSyncQueue({budgetMs: 600000});
const vmP = require('vm');
const store1 = JSON.parse(cP.__state.props.SYNC_PAUSE_V37);
const mins1 = Math.round((store1.WRONG_SEND.until - store1.WRONG_SEND.lastFail) / 60000);
check(mins1 === 15, '1ª pausa por credencial: 15 min', mins1);
store1.WRONG_SEND.until = Date.now() - 1000;
Object.keys(store1).forEach(k => { store1[k].until = Date.now() - 1000; });
cP.__state.props.SYNC_PAUSE_V37 = JSON.stringify(store1);
cP.processSyncQueue({budgetMs: 600000, force: true});
const store2 = JSON.parse(cP.__state.props.SYNC_PAUSE_V37);
check(Math.round((store2.WRONG_SEND.until - store2.WRONG_SEND.lastFail) / 60000) === 60 && store2.WRONG_SEND.count === 1, '2ª pausa seguida: 1 h', store2.WRONG_SEND);
delete opts401.status;
Object.keys(store2).forEach(k => { store2[k].until = Date.now() - 1000; });
cP.__state.props.SYNC_PAUSE_V37 = JSON.stringify(store2);
runAll(cP);
check(!cP.__state.props.SYNC_PAUSE_V37 && ALL.every(k => cP.getDayStatus_(k, D19).details === 'COMPLETE'), 'JMS voltou: pausas esquecidas e dia completo', cP.__state.props.SYNC_PAUSE_V37);

// (d) Erros antigos em dias completos (de versões anteriores) somem do painel; os de dias com problema ficam.
const cV = freshCtx({'2026-09-19': makeDay(D19, 3), '2026-09-18': makeDay('2026-09-18', 4)});
cV.queueHistory('2026-09-18', D19, true);
runAll(cV);
cV.updateDayStatus_('wrong_send', D19, {error: 'Faltam os cabeçalhos de rota para "wrong_send". Abra a tela...'});
cV.updateDayStatus_('sc_sc', '2026-09-18', {detailsStatus: 'ERROR', error: 'HTTP 401 em x'});
check(/Faltam os cabeçalhos/.test(cV.lastErrorFor_('wrong_send', '2026-09-18', D19).reason), 'antes: erro antigo aparece no painel');
delete cV.__state.props.MIGRATION_V371;
cV.STORAGE_CACHE_ = null; cV.TAB_CACHE_ = {}; cV.TAB_INDEX_ = {};
cV.processSyncQueue({force: true});
cV.STORAGE_CACHE_ = null; cV.TAB_CACHE_ = {}; cV.TAB_INDEX_ = {};
check(cV.lastErrorFor_('wrong_send', '2026-09-18', D19) === null, 'erro antigo de dia completo removido');
check(/401/.test(cV.lastErrorFor_('sc_sc', '2026-09-18', D19).reason), 'erro de dia com problema continua visível');

// (e) Relatório de campos: "vazio no JMS" ≠ "nome não encontrado"; campo não usado não alarma.
const recs = [{billcode: 'A', unloadArriveTime: D19 + ' 10:00:00', unloadPackageEmp: 'OP', threeSegmentCode: 'GO,1', nextStop: '', arriveOrder: 'T1', customerName: 'C', lastStop: 'X'}];
const repF = ctx.fieldMappingReport_('missing_dispatch', recs);
check(repF.campos.destination.situacao === "vazio" && repF.campos.destination.usadoNoPainel === true && repF.campos.login.situacao === "ok", "campo vazio no JMS identificado", repF.campos.destination);
const rep2 = ctx.fieldMappingReport_('missing_receipt', [{billcode: 'A', loadPackageTime: D19 + ' 10:00:00', arriveOrder: '', lastStop: ''}]);
check(rep2.campos.tripId.situacao === 'vazio' && rep2.campos.tripId.usadoNoPainel === false, 'campo vazio e não usado no painel (não gera alarme)', rep2.campos.tripId);
const diagV = cV.diagnosticoCompleto(D19);
check(/Tempo médio de resposta do JMS/.test(diagV.texto) && /Fila: vazia/.test(diagV.texto) && /registrado em/.test(diagV.texto), 'diagnóstico mostra tempo do JMS, fila e data do último erro', diagV.texto.slice(-400));
const qr = cO.queueReport_(2000);
check(typeof qr.texto === 'string' && qr.pendentes === 0, 'relatório da fila', qr);

// ---------- 13. V3.7.2: autocorreção da fila (2º diagnóstico em produção) ----------
// (a) Job enfileirado por OUTRA execução no meio do trabalho do gatilho (painel): não é esquecido.
const optsR = {};
const cR = freshCtx({'2026-09-19': makeDay(D19, 3), '2026-09-18': makeDay('2026-09-18', 4)}, optsR);
cR.queueHistory(D19, D19, true);
let injected = false;
optsR.onFetch = () => {
  if (injected) return;
  injected = true;
  // Outra execução (sem o cache desta) grava um job novo direto na planilha e marca a fila.
  const sh = Object.values(cR.__state.spreadsheets)[0].getSheetByName('JOBS');
  sh.appendRow(['uuid-x', 'SUMMARY', 'wrong_send', '2026-09-18', 0, 'PENDING', 0, new Date(), new Date(), '']);
  cR.__state.props.QUEUE_HINT_V37 = JSON.stringify({s: 'PENDING', at: Date.now(), sig: ''});
};
cR.processSyncQueue({budgetMs: 600000});
cR.STORAGE_CACHE_ = null; cR.TAB_CACHE_ = {}; cR.TAB_INDEX_ = {}; // nova execução = cache novo (como no Apps Script)
const afterR = cR.processSyncQueue({budgetMs: 600000});
check(!afterR.idle && cR.getRateDay_('wrong_send', '2026-09-18') !== null, 'job de outra execução durante o trabalho é processado na execução seguinte', afterR);

// (b) Dias esquecidos voltam para a fila: detalhe com erro antigo, STALE fora da janela horária,
//     resumo com erro, dia sem arquivo diário. Erro recente (< 12 h) espera.
const hd = ['2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13', '2026-09-14'];
const dH = {}; hd.forEach((d, i) => { dH[d] = makeDay(d, 60 + i); });
const cHe = freshCtx(dH, {}, {DATA_START_DATE: '2026-09-10'});
cHe.queueHistory('2026-09-10', '2026-09-14', true);
runAll(cHe);
const jobRow = (t, ind, d) => cHe.allTabRows_('JOBS').findIndex(r => r[1] === t && r[2] === ind && cHe.dateCellIso_(r[3]) === d) + 2;
const old13h = new Date(Date.now() - 13 * 3600000), recent1h = new Date(Date.now() - 3600000);
// 10/09: detalhe ERRO, job em ERRO há 13 h → volta
cHe.updateDayStatus_('sc_sc', '2026-09-10', {detailsStatus: 'ERROR', error: 'Faltam os cabeçalhos de rota para "sc_sc"'});
cHe.writeCells_('JOBS', jobRow('DETAIL_INIT', 'sc_sc', '2026-09-10'), 6, ['ERROR', 4]);
cHe.writeCells_('JOBS', jobRow('DETAIL_INIT', 'sc_sc', '2026-09-10'), 9, [old13h, 'x']);
// 11/09: detalhe ERRO, job em ERRO há 1 h → espera
cHe.updateDayStatus_('sc_dc', '2026-09-11', {detailsStatus: 'ERROR', error: 'y'});
cHe.writeCells_('JOBS', jobRow('DETAIL_INIT', 'sc_dc', '2026-09-11'), 6, ['ERROR', 4]);
cHe.writeCells_('JOBS', jobRow('DETAIL_INIT', 'sc_dc', '2026-09-11'), 9, [recent1h, 'y']);
// 12/09: STALE fora da janela horária, job DONE → volta
cHe.updateDayStatus_('wrong_send', '2026-09-12', {detailsStatus: 'STALE'});
// 13/09: resumo com ERRO e job em ERRO antigo → volta
cHe.updateDayStatus_('sorting_error', '2026-09-13', {summaryStatus: 'ERROR', error: 'z'});
cHe.writeCells_('JOBS', jobRow('SUMMARY', 'sorting_error', '2026-09-13'), 6, ['ERROR', 4]);
cHe.writeCells_('JOBS', jobRow('SUMMARY', 'sorting_error', '2026-09-13'), 9, [old13h, 'z']);
// 14/09: detalhe completo sem arquivo diário (V2) → compactação
const dfRow14 = cHe.findRowKey_('DAYFILES', 'missing_receipt', '2026-09-14');
cHe.writeRow_('DAYFILES', dfRow14, ['outro', '2026-09-14', 'x', 0, 0, 0, new Date()]);
cHe.invalidateTab_('DAYFILES');
const healed = cHe.healQueue_(100);
const pendH = cHe.pendingJobs_().map(j => j.type + ' ' + j.indicator + ' ' + j.date);
check(healed === 4 && pendH.indexOf('DETAIL_INIT sc_sc 2026-09-10') >= 0 && pendH.indexOf('DETAIL_INIT wrong_send 2026-09-12') >= 0 &&
  pendH.indexOf('SUMMARY sorting_error 2026-09-13') >= 0 && pendH.indexOf('COMPACT missing_receipt 2026-09-14') >= 0 &&
  pendH.indexOf('DETAIL_INIT sc_dc 2026-09-11') < 0, 'autocorreção recoloca na fila só o que está esquecido', [healed, pendH]);
check(cHe.healQueue_(100) === 0, 'autocorreção não duplica jobs já pendentes');
// Job com ERRO de um dia que já está completo (tentativa de atualização que falhou) é fechado.
cHe.writeCells_('JOBS', jobRow('SUMMARY', 'wrong_send', '2026-09-14'), 6, ['ERROR', 4]);
cHe.healQueue_(100);
check(cHe.allTabRows_('JOBS')[jobRow('SUMMARY', 'wrong_send', '2026-09-14') - 2][5] === 'DONE', 'erro antigo de dia já resolvido sai da contagem de erros');
runAll(cHe);
check(cHe.getDayStatus_('sc_sc', '2026-09-10').details === 'COMPLETE' && cHe.getDayStatus_('sc_sc', '2026-09-10').error === '' &&
  cHe.getDayStatus_('wrong_send', '2026-09-12').details === 'COMPLETE' && cHe.lastErrorFor_('sc_sc', '2026-09-10', '2026-09-10') === null,
  'dias esquecidos completos e erro antigo some depois da autocorreção');

// (c) Dia antigo com centenas de páginas de 100 (versões anteriores): em vez de compactar para sempre, baixa de novo.
const dG = {'2026-09-19': makeDay(D19, 5)}; dG[D19].ws = bigWrongSend(D19, 3500);
const cG2 = freshCtx(dG);
cG2.queueHistory(D19, D19, true);
runAll(cG2);
const legacyG = cG2.getArchivedRange_('wrong_send', D19, D19).rows;
cG2.__state.props.V37_INSTALLED_AT = new Date(Date.now() + 60000).toISOString(); // páginas abaixo ficam "de antes da V3.7"
for (let p = 1; p <= 35; p++) cG2.saveDetailPage_('wrong_send', D19, p, legacyG.slice((p - 1) * 100, p * 100), 35, 3500, 100);
cG2.updateDayStatus_('wrong_send', D19, {detailsStatus: 'COMPLETE', expectedPages: 35, expectedRecords: 3500});
const dfG = cG2.findRowKey_('DAYFILES', 'wrong_send', D19);
cG2.writeRow_('DAYFILES', dfG, ['outro', D19, 'x', 0, 0, 0, new Date()]);
cG2.invalidateTab_('DAYFILES');
const cmp = cG2.compactDay_('wrong_send', D19, Date.now() + 600000);
check(cmp.skipped && /novo download/.test(cmp.reason) && cG2.pendingJobs_().some(j => j.type === 'DETAIL_INIT' && j.indicator === 'wrong_send'),
  'dia antigo com 35 páginas de 100 é baixado de novo em vez de compactado', cmp);
runAll(cG2);
check(cG2.dayFilesMap_('wrong_send', D19, D19)[D19] && cG2.getArchivedRange_('wrong_send', D19, D19).rows.length === 3500, 'novo download gerou o arquivo diário');

// (d) Diagnóstico mostra a fila por situação e os erros por causa.
const cQ = freshCtx({'2026-09-19': makeDay(D19, 3)}, {appError: {code: 500, msg: 'Erro interno do relatório'}});
cQ.queueHistory(D19, D19, true);
for (let i = 0; i < 4; i++) { cQ.STORAGE_CACHE_ = null; cQ.TAB_CACHE_ = {}; cQ.TAB_INDEX_ = {}; cQ.processSyncQueue({budgetMs: 600000, force: true}); }
cQ.STORAGE_CACHE_ = null; cQ.TAB_CACHE_ = {}; cQ.TAB_INDEX_ = {};
const qQ = cQ.queueReport_(1100);
// V3.29: 11 resumos com erro — a foto de hoje da Sem Movimentação também entra na fila sozinha. V4.4: + Deslacre = 12.
// V4.17: + Deslacre da linha troncal = 13. V4.26: sem Recebimento e Expedição (fluxo operacional) = 11. V4.35: sem o Deslacre = 9.
// V4.37: + Extravio = 10 (e mais uma lista esperando a taxa).
check(qQ.erros === 10 && qQ.esperandoTaxa === 9 && qQ.prontos === 0 && qQ.causasDeErro[0].n === 10 &&
  /código 500: Erro interno do relatório/.test(qQ.texto) && /esperando a taxa do dia/.test(qQ.texto), 'fila explicada: pendentes esperando a taxa e erros por causa', qQ.texto);

// ---------- 14. V3.8: docas na Falta de Bipagem na Expedição (planilha do usuário) ----------
const vm = require('vm');
// (a) Reproduz as 3 tabelas dinâmicas da planilha, número a número, a partir dos dados do JMS.
const FX = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'fixtures', 'falta_expedicao_2026-09-22.json'), 'utf8'));
const catMD = ctx.getPublicCatalog_().find(c => c.key === 'missing_dispatch');
const HOUR = {T1: '10:00:00', T2: '18:00:00', T3: '02:00:00'};
let seqFx = 0;
const fxRows = [];
FX.linhas.forEach(([code, turno, n]) => {
  for (let i = 0; i < n; i++) fxRows.push(ctx.normalizeDetailRow_('missing_dispatch', {billcode: 'FX' + (seqFx++), threeSegmentCode: code, unloadArriveTime: FX.data + ' ' + HOUR[turno]}, FX.data));
});
C.applyDocks(fxRows, catMD.docks);
// (V4.8: segmentRaw guarda também o 2º segmento; 22/09 é anterior à tabela nova de 04/10: vale a tabela da planilha.)
const sodRow = fxRows.filter(r => r.segmentRaw.split(',')[0] === 'BRE - SOD')[0];
check(fxRows.length === 8473 && sodRow.dockDest === 'BRE 2' && sodRow.dock === 'DOCA 21' &&
  sodRow.segment === 'BRE', 'destino/doca como na planilha, 1º segmento dos gráficos antigos inalterado');
function asExcel(p) {
  const out = [], lbl = v => v === 'N/A' ? '(em branco)' : v;
  p.groups.forEach(g => {
    g.items.forEach((it, i) => out.push([i === 0 ? lbl(g.value) : null, lbl(it.value), it.count, Math.round(it.count / p.total * 1e6) / 1e6]));
    out.push([lbl(g.value) + ' Total', null, g.count, Math.round(g.count / p.total * 1e6) / 1e6]);
  });
  out.push(['Total geral', null, p.total, 1]);
  return out;
}
// Empates dentro do grupo podem vir em outra ordem (o Excel não ordena empates por nome).
function canon(rows) {
  const blocks = [];
  let cur = null;
  rows.forEach(r => { if (r[0] !== null && !/ Total$|^Total geral$/.test(r[0])) { cur = {head: r[0], items: []}; blocks.push(cur); } if (/ Total$|^Total geral$/.test(r[0] || '')) blocks.push({total: r}); else cur.items.push([r[1], r[2], r[3]]); });
  return JSON.stringify(blocks.map(b => b.total ? b.total : [b.head, b.items.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))]));
}
catMD.pivotTables.forEach(def => {
  const got = asExcel(C.pivot(fxRows, def)), exp = FX.esperado[def.key];
  check(canon(got) === canon(exp), 'tabela dinâmica "' + def.title.pt + '" igual à planilha', {got: got.slice(0, 8), exp: exp.slice(0, 8)});
});

// (a2) V3.8.2: o JMS manda os segmentos do BRE 2 SEM o "BRE - " ("SP,381-01,020", "BAU 484-00,200"...).
// Antes iam para SEM DOCA (ou tudo virava SEM DOCA com espaço no código). Todos os formatos = planilha.
check(C.segmentCode('SP,381-01,020') === 'SP' && C.segmentCode('BAU 484-00,200') === 'BAU' && C.segmentCode('SP1-381-01-020') === 'SP1' &&
  C.segmentCode('主:MG CGE') === 'MG' && C.segmentCode('gru,402-05') === 'GRU' && C.segmentCode('') === '', 'código do 1º segmento em qualquer formato');
const BRE2_USER = 'Ac am bau bje bvb cdg jdf ldb sod sp sp1 stm to vcp xap dc nat ma mia mrb pa ro sjp'.split(' ');
check(BRE2_USER.every(x => C.dockDestination(x + ',100-00,1', catMD.docks, FX.data) === 'BRE 2' && C.dockDestination('BRE - ' + x.toUpperCase(), catMD.docks, FX.data) === 'BRE 2'),
  'os 23 segmentos da lista do BRE 2 (com ou sem "BRE - ") vão para BRE 2');
check(C.dockDestination('BRE,100-00,1', catMD.docks, FX.data) === 'BRE' && C.dockDestination('BRE-SP', catMD.docks, FX.data) === 'BRE 2' && C.dockDestination('BRE – SP 1', catMD.docks, FX.data) === 'BRE 2' &&
  C.dockDestination('SBN,375-03,420', catMD.docks, FX.data) === 'SBN' && C.dockDestination('MS 850-00,240', catMD.docks, FX.data) === 'MS', 'BRE sozinho = BRE (DOCA 22); demais destinos pelo código');
const FORMATS = {
  'sem "BRE - "': c => c.replace(/^BRE - /, ''),
  'com espaço': c => c.replace(/^BRE - /, '').replace(',', ' '),
  'minúsculas e "主:"': c => '主:' + c.replace(/^BRE - /, '').toLowerCase(),
  'hífen': c => c.replace(/^BRE - /, '').replace(',', '-')
};
Object.keys(FORMATS).forEach(name => {
  let seqF = 0;
  const rowsF = [];
  FX.linhas.forEach(([code, turno, n]) => {
    for (let i = 0; i < n; i++) rowsF.push(ctx.normalizeDetailRow_('missing_dispatch', {billcode: 'F' + (seqF++), threeSegmentCode: FORMATS[name](code), unloadArriveTime: FX.data + ' ' + HOUR[turno]}, FX.data));
  });
  C.applyDocks(rowsF, catMD.docks);
  const okAll = catMD.pivotTables.every(def => canon(asExcel(C.pivot(rowsF, def))) === canon(FX.esperado[def.key]));
  const p0 = C.pivot(rowsF, catMD.pivotTables[0]);
  check(okAll, 'código ' + name + ': as 3 tabelas dinâmicas iguais à planilha', p0.groups.slice(0, 3).map(g => g.value + '=' + g.count));
});
// Dado gravado antes da V3.8 (só o código): usa o código; "BRE" sozinho é ambíguo e fica fora.
const oldCodeRows = C.applyDocks([{segment: 'SP'}, {segment: 'GRU'}, {segment: 'SBN'}, {segment: 'BRE'}].map(r => Object.assign(r, {date: FX.data})), catMD.docks);
check(oldCodeRows.map(r => r.dock).join() === "DOCA 21,DOCA 14,SEM DOCA," && oldCodeRows[0].dockDest === "BRE 2", "histórico antigo também sai certo", oldCodeRows);
// Diagnóstico: mostra como o código chega e o que ficou SEM DOCA.
const smp = ctx.dockSampleReport_('missing_dispatch', [
  {billcode: '1', threeSegmentCode: 'SP,381-01,020', unloadArriveTime: FX.data + ' 02:00:00'},
  {billcode: '2', threeSegmentCode: 'SP,381-02,020', unloadArriveTime: FX.data + ' 02:00:00'},
  {billcode: '3', threeSegmentCode: 'GRU,402-05,676', unloadArriveTime: FX.data + ' 10:00:00'},
  {billcode: '4', threeSegmentCode: 'SBN,375-03,420', unloadArriveTime: FX.data + ' 18:00:00'},
  {billcode: '5', threeSegmentCode: '', unloadArriveTime: FX.data + ' 18:00:00'}]);
check(smp.amostra === 5 && smp.docas[0].doca === 'DOCA 21' && smp.docas[0].pct === 40 && smp.exemplos[0].codigo === 'SP,381-01,020' && smp.exemplos[0].destino === 'BRE 2' &&
  smp.semDoca.map(x => x.valor).join() === 'SBN,(em branco)', 'diagnóstico: amostra de docas e SEM DOCA', smp);
check(ctx.dockSampleReport_('missing_receipt', [{billcode: '1'}]) === null, 'amostra de docas só onde há docas (V4.8: a Triagem Errada passou a ter)');

// (b) Painel: filtro de docas, 2 gráficos novos, colunas Destino/Doca — sem tirar nada do que existia.
// V4.25 (pedido): filtros "Destinos afetados" (segmentBase) e "Expedição".
check(catMD.filters.map(f => f.key).join() === 'shift,login,interval,client,tripId,segment,segmentBase,destination,dock,expedition', 'filtro de docas, Destinos afetados e Expedição; filtros antigos mantidos', catMD.filters.map(f => f.key));
// V4.12.6 (pedido): sem "Top 4 segmentos por turno" e sem "Turno + rota de carregamento + doca"; segmentos pela fórmula do WPS.
// V4.25 (pedido): saíram "Logins mais ofensores", "IDs de viagem de recebimento" e "Docas por turno"; "Destinos afetados" e "Expedições ofensoras".
check(catMD.charts.map(c => c.key).join() === 'shift,segmentBase,expedition,client,interval' && catMD.segmentBase === true &&
  catMD.charts[1].title.pt === 'Destinos afetados' && catMD.labels.segmentBase.pt === 'Destinos afetados' && catMD.filters.find(f => f.key === 'segmentBase').label.pt === 'Destinos afetados',
  'V4.25: gráficos da Falta de Bipagem na Expedição (Destinos afetados, Expedições ofensoras; sem logins, IDs de viagem)', catMD.charts.map(c => c.key));
check(catMD.rankPanels.map(p => p.key).join() === 'dockOverview', 'V4.25: painéis de docas sem "Docas por turno"', catMD.rankPanels.map(p => p.key));
const DBS = {key: 'dockByShift', kind: 'byShift', dim: 'dock', top: 5, accent: 'pct', colors: 'rank', bands: 'bottom'};
check(catMD.labels.dock.pt === 'Doca' && catMD.labels.dockDest.pt === 'Rota de carregamento' && catMD.table.some(c => c[0] === 'dock'), 'rótulos e colunas novas (V4.8: destino = rota de carregamento)');
const cfMD = vm.runInContext('clientFields_(INDICATORS.missing_dispatch)', ctx);
check(cfMD.indexOf('segmentRaw') >= 0 && cfMD.indexOf('dock') < 0 && cfMD.indexOf('dockDest') < 0, 'doca é calculada no navegador a partir do 1º segmento completo', cfMD);
// Painéis (V3.9), conferidos contra uma contagem independente dos dados da planilha de 22/09.
const RP = key => catMD.rankPanels.find(p => p.key === key);
const cnt = (rows, f) => rows.reduce((m, r) => { const k = f(r); if (k !== null) m[k] = (m[k] || 0) + 1; return m; }, {});
const desc = m => Object.keys(m).map(k => [k, m[k]]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const pOver = C.rankPanel(fxRows, RP('dockOverview'));
const expOver = desc(cnt(fxRows, r => r.dock || null));
check(pOver.total === 8473 && pOver.items.length === 15 && pOver.items.map(i => i.value + '=' + i.count).join() === expOver.map(e => e[0] + '=' + e[1]).join() &&
  pOver.max.value === 'DOCA 21' && pOver.max.count === 4024 && Math.abs(pOver.max.pct - 47.4920) < 0.001 && pOver.min.value === 'DOCA 06' && pOver.min.count === 43,
  'painel "Distribuição geral por docas": todas as docas, maior/menor e % do total (igual à planilha: DOCA 21 = 4024 = 47,49%)', pOver.items.slice(0, 4));
const pShift = C.rankPanel(fxRows, DBS);
const topOf = (rows, dim, s, n) => desc(cnt(rows.filter(r => r.shift === s), r => r[dim] || null)).slice(0, n);
const expShift = ['T1', 'T2', 'T3'].map(s => topOf(fxRows, 'dock', s, 5));
const shownShift = expShift.reduce((a, g) => a + g.reduce((b, e) => b + e[1], 0), 0);
check(pShift.groups.map(g => g.shift).join() === 'T1,T2,T3' && pShift.groups.every((g, i) => g.items.map(x => x.value + '=' + x.count).join() === expShift[i].map(e => e[0] + '=' + e[1]).join()) &&
  pShift.total === shownShift && pShift.groups[2].items[0].value === 'DOCA 21' && pShift.groups[2].items[0].count === 2085 && Math.abs(pShift.groups.reduce((a, g) => a + g.pct, 0) - 100) < 1e-9,
  'painel "Docas por turno": exatamente 5 por turno (T1, T2, T3), % sobre o total exibido', pShift.groups.map(g => g.shift + ':' + g.items.map(x => x.value + '=' + x.count).join('/')));
// O painel saiu do SC GRU na V4.12.6; o cálculo (turno + destino + doca) continua conferido, como na planilha.
const pCombo = C.rankPanel(fxRows, {key: 'destDockByShift', kind: 'byShift', dim: 'dockDest', extra: 'dock', top: 5, accent: 'count', bands: 'top'});
const t3 = pCombo.groups.find(g => g.shift === 'T3').items;
check(t3.slice(0, 5).map(x => x.value + '|' + x.extra + '=' + x.count).join() === 'BRE 2|DOCA 21=2085,GRU|DOCA 14=654,RJ|DOCA 10=165,MS|DOCA 20=160,BA|DOCA 19=148' &&
  pCombo.max.value === 'BRE 2' && pCombo.max.extra === 'DOCA 21' && pCombo.max.shift === 'T3' && pCombo.items.every(x => x.pct === x.count / pCombo.total * 100),
  'painel "Turno + segmento + doca": top 5 destinos por turno com a doca (T3 igual à planilha), maior combinação', t3);
const oldRows = [{date: FX.data, shipment: 'OLD1', segment: 'BRE', shift: 'T1'}];
C.applyDocks(oldRows, catMD.docks);
check(oldRows[0].dock === '' && C.rankPanel(oldRows, RP('dockOverview')).total === 0 && C.rankPanel(oldRows, DBS).groups.length === 0,
  'dado antigo só com "BRE" (ambíguo): "Sem informação", fora dos painéis');

// (c) Pipeline completo: JMS → arquivo diário → painel e relatório com docas; filtro por doca.
const dMD = {'2026-09-19': makeDay(D19, 8)};
const codes = FX.linhas.map(l => l[0]).filter(Boolean);
dMD[D19].md = dMD[D19].md.map((r, i) => Object.assign({}, r, {threeSegmentCode: codes[(i * 37) % codes.length]}));
const cMD = freshCtx(dMD);
cMD.queueHistory(D19, D19, true);
runAll(cMD);
const dashMD = cMD.getDashboardData('missing_dispatch', {from: D19, to: D19});
const rowsMD = C.applyDocks(C.decodeDataset(dashMD.dataset), catMD.docks);
check(dashMD.dataset.fields.indexOf('segmentRaw') >= 0 && rowsMD.every(r => r.dock && r.dockDest) && rowsMD.some(r => r.dock === 'DOCA 21'), 'painel recebe o 1º segmento completo e calcula as docas');
const compMD = cMD.computeDashboard_('missing_dispatch', {from: D19, to: D19, filters: {dock: ['DOCA 21']}});
check(compMD.rows.length > 0 && compMD.rows.every(r => r.dock === 'DOCA 21') && compMD.pivots.length === 3 && compMD.pivots[0].groups[0].value === 'DOCA 21',
  'relatório: filtro por doca e tabelas dinâmicas', compMD.pivots.map(p => p.groups.length));
const diagMD = cMD.diagnosticoCompleto(D19);
check(/Docas \(1ª página do detalhe, \d+ remessas\): DOCA/.test(diagMD.texto) && /Código de três segmentos → destino → doca: "/.test(diagMD.texto) &&
  diagMD.indicadores.missing_dispatch.docas && diagMD.indicadores.sorting_error.docas && !diagMD.indicadores.missing_receipt.docas && /Próxima parada do veículo → destino → doca: "/.test(diagMD.texto),
  'diagnosticoCompleto mostra a amostra de docas (1º segmento e próxima parada)',
  diagMD.texto.split('\n').filter(l => /Docas|segmentos →|SEM DOCA/.test(l)));
cMD.UrlFetchApp.fetch = () => ({getResponseCode: () => 200, getBlob: () => cMD.Utilities.newBlob('PDF', 'application/pdf', 'x')});
const repMD = cMD.generateReport('missing_dispatch', {from: D19, to: D19}, 'xlsx');
check(repMD.ok && repMD.rows > 0, 'relatório Excel com as tabelas de docas');
// Outros indicadores não mudam.
check(!cMD.getPublicCatalog_().find(c => c.key === 'missing_receipt').docks && vm.runInContext('clientFields_(INDICATORS.missing_receipt)', cMD).indexOf('segmentRaw') < 0, 'outros indicadores intactos');

// (d) Histórico baixado antes da V3.8 é baixado de novo uma vez (para ter o 1º segmento completo).
delete cMD.__state.props.MIGRATION_V38;
cMD.STORAGE_CACHE_ = null; cMD.TAB_CACHE_ = {}; cMD.TAB_INDEX_ = {};
const nV38 = cMD.migrateToV38_();
const pendV38 = cMD.pendingJobs_();
check(nV38 === 1 && pendV38.length === 1 && pendV38[0].indicator === 'missing_dispatch' && pendV38[0].type === 'DETAIL_INIT', 'V3.8 rebaixa só o histórico da Expedição', pendV38);
check(cMD.migrateToV38_() === 0, 'migração roda uma vez só');

// ---------- 15. V3.10.1: Resultados por turno usam a taxa (%) ----------
const aggR = [{date: '2026-09-18', T1: 30, T2: 50, T3: 20, total: 100}, {date: '2026-09-19', T1: 10, T2: 20, T3: 70, total: 100}, {date: '2026-09-20', T1: 5, T2: 5, T3: 5, total: 15}];
const ratesR = [{date: '2026-09-18', totalCount: 20000}, {date: '2026-09-19', totalCount: 30000}];
const shR = s => C.aggregateShiftResults(aggR, 'day', s, '2026-09-18', '2026-09-20', ratesR);
check(Math.abs(shR('T1')[0].rate - 0.15) < 1e-9 && Math.abs(shR('T3')[1].rate - 70 / 30000 * 100) < 1e-9 && shR('T1')[2].rate === null && shR('T1')[2].count === 5,
  'taxa do turno = erros do turno ÷ volume total do dia (dia sem volume fica sem taxa)', shR('T1'));
const sumDay = ['T1', 'T2', 'T3'].reduce((a, sft) => a + shR(sft)[0].rate, 0);
check(Math.abs(sumDay - 100 / 20000 * 100) < 1e-9, 'T1 + T2 + T3 = taxa de erros do dia', sumDay);
const wk = C.aggregateShiftResults(aggR, 'week', 'T2', '2026-09-18', '2026-09-20', ratesR);
check(wk.length >= 1 && Math.abs(wk.reduce((a, p) => a + (p.rateCount || 0), 0) / wk.reduce((a, p) => a + (p.base || 0), 0) * 100 - 70 / 50000 * 100) < 1e-9,
  'no período, a taxa soma só os dias que têm volume', wk);

// ---------- 16. V3.10.2: Triagem Errada — base ofensora vazia = SP GRU ----------
const seNew = ctx.normalizeDetailRow_('sorting_error', {billcode: 'S1', dt: D19, transferCenterSendTime: D19 + ' 10:00:00', baggingNetworkName: '', wrongType: 'X'}, D19);
check(seNew.offenderBase === 'SP GRU', 'remessa nova: base ofensora vazia vira SP GRU', seNew.offenderBase);
const seOld = C.encodeDataset(['', 'SP GRU', 'DC BAU-SP', ''].map((b, i) => ({date: D19, shipment: 'S' + i, offenderBase: b})), ['date', 'shipment', 'offenderBase']);
const seB = ctx.DatasetBuilder_(['date', 'shipment', 'offenderBase'], vm.runInContext('fillEmpty_(INDICATORS.sorting_error)', ctx));
seB.addEncoded(seOld);
const seRows = C.decodeDataset(seB.build());
check(seRows.filter(r => r.offenderBase === 'SP GRU').length === 3 && !seRows.some(r => !r.offenderBase) && seB.build().dict.offenderBase.indexOf('') < 0,
  'histórico já gravado: "Sem informação" somado ao SP GRU na leitura', seRows);
const seRC = ctx.RowsCollector_(vm.runInContext('fillEmpty_(INDICATORS.sorting_error)', ctx));
seRC.addEncoded(seOld);
check(seRC.rows.filter(r => r.offenderBase === 'SP GRU').length === 3, 'relatório também soma no SP GRU');
check(Object.keys(vm.runInContext('fillEmpty_(INDICATORS.wrong_send)', ctx)).length === 0, 'outros indicadores não mudam');

// ---------- 17. V3.11: Avaria (tabela 1 + tabela 2; taxa = o número do JMS, mostrado com "%") ----------
// (a) Números do documento: 152 avarias ÷ 519.159 operados × 1.000.000 = 292,78, a "Taxa de Avaria" da tela do JMS.
check(Math.round(152 / 519159 * 1e6 * 100) / 100 === 292.78, 'taxa de avaria do JMS é por milhão');
const cfgDm = ctx.getIndicatorConfig_('damage');
// V3.38 (pedido): a Avaria passa a ser mostrada em ppm (antes, o número do JMS com "%").
check(cfgDm.goal.unit === 'ppm' && cfgDm.goal.direction === 'max' && cfgDm.goal.scale === 1e6 && !cfgDm.summary.rateFactor &&
  C.rateScale(cfgDm.goal) === 1e6 && C.rateScale({unit: 'ppm'}) === 1e6 && C.rateScale(ctx.getIndicatorConfig_('wrong_send').goal) === 100,
  'Avaria: número do JMS em ppm, meta abaixo, contas na escala do JMS (por milhão)');
// (b) Consultas iguais às do documento.
const pS = ctx.buildPayload_('damage', '2026-09-29', 1, 20, false), pD = ctx.buildPayload_('damage', '2026-09-29', 1, 100, true);
check(JSON.stringify(pS) === JSON.stringify({current: 1, size: 20, organizationCode: '30001', organizationType: 3, dateType: 1, countryId: '1', startDate: '2026-09-29', endDate: '2026-09-29'}),
  'payload do resumo = documento', pS);
check(JSON.stringify(pD) === JSON.stringify({current: 1, size: 100, agentAreaCode: '30001', type: 1, organizationType: 3, countryId: '1', statisticalStartDate: '2026-09-29', statisticalEndDate: '2026-09-29'}),
  'payload do detalhe (tabela 1) = documento', pD);
check(ctx.detailPageSize_(cfgDm) === 100, 'detalhe da avaria pede no máximo 100 por página (limite da tela)');
const hdrReg = ctx.jmsRouteHeaders_('https://gw.jtjms-br.com/servicequality/problemPiece/registrationPage', {});
check(hdrReg.Routename === 'problemPieceQuery' && decodeURIComponent(hdrReg.Routernamelist) === '服务质量>异常管理>问题件管理>问题件查询', 'cabeçalhos da tabela 2 = capturados no documento', hdrReg);
const hdrDm = ctx.jmsRouteHeaders_('https://gw.jtjms-br.com/servicequality/breakage/rate/detailBreakageRateData', {JMS_ROUTENAME_DAMAGE: 'OutroNome'});
check(hdrDm.Routename === 'OutroNome' && ctx.jmsRouteHeaders_('https://gw.jtjms-br.com/servicequality/breakage/rate/getBreakageRateData', {}).Routename === 'damageRate',
  'cabeçalhos da avaria com padrão e ajuste por propriedade');
// (c) Escolha do registro na tabela 2 (registros do documento, simplificados).
const regs = [
  {waybillNo: '888000000000101', probleTypeSubjectName: 'Pedidos.salvados.作废件', createTime: '2026-09-23 23:14:39', createByName: 'A', registrationNetworkName: 'SP GRU'},
  {waybillNo: '888000000000101', probleTypeSubjectName: 'Avaria.破损问题件', createTime: '2026-09-23 23:14:06', createByName: 'B', registrationNetworkName: 'SP GRU'},
  {waybillNo: '999000000000102', probleTypeSubjectName: 'Pedidos.salvados.作废件', createTime: '2026-09-23 23:02:18', createByName: 'C', registrationNetworkName: 'SP GRU'},
  {waybillNo: '999000000000102', probleTypeSubjectName: 'Avaria.破损问题件', createTime: '2026-09-23 23:01:48', createByName: 'D', registrationNetworkName: 'SP GRU'},
  {waybillNo: '888000000000103-003', probleTypeSubjectName: 'Avaria.破损问题件', createTime: '2026-09-24 10:00:00', createByName: 'E', registrationNetworkName: 'PA SHEIN-GRU-SP'},
  {waybillNo: '888000000000103', probleTypeSubjectName: 'Avaria.破损问题件', createTime: '2026-09-25 09:00:00', createByName: 'F', registrationNetworkName: 'SP GRU'},
  {waybillNo: '777', probleTypeSubjectName: 'Pedidos.salvados.作废件', createTime: '2026-09-25 09:00:00', createByName: 'G', registrationNetworkName: 'SP GRU'}
];
const picked = ctx.pickRegistrations_(regs, 'SP GRU');
check(picked['888000000000101'].createByName === 'B' && picked['999000000000102'].createByName === 'D' && picked['888000000000103'].createByName === 'F' && !picked['777'],
  'tabela 2: só registro de avaria, da própria base e o mais antigo; volume "-003" junta na remessa-mãe', Object.keys(picked).map(k => k + '=' + picked[k].createByName));
// (d) Sincronização completa: resumo em ppm, detalhe paginado de 100 em 100, junção com a tabela 2.
const dDm = {}; dDm[D19] = makeDay(D19, 41);
const cDm = freshCtx(dDm);
cDm.queueHistory(D19, D19, true);
runAll(cDm);
const stDm = cDm.getDayStatus_('damage', D19);
const rateDm = cDm.getRates_('damage', D19, D19)[0];
check(stDm.summary === 'COMPLETE' && stDm.details === 'COMPLETE' && rateDm.errorCount === dDm[D19].dm.length && rateDm.totalCount === dDm[D19].dmBase &&
  Math.abs(rateDm.rate - rateDm.errorCount / rateDm.totalCount * 1e6) < 0.01 && rateDm.rate > 100,
  'taxa gravada como o JMS manda (ex.: 292,78) com avarias e volume oficiais', {st: stDm, rate: rateDm});
// Taxa gravada pela V3.11.1/V3.11.2 (÷ 10.000) volta para a escala do JMS na leitura; as outras taxas não mudam.
const OLD = '2026-09-30T19:00:00.000Z', NEW = '2026-10-05T10:00:00.000Z';
check(Math.abs(cDm.legacyRate_('damage', 0.029278, 152, 519159, OLD) - 292.78) < 1e-6 && cDm.legacyRate_('damage', 292.78, 152, 519159, OLD) === 292.78 &&
  Math.abs(cDm.legacyRate_('damage', 0.029278, null, null, OLD) - 292.78) < 1e-6 && cDm.legacyRate_('damage', 0, 0, 519159, OLD) === 0 &&
  cDm.legacyRate_('wrong_send', 0.5, 5, 1000, OLD) === 0.5 && cDm.legacyRate_('damage', null) === null, 'taxa antiga da Avaria (÷ 10.000, gravada antes da V3.11.3) lida na escala do JMS');
// V3.25: taxa gravada depois da correção = o número do JMS, sem nenhuma conta por cima (mesmo longe de avarias ÷ volume).
check(cDm.legacyRate_('damage', 0.5, 152, 519159, NEW) === 0.5 && cDm.legacyRate_('damage', 658.07, 328, 564276, NEW) === 658.07 &&
  cDm.legacyRate_('damage', 0.029278, 152, 519159) === 0.029278, 'taxa da Avaria gravada pela versão atual: exatamente o 总破损率 do JMS');
cDm.appendRow_('RATES', ['damage', '2026-09-10', 0.029278, 152, 519159, '{}', new Date(Date.parse('2026-09-11T03:00:00Z'))]);
check(Math.abs(cDm.getRates_('damage', '2026-09-10', '2026-09-10')[0].rate - 292.78) < 1e-6, 'linha antiga da planilha RATES convertida');
// (as listas de cada opção de pedidos principais/filhos vão com mainSubCode e entram à parte)
const fDm = cDm.__state.fetches.filter(f => /detailBreakageRateData/.test(f.url) && f.payload.mainSubCode === undefined);
const fReg = cDm.__state.fetches.filter(f => /registrationPage/.test(f.url));
check(fDm.length === Math.ceil(dDm[D19].dm.length / 100) && fDm.every(f => f.payload.size === 100) &&
  fReg.length >= 2 && fReg.every(f => f.payload.searchType === 1 && f.payload.size === 100 && f.payload.waybillNo.split(',').length <= 100),
  'tabela 1 de 100 em 100; tabela 2 consultada pelas remessas (até 100 por consulta)', {t1: fDm.length, t2: fReg.length});
const dashDm = cDm.getDashboardData('damage', {from: D19, to: D19});
const rowsDm = C.decodeDataset(dashDm.dataset);
const byWb = {}; dDm[D19].dmReg.forEach(r => { if (/Avaria/.test(r.probleTypeSubjectName)) byWb[r.waybillNo] = byWb[r.waybillNo] || r; });
const sampleDm = rowsDm.find(r => byWb[r.shipment] && byWb[r.shipment].registrationNetworkName === 'SP GRU');
const regOf = byWb[sampleDm.shipment];
check(rowsDm.length === dDm[D19].dm.length && sampleDm.eventTime === regOf.createTime && sampleDm.login === regOf.createByName && sampleDm.station === 'SP GRU' &&
  sampleDm.shift === C.shiftOf(regOf.createTime) && sampleDm.interval === C.intervalOf(regOf.createTime) && sampleDm.regDay === regOf.createTime.slice(0, 10),
  'remessa com os dados da tabela 2: data do registro → turno, intervalo e dia; quem registrou; estação', sampleDm);
const src = dDm[D19].dm.find(r => r.waybillNo === sampleDm.shipment);
check(sampleDm.client === src.customerName && sampleDm.product === src.productSpecificationName && sampleDm.errorType === src.secondTypeName &&
  sampleDm.content === src.goodsName && Number(sampleDm.amount) === src.adjudicationAmount, 'colunas da tabela 1: cliente, especificação, tipo secundário, conteúdo, valor');
const semReg = rowsDm.filter(r => !r.eventTime);
check(semReg.length > 0 && semReg.every(r => r.shift === 'N/A' && !r.station), 'avaria sem registro na tabela 2 fica "Sem informação" no turno/estação');
check(Object.keys(dashDm.dataset.dict).indexOf('amount') >= 0 && Object.keys(dashDm.dataset.dict).indexOf('station') >= 0 && Object.keys(dashDm.dataset.dict).indexOf('regDay') >= 0,
  'painel recebe valor, estação e dia do registro');
// Local da avaria (tabela 1): principal e secundário, agrupados no painel "Local que ocorre mais Avaria".
check(sampleDm.locationMain === src.damageLocationFirstName && sampleDm.locationSub === src.damageLocationSecondName &&
  ['locationMain', 'locationSub'].every(k => Object.keys(dashDm.dataset.dict).indexOf(k) >= 0), 'local principal e secundário da avaria chegam ao painel', sampleDm);
const locP = C.rankPanel(rowsDm, cfgDm.rankPanels[0]);
const recebe = dDm[D19].dm.filter(r => r.damageLocationFirstName === 'Recebimento').length;
check(locP.kind === 'byGroup' && locP.total === rowsDm.length && locP.groups[0].count >= locP.groups[locP.groups.length - 1].count &&
  locP.groups.filter(g => g.group === 'Recebimento')[0].count === recebe &&
  locP.groups.every(g => g.items.every(it => it.group === g.group)) && Math.abs(locP.groups.reduce((a, g) => a + g.pct, 0) - 100) < 1e-9,
  'painel agrupado: local principal (faixas, maior primeiro) → local secundário (colunas), % sobre o total', locP.groups.map(g => g.group + ' ' + g.count));
check(cfgDm.filters.indexOf('product') >= 0 && ctx.getPublicCatalog_().filter(x => x.key === 'damage')[0].naLabel.text.pt === 'OUTRAS BASES',
  'filtro Especificação do produto e rótulo "OUTRAS BASES" no catálogo do painel');
check(ctx.reportValue_(cfgDm, 'shift', 'N/A') === 'OUTRAS BASES' && ctx.reportValue_(cfgDm, 'station', '') === 'OUTRAS BASES' &&
  ctx.reportValue_(cfgDm, 'client', 'N/A') !== 'OUTRAS BASES' && ctx.reportValue_(ctx.getIndicatorConfig_('wrong_send'), 'shift', 'N/A') !== 'OUTRAS BASES',
  'relatório: avaria sem registro aparece como "OUTRAS BASES" (só nos campos da tabela 2 da Avaria)');
// Dias baixados antes da V3.11.4 (sem o local): baixados de novo uma vez.
delete cDm.__state.props.MIGRATION_V3114;
const migLoc = cDm.migrateToV3114_();
check(migLoc === 1 && cDm.migrateToV3114_() === 0 && cDm.allTabRows_('JOBS').some(r => r[1] === 'DETAIL_INIT' && r[2] === 'damage' && r[5] === 'PENDING'),
  'atualização: detalhe da Avaria baixado de novo uma vez para trazer o local', migLoc);
// (e) Meta 120 ppm (V4.25; antes 90): a taxa precisa ficar ABAIXO (292,78 = fora da meta). Sem valor = "Meta não definida".
const cardsDm = C.computeCards(cfgDm, dashDm.rates, rowsDm, {}, D19, D19);
check(cfgDm.goal.value === 120 && cardsDm.rate === rateDm.rate && cardsDm.targetMet === false && C.goalMet(292.78, cfgDm.goal) === false &&
  C.goalMet(85, cfgDm.goal) === true && C.goalMet(110, cfgDm.goal) === true && C.goalMet(120.5, cfgDm.goal) === false &&
  C.goalMet(85, Object.assign({}, cfgDm.goal, {value: null})) === null,
  'meta da Avaria (120 ppm): 292,78 e 120,5 fora da meta, 110 na meta; sem valor = sem avaliação', cardsDm.targetMet);
const prDm = C.periodRate([{rate: 292.78, errorCount: 152, totalCount: 519159}, {rate: 250, errorCount: 100, totalCount: 400000}], cfgDm.goal);
check(prDm.method === 'weighted' && Math.abs(prDm.rate - 252 / 919159 * 1e6) < 1e-6, 'taxa de vários dias como o JMS = Σavarias ÷ Σvolume × 1.000.000', prDm);
const shDm = C.aggregateShiftResults([{date: D19, T1: 10, T2: 20, T3: 30, total: 60}], 'day', 'T2', D19, D19, [{date: D19, totalCount: 500000}], C.rateScale(cfgDm.goal));
check(shDm[0].rate === 40, 'Resultados por turno na escala do JMS (20 ÷ 500.000 × 1.000.000 = 40)', shDm[0]);
check(/ppm/.test(ctx.rateFormat_(cfgDm)) && ctx.rateCell_(292.78, cfgDm) === 292.78 && ctx.rateText_(292.78, cfgDm) === '292,78 ppm',
  'relatório: taxa da Avaria igual à tela do JMS, em ppm (292,78 ppm)', ctx.rateFormat_(cfgDm));
// (f) Relatório e diagnóstico.
cDm.UrlFetchApp.fetch = (() => { const f = cDm.UrlFetchApp.fetch; return (u, r) => /export\?|\/pdf/.test(String(u)) ? {getResponseCode: () => 200, getBlob: () => cDm.Utilities.newBlob('PDF', 'application/pdf', 'x')} : f(u, r); })();
const repDm = cDm.generateReport('damage', {from: D19, to: D19}, 'xlsx');
check(repDm.ok && repDm.rows === dDm[D19].dm.length, 'relatório da avaria', repDm);
const diagDm = cDm.diagnosticoCompleto(D19);
check(/■ Avaria \(damage\)/.test(diagDm.texto) && /Consulta de Pacote Problemático: \d+ de \d+ avarias/.test(diagDm.texto) && /taxa [\d.]+%? · erros/.test(diagDm.texto),
  'diagnosticoCompleto inclui a Avaria e a junção com a tabela 2', diagDm.texto.split('\n').filter(l => /Avaria|Pacote|damage/.test(l)));

// ---------- 18. V3.11.2: "não está pegando os dados da avaria" ----------
// (a) Instalação que já existia (6 indicadores com histórico) recebe a Avaria: o histórico dela entra na fila sozinho.
//     Caso real: a Avaria já rodava havia dias só com a revalidação horária (tinha 18 e 19, faltavam 13 a 17).
const daysNi = ['2026-09-13', '2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18', '2026-09-19'];
const dNi = {}; daysNi.forEach((d, i) => { dNi[d] = makeDay(d, 60 + i); });
const cNi = freshCtx(dNi, null, {DATA_START_DATE: '2026-09-13'});
cNi.queueHistory('2026-09-13', '2026-09-19', true);
runAll(cNi, 12);
const keepNi = r => r[0] !== 'damage' || cNi.dateCellIso_(r[1]) >= '2026-09-18';
['STATUS', 'RATES', 'DAYFILES', 'AGG'].forEach(key => {
  const sh = cNi.tab_(key);
  sh.data = sh.data.filter((r, i) => i === 0 || keepNi(r));
  cNi.invalidateTab_(key);
});
const shJ = cNi.tab_('JOBS');
shJ.data = shJ.data.filter((r, i) => i === 0 || r[2] !== 'damage' || cNi.dateCellIso_(r[3]) >= '2026-09-18');
cNi.invalidateTab_('JOBS');
Object.keys(cNi.__state.props).filter(k => /^HISTORY_/.test(k)).forEach(k => { delete cNi.__state.props[k]; });
check(cNi.getRates_('damage', '2026-09-13', '2026-09-19').length === 2, 'cenário: Avaria só com 18 e 19 (antes a regra dos 3 dias achava que já tinha histórico)');
cNi.syncHourly();
runAll(cNi, 12);
const ratesN = cNi.getRates_('damage', '2026-09-13', '2026-09-19');
check(ratesN.length === 7 && cNi.getDayStatus_('damage', '2026-09-13').details === 'COMPLETE' && !!cNi.__state.props.HISTORY_FILL_DAMAGE,
  'indicador novo: os dias que os outros indicadores têm e ele não tem são baixados sozinhos', ratesN.length);
const recentN = cNi.addDaysIso_(cNi.isoToday_(), -2);
const extraN = cNi.allTabRows_('JOBS').filter(r => r[2] === 'wrong_send' && cNi.dateCellIso_(r[3]) > '2026-09-19' && cNi.dateCellIso_(r[3]) < recentN);
check(extraN.length === 0 && !!cNi.__state.props.HISTORY_FILL_WRONG_SEND, 'indicadores que já tinham histórico não baixam nada a mais', extraN.length);
const nJobsN = cNi.allTabRows_('JOBS').length;
cNi.syncHourly();
check(cNi.allTabRows_('JOBS').length === nJobsN, 'o histórico do indicador novo entra na fila uma vez só');
// Fila ociosa não impede: a verificação roda antes da checagem de "fila vazia".
delete cNi.__state.props.HISTORY_FILL_DAMAGE;
const shS = cNi.tab_('STATUS');
shS.data = shS.data.filter((r, i) => i === 0 || r[0] !== 'damage' || cNi.dateCellIso_(r[1]) !== '2026-09-14');
cNi.invalidateTab_('STATUS');
cNi.setQueueHint_('IDLE');
cNi.processSyncQueue({budgetMs: 600000});
check(!!cNi.__state.props.HISTORY_FILL_DAMAGE, 'verificação do histórico roda mesmo com a fila ociosa');
// Botão manual: baixarHistoricoAvaria() (sem parâmetro, pelo ▶ Executar).
const manN = cNi.baixarHistoricoAvaria();
check(manN.dias === cNi.dateRangeIso_('2026-09-13', cNi.addDaysIso_(cNi.isoToday_(), -1)).length && manN.tarefasNaFila > 0 && manN.trabalhador.ok,
  'baixarHistoricoAvaria enfileira e processa o histórico da Avaria na hora', manN);

// Pausa e tarefas com erro deixadas pela V3.11: a atualização libera a Avaria uma vez.
cNi.setPause_('DAMAGE', 'AUTH', 'HTTP 401 em getBreakageRateData');
cNi.appendRow_('JOBS', ['j-x', 'SUMMARY', 'damage', '2026-09-10', 0, 'ERROR', 3, new Date(), new Date(), 'HTTP 401']);
delete cNi.__state.props.MIGRATION_V3112;
const migN = cNi.migrateToV3112_();
check(migN === 1 && !cNi.activePauses_().DAMAGE && cNi.allTabRows_('JOBS').some(r => r[0] === 'j-x' && r[5] === 'PENDING') && cNi.migrateToV3112_() === 0,
  'atualização: pausa da Avaria removida e tarefas com erro de volta à fila (uma vez só)', migN);

// (b) Consulta de Pacote Problemático recusada: a tabela 1 é gravada mesmo assim.
const dT2 = {}; dT2[D19] = makeDay(D19, 71);
const cT2 = freshCtx(dT2, {intercept: route => route === 'registrationPage' ? [200, {code: 500, msg: '无权限访问', data: null, fail: true}] : null});
cT2.queueHistory(D19, D19, true);
runAll(cT2);
const rowsT2 = cT2.getArchivedRange_('damage', D19, D19).rows;
check(cT2.getDayStatus_('damage', D19).details === 'COMPLETE' && rowsT2.length === dT2[D19].dm.length && rowsT2.every(r => !r.eventTime) &&
  rowsT2.some(r => r.client && r.amount) && cT2.allTabRows_('LOG').some(r => r[1] === 'WARN' && /Pacote Problemático recusada/.test(r[4])),
  'tabela 2 recusada: avarias da tabela 1 gravadas, turno/estação "Sem informação" e aviso no SYNC_LOG', cT2.getDayStatus_('damage', D19));
const diagT2 = cT2.diagnosticoCompleto(D19);
check(/Consulta de Pacote Problemático: ERRO/.test(diagT2.texto), 'diagnosticoCompleto mostra o erro da tabela 2');

// (c) Routernamelist da Avaria recusado: o sistema acha sozinho a variante aceita e passa a usá-la.
const dRt = {}; dRt[D19] = makeDay(D19, 72);
const cRt = freshCtx(dRt, {intercept: (route, h) => /BreakageRate/.test(route) && h.Routernamelist ? [401, {}] : null});
cRt.queueHistory(D19, D19, true);
runAll(cRt);
const fRt = cRt.__state.fetches.filter(f => /BreakageRate/.test(f.url));
const lastRt = fRt.slice(-3);
check(cRt.getRates_('damage', D19, D19).length === 1 && cRt.getDayStatus_('damage', D19).details === 'COMPLETE' &&
  cRt.__state.props.JMS_ROUTE_AUTO_DAMAGE === '1' && lastRt.every(f => !f.headers.Routernamelist && f.headers.Routename === 'damageRate'),
  'rota da Avaria recusada: variante sem Routernamelist aprendida (JMS_ROUTE_AUTO_DAMAGE) e usada nas consultas seguintes', cRt.__state.props.JMS_ROUTE_AUTO_DAMAGE);
check(cRt.publicPauses_().length === 0 && cRt.getDayStatus_('wrong_send', D19).details === 'COMPLETE', 'nenhuma rota pausada; os outros indicadores seguem normais');
const diagRt = cRt.diagnosticoCompleto(D19);
check(/Cabeçalho de rota: Routename "damageRate" · Routernamelist "NONE" \(variante aprendida automaticamente\)/.test(diagRt.texto), 'diagnosticoCompleto mostra o cabeçalho usado na Avaria',
  diagRt.texto.split('\n').filter(l => /Cabeçalho de rota/.test(l)));
// Propriedade do usuário manda: sem tentativas automáticas.
const cRu = freshCtx(dRt, {intercept: (route, h) => /BreakageRate/.test(route) && h.Routernamelist ? [401, {}] : null}, {JMS_ROUTENAMELIST_DAMAGE: 'X>Y'});
cRu.queueHistory(D19, D19, false);
runAll(cRu, 2);
check(!cRu.__state.props.JMS_ROUTE_AUTO_DAMAGE && cRu.__state.fetches.filter(f => /BreakageRate/.test(f.url)).every(f => f.headers.Routernamelist === 'X>Y'),
  'com JMS_ROUTENAMELIST_DAMAGE cadastrada, o sistema não troca o cabeçalho');

// ---------- 19. V3.12: docas na Expedição SC → SC (próxima parada) e no Envio Errado (1º segmento) ----------
const DPP = vm.runInContext('DOCKS_PROXIMA_PARADA', ctx), DEXP = vm.runInContext('DOCKS_EXPEDICAO', ctx);
const stopCases = {'BA FEC': ['FEC', 'DOCA 19'], 'SP BRE': ['BRE', 'DOCA 22'], 'MG CGE': ['MG', 'DOCA 09'], 'DF BSB': ['DF', 'DOCA 16'],
  'RJ SJM': ['RJ', 'DOCA 10'], 'PE JGS': ['PE', 'DOCA 15'], 'SP BAU': ['BRE 2', 'DOCA 21'], 'SP GRU': ['GRU', 'DOCA 14'], 'AM MAO': ['BRE 2', 'DOCA 21'],
  'MS CGR': ['MS', 'DOCA 20'], 'SC JOI': ['SC', 'DOCA 08'], 'GO GYN': ['GO', 'DOCA 07'], 'XX YYY': ['XX', 'SEM DOCA'], '': ['', 'SEM DOCA']};
// (V4.8: dias antes de 04/10/2026 continuam com a tabela da planilha; a tabela nova tem testes próprios no fim.)
const stopRows = C.applyDocks(Object.keys(stopCases).map(v => ({destination: v, date: D19})), DPP);
check(stopRows.every(r => r.dockDest === stopCases[r.destination][0] && r.dock === stopCases[r.destination][1]) && DPP.source === 'destination' && DPP.versions === DEXP.versions,
  'SC → SC: doca pela próxima parada (código da base; se não estiver na lista, a UF) com a mesma tabela de docas', stopRows.map(r => r.destination + '→' + r.dock));
const cSC = freshCtx({'2026-09-19': makeDay(D19, 81)});
cSC.queueHistory(D19, D19, true);
runAll(cSC);
const catSC = cSC.getPublicCatalog_().filter(x => x.key === 'sc_sc')[0], catWS = cSC.getPublicCatalog_().filter(x => x.key === 'wrong_send')[0];
const dashSC = cSC.getDashboardData('sc_sc', {from: D19, to: D19});
const rowsSC = C.applyDocks(C.decodeDataset(dashSC.dataset), catSC.docks);
// V3.15: SC → SC sem "Docas por turno"; turno + próxima parada + doca = "Horário de saída do Motorista". V4.25: o Envio Errado também sem.
check(catSC.filters.some(f => f.key === 'dock') && catSC.rankPanels.map(p => p.key).join() === 'dockOverview,stopDockByShift' &&
  catSC.rankPanels[1].title.pt === 'Horário de saída do Motorista' && !catWS.rankPanels.some(p => p.key === 'dockByShift') && rowsSC.length > 0 &&
  rowsSC.every(r => r.dock === stopCases[r.destination][1]) && dashSC.dataset.fields.indexOf('segmentRaw') < 0,
  'SC → SC: filtro e gráficos de docas; a doca sai da próxima parada já gravada (sem baixar de novo)', catSC.rankPanels.map(p => p.key));
const compSC = cSC.computeDashboard_('sc_sc', {from: D19, to: D19, filters: {dock: ['DOCA 19']}});
check(compSC.rows.length > 0 && compSC.rows.every(r => r.dock === 'DOCA 19' && /FEC|^BA /.test(r.destination)) && compSC.pivots[0].groups.length === 1,
  'SC → SC: relatório com filtro de doca e tabela dinâmica doca × próxima parada', compSC.rows.length);
const dashWS = cSC.getDashboardData('wrong_send', {from: D19, to: D19});
const rowsWS = C.applyDocks(C.decodeDataset(dashWS.dataset), catWS.docks);
check(catWS.docks.source === 'destination' && catWS.filters.some(f => f.key === 'dock') && catWS.rankPanels.length === 2 &&
  catWS.rankPanels[1].dim === 'destination' && dashWS.dataset.fields.indexOf('segmentRaw') < 0 && rowsWS.length > 0 &&
  rowsWS.every(r => r.dock === stopCases[r.destination][1]),
  'Envio Errado: doca pela próxima parada (para onde a saca foi enviada), mesma regra do SC → SC', rowsWS.slice(0, 3).map(r => r.destination + '→' + r.dock));
const compWS = cSC.computeDashboard_('wrong_send', {from: D19, to: D19, filters: {dock: ['DOCA 22']}});
check(compWS.rows.length > 0 && compWS.rows.every(r => r.dock === 'DOCA 22' && r.destination === 'SP BRE') && compWS.pivots[0].groups[0].value === 'DOCA 22',
  'Envio Errado: filtro de doca e tabela dinâmica doca × próxima parada no relatório', compWS.rows.length);
// Próxima parada já é gravada: nenhum dia precisa ser baixado de novo; a migração da V3.8 continua só na Expedição.
delete cSC.__state.props.MIGRATION_V38;
const n38 = cSC.migrateToV38_();
check(cSC.pendingJobs_().every(j => j.indicator === 'missing_dispatch') && n38 === 1, 'docas pela próxima parada não baixam o histórico de novo', n38);

// ---------- 20. V3.13: Avaria — filtro "Pedidos principais/filhos" troca a taxa e a quantidade do dia ----------
check(ctx.orderKindOf_('888002582811885') === 'main' && ctx.orderKindOf_('888002582811885-003') === 'sub' && ctx.orderKindOf_('') === 'main',
  'pedido filho = remessa com sufixo "-001"');
const catOK = ctx.getPublicCatalog_().filter(x => x.key === 'damage')[0];
check(catOK.filters[0].key === 'orderKind' && catOK.filters[0].label.pt === 'Pedidos principais/filhos' && catOK.orderKinds.values.main === 'Pedido principal' &&
  C.localizeValue('Pedido secundário', 'zh') === '子单', 'filtro "Pedidos principais/filhos" (Todos / Pedido principal / Pedido secundário)');
function okCounts(day) { const n = {main: 0, sub: 0}; day.dm.forEach(r => { n[/-\d{3}$/.test(r.waybillNo) ? 'sub' : 'main']++; }); return n; }
// (a) V3.27: principal = mainSubCode "MAIN" (captura da tela); filho descoberto ("SUB" no simulado); taxas OFICIAIS de cada opção.
const dOK = {}; dOK[D19] = makeDay(D19, 91); dOK['2026-09-18'] = makeDay('2026-09-18', 92);
const cOK = freshCtx(dOK);
cOK.queueHistory('2026-09-18', D19, true);
runAll(cOK, 12);
const mapOK = JSON.parse(cOK.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
const nOK = okCounts(dOK[D19]), subBase = Math.round(dOK[D19].dmBase * 0.12);
const mainR = cOK.getRates_('damage:main', D19, D19)[0], subR = cOK.getRates_('damage:sub', D19, D19)[0];
check(mapOK.param === 'mainSubCode' && mapOK.main === 'MAIN' && mapOK.sub === 'SUB' && mainR && subR && !mainR.estimated && !subR.estimated &&
  mainR.errorCount === nOK.main && subR.errorCount === nOK.sub && mainR.totalCount === dOK[D19].dmBase - subBase && subR.totalCount === subBase &&
  Math.abs(mainR.rate - nOK.main / (dOK[D19].dmBase - subBase) * 1e6) < 0.01,
  'códigos do filtro: mainSubCode "MAIN" (tela) = principal, "SUB" descoberto = filho; taxa oficial de cada opção, com o volume da opção', {map: mapOK, main: mainR, sub: subR});
// Payload do principal = captura da tela de 03/10 (mainSubCode "MAIN", texto); nenhum código numérico vai ao JMS.
const capMain = cOK.__state.fetches.filter(f => /getBreakageRateData/.test(f.url) && f.payload.mainSubCode === 'MAIN')[0];
const capKeys = capMain ? Object.keys(capMain.payload).sort().join(',') : '';
check(capMain && capKeys === 'countryId,current,dateType,endDate,mainSubCode,organizationCode,organizationType,size,startDate' &&
  capMain.payload.organizationCode === '30001' && capMain.payload.organizationType === 3 && capMain.payload.dateType === 1 && capMain.payload.countryId === '1' &&
  capMain.payload.startDate === capMain.payload.endDate &&
  cOK.__state.fetches.every(f => f.payload.mainSubCode === undefined || typeof f.payload.mainSubCode === 'string' && !/^\d+$/.test(f.payload.mainSubCode)),
  'payload do "Pedido principal" = captura da tela (mainSubCode "MAIN"); nenhum código numérico enviado', capMain && capMain.payload);
check(cOK.getRates_('damage:main', '2026-09-18', '2026-09-18').length === 1 && !cOK.getRates_('damage:main', '2026-09-18', '2026-09-18')[0].estimated &&
  cOK.getDayStatus_('damage:main', D19) === null, 'todos os dias com a taxa oficial de cada opção; nada de DAY_STATUS para as opções');
// (b) Painel: com UMA opção, a taxa e a quantidade do dia são as da opção; Todos = taxa de sempre.
const dashOK = cOK.getDashboardData('damage', {from: D19, to: D19});
const rowsOK = C.applyOrderKinds(C.decodeDataset(dashOK.dataset), catOK.orderKinds);
check(dashOK.rateVariants.main.length === 2 && dashOK.rateVariants.sub.length === 2 && rowsOK.filter(r => r.orderKind === 'Pedido secundário').length === nOK.sub,
  'painel recebe as taxas de cada opção e o tipo do pedido de cada remessa');
const cardsMain = cOK.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
const cardsAll = cOK.computeDashboard_('damage', {from: D19, to: D19}).cards;
check(cardsMain.rate === mainR.rate && cardsMain.currentErrors === nOK.main && cardsMain.filtered === false &&
  cardsAll.rate === cOK.getRates_('damage', D19, D19)[0].rate && cardsAll.currentErrors === dOK[D19].dm.length,
  'Pedido principal: taxa e quantidade do dia trocam (como no JMS); Todos: as de sempre', {main: [cardsMain.rate, cardsMain.currentErrors], all: [cardsAll.rate, cardsAll.currentErrors]});
const cardsBoth = cOK.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal', 'Pedido secundário']}}).cards;
check(cardsBoth.rate === cardsAll.rate, 'as duas opções marcadas = Todos');
// (c) Secundário com outro código no JMS ("CHILD"): o painel testa os candidatos e fica com o que responde como a opção.
const cInv = freshCtx(dOK, {orderKindCodes: {main: 'MAIN', sub: 'CHILD'}});
cInv.queueHistory(D19, D19, true);
runAll(cInv, 12);
const mapInv = JSON.parse(cInv.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
check(mapInv.main === 'MAIN' && mapInv.sub === 'CHILD' && cInv.getRates_('damage:sub', D19, D19)[0].errorCount === nOK.sub, 'código do secundário diferente de "SUB" descoberto', mapInv);
// Código desconhecido que o JMS responde com Todos (ignorado) nunca é aceito como o secundário.
const cUnk = freshCtx(dOK, {orderKindCodes: {main: 'MAIN', sub: 'SECONDARY'}, unknownCodeIgnored: true});
cUnk.queueHistory(D19, D19, true);
runAll(cUnk, 12);
const mapUnk = JSON.parse(cUnk.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
check(mapUnk.main === 'MAIN' && mapUnk.sub === 'SECONDARY' && cUnk.getRates_('damage:sub', D19, D19)[0].errorCount === nOK.sub,
  'candidatos que o JMS ignora (respondem igual a Todos) são pulados', mapUnk);
// (d) JMS que ignora o parâmetro: o principal é o que o JMS devolve para "MAIN" (o mesmo payload da tela); o secundário
//     fica SEM taxa (nenhum candidato respondeu como a opção; V3.25: nunca estimada) e aviso no SYNC_LOG.
const cIgn = freshCtx(dOK, {ignoreMainSub: true});
cIgn.queueHistory(D19, D19, true);
runAll(cIgn, 12);
const mapIgn = JSON.parse(cIgn.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
const fIgn = cIgn.__state.fetches.filter(f => /getBreakageRateData/.test(f.url) && f.payload.mainSubCode !== undefined);
const dashIgn = cIgn.getDashboardData('damage', {from: D19, to: D19});
const repIgn = cIgn.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido secundário']}});
const mainIgn = cIgn.getRates_('damage:main', D19, D19)[0], rawAllIgn = cIgn.fetchSummaryDay_('damage', D19);
const candIgn = fIgn.filter(f => f.payload.mainSubCode !== 'MAIN');
check(mapIgn.main === 'MAIN' && mapIgn.sub === undefined && mapIgn.subMissAt && mainIgn && mainIgn.errorCount === rawAllIgn.errorCount &&
  !cIgn.getRates_('damage:sub', D19, D19).length && !cIgn.allTabRows_('RATES').some(r => r[0] === 'damage:sub') &&
  candIgn.length === 5 && dashIgn.rateVariants.sub.length === 0 &&
  dashIgn.meta.orderKind.kinds.main === 'ok' && dashIgn.meta.orderKind.kinds.sub === 'unsupported' && repIgn.cards.rate === null && repIgn.cards.currentErrors === null &&
  cIgn.allTabRows_('LOG').filter(r => r[1] === 'WARN' && /JMS_ORDERKIND_DAMAGE/.test(r[4]) && /"main":"MAIN","sub":"<código>"/.test(r[4])).length === 1,
  'JMS sem o filtro: secundário sem taxa (nada inventado, nem a de Todos), cada candidato testado uma vez e um aviso com o que cadastrar',
  {map: mapIgn, testes: candIgn.length, rate: repIgn.cards.rate});
// Taxa estimada (V3.24) ou gravada com códigos numéricos (até a V3.26, sem "cv":3) nunca é usada.
cIgn.appendRow_('RATES', ['damage:sub', D19, 581.3, 328, 564276, JSON.stringify({estimated: true}), new Date()]);
cIgn.appendRow_('RATES', ['damage:sub', D19, 355.12, 177, 65847, JSON.stringify({official: true}), new Date()]);
cIgn.STORAGE_CACHE_ = null; cIgn.TAB_CACHE_ = {}; cIgn.TAB_INDEX_ = {};
check(!cIgn.getRates_('damage:sub', D19, D19).length && cIgn.getDashboardData('damage', {from: D19, to: D19}).rateVariants.sub.length === 0,
  'taxa estimada ou gravada com os códigos antigos ignorada (o painel mostra só a do JMS)');
// Secundário sem código: nova tentativa a cada 6 h; códigos completos não são testados de novo.
const ign = cIgn.orderKindParams_('damage');
check(cIgn.orderKindNeedsDetect_(ign) === false && cIgn.orderKindNeedsDetect_(Object.assign({}, ign, {subMissAt: new Date(Date.now() - 7 * 3600000).toISOString()})) === true &&
  cIgn.orderKindNeedsDetect_(null) === true && cIgn.orderKindNeedsDetect_({param: 'mainSubCode', main: 'MAIN', sub: 'SUB'}) === false,
  'secundário sem código: nova tentativa a cada 6 h; códigos completos não são testados de novo');
// Códigos numéricos gravados por versões antigas não valem: o principal é "MAIN".
const cNum = freshCtx(dOK, null, {JMS_ORDERKIND_DAMAGE: JSON.stringify({param: 'mainSubCode', main: 1, sub: 2, v: 2})});
const pNum = cNum.orderKindParams_('damage');
check(pNum.main === 'MAIN' && pNum.sub === undefined && cNum.orderKindParams_('damage') && cNum.orderKindNumeric_(1) && cNum.orderKindNumeric_('2') && !cNum.orderKindNumeric_('MAIN'),
  'códigos numéricos antigos ignorados (principal = "MAIN" da tela)', pNum);
// (e) Códigos cadastrados à mão (JMS_ORDERKIND_DAMAGE) valem sem teste.
const cMan = freshCtx(dOK, {orderKindCodes: {main: 'P', sub: 'F'}}, {JMS_ORDERKIND_DAMAGE: JSON.stringify({param: 'mainSubCode', main: 'P', sub: 'F'})});
cMan.queueHistory(D19, D19, true);
runAll(cMan, 12);
check(cMan.getRates_('damage:sub', D19, D19)[0].errorCount === nOK.sub && !cMan.getRates_('damage:sub', D19, D19)[0].estimated, 'códigos cadastrados à mão');
check(/Pedidos principais\/filhos: mainSubCode=MAIN \(principal\) · mainSubCode=SUB \(filho\)/.test(cOK.diagnosticoCompleto(D19).texto) &&
  /Pedidos principais\/filhos: mainSubCode=MAIN \(principal\) · filho: o JMS não respondeu/.test(cIgn.diagnosticoCompleto(D19).texto), 'diagnosticoCompleto mostra os códigos do filtro (ou o que cadastrar)');
// (f) Atualização: dias já baixados ganham as taxas de cada opção (detalhe baixado de novo uma vez).
delete cOK.__state.props.MIGRATION_V313;
const m313 = cOK.migrateToV313_();
// V4.37.1: o Extravio também tem "Pedidos principais/filhos" — 2 dias de cada painel (a migração já rodou em quem tem dados).
check(m313 === 4 && cOK.migrateToV313_() === 0, 'atualização: Avaria e Extravio baixados de novo uma vez para as taxas de cada opção', m313);

// (g) V3.18 — como na tela de 01/10: com "Pedido principal" o JMS devolve a MESMA quantidade de Todos (dia sem
//     filhos), "Qtd processada" 0 e 总破损率 0. Antes: "parâmetro ignorado" → taxa estimada para sempre.
const dNoKid = {}; dNoKid[D19] = makeDay(D19, 91);
dNoKid[D19].dm = dNoKid[D19].dm.filter(r => !/-\d{3}$/.test(r.waybillNo));
const cNoKid = freshCtx(dNoKid, {optionNoVolume: true});
cNoKid.queueHistory(D19, D19, true);
runAll(cNoKid, 12);
const mapNoKid = JSON.parse(cNoKid.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
const mainNoKid = cNoKid.getRates_('damage:main', D19, D19)[0];
const cardsNoKid = cNoKid.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
check(mapNoKid.main === 'MAIN' && mapNoKid.sub === undefined && !mapNoKid.unsupported && mainNoKid && !mainNoKid.estimated &&
  mainNoKid.rate === 0 && mainNoKid.errorCount === dNoKid[D19].dm.length && cardsNoKid.rate === 0 && cardsNoKid.currentErrors === dNoKid[D19].dm.length,
  'Pedido principal com a mesma quantidade de Todos e Qtd processada 0: código aprendido e taxa = 总破损率 do JMS (0), quantidade 328 da tela',
  {map: mapNoKid, main: mainNoKid});
// (h) Filhos sem sufixo "-001" no JMS: códigos pela soma (principal + filho = Todos) e remessas separadas pela lista do JMS.
const cPlain = freshCtx(dOK, {plainChildren: true});
cPlain.queueHistory(D19, D19, true);
runAll(cPlain, 12);
const mapPlain = JSON.parse(cPlain.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
const dashPlain = cPlain.getDashboardData('damage', {from: D19, to: D19});
const rowsPlain = C.applyOrderKinds(C.decodeDataset(dashPlain.dataset), catOK.orderKinds, dashPlain.orderKindTags);
check(mapPlain.main === 'MAIN' && mapPlain.sub === 'SUB' && rowsPlain.every(r => !/-\d{3}$/.test(r.shipment)) &&
  rowsPlain.filter(r => r.orderKind === 'Pedido secundário').length === nOK.sub && rowsPlain.filter(r => r.orderKind === 'Pedido principal').length === nOK.main,
  'filhos sem sufixo: códigos descobertos e cada remessa marcada pela lista do JMS da opção', {map: mapPlain, tags: Object.keys(dashPlain.orderKindTags || {})});
// (i) Gráficos, cartões e tabelas mudam com a opção (remessas da lista do JMS).
const repSub = cPlain.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido secundário']}});
const subRate = cPlain.getRates_('damage:sub', D19, D19)[0];
check(repSub.rows.length === nOK.sub && repSub.cards.currentErrors === subRate.errorCount && repSub.cards.rate === subRate.rate &&
  repSub.charts.filter(ch => ch.datasets && ch.datasets[0]).every(ch => (ch.total || ch.datasets[0].data.reduce((a, v) => a + v, 0)) <= nOK.sub),
  'Pedido secundário: remessas, gráficos, quantidade e taxa (总破损率) da opção');
// (j) "Sem suporte" gravado pela regra antiga (V3.13) é refeito com a regra nova.
const cOld = freshCtx(dOK, null, {JMS_ORDERKIND_DAMAGE: JSON.stringify({unsupported: true, at: '2026-09-20T10:00:00Z'})});
cOld.queueHistory(D19, D19, true);
runAll(cOld, 12);
const mapOld = JSON.parse(cOld.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
check(mapOld.main === 'MAIN' && mapOld.sub === 'SUB' && !cOld.getRates_('damage:main', D19, D19)[0].estimated, '"sem suporte" antigo refeito com a regra nova', mapOld);

// Ajudantes usados adiante (vinham das seções do Recebimento: fluxo operacional, que saíram na V4.26).
const sumQ = (rows, col) => rows.filter(r => !col || r.column === col).reduce((a, r) => a + Number(r.qty), 0);
const sameChart = (a, b) => JSON.stringify([a.labels, a.datasets[0].data, a.total]) === JSON.stringify([b.labels, b.datasets[0].data, b.total]);
const sameMap = (a, b) => ['T1', 'T2', 'T3'].every(k => (a[k] || 0) === (b[k] || 0));
const reset = c => { c.STORAGE_CACHE_ = null; c.TAB_CACHE_ = {}; c.TAB_INDEX_ = {}; };

// ---------- 22. V3.15: filtro de turno — a taxa vira a parte do turno na taxa oficial ----------
const D18 = '2026-09-18';
const cT = freshCtx(days);
cT.queueHistory('2026-09-17', D19, true);
runAll(cT);
const cfgWS = cT.getIndicatorConfig_('wrong_send');
const dT = cT.getDashboardData('wrong_send', {from: D19, to: D19});
const rowsT = C.decodeDataset(dT.dataset), r19 = dT.rates.filter(r => r.date === D19)[0], r18 = dT.rates.filter(r => r.date === D18)[0];
const a18 = dT.agg.filter(a => a.date === D18)[0];
const cardsFor = (sel, rows, rates, agg, cfg) => C.computeCards(cfg || cfgWS, rates || dT.rates, C.applyFilters(rows || rowsT, {shift: sel}), {shift: sel}, D19, D19,
  {shares: C.shiftShares(rows || rowsT, agg || dT.agg, sel), shiftRows: rows || rowsT});
const kT1 = cardsFor(['T1']), nT1 = rowsT.filter(r => r.shift === 'T1').length;
const plainT = C.computeCards(cfgWS, dT.rates, rowsT, {}, D19, D19);
check(kT1.shiftView && Math.abs(kT1.rate - r19.rate * nT1 / rowsT.length) < 1e-9 && kT1.shiftView.dayRate === r19.rate &&
  Math.abs(kT1.shiftView.share - nT1 / rowsT.length * 100) < 1e-9 && kT1.targetMet === plainT.targetMet,
  'turno T1: taxa = taxa do dia × participação do T1; meta continua avaliada no dia', {rate: kT1.rate, dia: r19.rate, share: kT1.shiftView.share});
const sum3t = ['T1', 'T2', 'T3'].reduce((a, sh) => a + cardsFor([sh]).rate, 0);
const naT = rowsT.filter(r => ['T1', 'T2', 'T3'].indexOf(r.shift) < 0).length;
check(Math.abs(sum3t - r19.rate * (rowsT.length - naT) / rowsT.length) < 1e-9 && Math.abs(cardsFor(['T1', 'T2']).rate - cardsFor(['T1']).rate - cardsFor(['T2']).rate) < 1e-9,
  'T1 + T2 + T3 = taxa do dia (remessas sem turno à parte); dois turnos = soma das partes');
check(a18 && Math.abs(kT1.prevRate - r18.rate * a18.T1 / a18.total) < 1e-9 && Math.abs(kT1.variationPp - (kT1.rate - kT1.prevRate)) < 1e-9,
  'dia anterior do turno pelos agregados por turno (o detalhe carregado é só do dia escolhido)', {prev: kT1.prevRate});
const sT1 = kT1.shifts.filter(x => x.shift === 'T1')[0], sT2 = kT1.shifts.filter(x => x.shift === 'T2')[0];
check(sT1.selected && !sT2.selected && Math.abs(sT1.pct - nT1 / rowsT.length * 100) < 1e-9 && sT2.qty === rowsT.filter(r => r.shift === 'T2').length,
  'cartões por turno mantêm a participação real de cada turno, com o filtrado marcado (antes: 100% / 0 / 0)');
check(!plainT.shiftView && plainT.rate === r19.rate && !C.computeCards(cfgWS, dT.rates, rowsT, {shift: ['T1', 'T2', 'T3']}, D19, D19, {shares: {}}).shiftView,
  'sem filtro de turno (ou os três marcados): taxa oficial de sempre');
// SC → DC: turno da expedição / do recebimento também mudam a taxa.
const cfgDC = cT.getIndicatorConfig_('sc_dc'), dDC = cT.getDashboardData('sc_dc', {from: D19, to: D19});
const rowsDC = C.decodeDataset(dDC.dataset), rDC = dDC.rates.filter(r => r.date === D19)[0], fDC = {receiptShift: ['T2']};
const selDC = C.shiftSelection(fDC), kDC = C.computeCards(cfgDC, dDC.rates, C.applyFilters(rowsDC, fDC), fDC, D19, D19, {shares: C.shiftShares(rowsDC, dDC.agg, selDC)});
const nDC = rowsDC.filter(r => r.receiptShift === 'T2').length;
check(selDC.keys.join() === 'receiptShift' && kDC.shiftView && Math.abs(kDC.rate - (100 - rDC.rate) * nDC / rowsDC.length) < 1e-9 && kDC.prevRate === null,
  'SC → DC: "Turno do recebimento" T2 = parte do T2 no fora do prazo (dia anterior sem agregado desse turno)', {rate: kDC.rate});
// V3.18: cartões T1/T2/T3 com a parte de cada turno na taxa; as partes (mais as remessas sem turno) somam a taxa do dia.
const kParts = C.computeCards(cfgWS, dT.rates, rowsT, {}, D19, D19, {partRows: rowsT, agg: dT.agg});
const sumParts = kParts.shifts.reduce((a, x) => a + x.part, 0), naShare = naT / rowsT.length;
check(kParts.shifts.every(x => Math.abs(x.part - r19.rate * rowsT.filter(r => r.shift === x.shift).length / rowsT.length) < 1e-9) &&
  Math.abs(sumParts + r19.rate * naShare - r19.rate) < 1e-9 && kParts.rate === r19.rate,
  'cartões por turno: parte de cada turno na taxa do dia (T1 + T2 + T3 + sem turno = taxa do dia)', kParts.shifts.map(x => x.part));
// No prazo (SC→SC): a parte do turno é a do fora do prazo.
const cfgSCt = cT.getIndicatorConfig_('sc_sc'), dSCt = cT.getDashboardData('sc_sc', {from: D19, to: D19});
const rowsSCt = C.decodeDataset(dSCt.dataset), rSCt = dSCt.rates.filter(r => r.date === D19)[0];
const kSCt = cardsFor(['T1'], rowsSCt, dSCt.rates, dSCt.agg, cfgSCt), nSCt = rowsSCt.filter(r => r.shift === 'T1').length;
check(kSCt.shiftView.late && Math.abs(kSCt.rate - (100 - rSCt.rate) * nSCt / rowsSCt.length) < 1e-9,
  'SC→SC (no prazo): parte do T1 = (100% − taxa do dia) × participação do T1 nos atrasos', {rate: kSCt.rate, dia: rSCt.rate});
// Período: soma das partes ÷ soma das bases.
const dTp = cT.getDashboardData('wrong_send', {from: '2026-09-17', to: D19}), rowsTp = C.decodeDataset(dTp.dataset);
const kTp = C.computeCards(cfgWS, dTp.rates, C.applyFilters(rowsTp, {shift: ['T1']}), {shift: ['T1']}, '2026-09-17', D19, {shares: C.shiftShares(rowsTp, dTp.agg, ['T1'])});
const expP = ['2026-09-17', D18, D19].reduce((o, d) => { const r = dTp.rates.filter(x => x.date === d)[0], rs = rowsTp.filter(x => x.date === d);
  // Base do dia: volume oficial quando bate com a taxa; senão, deduzida da taxa (como a taxa do período).
  const base = Math.abs(r.errorCount / r.totalCount * 100 - r.rate) <= 0.006 + r.rate * 0.002 ? r.totalCount : r.errorCount / (r.rate / 100);
  o.p += r.errorCount * rs.filter(x => x.shift === 'T1').length / rs.length; o.b += base; return o; }, {p: 0, b: 0});
check(Math.abs(kTp.rate - expP.p / expP.b * 100) < 1e-9 && kTp.shiftView.days === 3, 'período: ocorrências do turno ÷ volume oficial dos dias', {rate: kTp.rate, esperado: expP.p / expP.b * 100});
// Relatório: mesma regra.
const repTt = cT.computeDashboard_('wrong_send', {from: D19, to: D19, filters: {shift: ['T1']}});
check(repTt.cards.shiftView && Math.abs(repTt.cards.rate - kT1.rate) < 1e-9 && repTt.cards.shifts.filter(x => x.shift === 'T1')[0].selected,
  'relatório com filtro de turno: mesma taxa do turno do painel');
cT.UrlFetchApp.fetch = (() => { const f = cT.UrlFetchApp.fetch; return (u, r) => /export\?|\/pdf/.test(String(u)) ? {getResponseCode: () => 200, getBlob: () => cT.Utilities.newBlob('PDF', 'application/pdf', 'x')} : f(u, r); })();
check(cT.generateReport('wrong_send', {from: D19, to: D19, filters: {shift: ['T1']}}, 'xlsx').ok, 'relatório Excel com filtro de turno');
// Avaria: opção de pedidos + turno = taxa oficial da opção × participação do turno nas remessas da opção.
const cfgDMt = cT.getIndicatorConfig_('damage'), dDMt = cT.getDashboardData('damage', {from: D19, to: D19});
const rowsDMt = C.applyOrderKinds(C.decodeDataset(dDMt.dataset), cfgDMt.orderKinds);
if (dDMt.rateVariants && dDMt.rateVariants.main && dDMt.rateVariants.main.length) {
  const onlyMain = {orderKind: ['Pedido principal']}, mainRows = C.applyFilters(rowsDMt, onlyMain);
  const shDM = C.shiftShares(rowsDMt, dDMt.agg, ['T1'], onlyMain);
  const kDM = C.computeCards(cfgDMt, dDMt.rateVariants.main, C.applyFilters(mainRows, {shift: ['T1']}), {shift: ['T1']}, D19, D19, {shares: shDM});
  const vMain = dDMt.rateVariants.main.filter(r => r.date === D19)[0];
  check(Math.abs(kDM.rate - vMain.rate * mainRows.filter(r => r.shift === 'T1').length / mainRows.length) < 1e-9 && !shDM[D18],
    'Avaria: Pedido principal + T1 = taxa oficial da opção × participação do T1 (dia anterior sem agregado por opção)');
} else check(false, 'Avaria sem taxa por opção no teste');

// ---------- 26. V3.20.1: Avaria — taxa de cada opção = 总破损率 da tabela principal do JMS ----------
const rawMain = cOK.fetchSummaryDay_('damage', D19, {mainSubCode: 'MAIN'}).raw, rawSub = cOK.fetchSummaryDay_('damage', D19, {mainSubCode: 'SUB'}).raw;
check(rawMain.breakageRate !== rawMain.breakageRateTotal && mainR.rate === rawMain.breakageRateTotal && subR.rate === rawSub.breakageRateTotal &&
  mainR.errorCount === rawMain.breakageNumberTotal && mainR.totalCount === rawMain.operaNumber,
  'Pedido principal/secundário: taxa = 总破损率 (breakageRateTotal), quantidade = 总破损票数, volume = Qtd processada total (não a coluna "Taxa…")',
  {gravada: mainR.rate, total: rawMain.breakageRateTotal, outra: rawMain.breakageRate});
// Filhos sem sufixo "-001" E lista do JMS que ignora a opção: os dois códigos que valeram são as duas opções; principal = maior volume.
const cNs = freshCtx(dOK, {plainChildren: true, detailIgnoresOrderKind: true});
cNs.queueHistory('2026-09-18', D19, true);
runAll(cNs, 12);
const mapNs = JSON.parse(cNs.__state.props.JMS_ORDERKIND_DAMAGE || '{}'), subNs = cNs.getRates_('damage:sub', D19, D19)[0];
check(mapNs.main === 'MAIN' && mapNs.sub === 'SUB' && subNs && !subNs.estimated && subNs.rate === rawSub.breakageRateTotal,
  'sem sufixo e com a lista ignorando a opção: principal e secundário descobertos pelo volume (taxa do secundário oficial)', {mapNs, subNs});
// Códigos numéricos gravados por versão anterior (1/2, trocados): ignorados — principal "MAIN" da tela, secundário descoberto.
const cSw = freshCtx(dOK, null, {JMS_ORDERKIND_DAMAGE: JSON.stringify({param: 'mainSubCode', main: 2, sub: 1, v: 2})});
cSw.queueHistory('2026-09-18', D19, true);
runAll(cSw, 12);
const mapSw = JSON.parse(cSw.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
check(mapSw.main === 'MAIN' && mapSw.sub === 'SUB' && cSw.getRates_('damage:main', D19, D19)[0].rate === rawMain.breakageRateTotal &&
  cSw.getRates_('damage:sub', '2026-09-18', '2026-09-18')[0].totalCount < cSw.getRates_('damage:main', '2026-09-18', '2026-09-18')[0].totalCount &&
  cSw.__state.fetches.every(f => f.payload.mainSubCode === undefined || typeof f.payload.mainSubCode === 'string'),
  'códigos numéricos antigos: nunca enviados; principal da tela e secundário descoberto em todos os dias', mapSw);
// Atualização: "sem suporte" refeito e todos os dias da Avaria consultam a taxa de cada opção de novo (uma vez).
const cUp = freshCtx(dOK, null, {JMS_ORDERKIND_DAMAGE: JSON.stringify({unsupported: true, v: 2, date: D19})});
cUp.queueHistory('2026-09-18', D19, true);
runAll(cUp, 12);
const estUp = cUp.getRates_('damage:sub', D19, D19)[0];
delete cUp.__state.props.MIGRATION_V3201;
reset(cUp); cUp.invalidateProps_();
const nUp = cUp.migrateToV3201_(), nUp2 = cUp.migrateToV3201_();
runAll(cUp, 12);
reset(cUp);
const mapUp = JSON.parse(cUp.__state.props.JMS_ORDERKIND_DAMAGE || '{}'), subUp = cUp.getRates_('damage:sub', D19, D19)[0];
// V4.37.1: + os 2 dias do Extravio (também com "Pedidos principais/filhos").
check(nUp === 4 && nUp2 === 0 && mapUp.main === 'MAIN' && mapUp.sub === 'SUB' && subUp && !subUp.estimated && subUp.rate === rawSub.breakageRateTotal &&
  estUp && !estUp.estimated,
  'atualização: "sem suporte" refeito no resumo (sem esperar o detalhe) e a taxa oficial de cada opção em todos os dias', {nUp, mapUp, subUp});


// ---------- V3.23: Fluxo de Lotes (sacas e destinos fictícios) ----------
{
  const lfDays = () => ({'2026-09-18': makeDay('2026-09-18', 23), [D19]: makeDay(D19, 37)});
  const truthL = L => {
    const eco = L.filter(b => b.isLoopPag === 'Y'), sumQ = l => l.reduce((a, b) => a + b.packageQty, 0), sh = {T1: 0, T2: 0, T3: 0};
    L.forEach(b => { sh[ctx.JTCore_.shiftOf(b.scanDateTime)]++; });
    return {n: L.length, eco: eco.length, items: sumQ(L), ecoItems: sumQ(eco), arr: L.filter(b => b.portName === '进港').length,
      dep: L.filter(b => b.portName === '出港').length, arrItems: sumQ(L.filter(b => b.portName === '进港')), sh: sh};
  };
  const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.006;

  // 1. Payloads iguais à captura; 100 linhas por página; sem cabeçalho de rota.
  const cP = freshCtx(lfDays());
  const pS = cP.buildPayload_('lot_flow', D19, 1, 20, false), pD = cP.buildPayload_('lot_flow', D19, 2, 100, true);
  check(Object.keys(pS).sort().join() === 'countryId,current,endTime,queryType,size,startTime,totalType' && pS.totalType === 'center' && pS.queryType === 'days' &&
    pS.startTime === D19 + ' 00:00:00' && pS.endTime === D19 + ' 23:59:59' && pS.countryId === '1', 'Lotes: payload do resumo igual à captura', pS);
  check(Object.keys(pD).sort().join() === 'countryId,current,detailType,endTime,proxyAreaCode,proxyAreaName,proxySiteCode,proxySiteName,size,startTime' &&
    pD.detailType === 'packageSum' && pD.proxySiteCode === '30001' && pD.proxySiteName === 'SP GRU' && pD.proxyAreaCode === '370000' && pD.proxyAreaName === 'SPE' &&
    pD.current === 2 && cP.detailPageSize_(cP.getIndicatorConfig_('lot_flow')) === 100,
    'Lotes: payload da lista "Total de pacotes construídos" igual à captura, até 100 por página', pD);
  const hL = cP.jmsHeaders_('https://gw.jtjms-br.com/businessindicator/bigdataReport/detail/sdploopbagBuildbagDetail');
  // V4.21.4: cabeçalhos capturados no DevTools (tela /app/crisbiIndex/CirculationBagReport) — Routename e Routernamelist codificado.
  const LOTS_LIST_ENC = '%E6%99%BA%E8%83%BD%E8%AE%BE%E5%A4%87%3E%E7%8E%AF%E4%BF%9D%E7%89%A9%E6%96%99%3E%E7%BB%9F%E8%AE%A1%E6%8A%A5%E8%A1%A8%3E' +
    '%E5%BE%AA%E7%8E%AF%E5%BB%BA%E5%8C%85%E7%BB%9F%E8%AE%A1';
  check(hL.AuthToken === 'FAKE' && hL.Routename === 'CirculationBagReport|crisbiIndex' && hL.Routernamelist === LOTS_LIST_ENC,
    'Lotes: Routename e Routernamelist iguais aos da tela do JMS (captura do DevTools)', hL);
  // JMS que exige os dois cabeçalhos como a tela (HTTP 403 sem eles): consulta de primeira, nada a aprender, nada pausado.
  const want403 = h => h.Routename === 'CirculationBagReport|crisbiIndex' && h.Routernamelist === LOTS_LIST_ENC;
  const cL403 = freshCtx(lfDays(), {intercept: (route, h) => /sdploopbagBuildbag/.test(route) && !want403(h) ? [403, {}] : null});
  cL403.queueHistory(D19, D19, true);
  runAll(cL403, 12);
  const fL403 = cL403.__state.fetches.filter(f => /sdploopbagBuildbag/.test(f.url));
  check(cL403.getRateDay_('lot_flow', D19) && cL403.getDayStatus_('lot_flow', D19).details === 'COMPLETE' && fL403.every(f => want403(f.headers)) &&
    !cL403.__state.props.JMS_ROUTE_AUTO_LOTS && !cL403.publicPauses_().some(p => p.route === 'LOTS'),
    'Lotes: com os cabeçalhos da tela o JMS responde de primeira (antes: HTTP 403)', {auto: cL403.__state.props.JMS_ROUTE_AUTO_LOTS, n: fL403.length});
  // JMS que recusa o Routernamelist (só o Routename): o painel acha sozinho a variante sem a lista e segue.
  const cLn = freshCtx(lfDays(), {intercept: (route, h) => /sdploopbagBuildbag/.test(route) && h.Routernamelist ? [403, {}] : null});
  cLn.queueHistory(D19, D19, true);
  runAll(cLn, 12);
  check(cLn.getDayStatus_('lot_flow', D19).details === 'COMPLETE' && cLn.__state.props.JMS_ROUTE_AUTO_LOTS === '1',
    'Lotes: Routernamelist recusado — a variante só com o Routename é aprendida (JMS_ROUTE_AUTO_LOTS)', cLn.__state.props.JMS_ROUTE_AUTO_LOTS);
  // V4.21.4: a variante aprendida na V4.21.3 é esquecida uma vez (a ordem das variantes mudou).
  cLn.__state.props.JMS_ROUTE_AUTO_LOTS = '3';
  delete cLn.__state.props.MIGRATION_V4214;
  check(cLn.migrateToV4214_() === 1 && !cLn.__state.props.JMS_ROUTE_AUTO_LOTS && cLn.migrateToV4214_() === 0,
    'Lotes: variante aprendida antes da V4.21.4 esquecida uma vez');
  check(!cP.isHeavyJob_({type: 'DETAIL_INIT', indicator: 'lot_flow'}), 'Lotes: tarefa leve (sem teto diário)');

  // 2. Dia completo: cartões do resumo ("o restante" calculado), uma linha por saca, Entrada/Saída de porto e turnos.
  const dA = lfDays(), cA = freshCtx(dA);
  cA.queueHistory('2026-09-18', D19, true);
  runAll(cA, 12);
  const rA = cA.getRateDay_('lot_flow', D19), tA = truthL(dA[D19].lt), m = rA.metrics;
  check(m.packageSum === tA.n && m.loopSum === tA.eco && m.noloopSum === tA.n - tA.eco && m.waybillSum === tA.items && m.loopWaybillSum === tA.ecoItems &&
    near(m.loopRate, tA.eco / tA.n * 100) && near(m.noloopRate, 100 - m.loopRate) && m.noloopWaybillSum === tA.items - tA.ecoItems &&
    near(m.loopWaybillRate, tA.ecoItems / tA.items * 100) && near(m.noloopWaybillRate, 100 - m.loopWaybillRate) && rA.rate === m.loopRate && rA.errorCount === m.noloopSum,
    'Lotes: cartões = colunas do resumo; não ecológicas = total − ecológicas e 100% − taxa ("o restante")', m);
  const cfgL = cA.getIndicatorConfig_('lot_flow'), rowsA = cA.getArchivedRange_('lot_flow', D19, D19).rows;
  cA.JTCore_.setColumnSets(cfgL.columnSets);
  const qL = f => rowsA.filter(f).reduce((a, r) => a + Number(r.qty || 1), 0), cm = (col, r) => cA.JTCore_.colMatch(col, r.column);
  check(qL(r => cm('Sacas criadas', r)) === tA.n && qL(r => cm('Sacas ecológicas', r)) === tA.eco && qL(r => cm('Sacas não ecológicas', r)) === tA.n - tA.eco &&
    qL(r => r.port === 'Entrada') === tA.arr && qL(r => r.port === 'Saída de porto') === tA.dep && ['T1', 'T2', 'T3'].every(s => qL(r => r.shift === s) === tA.sh[s]) &&
    rowsA.every(r => r.packType === 'Saco normal' && r.lot && (r.sackType === 'Ecológica') === (r.column === 'Ecológica')) &&
    cA.getDayStatus_('lot_flow', D19).details === 'COMPLETE',
    'Lotes: uma linha por saca; ecológica pelo isLoopPag; 进港 = Entrada, 出港 = Saída de porto (V4.18, nomes da tela); turno pelo tempo de ensacamento', {rows: rowsA.length});
  const fL = cA.__state.fetches.filter(f => /sdploopbagBuildbagDetail/.test(f.url));
  check(fL.length > 0 && fL.every(f => f.payload.size <= 100 && f.payload.detailType === 'packageSum' && f.payload.proxySiteCode === '30001'),
    'Lotes: só a lista "Total de pacotes construídos" é baixada (a ecológica sai da coluna Saca), páginas de até 100', fL.length);
  const agL = n => cA.getAgg_('lot_flow:' + n, D19, D19)[0] || {};
  check(agL('Sacas criadas').total === tA.n && agL('Sacas criadas').T1 === tA.sh.T1 && agL('Sacas ecológicas').total === tA.eco &&
    agL('Sacas não ecológicas').total === tA.n - tA.eco,
    'Lotes: turnos de cada lista por dia (aba AGG, dia anterior dos cartões de turno)', agL('Sacas criadas'));

  // 3. Painel: gráficos de lotes com mais pacotes (soma dos itens), catálogo e período grande.
  const dashL = cA.getDashboardData('lot_flow', {from: D19, to: D19});
  const rowsD = cA.JTCore_.decodeDataset(dashL.dataset), chDef = k => cfgL.charts.filter(c => c.key === k)[0];
  // V4.20: o gráfico dos números das sacas saiu; a soma das remessas fica em sumDefs (remessas por turno, cartões com filtro).
  const sumDef = cfgL.sumDefs[0], chPort = cA.JTCore_.buildChart(chDef('ports'), rowsD, {});
  const chTop = cA.JTCore_.buildChart(sumDef, rowsD, {});
  const chEco = cA.JTCore_.buildChart(sumDef, cA.JTCore_.applyFilters(rowsD, {sackType: ['Ecológica']}), {});
  const chNon = cA.JTCore_.buildChart(sumDef, cA.JTCore_.applyFilters(rowsD, {sackType: ['Não ecológica']}), {});
  check(chTop.total === tA.items && chEco.total === tA.ecoItems && !chDef('topLots') &&
    chNon.total === tA.items - tA.ecoItems && chPort.labels.join() === (tA.dep >= tA.arr ? 'Saída de porto,Entrada' : 'Entrada,Saída de porto') &&
    !dashL.summary && !hasDate(dashL),
    'Lotes: remessas dentro das sacas (as duas juntas; com o filtro, só a escolhida); entrada/saída', {total: chTop.total, items: tA.items});
  const byDest = {};
  rowsD.forEach(r => { if (cA.JTCore_.colMatch('Sacas criadas', r.column)) byDest[r.destination] = (byDest[r.destination] || 0) + Number(r.qty || 1); });
  const topDestT = Object.keys(byDest).filter(k => k !== 'N/A').sort((a, b) => byDest[b] - byDest[a])[0];
  const chDest = cA.JTCore_.buildChart(chDef('topDest'), rowsD, {});
  check(chDest.labels[0] === topDestT && chDest.datasets[0].data[0] === byDest[topDestT] && chDest.labels.length <= 10,
    'Lotes: gráfico "Destinos com maior envio" (sacas por destino de desembalagem)', {g: chDest.labels.slice(0, 3), topDestT});
  const catL = cA.getPublicCatalog_().filter(x => x.key === 'lot_flow')[0];
  // V4.18 (PDF "desenvolvendo dashboard de criação de lotes"): filtros, cartões e gráficos do pedido, na ordem dele.
  const cardsL = catL.metricPanels[0].metrics.filter(x => x.card !== false).map(x => x.key);
  check(catL && catL.name.pt === 'Criação de Lotes' && catL.filters.map(f => f.key).join() === 'sackType,port,lot,destination,shift' &&
    catL.filters.map(f => f.label.pt).join() === 'Tipo de sacas,Tipo de entrada e saída,Número dos lotes,Destinos,Turnos' &&
    catL.charts.map(x => x.key).join() === 'shiftPie,mDaily,ports,sackTypes,topDest,ecoWrong,ecoWrongShift,ecoRight' && catL.tables.length === 1 && catL.tables[0].column === 'Sacas criadas' &&
    !(catL.detailCards || []).length && catL.heroMetric.sub === 'waybillSum' && catL.prevCard && catL.prevCard.sub === 'waybillSum' &&
    cardsL.join() === 'packageSum,loopRate,noloopRate,loopSum,noloopSum' &&
    catL.metricPanels[0].metrics.filter(x => x.subMetric).map(x => x.subMetric.key).join() === 'loopWaybillSum,noloopWaybillSum' &&
    catL.metricPanels[1].metrics.every(x => x.card === false) && catL.shiftCardsByColumn.split.length === 2,
    'Lotes: catálogo do pedido — filtros (tipo de sacas, entrada/saída, lotes, destinos, turnos), cartões com as remessas embaixo e 8 gráficos',
    {f: catL.filters.map(f => f.key), ch: catL.charts.map(x => x.key), cards: cardsL});
  const both = tA.items + truthL(dA['2026-09-18'].lt).items, arrBoth = tA.arrItems + truthL(dA['2026-09-18'].lt).arrItems;
  cA.__state.props.GROUPED_CLIENT_ROWS = '10';
  const dS = cA.getDashboardData('lot_flow', {from: '2026-09-18', to: D19, filters: {}});
  const dSf = cA.getDashboardData('lot_flow', {from: '2026-09-18', to: D19, filters: {port: ['Entrada']}});
  delete cA.__state.props.GROUPED_CLIENT_ROWS;
  const mS = cA.JTCore_.marginalsByDim(dS.summary.marginals), mSf = cA.JTCore_.marginalsByDim(dSf.summary.marginals);
  const chS = cA.JTCore_.buildChart(sumDef, cA.JTCore_.summaryChartRows(sumDef, mS, {}), {});
  const chSf = cA.JTCore_.buildChart(sumDef, cA.JTCore_.summaryChartRows(sumDef, mSf, {port: ['Entrada']}), {});
  check(dS.summary && chS.total === both,
    'Lotes: período grande (totais no servidor) com a soma das remessas (sumDefs, sem gráfico próprio)', {total: chS.total, both});
  // Sacas ecológicas: os destinos do JMS falso estão fora da lista do comunicado → todas "enviadas incorretamente".
  const ecoBoth = tA.eco + truthL(dA['2026-09-18'].lt).eco;
  const chWS = cA.JTCore_.buildChart(chDef('ecoWrong'), cA.JTCore_.summaryChartRows(chDef('ecoWrong'), mS, {}), {});
  const chRS = cA.JTCore_.buildChart(chDef('ecoRight'), cA.JTCore_.summaryChartRows(chDef('ecoRight'), mS, {}), {});
  check(chWS.total === ecoBoth && chRS.total === 0, 'Lotes: período grande — sacas ecológicas por destino autorizado ou não', {w: chWS.total, r: chRS.total, ecoBoth});
  const chTS = cA.JTCore_.buildChart(chDef('ecoWrongShift'), cA.JTCore_.summaryChartRows(chDef('ecoWrongShift'), mS, {}), {});
  check(chTS.total === ecoBoth && chTS.labels.slice(0, 3).join() === 'T1,T2,T3' && chTS.datasets[0].data.reduce((a, v) => a + v, 0) === ecoBoth,
    'Lotes: período grande — turnos que enviaram sacas ecológicas incorretamente (totais no servidor)', {t: chTS.total, l: chTS.labels, d: chTS.datasets[0].data, ecoBoth});
  check(dSf.summary && chSf.total === arrBoth, 'Lotes: período grande com filtro de Entrada/Saída aplicado no servidor', {total: chSf.total, arrBoth});

  // 3a. V4.20 (pedido): destinos das sacas ecológicas (vermelhas com chip) pela lista do comunicado "Envio de sacas vermelhas com
  // chip": corretas = SC/DC da lista ("DC VCP-SP" = "DC VCP"; maiúsculas e hífens não contam); incorretas = fora dela. Só as
  // ecológicas; sem destino não conta.
  // Uma linha por saca (número fictício): [tipo, destino, quantas sacas].
  const ecoRows = [];
  [['Ecológica', 'DC VCP-SP', 1], ['Ecológica', 'dc itj 001-pr', 1], ['Ecológica', 'SP GRU', 2], ['Ecológica', 'JND-SP', 1],
    ['Ecológica', 'RT ALFA', 3], ['Ecológica', 'DC FICTICIO-AL', 1], ['Ecológica', 'N/A', 4], ['Ecológica', 'DC GRU 02-SP', 1],
    ['Não ecológica', 'RT ALFA', 9], ['Não ecológica', 'SP GRU', 9]].forEach(([col, dest, n]) => {
    for (let i = 0; i < n; i++) ecoRows.push({column: col, destination: dest, shipment: 'BRFICECO' + ecoRows.length, qty: 1});
  });
  const chW = cA.JTCore_.buildChart(chDef('ecoWrong'), ecoRows, {}), chR = cA.JTCore_.buildChart(chDef('ecoRight'), ecoRows, {});
  check(chW.total === 5 && chW.labels[0] === 'RT ALFA' && chW.labels.indexOf('DC GRU 02-SP') >= 0 && chW.labels.indexOf('N/A') < 0 &&
    chR.total === 5 && chR.labels[0] === 'SP GRU' && ['DC VCP-SP', 'dc itj 001-pr', 'JND-SP'].every(x => chR.labels.indexOf(x) >= 0) &&
    chDef('ecoWrong').title.pt === 'Sacas ecológicas enviadas incorretamente' && chDef('ecoRight').title.pt === 'Destinos que receberam as sacas ecológicas corretamente',
    'Lotes: sacas ecológicas enviadas incorretamente / corretamente pela lista de SCs e DCs do comunicado', {w: chW.labels, r: chR.labels, tw: chW.total, tr: chR.total});
  // V4.21.6 (pedido): turnos que enviaram errado as sacas ecológicas — só as ecológicas com destino fora da lista, por turno.
  // [tipo, destino, turno, quantas sacas]
  const shRows = [];
  [['Ecológica', 'RT ALFA', 'T1', 2], ['Ecológica', 'DC FICTICIO-AL', 'T3', 1], ['Ecológica', 'DC VCP-SP', 'T2', 4], ['Ecológica', 'N/A', 'T2', 3],
    ['Não ecológica', 'RT ALFA', 'T2', 5], ['Ecológica', 'RT ALFA', 'T3', 1]].forEach(([col, dest, sh, n]) => {
    for (let i = 0; i < n; i++) shRows.push({date: D19, column: col, sackType: col, destination: dest, shift: sh, lot: 'BRFICSH' + shRows.length, shipment: 'BRFICSH' + shRows.length, qty: 1});
  });
  const chT = cA.JTCore_.buildChart(chDef('ecoWrongShift'), shRows, {});
  const sumView = f => { const sk = cA.GroupSummarySink_(cfgL, f, 10); sk.addRows(JSON.parse(JSON.stringify(shRows))); return cA.groupSummaryView_(cfgL, sk.build(), f).charts.filter(c => c.key === 'ecoWrongShift')[0]; };
  const chTS0 = sumView({}), chTS1 = sumView({shift: ['T1']}), chTSd = sumView({destination: ['DC FICTICIO-AL']});
  check(chT.total === 4 && chT.labels.join() === 'T1,T2,T3' && chT.datasets[0].data.join() === '2,0,2' && chT.type === 'bar' &&
    chTS0.datasets[0].data.join() === '2,0,2' && chTS1.datasets[0].data.join() === '2,0,0' && chTSd.datasets[0].data.join() === '0,0,1' &&
    chDef('ecoWrongShift').title.pt === 'Turnos que enviaram sacas ecológicas incorretamente',
    'Lotes: gráfico dos turnos que enviaram sacas ecológicas incorretamente (destino fora do comunicado; sem destino e não ecológica não contam)',
    {t: chT.datasets[0].data, s0: chTS0.datasets[0].data, s1: chTS1.datasets[0].data, sd: chTSd.datasets[0].data});

  // 3b. V4.18: dias baixados antes (gravados como "Partida"/"Chegada") aparecem com os nomes da tela, na leitura normal e no
  // resumo de período grande, sem baixar de novo.
  const oldRows = [{date: D19, column: 'Ecológica', sackType: 'Ecológica', lot: 'BRFICVELHA1', port: 'Partida', shift: 'T1', items: 5, qty: 1},
    {date: D19, column: 'Não ecológica', sackType: 'Não ecológica', lot: 'BRFICVELHA2', port: 'Chegada', shift: 'T2', items: 7, qty: 1}];
  const alRows = cA.JTCore_.applyAliases(JSON.parse(JSON.stringify(oldRows)), cfgL.valueAliases);
  const sinkA = cA.GroupSummarySink_(cfgL, {port: ['Saída de porto']}, 10);
  sinkA.addRows(JSON.parse(JSON.stringify(oldRows)));
  const viewA = cA.groupSummaryView_(cfgL, sinkA.build(), {port: ['Saída de porto']});
  const portsA = (viewA.byDim.port || []).map(x => x.port);
  check(alRows.map(r => r.port).join() === 'Saída de porto,Entrada' && portsA.indexOf('Partida') < 0 && portsA.indexOf('Saída de porto') >= 0 &&
    viewA.top.every(r => r.port !== 'Partida' && r.port !== 'Chegada'),
    'Lotes: "Partida"/"Chegada" dos dias antigos viram "Saída de porto"/"Entrada" na leitura e no resumo de período grande', {alRows, portsA});

  // 4. Resumo com a linha de outra base: o painel usa a nossa (30001).
  const cO = freshCtx(lfDays(), {lotOtherSite: true});
  cO.runSummaryJob_({type: 'SUMMARY', indicator: 'lot_flow', date: D19});
  check(cO.getRateDay_('lot_flow', D19).metrics.packageSum === tA.n, 'Lotes: resumo com várias bases → só a linha da nossa base');

  // 5. Proteção: o JMS ignorando a base na lista (sacas de todas as bases) não é gravado.
  const cX = freshCtx(lfDays(), {intercept: (route, h, body) => { if (route === 'sdploopbagBuildbagDetail') body.proxySiteCode = ''; return null; }});
  cX.queueHistory(D19, D19, true);
  runAll(cX, 6);
  const stX = cX.getDayStatus_('lot_flow', D19);
  check(stX.details !== 'COMPLETE' && /sem filtro/.test(stX.error || '') && !cX.getArchivedRange_('lot_flow', D19, D19).rows.length,
    'Lotes: lista sem o filtro da base bloqueada (nada gravado)', stX);
  let otherErr = '';
  try { cP.normalizeRecords_('lot_flow', D19, [{packageCode: 'BRTESTE1', proxySiteName: 'OUTRA BASE FICTICIA', isLoopPag: 'Y', packageQty: 3}], 'packageSum'); }
  catch (e) { otherErr = e.message; }
  const okSite = cP.normalizeRecords_('lot_flow', D19, [{packageCode: 'BRTESTE2', proxySiteName: ' sp  gru ', isLoopPag: 'N', portName: '进港', packageQty: 4,
    scanDateTime: D19 + ' 07:10:00'}], 'packageSum');
  check(/sem filtro/.test(otherErr) && okSite.length === 1 && okSite[0].column === 'Não ecológica' && okSite[0].port === 'Entrada' && okSite[0].shift === 'T1',
    'Lotes: saca de outra base na lista bloqueia a importação (hoje também)', otherErr);

  // 6. Hoje: lista nova no máximo de hora em hora (Google Workspace) ou a cada 3 h (conta Gmail: cota de 90 min/dia).
  const TODAY = ctx.isoToday_();
  [['workspace', 61, 1], ['gmail', 61, 0], ['gmail', 181, 1]].forEach(([plan, mins, want]) => {
    const dH = {[TODAY]: makeDay(TODAY, 41)};
    const cH = freshCtx(dH, null, {DATA_START_DATE: TODAY, COTA_GOOGLE: plan});
    cH.queueHistory(TODAY, TODAY, true);
    runAll(cH, 8);
    const n0 = cH.getArchivedRange_('lot_flow', TODAY, TODAY).rows.length;
    dH[TODAY].lt = dH[TODAY].lt.concat(dH[TODAY].lt.slice(0, 3).map((b, i) => Object.assign({}, b, {packageCode: b.packageCode + 'N' + i})));
    reset(cH);
    const pendH = () => cH.pendingJobs_().some(j => j.type === 'DETAIL_INIT' && j.indicator === 'lot_flow' && j.date === TODAY);
    cH.runSummaryJob_({type: 'SUMMARY', indicator: 'lot_flow', date: TODAY});
    reset(cH);
    const before = pendH();
    const realNowH = vm.runInContext('Date.now', cH);
    vm.runInContext('Date', cH).now = () => realNowH() + mins * 60000;
    cH.runSummaryJob_({type: 'SUMMARY', indicator: 'lot_flow', date: TODAY});
    reset(cH);
    const after = pendH();
    vm.runInContext('Date', cH).now = realNowH;
    check(n0 === dH[TODAY].lt.length - 3 && !before && after === !!want && cH.getRateDay_('lot_flow', TODAY).metrics.packageSum === dH[TODAY].lt.length,
      'Lotes: hoje, cartões do resumo de hora em hora; lista nova ' + (want ? 'depois de ' : 'ainda não com ') + mins + ' min (' + plan + ')', {n0, before, after});
  });

  // 6b. Conta Gmail: resumo dos Lotes de hoje a cada 3 h; ontem e anteontem uma vez por dia (3h). Workspace: toda hora.
  const lotJobsAt = (plan, hour) => {
    const c = freshCtx(lfDays(), null, {COTA_GOOGLE: plan});
    c.hourNow_ = () => hour;
    c.queueRecentRefresh_();
    reset(c);
    const js = c.pendingJobs_().filter(j => j.type === 'SUMMARY');
    return {lots: js.filter(j => j.indicator === 'lot_flow').map(j => j.date).sort().join()};
  };
  const T0 = ctx.isoToday_(), T1 = ctx.addDaysIso_(T0, -1), T2 = ctx.addDaysIso_(T0, -2);
  const gm4 = lotJobsAt('gmail', 4), gm6 = lotJobsAt('gmail', 6), gm3 = lotJobsAt('gmail', 12), ws4 = lotJobsAt('workspace', 4);
  // V3.26: o Fluxo de Lotes segue a regra dos outros painéis (antes, na conta Gmail, ontem só às 3h e hoje a cada 3 h).
  // Conta Gmail: hoje e ontem toda hora; anteontem a cada 6 h (às 4h, só hoje e ontem; às 6h e 12h, os três).
  check(gm4.lots === [T1, T0].join() && gm6.lots === [T2, T1, T0].join() && gm3.lots === [T2, T1, T0].join() && ws4.lots === [T2, T1, T0].join(),
    'Lotes: ontem e hoje consultados de hora em hora também na conta Gmail (como os outros painéis)', {gm4, gm6, gm3, ws4});

  // 6c. V3.26: o cartão mostra quando o número foi consultado no JMS; o diagnóstico compara o JMS de agora com o gravado.
  const dashSync = cA.getDashboardData('lot_flow', {from: D19, to: D19});
  const rSync = dashSync.rates.filter(r => r.date === D19)[0];
  check(rSync && rSync.syncedAt && rSync.metrics.packageSum === tA.n, 'Lotes: o painel recebe a hora da consulta ao JMS de cada dia', rSync && rSync.syncedAt);
  const dgSame = cA.diagnosticarLotes(D19);
  dA[D19].lt = dA[D19].lt.concat(dA[D19].lt.slice(0, 4).map((b, i) => Object.assign({}, b, {packageCode: b.packageCode + 'Z' + i})));
  const dgDiff = cA.diagnosticarLotes(D19);
  check(/Painel \(cartão "Quantidade de sacas criadas"\): [\d.]+ sacas, consultado no JMS em .* ✓ igual ao JMS agora/.test(dgSame.texto) &&
    new RegExp('✗ JMS agora: ' + (tA.n + 4)).test(dgDiff.texto) && dgDiff.painel.packageSum === tA.n,
    'diagnosticarLotes: número do painel (e a hora da consulta) ao lado do JMS de agora', dgDiff.texto);
  dA[D19].lt = dA[D19].lt.slice(0, tA.n);

  // 7. diagnosticarLotes(): resumo, lista, contas da lista inteira × resumo, sem número de saca.
  const dg = cA.diagnosticarLotes(D19);
  check(/Criação de Lotes/.test(dg.texto) && dg.lista.total === tA.n && dg.listaInteira.ecologicas === tA.eco && dg.listaInteira.pacotes === tA.items &&
    dg.listaInteira.entrada === tA.arr && /isLoopPag: \d+ ✓/.test(dg.texto.replace(/\./g, '')) && !dA[D19].lt.some(b => dg.texto.indexOf(b.packageCode) >= 0) &&
    !/FAKE/.test(dg.texto), 'diagnosticarLotes: lista × resumo (ecológicas pelo isLoopPag, pacotes, Entrada/Saída de porto), sem número de saca', dg.texto);
}

// ---------- V3.24: atualização mais rápida (resumos em paralelo, hoje mais vezes, carimbo para o navegador) ----------
{
  const days24 = () => ({'2026-09-18': makeDay('2026-09-18', 23), [D19]: makeDay(D19, 37)});
  // 1. Resumos da fila pedidos em paralelo (fetchAll) depois do 1º que deu certo; nenhuma consulta repetida.
  const cR = freshCtx(days24());
  const keys24 = cR.getPublicCatalog_().map(c => c.key);
  // Dias passados: a Sem Movimentação (foto do momento) não é consultada (V3.28).
  const keysPast = cR.getPublicCatalog_().filter(c => !c.snapshot).map(c => c.key);
  const sumUrls = {};
  keysPast.forEach(k => { sumUrls[cR.endpointFor_(cR.getIndicatorConfig_(k), 'summary')] = 1; });
  let batches = 0, inBatch = 0;
  const origFA = cR.UrlFetchApp.fetchAll;
  cR.UrlFetchApp.fetchAll = reqs => { if (reqs.length && reqs.every(r => sumUrls[r.url])) { batches++; inBatch += reqs.length; } return origFA(reqs); };
  cR.enqueueJobs_([].concat.apply([], ['2026-09-18', D19].map(d => keys24.map(k => ['SUMMARY', k, d, 0]))), {});
  const f0 = cR.__state.fetches.length;
  cR.processSyncQueue({budgetMs: 600000, force: true});
  reset(cR);
  const sumReq = cR.__state.fetches.slice(f0).filter(f => sumUrls[f.url]);
  // Página 1 do resumo de cada dia (a Avaria e o Extravio consultam também as opções principal/filho: fora da conta).
  const sig = f => f.url + JSON.stringify(f.payload);
  const firstPages = sumReq.filter(f => (!f.payload.current || f.payload.current === 1) && !f.payload.mainSubCode && /00:00:00|^\d{4}-\d\d-\d\d$/.test(String(f.payload.startTime || f.payload.startDate || '')) &&
    String(f.payload.endTime || f.payload.endDate || '').indexOf('23:59:59') >= 0 || (f.payload.endDate && !f.payload.mainSubCode));
  const cnt = {};
  firstPages.forEach(f => { cnt[sig(f)] = (cnt[sig(f)] || 0) + 1; });
  // (Avaria e Extravio: a descoberta do código de "Pedido secundário" consulta Todos de novo — fora da conta.)
  const dup = Object.keys(cnt).filter(k => cnt[k] > 1 && !/organizationCode|missingStatisticsReport/.test(k)).length;
  check(batches >= 1 && inBatch >= 10 && keysPast.every(k => ['2026-09-18', D19].every(d => cR.getRateDay_(k, d))) && cR.pendingJobs_().filter(j => j.type === 'SUMMARY').length === 0 &&
    !cR.getRateDay_('no_move', D19) && !cR.getRateDay_('no_move', '2026-09-18'),
    'resumos da fila consultados em paralelo (rajadas do fetchAll) e todos gravados', {batches, inBatch});
  // Falta de Bipagem no Recebimento e na Expedição: o mesmo resumo, agora consultado uma vez por dia (antes, duas).
  const shared = Object.keys(cnt).filter(k => /groupKey/.test(k));
  check(dup === 0 && shared.length === 2 && shared.every(k => cnt[k] === 1), 'resposta guardada usada no lugar da 1ª consulta (nenhum resumo consultado duas vezes; o resumo da Falta de Bipagem serve os dois painéis)', cnt);
  // Taxas iguais às do caminho sem paralelo.
  const cS = freshCtx(days24());
  cS.enqueueJobs_([['SUMMARY', 'wrong_send', D19, 0], ['SUMMARY', 'sc_sc', D19, 0], ['SUMMARY', 'lot_flow', D19, 0]], {});
  cS.processSyncQueue({budgetMs: 600000, force: true});
  reset(cS);
  check(['wrong_send', 'sc_sc', 'lot_flow'].every(k => JSON.stringify(cS.getRateDay_(k, D19).metrics || {}) === JSON.stringify(cR.getRateDay_(k, D19).metrics || {}) &&
    cS.getRateDay_(k, D19).rate === cR.getRateDay_(k, D19).rate), 'mesmo resultado com e sem as consultas em paralelo');

  // 2. Hoje mais vezes: 15 min (Workspace) / 30 min (Gmail); ATUALIZACAO_MIN muda; 60 = só de hora em hora.
  const TODAY24 = ctx.isoToday_();
  const todayJobs = c => c.pendingJobs_().filter(j => j.type === 'SUMMARY' && j.date === TODAY24).map(j => j.indicator).sort();
  const cW = freshCtx(days24(), null, {COTA_GOOGLE: 'workspace', ATUALIZACAO_MIN: ''}), cG24 = freshCtx(days24(), null, {COTA_GOOGLE: 'gmail', ATUALIZACAO_MIN: ''});
  const nW = cW.queueTodayRefresh_(), nW2 = cW.queueTodayRefresh_(), nG = cG24.queueTodayRefresh_();
  reset(cW); reset(cG24);
  // V3.28: a Sem Movimentação (foto do JMS atualizada de hora em hora) fica na sincronização de hora em hora.
  check(cW.todayRefreshMin_() === 15 && cG24.todayRefreshMin_() === 30 && nW === keysPast.length && nW2 === 0 && todayJobs(cW).length === keysPast.length &&
    nG === keysPast.length && todayJobs(cG24).indexOf('lot_flow') >= 0 && todayJobs(cG24).indexOf('no_move') < 0,
    'resumo de hoje a cada 15 min (Workspace) / 30 min (Gmail), todos os painéis — inclusive o Fluxo de Lotes (V3.26); Sem Movimentação de hora em hora', {nW, nW2, nG});
  // Hora da última atualização rápida: 10 min atrás ainda não; 14 min atrás já (1 min de folga do gatilho de 5 min).
  const setAt = m => { cW.__state.props.TODAY_REFRESH_AT = String(Date.now() - m * 60000); cW.invalidateProps_(); };
  const ranAt = m => { setAt(m); cW.queueTodayRefresh_(); cW.invalidateProps_(); return Number(cW.__state.props.TODAY_REFRESH_AT) > Date.now() - 5000; };
  const r10 = ranAt(10), r14 = ranAt(14);
  const c60 = freshCtx(days24(), null, {ATUALIZACAO_MIN: '60'}), c10 = freshCtx(days24(), null, {ATUALIZACAO_MIN: '10'});
  check(!r10 && r14 && c60.queueTodayRefresh_() === 0 && c10.todayRefreshMin_() === 10,
    'intervalo respeitado (1 min de folga do gatilho); ATUALIZACAO_MIN = 60 desliga, 10 = a cada 10 min', {r10, r14});
  cW.queueRecentRefresh_();
  check(Number(cW.__state.props.TODAY_REFRESH_AT) > Date.now() - 5000, 'sincronização de hora em hora conta como atualização de hoje (sem consulta dobrada)');

  // 3. Carimbo de dados: gravado pelo job, lido pelo painel e pela conferência de 2 min.
  const cT = freshCtx(days24());
  cT.enqueueJobs_([['SUMMARY', 'wrong_send', D19, 0]], {});
  const tBefore = Date.now();
  cT.processSyncQueue({budgetMs: 600000, force: true});
  reset(cT);
  // V4.26: a foto da Sem Movimentação (que entra na fila sozinha) roda depois: "nada novo" = depois do carimbo mais recente.
  const stAll = cT.dataStamps_(), tMax = Math.max.apply(null, Object.keys(stAll).map(k => Number(stAll[k].t) || 0));
  const st24 = stAll.wrong_send, up0 = cT.getUpdateStamp(0), upK = cT.getUpdateStamp(tMax);
  const dsh = cT.getDashboardData('wrong_send', {from: D19, to: D19});
  check(st24 && st24.t >= tBefore && st24.d[D19] === st24.t && up0.stamps.wrong_send.t === st24.t && up0.latestByIndicator && up0.latestByIndicator.wrong_send &&
    upK.latestByIndicator === null && dsh.meta.stamp && dsh.meta.stamp.t === st24.t && !hasDate(up0) && cT.getAppBootstrap().stamps.wrong_send.t === st24.t,
    'carimbo por painel e por dia: o navegador só recarrega quando o período aberto mudou', {st24, up0: Object.keys(up0)});
  check(typeof cT.getResultsData({from: D19, to: D19}).stampT === 'number' && cT.getResultsData({from: D19, to: D19}).stampT >= st24.t, 'Resultados levam o carimbo');


  // 4. Botão "Atualizar": os dias do período consultados de uma vez.
  const cB24 = freshCtx(days24());
  cB24.queueHistory('2026-09-18', D19, true);
  runAll(cB24);
  let fa = 0; const oFA = cB24.UrlFetchApp.fetchAll; cB24.UrlFetchApp.fetchAll = reqs => { fa += reqs.length; return oFA(reqs); };
  const fB = cB24.__state.fetches.length;
  const rB = cB24.refreshNow('wrong_send', '2026-09-18', D19);
  const reqB = cB24.__state.fetches.slice(fB).filter(f => /center_wrong_send_total/.test(f.url) || /wrong_send/.test(f.url) && !/detail/.test(f.url));
  check(rB.updated === 2 && fa === 2 && reqB.length === 2, 'Atualizar: dias do período consultados em paralelo (sem consulta repetida)', {upd: rB.updated, fa, n: reqB.length});
}

// ---------- V3.25: Avaria — só a taxa do JMS (números da tela de 01/10) ----------
{
  // Dia como a tela do JMS de 01/10: principal 328 avarias / Qtd processada 498.429 → 总破损率 658,07;
  // secundário 177 / 65.847 → 2.688,05; Todos 505 / 564.276.
  const scrDay = () => {
    const d = {[D19]: makeDay(D19, 41)}, src = d[D19].dm;
    const mains = src.filter(r => !/-\d{3}$/.test(r.waybillNo)), kids = src.filter(r => /-\d{3}$/.test(r.waybillNo));
    const mk = (from, n, child) => Array.from({length: n}, (_, i) => Object.assign({}, from[i % from.length],
      {id: 'S' + (child ? 'F' : 'P') + i, serialNum: String(i + 1), waybillNo: (child ? '7770000' : '6660000') + String(i).padStart(6, '0') + (child ? '-001' : '')}));
    d[D19].dm = mk(mains, 328, false).concat(mk(kids, 177, true));
    d[D19].dmBase = 564276;
    return d;
  };
  const scrOpts = {optionBases: {main: 498429, sub: 65847}};
  const cS = freshCtx(scrDay(), scrOpts);
  cS.queueHistory(D19, D19, true);
  runAll(cS, 12);
  const mapS = JSON.parse(cS.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
  const rMain = cS.getRates_('damage:main', D19, D19)[0], rSub = cS.getRates_('damage:sub', D19, D19)[0], rAll = cS.getRateDay_('damage', D19);
  check(mapS.main === 'MAIN' && mapS.sub === 'SUB' && rMain.rate === 658.07 && rMain.errorCount === 328 && rMain.totalCount === 498429 &&
    rSub.rate === 2688.05 && rSub.errorCount === 177 && rSub.totalCount === 65847 && rAll.errorCount === 505 && rAll.totalCount === 564276,
    'Avaria: taxa de cada opção = 总破损率 do JMS (principal 658,07 · secundário 2.688,05), avarias e Qtd processada da tela', {rMain, rSub});
  // Painel (servidor e navegador usam a mesma regra): com a opção, a taxa e a quantidade são as do JMS para ela.
  const cardsMain = cS.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
  const cardsSub = cS.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido secundário']}}).cards;
  const cardsAll = cS.computeDashboard_('damage', {from: D19, to: D19}).cards;
  check(cardsMain.rate === 658.07 && cardsMain.currentErrors === 328 && cardsSub.rate === 2688.05 && cardsSub.currentErrors === 177 &&
    Math.abs(cardsAll.rate - 505 / 564276 * 1e6) < 0.006, 'cartões: Pedido principal 658,07 (328) · secundário 2.688,05 (177) · Todos = taxa do JMS', {m: cardsMain.rate, s: cardsSub.rate, a: cardsAll.rate});
  // Período de vários dias: Σ 总破损票数 ÷ Σ Qtd processada × 1.000.000 da opção (como a linha 合计 do JMS).
  const d2 = scrDay(); d2['2026-09-18'] = makeDay('2026-09-18', 23);
  const c2 = freshCtx(d2, scrOpts);
  c2.queueHistory('2026-09-18', D19, true);
  runAll(c2, 12);
  const m18 = c2.getRates_('damage:main', '2026-09-18', '2026-09-18')[0], cards2 = c2.computeDashboard_('damage', {from: '2026-09-18', to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
  check(m18 && Math.abs(cards2.rate - (328 + m18.errorCount) / (498429 + m18.totalCount) * 1e6) < 0.01 && cards2.currentErrors === 328 + m18.errorCount,
    'período: avarias somadas ÷ Qtd processada somada da opção (sem misturar com Todos)', {rate: cards2.rate});
  // Remessas com sufixo "-001" NÃO decidem quem é o principal: vale o código da tela ("MAIN").
  const cX = freshCtx(scrDay(), Object.assign({suffixOnMain: true}, scrOpts));
  cX.queueHistory(D19, D19, true);
  runAll(cX, 12);
  const mapX = JSON.parse(cX.__state.props.JMS_ORDERKIND_DAMAGE || '{}');
  check(mapX.main === 'MAIN' && mapX.sub === 'SUB' && cX.getRates_('damage:main', D19, D19)[0].totalCount === 498429,
    'principal = código "MAIN" da tela, mesmo com o sufixo "-001" nas remessas dele', mapX);
  // Migração V3.27: códigos numéricos / "sem suporte" apagados e todos os dias da Avaria consultados de novo (uma vez);
  // linhas gravadas com os códigos antigos (sem "cv":3) deixam de valer até a nova consulta.
  const cM = freshCtx(scrDay(), scrOpts);
  cM.queueHistory(D19, D19, true);
  runAll(cM, 12);
  cM.__state.props.JMS_ORDERKIND_DAMAGE = JSON.stringify({param: 'mainSubCode', main: 2, sub: 1, v: 2});
  cM.writeRow_('RATES', cM.findRowKey_('RATES', 'damage:main', D19), ['damage:main', D19, 355.12, 177, 65847, JSON.stringify({official: true}), new Date()]);
  delete cM.__state.props.MIGRATION_V327; cM.invalidateProps_(); reset(cM);
  const staleM = cM.getRates_('damage:main', D19, D19).length;
  const nM = cM.migrateToV327_(), nM2 = cM.migrateToV327_();
  reset(cM);
  check(staleM === 0 && nM >= 1 && nM2 === 0 && !cM.__state.props.JMS_ORDERKIND_DAMAGE && cM.pendingJobs_().some(j => j.type === 'SUMMARY' && j.indicator === 'damage' && j.date === D19),
    'V3.27: códigos numéricos apagados, linha antiga ignorada e todos os dias da Avaria consultados de novo (uma vez)', {staleM, nM, nM2});
  runAll(cM, 12);
  check(cM.getRates_('damage:main', D19, D19)[0].rate === 658.07 && cM.getRates_('damage:sub', D19, D19)[0].rate === 2688.05,
    'depois da migração: principal 658,07 e secundário 2.688,05 do JMS');
  // diagnosticarAvaria(): JMS (Todos e cada código) × o que o painel gravou, sem número de remessa.
  const dgA = cS.diagnosticarAvaria(D19);
  const wbA = scrDay()[D19].dm.map(r => r.waybillNo);
  check(/总破损率 do painel 658,07.*← painel: Pedido principal/.test(dgA.texto) && /总破损率 do painel 2\.688,05.*← painel: Pedido secundário/.test(dgA.texto) &&
    /Painel gravou · Pedido principal: taxa 658,07/.test(dgA.texto) && dgA.codigos.some(x => x.codigo === 'MAIN' && x.taxa === 658.07) &&
    !wbA.some(w => dgA.texto.indexOf(w) >= 0) && !/FAKE/.test(dgA.texto),
    'diagnosticarAvaria: JMS de cada código ao lado do que o painel gravou (sem número de remessa)', dgA.texto);
}

// ---------- V3.27: Avaria — "Pedido principal" com o código da tela (mainSubCode "MAIN", captura de 03/10) ----------
{
  // Números da tela de 03/10 com "Pedido principal": Qtd processada total 435.804, 总破损票数 23 → 总破损率 52,78.
  // Remessas e o volume do secundário são fictícios.
  const day = () => {
    const d = {[D19]: makeDay(D19, 57)}, src = d[D19].dm;
    const mains = src.filter(r => !/-\d{3}$/.test(r.waybillNo)), kids = src.filter(r => /-\d{3}$/.test(r.waybillNo));
    const mk = (from, n, child) => Array.from({length: n}, (_, i) => Object.assign({}, from[i % from.length],
      {id: 'T' + (child ? 'F' : 'P') + i, serialNum: String(i + 1), waybillNo: (child ? '5550000' : '4440000') + String(i).padStart(6, '0') + (child ? '-001' : '')}));
    d[D19].dm = mk(mains, 23, false).concat(mk(kids, 9, true));
    d[D19].dmBase = 435804 + 40000;
    return d;
  };
  const dd = day(), c = freshCtx(dd, {optionBases: {main: 435804, sub: 40000}});
  c.queueHistory(D19, D19, true);
  runAll(c, 12);
  const r = c.getRates_('damage:main', D19, D19)[0];
  const cards = c.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
  check(r && r.rate === 52.78 && r.errorCount === 23 && r.totalCount === 435804 && cards.rate === 52.78 && cards.currentErrors === 23,
    'tela de 03/10: Pedido principal = 总破损率 52,78 (23 avarias ÷ 435.804), como o JMS', {r, rate: cards.rate});
  // Cota: resumo de novo com Todos igual → as opções não são consultadas de novo; Todos mudou → consultadas.
  const optFetches = from => c.__state.fetches.slice(from).filter(f => f.payload.mainSubCode !== undefined).length;
  let f0 = c.__state.fetches.length;
  c.enqueueJobs_([['SUMMARY', 'damage', D19, 0]], {reset: true}); runAll(c, 4);
  const sameN = optFetches(f0);
  dd[D19].dm.push(Object.assign({}, dd[D19].dm[0], {id: 'TX1', waybillNo: '4449999000001'}));
  f0 = c.__state.fetches.length;
  c.enqueueJobs_([['SUMMARY', 'damage', D19, 0]], {reset: true}); runAll(c, 4);
  const changedN = optFetches(f0), r24 = c.getRates_('damage:main', D19, D19)[0];
  check(sameN === 0 && changedN >= 2 && r24.errorCount === 24,
    'cota: com Todos igual, as opções não são consultadas de novo; com Todos diferente, sim', {sameN, changedN, main: r24.errorCount});
  // V3.28, conta Gmail: hoje, Todos muda a cada 30 min mas as opções são consultadas de novo no máximo de hora em hora.
  {
    const TD = ctx.isoToday_(), dg = {[TD]: makeDay(TD, 57)};
    const cg = freshCtx(dg, null, {COTA_GOOGLE: 'gmail'});
    cg.queueHistory(TD, TD, true); runAll(cg, 12);
    const grow = () => dg[TD].dm.push(Object.assign({}, dg[TD].dm[0], {id: 'GX' + dg[TD].dm.length, waybillNo: '4448888' + String(dg[TD].dm.length).padStart(6, '0')}));
    const optN = from => cg.__state.fetches.slice(from).filter(f => f.payload.mainSubCode !== undefined).length;
    grow(); let g0 = cg.__state.fetches.length;
    cg.enqueueJobs_([['SUMMARY', 'damage', TD, 0]], {reset: true}); runAll(cg, 4);
    const within = optN(g0);
    // Linhas das opções gravadas há mais de 55 min: consultadas de novo.
    cg.allTabRows_('RATES').forEach((row, i) => { if (/^damage:/.test(row[0]) && cg.dateCellIso_(row[1]) === TD) cg.writeCells_('RATES', i + 2, 7, [new Date(Date.now() - 56 * 60000)]); });
    reset(cg); grow(); g0 = cg.__state.fetches.length;
    cg.enqueueJobs_([['SUMMARY', 'damage', TD, 0]], {reset: true}); runAll(cg, 4);
    check(within === 0 && optN(g0) >= 2 && cg.getRateDay_('damage', TD).errorCount === dg[TD].dm.length,
      'conta Gmail: opções da Avaria de hoje consultadas de novo no máximo de hora em hora (Todos a cada 30 min)', {within, after: optN(g0)});
  }
  // Antes de achar o código do secundário, o principal já tem a taxa do JMS (código da tela) e o painel explica o secundário.
  const c2 = freshCtx(day(), {optionBases: {main: 435804, sub: 40000}, orderKindCodes: {main: 'MAIN', sub: 'NAO_TESTADO'}});
  c2.queueHistory(D19, D19, true);
  runAll(c2, 12);
  const st2 = c2.getDashboardData('damage', {from: D19, to: D19}).meta.orderKind;
  check(c2.getRates_('damage:main', D19, D19)[0].rate === 52.78 && !c2.getRates_('damage:sub', D19, D19).length &&
    st2.kinds.main === 'ok' && st2.kinds.sub === 'unsupported' && st2.main === 'MAIN',
    'secundário sem código: principal com a taxa do JMS; secundário "—" com o motivo', st2);
}

// ---------- V3.28: Sem Movimentação (foto do momento: trajectory_monitor_total / trajectory_monitor_detail) ----------
{
  const T = ctx.isoToday_(), Y = ctx.addDaysIso_(T, -1);
  const nmDays = () => ({[T]: makeDay(T, 61)});
  // Payloads = captura (sem data: o JMS devolve a foto do momento).
  const pS = ctx.buildPayload_('no_move', T, 1, 20, false), pD = ctx.buildPayload_('no_move', T, 1, 100, true, {type: 'bag'});
  check(JSON.stringify(pS) === JSON.stringify({current: 1, size: 20, groupType: 'center', modleType: 'modern',
      operateType: ['发件扫描', '问题件扫描', '中心到件', '建包扫描', '留仓件入仓', '拆包扫描'], scanAgentCode: '370000', scanCode: '30001', countryId: '1'}) &&
    JSON.stringify(pD) === JSON.stringify({current: 1, size: 100, dutyAgentCode: '370000', dutyCode: '30001', modleType: 'modern', operateType: ['建包扫描'], queryType: 2, countryId: '1'}) &&
    ctx.jmsRouteHeaders_('https://gw.jtjms-br.com/businessindicator/bigdataReport/detail/trajectory_monitor_total', {}).Routename === 'TrackRealTimeMonitoringNew',
    'Sem Movimentação: payloads do resumo e da lista = captura (6 tipos de bipe; lista com queryType 2 e um tipo)', {pS, pD});
  const days = nmDays(), nm = days[T].nm;
  const cN = freshCtx(days);
  cN.queueHistory(ctx.addDaysIso_(T, -5), T, true);
  const pend = cN.pendingJobs_().filter(j => j.indicator === 'no_move');
  runAll(cN, 12);
  const r = cN.getRateDay_('no_move', T), m = r && r.metrics;
  const ops = ['发件扫描', '问题件扫描', '中心到件', '建包扫描', '留仓件入仓', '拆包扫描'];
  const ofOp = op => nm.filter(x => x.operateType.split('/')[0] === op);
  // V3.29: vale a linha do horário mais recente da tabela (a do tipo com a última operação mais recente), não a soma.
  const lastOf = op => ofOp(op).map(x => x.operateTime).sort().pop() || '';
  const chosenOp = ops.filter(op => ofOp(op).length).sort((a, b) => lastOf(a) < lastOf(b) ? 1 : lastOf(a) > lastOf(b) ? -1 : 0)[0];
  const ch = ofOp(chosenOp), chIdx = ops.indexOf(chosenOp) + 1;
  const dayKeys = ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7', 'day10', 'day14', 'day30'];
  check(pend.length && pend.every(j => j.date === T) && m && m.total === ch.length && m.refType === chIdx && m.allTotal === nm.length &&
    m.send === ofOp('发件扫描').length && m.problem === ofOp('问题件扫描').length && m.arrival === ofOp('中心到件').length && m.bag === ofOp('建包扫描').length &&
    m.stay === 0 && m.unbag === 0 && dayKeys.reduce((a, k) => a + m[k], 0) === ch.length && String(m.refTime) === lastOf(chosenOp).replace(/\D/g, '') &&
    Math.abs(r.rate - m.day14 / m.total * 100) < 0.01 && !cN.getRateDay_('no_move', Y),
    'resumo: o número é a linha do horário mais recente (não a soma), dias dela, total de cada tipo guardado; só hoje é consultado',
    {m, chosenOp, pend: pend.length});
  // Lista: só a do tipo da linha escolhida (~20–60 consultas em vez de ~170), com os campos da tela.
  const st = cN.getDayStatus_('no_move', T);
  const dash = cN.getDashboardData('no_move', {from: ctx.addDaysIso_(T, -6), to: T});
  const rows = C.decodeDataset(dash.dataset), q = x => Number(x.qty) || 1;
  const nRows = rows.reduce((a, x) => a + q(x), 0);
  const listCalls = cN.__state.fetches.filter(f => /trajectory_monitor_detail/.test(f.url));
  const one = rows.filter(x => x.waybill === ch[0].billcode)[0];
  check(/COMPLETE/.test(st.details) && nRows === ch.length && listCalls.length && listCalls.every(f => f.payload.operateType[0] === chosenOp) &&
    one && one.aging === String(ch[0]._age) && one.scanType === ch[0].operateType.split('/')[1] && one.column === one.scanType &&
    one.shift === C.shiftOf(ch[0].operateTime) && one.eventTime === ch[0].operateTime && one.login === ch[0].operateUser &&
    one.senderBase === ch[0].pickNetworkName && one.recentBase === 'SP GRU' && (one.tripId || '') === (ch[0].transfercode || '') &&
    dash.meta.from === T && dash.meta.to === T,
    'lista: só a do tipo da linha do horário mais recente, Aging "Exceed N days" → N, tipo, turno pelo horário, login, ID, base; período = um dia (foto)',
    {st: st.details, nRows, calls: listCalls.length, one, from: dash.meta.from});
  // Cartões e gráficos: "com mais" (ID, base remetente, aging, problemático) e o Aging em ordem de dias.
  const comp = cN.computeDashboard_('no_move', {from: T, to: T});
  const topOf = k => comp.cards.tops.filter(x => x.key === k)[0];
  // O "com mais" de cada dimensão: a contagem do cartão é a maior (empate: qualquer um dos empatados).
  const best = (f, label) => { const c = {}; ch.forEach(x => { const v = f(x); if (v) c[v] = (c[v] || 0) + 1; });
    const mx = Math.max.apply(null, Object.values(c)); return c[label] === mx; };
  const ag = comp.charts.filter(chart => chart.key === 'agingBars')[0];
  check(best(x => x.transfercode, topOf('tripId').label) && best(x => x.pickNetworkName, topOf('senderBase').label) &&
    best(x => String(x._age), topOf('aging').label) && best(x => x.problemName, topOf('problem').label) &&
    ag && ag.labels.join(',') === ag.labels.slice().sort((a, b) => Number(a) - Number(b)).join(','),
    'cartões "com mais" (Número do ID, Base Remetente, Aging, Problemático) e Aging em ordem de dias', {tops: comp.cards.tops, aging: ag && ag.labels});
  // A linha do horário mais recente muda de tipo: a lista do tipo novo é baixada já (sem esperar o intervalo da lista).
  const other = ops.filter(op => op !== chosenOp && ofOp(op).length)[0];
  ofOp(other).forEach((x, i) => { if (i === 0) x.operateTime = T + ' 23:59:59'; });
  const f1 = cN.__state.fetches.length;
  cN.enqueueJobs_([['SUMMARY', 'no_move', T, 0]], {reset: true}); runAll(cN, 8);
  const r2 = cN.getRateDay_('no_move', T), calls2 = cN.__state.fetches.slice(f1).filter(f => /trajectory_monitor_detail/.test(f.url));
  const rows2 = C.decodeDataset(cN.getDashboardData('no_move', {from: T, to: T}).dataset);
  check(r2.metrics.refType === ops.indexOf(other) + 1 && r2.metrics.total === ofOp(other).length && calls2.length && calls2.every(f => f.payload.operateType[0] === other) &&
    rows2.reduce((a, x) => a + q(x), 0) === ofOp(other).length,
    'linha do horário mais recente mudou de tipo: o número e a lista passam a ser os do tipo novo na mesma atualização', {refType: r2.metrics.refType, calls: calls2.length});
  // Botão Atualizar com o painel aberto em outro dia: consulta só hoje (a V3.28 gravava a foto de hoje com a data aberta).
  // V3.30: e baixa a lista NA HORA (chamada pela página, fora da cota dos gatilhos) — com a fila parada, o painel já mostra tudo.
  const cU = freshCtx(nmDays());
  const fU = cU.__state.fetches.length;
  const rU = cU.refreshNow('no_move', Y, Y);
  reset(cU);
  const dashU = cU.getDashboardData('no_move', {from: T, to: T}), rowsU = C.decodeDataset(dashU.dataset);
  const mU = cU.getRateDay_('no_move', T).metrics;
  check(!!cU.getRateDay_('no_move', T) && !cU.getRateDay_('no_move', Y) && rU.listNow === 'done' && /COMPLETE/.test(cU.getDayStatus_('no_move', T).details) &&
    rowsU.reduce((a, x) => a + (Number(x.qty) || 1), 0) === mU.total &&
    cU.__state.fetches.slice(fU).every(f => !/trajectory_monitor_detail/.test(f.url) || f.payload.operateType[0] === ops[mU.refType - 1]),
    'botão Atualizar na Sem Movimentação: consulta só hoje e baixa a lista da linha do horário mais recente na hora', {listNow: rU.listNow, total: mU.total});
  // V4.26 (pedido): fila cheia (histórico de outros painéis) — os trabalhos da Sem Movimentação vêm por último.
  const cP = freshCtx(nmDays());
  cP.enqueueJobs_([['SUMMARY', 'wrong_send', T, 0], ['SUMMARY', 'damage', Y, 0], ['DETAIL_INIT', 'lot_flow', Y, 1], ['SUMMARY', 'no_move', T, 0], ['DETAIL_INIT', 'no_move', T, 1]], {});
  const orderP = cP.pendingJobs_().map(j => j.indicator + ':' + j.type);
  check(orderP.length === 5 && orderP[3] === 'no_move:SUMMARY' && orderP[4] === 'no_move:DETAIL_INIT', 'fila: a Sem Movimentação (foto de hoje) vem depois de todos os outros trabalhos', orderP);
  // Foto gravada em outro dia (V3.28) não vale; a primeira foto do dia entra na fila sozinha.
  const cW2 = freshCtx(nmDays());
  cW2.appendRow_('RATES', ['no_move', Y, 0.5, 100, 100, JSON.stringify({total: 100}), new Date()]);
  reset(cW2);
  const nSnap = cW2.queueSnapshotsToday_();
  check(!cW2.getRateDay_('no_move', Y) && nSnap === 1 && cW2.pendingJobs_().some(j => j.indicator === 'no_move' && j.date === T && j.type === 'SUMMARY'),
    'foto gravada com a data errada é ignorada; dia sem foto: a de hoje entra na fila na próxima execução', {nSnap});
  // V3.31: tempo real = só a linha do horário mais recente — cartões são as colunas dela (Total, Sem mov. há mais de N dias,
  // taxas 14+/30+) e nenhum gráfico usa os totais das outras linhas.
  const catN = cN.getPublicCatalog_().filter(c => c.key === 'no_move')[0];
  const cardKeys = [].concat.apply([], catN.metricPanels.map(p => p.metrics.map(x => x.key)));
  check(cardKeys.every(k => /^(total|day\d+|rate(14|30))$/.test(k)) && cardKeys.indexOf('allTotal') < 0 && cardKeys.indexOf('send') < 0 &&
    catN.charts.every(chart => !chart.summaryBars || chart.summaryBars.every(b => /^day\d+$/.test(b.metric))),
    'tempo real: cartões e gráficos só da linha do horário mais recente (nada das outras linhas)', cardKeys);
  // Foto do momento: dia passado nunca vai para a fila; Resultados não mostram a Sem Movimentação; o painel abre em hoje.
  const nPast = cN.enqueueJobs_([['SUMMARY', 'no_move', Y, 0], ['DETAIL_INIT', 'no_move', Y, 1]], {reset: true});
  const res = cN.getResultsData({});
  check(nPast === 0 && !cN.pendingJobs_().some(j => j.indicator === 'no_move' && j.date === Y) && cN.lastClosedDate_('no_move') === T &&
    cN.latestByIndicator_().no_move.date === T && cN.latestByIndicator_().no_move.qty === cN.getRateDay_('no_move', T).metrics.total &&
    !res.series.some(x => x.key === 'no_move') && cN.getPublicCatalog_().filter(c => c.key === 'no_move')[0].snapshot === true,
    'foto do momento: dia passado não é consultado, o painel abre em hoje, menu com o total de hoje e fora dos Resultados', {nPast});
  // Payload sem a Unidade responsável (JMS devolvendo outras bases): nada gravado.
  const cB = freshCtx(nmDays(), {intercept: (route, h, body) => null});
  const origBP = cB.buildPayload_;
  cB.buildPayload_ = function (k, d, pg, sz, det, w) { const o = origBP(k, d, pg, sz, det, w); if (k === 'no_move' && det) o.dutyCode = '99999'; return o; };
  cB.queueHistory(T, T, true);
  runAll(cB, 12);
  check(!/COMPLETE/.test(String((cB.getDayStatus_('no_move', T) || {}).details)) &&
    cB.allTabRows_('LOG').some(x => /outra base/.test(String(x[4])) && x[2] === 'no_move'),
    'lista com pedidos de outra base (payload sem filtro): importação bloqueada');
  // diagnosticarSemMovimentacao(): JMS de cada tipo × o que o painel gravou, sem remessa nem operador.
  const dg = cN.diagnosticarSemMovimentacao();
  check(/linha do horário mais recente = /.test(dg.texto) && /← painel \(horário mais recente\)/.test(dg.texto) && /✓ igual ao JMS agora/.test(dg.texto) &&
    dg.tipos.filter(x => x.lista === x.resumo).length === 6 && dg.tipos.filter(x => x.painel).length === 1 && !nm.some(x => dg.texto.indexOf(x.billcode) >= 0) &&
    !/Operador Ficticio/.test(dg.texto) && !/FAKE/.test(dg.texto),
    'diagnosticarSemMovimentacao: resumo por tipo, lista × resumo e painel × JMS (sem remessa, operador nem credencial)', dg.texto);
}

// ---------- V3.32: Sem Movimentação · Histórico ("Fonte de dados = Histórico" com Data de início e final) ----------
{
  const T = ctx.isoToday_(), Y = ctx.addDaysIso_(T, -1), T2 = ctx.addDaysIso_(T, -2), T3 = ctx.addDaysIso_(T, -3);
  // Payloads = captura do Histórico (modleType "history", startDate 00:00:00 e endDate 23:59:59; a lista com as mesmas datas).
  const hS = ctx.buildPayload_('no_move_hist', '2026-10-06', 1, 20, false, {from: '2026-10-06', to: '2026-10-06'});
  const hD = ctx.buildPayload_('no_move_hist', '2026-10-05', 1, 100, true, {type: 'bag'});
  check(JSON.stringify(hS) === JSON.stringify({current: 1, size: 20, groupType: 'center', modleType: 'history',
      operateType: ['发件扫描', '问题件扫描', '中心到件', '建包扫描', '留仓件入仓', '拆包扫描'], scanAgentCode: '370000', scanCode: '30001',
      startDate: '2026-10-06 00:00:00', endDate: '2026-10-06 23:59:59', countryId: '1'}) &&
    JSON.stringify(hD) === JSON.stringify({current: 1, size: 100, dutyAgentCode: '370000', dutyCode: '30001', modleType: 'history', operateType: ['建包扫描'],
      queryType: 2, startDate: '2026-10-05 00:00:00', endDate: '2026-10-05 23:59:59', countryId: '1'}) &&
    ctx.buildPayload_('no_move', T, 1, 20, false).modleType === 'modern' && ctx.buildPayload_('no_move', T, 1, 20, false).startDate === undefined,
    'Histórico: payloads = captura (modleType history + Data de início/final); Tempo real continua sem data', {hS, hD});

  // Resposta da captura (Histórico de 06/10, 4 linhas): vale a linha do horário mais recente (Chegadas ao centro, 07:59:20).
  const capRow = (op, total, t, d) => Object.assign({dateTime: '2026-10-06', scanAgentName: 'SPE', scanAgentCode: '370000', dutyCode: '30001', dutyName: 'SP GRU',
    modleType: 'history', operateType: op, total: total, operateTime: t, dayRate14: (d[8] / total * 100).toFixed(2) + '%', dayRate30: (d[9] / total * 100).toFixed(2) + '%'},
    ['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7', 'day10', 'day14', 'day30'].reduce((o, k, i) => { o[k] = d[i]; return o; }, {}));
  const cap = [capRow('问题件扫描', 6036, '2026-10-05 07:30:10', [418, 513, 2917, 403, 182, 94, 401, 903, 205, 0]),
    capRow('发件扫描', 6223, '2026-10-05 06:49:54', [2298, 1757, 207, 324, 226, 288, 353, 643, 123, 4]),
    capRow('建包扫描', 1057, '2026-10-05 07:46:32', [572, 147, 92, 24, 188, 12, 9, 10, 1, 2]),
    capRow('中心到件', 1423, '2026-10-05 07:59:20', [483, 233, 176, 170, 165, 73, 65, 56, 2, 0])].map((r, i) => Object.assign(r, {PAGEHELPER_ROW_ID: i + 1, ROW_ID: i + 1}));
  const cCap = freshCtx({}, {intercept: (route, h, body) => route === 'trajectory_monitor_total' && body.modleType === 'history' ?
    [200, {code: 1, msg: '请求成功', data: {records: cap, total: 4, size: 4, current: 1, pages: 1, other: null, heads: null}, fail: false, succ: true}] : null});
  const capSums = cCap.fetchHistoryRange_('no_move_hist', '2026-10-05', '2026-10-06');
  const c06 = capSums.filter(x => x.date === '2026-10-06')[0], c05 = capSums.filter(x => x.date === '2026-10-05')[0];
  check(c05.empty === true && c06.totalCount === 1423 && c06.raw.refType === 3 && c06.raw.refTime === 20261005075920 && c06.raw.day14 === 2 &&
    c06.raw.day1 === 483 && c06.raw.allTotal === 6036 + 6223 + 1057 + 1423 && c06.rate === 0.14 && c06.raw.types.length === 4 && c06.raw.problem === 6036,
    'Histórico da captura: linha do horário mais recente do dia (Chegadas ao centro 07:59:20 → 1.423; 14+ = 2 → 0,14%)', c06);
  // V4.38: remessas de um item clicado (coluna, fatia, cartão): o mesmo valor que o gráfico conta, vazio = "N/A", listas pela coluna.
  {
    C.setColumnSets({'Enviados': ['Em trânsito', 'Entregue']});
    const dr = C.markUnique([
      {date: '2026-12-01', shipment: 'A1', login: 'OPERADOR FICTICIO 01', shift: 'T1', column: 'Em trânsito', minutes: 12},
      {date: '2026-12-01', shipment: 'A2', login: '', shift: 'T2', column: 'Entregue'},
      {date: '2026-12-01', shipment: 'A3', login: 'OPERADOR FICTICIO 01', shift: 'T3', column: 'Outra', minutes: '7'},
      {date: '2026-12-02', shipment: 'A4', login: 'OPERADOR FICTICIO 02', shift: null, column: 'Entregue', qty: 3}], true);
    const ids = l => l.map(r => r.shipment).join();
    const byLogin = C.drillRows(dr, {login: 'OPERADOR FICTICIO 01'});
    check(ids(byLogin) === 'A1,A3' && byLogin.__unique === true && ids(C.drillRows(dr, {login: 'N/A'})) === 'A2' &&
      ids(C.drillRows(dr, {column: 'Enviados'})) === 'A1,A2,A4' && ids(C.drillRows(dr, {column: 'Enviados', shift: ['T1', 'T2']})) === 'A1,A2' &&
      ids(C.drillRows(dr, {shift: 'N/A'})) === 'A4' && ids(C.drillRows(dr, {date: '2026-12-02'})) === 'A4' && ids(C.drillRows(dr, {$num: 'minutes'})) === 'A1,A3' &&
      C.drillRows(dr, {}).length === 4 && C.drillRows(dr, null).length === 4 && C.drillRows(null, {login: 'X'}).length === 0 &&
      C.distinctCount(C.drillRows(dr, {column: 'Entregue'})) === 4,
      'Remessas do item clicado: valor do gráfico (vazio = N/A), listas da coluna, turno, dia e campo com número', ids(byLogin));
    const bd = C.drillBreakdown(C.drillRows(dr, {column: 'Enviados'}), 'shift');
    check(bd.map(x => x.label + ':' + x.value).join() === 'N/A:3,T1:1,T2:1', 'Turnos da janela: quantidade de cada turno (peso das linhas agrupadas)', bd);
    C.setColumnSets({});
  }
  // V4.39: Triagem Errada — tabelas por rota (rota → segmento → lote): contagem por nível, ordem da maior, vazio = N/A no fim,
  // linhas agrupadas pesam o qty e o número de itens distintos de cada nível (o mesmo lote em dois segmentos conta duas vezes).
  {
    const gt = C.groupTree([
      {dockDest: 'ROTA B', segmentPair: 'SP,391-18', lot: 'L1'}, {dockDest: 'ROTA B', segmentPair: 'SP,391-18', lot: 'L1'},
      {dockDest: 'ROTA B', segmentPair: 'SP,391-18', lot: ''}, {dockDest: 'ROTA B', segmentPair: 'MG,376-00', lot: 'L1'},
      {dockDest: 'ROTA A', segmentPair: 'GRU,430-00', lot: 'L9', qty: 5}, {dockDest: '', segmentPair: 'SP,402-03', lot: 'L2'}],
      ['dockDest', 'segmentPair', 'lot']);
    const flat = n => n.value + ':' + n.count + '/' + n.leaves + (n.children.length ? '[' + n.children.map(flat).join() + ']' : '');
    check(gt.total === 10 && gt.nodes.map(flat).join() === 'ROTA A:5/1[GRU,430-00:5/1[L9:5/1]],ROTA B:4/3[SP,391-18:3/2[L1:2/1,N/A:1/1],MG,376-00:1/1[L1:1/1]],N/A:1/1[SP,402-03:1/1[L2:1/1]]' &&
      gt.counts.join() === '3,4,5' && C.groupTree([], ['dockDest']).total === 0 && C.groupTree(null, ['dockDest']).nodes.length === 0 &&
      C.norm('') === 'N/A' && C.norm('x') === 'x',
      'Tabelas por rota: rota → segmento → lote com a contagem, a ordem e as linhas de cada grupo', gt.nodes.map(flat).join());
    const se = ctx.getIndicatorConfig_('sorting_error'), cat = ctx.catalogEntry_ ? ctx.catalogEntry_(se) : null;
    check(!!se.groupTables && se.groupTables.tables.map(x => x.key + ':' + x.layout + ':' + x.levels.join('>')).join() === 'routeSegLot:tree:dockDest>segmentPair>lot,routeSeg:outline:dockDest>segmentPair' &&
      se.groupTables.selectors.join() === 'shift,errorType' && (!cat || (cat.groupTables === se.groupTables && ['dockDest', 'segmentPair', 'lot', 'shift', 'errorType'].every(k => cat.labels[k]))),
      'Triagem Errada: as duas tabelas por rota (seletores de turno e de tipo de erro) chegam ao painel', se.groupTables);
  }
  // V4.38.2: Extravio — gráfico "Remessas mais caras": uma coluna por remessa com o valor extraviado, da maior para a menor.
  {
    const defA = ctx.getIndicatorConfig_('loss').charts.filter(d => d.key === 'topAmount')[0];
    const ar = [{shipment: 'R1', amount: '181.8'}, {shipment: 'R2', amount: '1.234,56'}, {shipment: 'R3', amount: 50}, {shipment: 'R4', amount: ''},
      {shipment: '', amount: '999'}, {shipment: 'R5', amount: '0.05'}, {shipment: 'R6', amount: '0.00'}];
    const spA = C.buildChart(defA, ar, {});
    check(!!defA && spA.key === 'topAmount' && spA.dim === 'shipment' && spA.fmt === 'money' && spA.labels.join() === 'R2,R1,R3,R5' &&
      spA.datasets[0].data.join() === '1234.56,181.8,50,0.05' && spA.valueSum === Math.round((1234.56 + 181.8 + 50 + 999 + 0.05) * 100) / 100 && spA.total === 5 &&
      C.moneyOrNull('R$ 1.234,56') === 1234.56 && C.moneyOrNull('181.8') === 181.8 && C.moneyOrNull('') === null &&
      C.drillRows(ar, {shipment: 'R2', $money: 'amount'}).length === 1 && C.drillRows(ar, {$money: 'amount'}).length === 5 && C.drillRows(ar, {$num: 'amount'}).length === 6,
      'Extravio: remessas mais caras (valor de cada remessa, vírgula ou ponto; sem remessa ou com valor zero fica de fora)', {labels: spA.labels, data: spA.datasets[0].data, sum: spA.valueSum});
  }
  // V4.38.3/V4.38.4 (Expedição SC → SC de 30/11: "Detalhe bloqueado: retorno maior que o resumo"): a lista do SC → SC traz os fora do
  // prazo E os sem rota (mais que o número de fora do prazo): a referência é o TOTAL do dia (enviadas). Limite fixo maior no Node.js;
  // lista de todas as bases (muito maior que o total da nossa base) continua bloqueada.
  {
    const DL = '2026-11-30';
    const cL = freshCtx({}), cfgSC = cL.getIndicatorConfig_('sc_sc');
    const noRate = cL.detailDayLimit_(cfgSC, 'sc_sc', DL, null);
    cL.upsertRate_({indicator: 'sc_sc', date: DL, rate: 62.5, errorCount: 120000, totalCount: 640000, raw: {}});
    const gas = cL.detailDayLimit_(cfgSC, 'sc_sc', DL, null);
    const cN = freshCtx({}, null, {PLATAFORMA: 'node'}), cfgN = cN.getIndicatorConfig_('sc_sc');
    const nodeNo = cN.detailDayLimit_(cfgN, 'sc_sc', DL, null);
    cN.upsertRate_({indicator: 'sc_sc', date: DL, rate: 62.5, errorCount: 120000, totalCount: 640000, raw: {}});
    const node = cN.detailDayLimit_(cfgN, 'sc_sc', DL, null);
    // Painel em que a lista é a mesma coisa que os erros (Envio Errado): a referência continua sendo os erros.
    cN.upsertRate_({indicator: 'wrong_send', date: DL, rate: 1.5, errorCount: 500000, totalCount: 9000000, raw: {}});
    const ws = cN.detailDayLimit_(cN.getIndicatorConfig_('wrong_send'), 'wrong_send', DL, null);
    const msg = cL.publicJmsError_('Detalhe com 2400000 registros em sc_sc 2026-11-30: acima do limite de segurança (961000; resumo do JMS: 640000). Confira o filtro/payload do detalhe.');
    check(noRate.limit === 200000 && gas.limit === 400000 && gas.expected === 640000 && nodeNo.limit === 600000 && node.limit === 961000 && node.expected === 640000 &&
      ws.limit === 751000 && ws.expected === 500000 &&
      /Detalhe bloqueado: retorno maior que o resumo \(lista do JMS: 2400000; resumo: 640000\)/.test(msg),
      'SC → SC em dia de pico: limite pelo total do dia (Node.js: 600 mil fixo, até total + 50%); lista sem filtro continua bloqueada',
      {noRate, gas, nodeNo, node, ws, msg});
    // O dia bloqueado pelo limite antigo volta para a fila na hora (sem esperar as 12 h do erro), uma vez.
    cN.updateDayStatus_('sc_sc', DL, {summaryStatus: 'COMPLETE', detailsStatus: 'ERROR',
      error: 'Detalhe com 250000 registros em sc_sc 2026-11-30: acima do limite de segurança (200000). Confira o filtro/payload do detalhe.'});
    cN.updateDayStatus_('sc_sc', '2026-11-29', {summaryStatus: 'COMPLETE', detailsStatus: 'ERROR', error: 'HTTP 500 indisponível'});
    const mg = cN.migrateToV4384_(), again = cN.migrateToV4384_();
    const pend = cN.pendingJobs_().filter(j => j.indicator === 'sc_sc' && j.type === 'DETAIL_INIT').map(j => j.date);
    check(mg === 1 && again === 0 && pend.indexOf(DL) >= 0 && pend.indexOf('2026-11-29') < 0,
      'Dia bloqueado pelo limite antigo volta para a fila na hora (só ele, uma vez)', {mg, again, pend});
  }
  // V4.38.5: a conferência de 2 em 2 min leva a versão do painel (a aba aberta antes de uma atualização recarrega sozinha) e o
  // campo do valor dos gráficos de valores vai sempre para o navegador.
  {
    const us = ctx.getUpdateStamp(0), uf = ctx.clientFields_(ctx.getIndicatorConfig_('loss'));
    check(us.version === vm.runInContext('APP_CONFIG.VERSION', ctx) && /^4\.\d+\.\d+$/.test(us.version) && uf.indexOf('amount') >= 0, 'Versão na conferência de atualização; valor do Extravio no navegador', {v: us.version, uf});
  }
  // V4.40 (Envio Errado: "não está puxando todos os dados do JMS"): a mesma remessa enviada errado duas vezes no dia são DOIS
  // registros (como na lista do JMS e no cartão); o mesmo registro vindo duas vezes (páginas sobrepostas) continua um só.
  {
    const cw = ctx.getIndicatorConfig_('wrong_send');
    const acc = ctx.dayAccumulatorFor_('wrong_send');
    const base = {date: '2026-12-16', shipment: 'TSTW0001', login: 'L1', lot: 'S1', correctDest: 'DC A', segmentFull: 'GRU,1-1,1'};
    acc.addRows([Object.assign({}, base, {eventTime: '2026-12-16 08:00:00', destination: 'DC X'}),
      Object.assign({}, base, {eventTime: '2026-12-16 08:00:00', destination: 'DC X'}),
      Object.assign({}, base, {eventTime: '2026-12-16 09:30:00', destination: 'DC Y', lot: 'S2'}),
      Object.assign({}, base, {shipment: 'TSTW0002', eventTime: '2026-12-16 10:00:00', destination: 'DC X'})]);
    const ds = acc.build(), dec = C.decodeDataset(JSON.parse(JSON.stringify(ds)));
    const outro = ctx.dayAccumulatorFor_('missing_dispatch');
    outro.addRows([{date: '2026-12-16', shipment: 'TSTM1', eventTime: '2026-12-16 08:00:00'}, {date: '2026-12-16', shipment: 'TSTM1', eventTime: '2026-12-16 09:00:00'}]);
    const leg = ctx.dedupeDetailRows_([Object.assign({}, base, {eventTime: 'a', destination: 'X'}), Object.assign({}, base, {eventTime: 'b', destination: 'Y'})], true);
    check(cw.eventRows === true && ds.n === 3 && dec.length === 3 && C.distinctCount(dec) === 3 && C.distinctCount(dec.slice()) === 3 &&
      dec.filter(r => r.shipment === 'TSTW0001').map(r => r.destination).sort().join() === 'DC X,DC Y' &&
      ctx.clientFields_(cw).indexOf('regNo') >= 0 && outro.build().n === 1 && leg.length === 2 && leg[1].regNo === '2',
      'Envio Errado: a mesma remessa enviada errado 2 vezes no dia = 2 linhas (tabela e gráficos = cartão); registro repetido = 1',
      {n: ds.n, dec: dec.length, dist: C.distinctCount(dec), leg: leg.length});
  }
  // V4.37.3: linha Total da captura = as 4 linhas somadas (sem Qtd pedidos em trânsito na captura: "—", não zero).
  const capTot = C.histPeriodTotal([{date: '2026-10-06', types: c06.raw.types}], '2026-10-06', '2026-10-06');
  check(capTot.sums.total === 14739 && capTot.sums.day14 === 331 && capTot.sums.day1 === 418 + 2298 + 572 + 483 && capTot.sums.halfwayCount === null &&
    capTot.rows === 4 && Math.abs(capTot.sums.rate14 - 331 / 14739 * 100) < 1e-9,
    'Linha Total da captura: 6.036 + 6.223 + 1.057 + 1.423 = 14.739; 14+ = 331 (2,25%)', capTot.sums);
  // Linhas sem tipo: uma de tipo novo entra; a linha de total que o JMS mande junto (Total/合计 ou igual à soma) fica de fora.
  const hpS = C.histPeriodTotal([
    {date: '2026-11-01', types: [{typeIdx: 1, op: 'A', total: 10, day14: 1, halfwayCount: 4}, {typeIdx: 3, op: 'B', total: 5, day14: 0},
      {typeIdx: null, op: '新类型', total: 2, day14: 2}, {typeIdx: null, op: '合计', total: 17, day14: 3}]},
    {date: '2026-11-02', types: [{typeIdx: 2, op: 'C', total: 3, day14: 3}, {typeIdx: null, op: '', total: 3, day14: 3}]},
    {date: '2026-10-31', types: [{typeIdx: 1, op: 'A', total: 99}]}, {date: '2026-11-03', types: []}], '2026-11-01', '2026-11-30');
  check(hpS.sums.total === 20 && hpS.rows === 4 && hpS.days === 2 && hpS.sums.day14 === 6 && hpS.sums.rate14 === 30 && hpS.sums.halfwayCount === 4 &&
    hpS.byDate['2026-11-01'].total === 17 && hpS.byDate['2026-11-02'].total === 3 && hpS.sums.day30 === null && hpS.sums.rate30 === null &&
    C.histPeriodTotal([], '2026-11-01', '2026-11-30') === null && C.histPeriodTotal(null, '2026-11-01', '2026-11-30') === null,
    'Linha Total: tipo novo conta; linha de total do JMS (Total/合计 ou igual à soma) não conta duas vezes', hpS.sums);

  // Fluxo pelo painel: período T-2..T (uma consulta) + dia anterior; mostra T; lista do Histórico de T conferida.
  const hDays = {[T3]: makeDay(T3, 71), [T2]: makeDay(T2, 72), [Y]: makeDay(Y, 73), [T]: makeDay(T, 74)};
  const cH = freshCtx(hDays);
  const f0 = cH.__state.fetches.length;
  const rH = cH.fetchNoMoveHistory(T2, T);
  const hFetch = cH.__state.fetches.slice(f0);
  const histTotals = hFetch.filter(f => /trajectory_monitor_total/.test(f.url));
  check(rH.day === T && rH.days === 3 && rH.listNeeded === true && histTotals.length === 1 && histTotals[0].payload.startDate === T3 + ' 00:00:00' &&
    histTotals[0].payload.endDate === T + ' 23:59:59' && !hFetch.some(f => /trajectory_monitor_detail/.test(f.url)) &&
    [T3, T2, Y, T].every(d => !!cH.getRateDay_('no_move_hist', d)) && !cH.getRateDay_('no_move', T) &&
    /SKIPPED/.test(cH.getDayStatus_('no_move_hist', T2).details) && /SKIPPED/.test(cH.getDayStatus_('no_move_hist', Y).details),
    'Histórico: UMA consulta traz o período (e o dia anterior); só o resumo; os outros dias ficam sem lista', {rH, n: histTotals.length});
  const histRate = cH.getRateDay_('no_move_hist', T), hm = histRate.metrics;
  const hl = hDays[T].nm.filter((r, i) => i % 10 !== 3), kinds = ['发件扫描', '问题件扫描', '中心到件', '建包扫描', '留仓件入仓', '拆包扫描'];
  const latestOp = kinds.map(k => ({k: k, l: hl.filter(r => r.operateType.split('/')[0] === k)})).filter(x => x.l.length)
    .map(x => ({k: x.k, n: x.l.length, t: x.l.map(r => r.operateTime).sort().pop()})).sort((a, b) => a.t < b.t ? 1 : a.t > b.t ? -1 : b.n - a.n)[0];
  check(hm.total === latestOp.n && kinds[hm.refType - 1] === latestOp.k && hm.total !== hDays[T].nm.filter(r => r.operateType.split('/')[0] === latestOp.k).length,
    'Histórico: cartões = linha do horário mais recente do dia no Histórico (números do Histórico, não do tempo real)', {hm, latestOp});
  const lH = cH.fetchNoMoveHistoryList(T);
  const dH = cH.getDashboardData('no_move_hist', {from: T2, to: T}), rowsH = C.decodeDataset(dH.dataset);
  const qH = rowsH.reduce((a, r) => a + (Number(r.qty) || 1), 0);
  const detH = cH.__state.fetches.filter(f => /trajectory_monitor_detail/.test(f.url));
  check(lH.listNow === 'done' && /COMPLETE/.test(cH.getDayStatus_('no_move_hist', T).details) && qH === hm.total &&
    detH.length > 0 && detH.every(f => f.payload.modleType === 'history' && f.payload.startDate === T + ' 00:00:00' && f.payload.operateType[0] === latestOp.k) &&
    dH.meta.from === T && dH.meta.to === T && dH.meta.rangeFrom === T2 && dH.meta.rangeTo === T && dH.meta.source === 'hist' &&
    dH.rates.filter(r => r.types).map(r => r.date).join() === [T2, Y, T].join() && dH.rates.some(r => r.date === T3 && !r.types) &&
    rowsH.every(r => r.column === ctx.getIndicatorConfig_('no_move_hist').detail.types[hm.refType - 1].column),
    'Histórico: lista do dia mostrado com os parâmetros do Histórico e o total exato da linha; período e linhas do JMS no painel',
    {lH, qH, total: hm.total, meta: dH.meta.rangeFrom});
  // V4.37.3 (pedido "não está mostrando o total de um intervalo de dias, por exemplo do mês e semanal"): a linha Total do JMS
  // no período = soma de TODAS as linhas (cada dia e tipo de bipe), com a Qtd pedidos em trânsito e as taxas do período.
  {
    const hOf = d => hDays[d].nm.filter((r, i) => i % 10 !== 3), pd = [T2, Y, T];
    const expTot = pd.reduce((a, d) => a + hOf(d).length, 0);
    const expRows = pd.reduce((a, d) => a + new Set(hOf(d).map(r => r.operateType.split('/')[0])).size, 0);
    const exp14 = pd.reduce((a, d) => a + hOf(d).filter(r => r._age >= 14 && r._age < 30).length, 0);
    const exp30 = pd.reduce((a, d) => a + hOf(d).filter(r => r._age >= 30).length, 0);
    const pt = C.histPeriodTotal(dH.rates, T2, T), s = pt && pt.sums;
    check(!!pt && s.total === expTot && pt.rows === expRows && pt.days === 3 && s.halfwayCount === expTot * 7 && s.day14 === exp14 && s.day30 === exp30 &&
      Math.abs(s.rate14 - exp14 / expTot * 100) < 1e-9 && Math.abs(s.rate30 - exp30 / expTot * 100) < 1e-9 &&
      pd.every(d => pt.byDate[d].total === hOf(d).length) && pd.reduce((a, d) => a + pt.byDate[d].total, 0) === s.total && s.total > hm.total &&
      dH.rates.filter(r => r.types).every(r => r.types.every(x => x.halfwayCount === x.total * 7)),
      'Histórico de vários dias: linha Total do JMS = soma de todas as linhas do período (total, em trânsito, +N dias e taxas)',
      {total: s && s.total, expTot, rows: pt && pt.rows, expRows, day14: s && s.day14, exp14});
    // Só o período escolhido (o dia anterior consultado junto fica de fora) e um dia só = as linhas do dia.
    const pt1 = C.histPeriodTotal(dH.rates, T, T);
    check(pt1.sums.total === hOf(T).length && !C.histPeriodTotal(dH.rates, T3, T3) && C.histPeriodTotal(dH.rates, T3, T).sums.total === expTot,
      'Histórico: a linha Total conta só os dias do período escolhido', {one: pt1.sums.total});
  }
  // Nada do Histórico na fila dos gatilhos, nos Resultados, no menu nem no catálogo de cima.
  const fq = cH.__state.fetches.length;
  cH.processSyncQueue();
  const cat = cH.getPublicCatalog_(), catNm = cat.filter(c => c.key === 'no_move')[0];
  check(!cH.__state.fetches.slice(fq).some(f => f.payload && f.payload.modleType === 'history') && !cH.pendingJobs_().some(j => j.indicator === 'no_move_hist') &&
    !cat.some(c => c.key === 'no_move_hist') && catNm.history && catNm.history.key === 'no_move_hist' && catNm.history.maxDays === 31 &&
    catNm.history.refTypes.length === 6 && !cH.getResultsData({}).series.some(x => /no_move/.test(x.key)) && !('no_move_hist' in cH.latestByIndicator_()) &&
    cH.healQueue_(300) >= 0 && !cH.allTabRows_('JOBS').some(r => r[2] === 'no_move_hist' && r[5] !== 'DONE') && cH.computeSyncStatus_().PENDING === 0,
    'Histórico só pelo painel: gatilhos, autocorreção, Resultados e menu não consultam nem mostram o Histórico');
  // Mesma consulta de novo: linha igual e lista gravada → nada a baixar.
  const rH2 = cH.fetchNoMoveHistory(T2, T);
  check(rH2.listNeeded === false && rH2.day === T, 'Histórico: período consultado de novo sem mudança não baixa a lista outra vez', rH2);
  // Linha do dia mudou no JMS: a lista antiga sai do painel até a nova chegar.
  for (let i = 0; i < 40; i++) hDays[T].nm.push(Object.assign({}, hDays[T].nm[0], {billcode: '7779' + i, operateTime: T + ' 23:59:' + String(10 + i).slice(-2)}));
  const rH3 = cH.fetchNoMoveHistory(T, T);
  const dH3 = cH.getDashboardData('no_move_hist', {from: T, to: T});
  const lH3 = cH.fetchNoMoveHistoryList(T);
  const rowsH3 = C.decodeDataset(cH.getDashboardData('no_move_hist', {from: T, to: T}).dataset);
  check(rH3.listNeeded === true && dH3.dataset.n === 0 && dH3.meta.archive.notDownloaded.indexOf(T) >= 0 && lH3.listNow === 'done' &&
    rowsH3.reduce((a, r) => a + (Number(r.qty) || 1), 0) === cH.getRateDay_('no_move_hist', T).metrics.total,
    'Histórico: linha mudou → lista antiga escondida e a nova baixada com o total novo', {rH3, n: dH3.dataset.n});
  // Lista que ignora o Histórico (devolve a do tempo real): total diferente → recusada, nada gravado, motivo claro.
  const cX = freshCtx(hDays, {histDetailIgnored: true});
  const rX = cX.fetchNoMoveHistory(T, T), lX = cX.fetchNoMoveHistoryList(T), dX = cX.getDashboardData('no_move_hist', {from: T, to: T});
  check(rX.listNeeded && lX.listNow === 'error' && /Histórico do JMS não confere/.test(lX.listError) && /trajectory_monitor_detail/.test(lX.listError) &&
    !/COMPLETE/.test(String(cX.getDayStatus_('no_move_hist', T).details)) && dX.dataset.n === 0 && !cX.dayFilesMap_('no_move_hist', T, T)[T],
    'Histórico: lista com outro total (o JMS ignorou o Histórico) é recusada, com o motivo e o que capturar', lX);
  const repX = cX.computeDashboard_('no_move_hist', {from: T, to: T}), repH = cH.computeDashboard_('no_move_hist', {from: T, to: T});
  check(repX.rows.length === 0 && repX.from === T && repH.rows.reduce((a, r) => a + (Number(r.qty) || 1), 0) === cH.getRateDay_('no_move_hist', T).metrics.total,
    'Histórico no relatório: só a lista conferida (a recusada fica de fora)', {x: repX.rows.length});
  // Período sem linha, futuro e acima de 31 dias.
  const cE = freshCtx({[T]: makeDay(T, 75)});
  const rE = cE.fetchNoMoveHistory(T3, Y);
  let over = null;
  try { cE.fetchNoMoveHistory(ctx.addDaysIso_(T, -40), T); } catch (e) { over = e.message; }
  const dE = cE.getDashboardData('no_move_hist', {from: T3, to: Y});
  check(rE.day === null && rE.empty === 3 && rE.listNeeded === false && /no máximo 31 dias/.test(String(over)) && dE.meta.from === Y && dE.dataset.n === 0,
    'Histórico: período sem linha no JMS (sem cartões) e limite de 31 dias', {rE, over});
  // V4.37.3: período de 31 dias (Mês anterior inteiro) — consulta sem o dia anterior, para não passar do limite do JMS.
  const c31 = freshCtx({[T]: makeDay(T, 78)}), f31 = c31.__state.fetches.length;
  const r31 = c31.fetchNoMoveHistory(ctx.addDaysIso_(T, -30), T);
  const p31 = c31.__state.fetches.slice(f31).filter(f => /trajectory_monitor_total/.test(f.url)).map(f => f.payload);
  const f30 = c31.__state.fetches.length;
  c31.fetchNoMoveHistory(ctx.addDaysIso_(T, -29), T);
  const p30 = c31.__state.fetches.slice(f30).filter(f => /trajectory_monitor_total/.test(f.url)).map(f => f.payload);
  check(r31.day === T && p31.length === 1 && p31[0].startDate === ctx.addDaysIso_(T, -30) + ' 00:00:00' && p31[0].endDate === T + ' 23:59:59' &&
    p30.length === 1 && p30[0].startDate === ctx.addDaysIso_(T, -30) + ' 00:00:00',
    'Histórico de 31 dias: a consulta não passa de 31 dias (30 dias: o dia anterior vem junto)', {a: p31[0] && p31[0].startDate, b: p30[0] && p30[0].startDate});
  // Período cujo último dia não tem linha: o painel mostra o dia mais recente COM linha.
  const cL = freshCtx({[T3]: makeDay(T3, 76), [T2]: makeDay(T2, 77)});
  const rL = cL.fetchNoMoveHistory(T3, T);
  const dL = cL.getDashboardData('no_move_hist', {from: T3, to: T});
  check(rL.day === T2 && dL.meta.from === T2 && dL.meta.rangeTo === T && rL.empty === 2, 'Histórico: dia mostrado = o mais recente do período com linha no JMS', rL);
  // Tempo real continua igual (sem datas no payload, só hoje) com o Histórico gravado na mesma base.
  cH.refreshNow('no_move', T, T);
  const live = cH.getRateDay_('no_move', T);
  check(!!live && live.metrics.total !== cH.getRateDay_('no_move_hist', T).metrics.total && cH.getDashboardData('no_move', {from: T, to: T}).meta.source === null,
    'Tempo real e Histórico separados: cada um com os próprios números', {live: live && live.metrics.total});
}

// ---------- V3.33: Avaria — taxa do "Pedido principal" = a da própria linha (tela de 06/10) ----------
{
  // Tela de 06/10: Todos 67 avarias → 189,72; Pedido principal 67 avarias → 190,51 (Qtd processada da opção); Pedido
  // secundário 0. No JMS, com a opção, o breakageRateTotal vinha com a Qtd de Todos (o painel mostrava 189,72). Remessas fictícias.
  const mkDay = () => {
    const d = {[D19]: makeDay(D19, 58)}, src = d[D19].dm.filter(r => !/-\d{3}$/.test(r.waybillNo));
    d[D19].dm = Array.from({length: 67}, (_, i) => Object.assign({}, src[i % src.length],
      {id: 'V' + i, serialNum: String(i + 1), waybillNo: '4441000' + String(i).padStart(6, '0')}));
    d[D19].dmBase = 353152;
    return d;
  };
  const cS = freshCtx(mkDay(), {optionBases: {main: 351683, sub: 1469}, dmRateSwap: true});
  cS.queueHistory(D19, D19, true);
  runAll(cS, 12);
  const all = cS.getRateDay_('damage', D19), main = cS.getRateDay_('damage:main', D19);
  const cardsMain = cS.computeDashboard_('damage', {from: D19, to: D19, filters: {orderKind: ['Pedido principal']}}).cards;
  const dashS = cS.getDashboardData('damage', {from: D19, to: D19});
  check(all.rate === 189.72 && main && main.rate === 190.51 && main.errorCount === 67 && main.totalCount === 351683 && cardsMain.rate === 190.51 &&
    dashS.rateVariants.main.filter(x => x.date === D19)[0].rate === 190.51,
    'tela de 06/10: Pedido principal = 190,51 (67 ÷ 351.683), não a taxa de Todos (189,72)', {all: all.rate, main: main && main.rate, card: cardsMain.rate});
  // V3.35: linha gravada até a V3.34 (cv 3, podia ser o campo com a Qtd de Todos) não vale; o painel consulta o JMS na hora.
  cS.tab_('RATES').data.forEach(r => { if (r && r[0] === 'damage:main') { r[2] = 189.72; r[5] = String(r[5]).replace('"cv":4', '"cv":3'); } });
  cS.TAB_CACHE_ = {}; cS.TAB_INDEX_ = {};
  const oldGone = !cS.getRateDay_('damage:main', D19);
  const nowR = cS.refreshOrderKindsNow('damage', D19, D19);
  cS.TAB_CACHE_ = {}; cS.TAB_INDEX_ = {};
  const fresh = cS.getRateDay_('damage:main', D19);
  check(oldGone && nowR.done === 1 && fresh && fresh.rate === 190.51 && cS.getRateDay_('damage', D19).rate === 189.72 &&
    /"rateField":"breakageRate"/.test(cS.allTabRows_('RATES').filter(r => r[0] === 'damage:main').slice(-1)[0][5]),
    'taxa da opção gravada até a V3.34 não vale; o painel consulta o JMS na hora (campo do JMS da linha: 190,51)', {oldGone, nowR, fresh: fresh && fresh.rate});
  // Botão Atualizar: consulta também a taxa de cada opção no JMS (antes só Todos).
  const fR = cS.__state.fetches.length;
  const rR = cS.refreshNow('damage', D19, D19);
  check(rR.optionsUpdated === 1 && cS.__state.fetches.slice(fR).some(f => f.payload && f.payload.mainSubCode === 'MAIN'),
    'Avaria: o Atualizar consulta no JMS também a taxa de Pedido principal/secundário', rR);
  // Nenhum campo de taxa do JMS é a conta da linha: vale o 总破损率 do JMS (breakageRateTotal) — o painel não calcula.
  const cO = freshCtx(mkDay(), {optionBases: {main: 351683, sub: 1469}, dmRateOverride: {total: 111.11, one: 222.22}});
  cO.queueHistory(D19, D19, true);
  runAll(cO, 12);
  const mO = cO.getRateDay_('damage:main', D19);
  check(mO && mO.rate === 111.11 && mO.errorCount === 67 && mO.totalCount === 351683,
    'Avaria: sem campo que seja a conta da linha, a taxa é a do JMS (总破损率 = breakageRateTotal), nunca uma conta do painel', mO);
  // Migração V3.35: todos os dias da Avaria consultados de novo (opções com o campo certo).
  const cM = freshCtx(mkDay(), {optionBases: {main: 351683, sub: 1469}});
  cM.queueHistory(D19, D19, true); runAll(cM, 12);
  delete cM.__state.props.MIGRATION_V335;
  const nM = cM.migrateToV335_();
  check(nM >= 1 && cM.pendingJobs_().some(j => j.indicator === 'damage' && j.date === D19 && j.type === 'SUMMARY') && cM.migrateToV335_() === 0,
    'migração V3.35: dias da Avaria consultados de novo uma vez', {nM});
  // Diagnóstico mostra os dois campos do JMS e a conta da linha.
  const dgS = cS.diagnosticarAvaria(D19);
  check(/breakageRateTotal 189,72 · breakageRate 190,51 · conta da linha 190,51/.test(dgS.texto) && /总破损率 do painel 190,51/.test(dgS.texto),
    'diagnosticarAvaria: campos de taxa do JMS e a conta da linha de cada opção', dgS.texto);
}

// ---------- V3.34: Sem Movimentação em Tempo real — UMA linha (a mais próxima de agora), buscada na hora ----------
{
  const T = ctx.isoToday_(), cfgNm = ctx.getIndicatorConfig_('no_move');
  // Linha mais próxima de agora: um horário no futuro (dado inválido) ou com outra grafia não ganha da linha certa.
  const d2 = ctx.addDaysIso_(T, -2), d5 = ctx.addDaysIso_(T, -5);
  const recs = [
    {operateType: '发件扫描', operateTime: d5 + ' 23:00:00', total: 900, day1: 1},
    {operateType: '中心到件', operateTime: d2.replace(/-0?/g, '/') + ' 7:05:09', total: 120, day1: 2},
    {operateType: '问题件扫描', operateTime: '2099-01-01 00:00:00', total: 50, day1: 3}];
  const sm = ctx.typedSummary_(cfgNm, 'no_move', T, recs);
  check(sm.totalCount === 120 && sm.raw.refType === 3 && sm.raw.day1 === 2 && String(sm.raw.refTime) === d2.replace(/-/g, '') + '070509',
    'Tempo real: vale UMA linha — a do Horário da última operação mais próximo de agora (nem soma, nem horário inválido)', sm.raw);
  // Abrir/Atualizar: 1) resumo (cartões da linha nova); 2) a lista dessa linha.
  const nm = () => ({[T]: makeDay(T, 63)});
  const days = nm(), cL = freshCtx(days);
  const f0 = cL.__state.fetches.length;
  const r1 = cL.refreshNow('no_move', T, T, {listLater: true});
  const after1 = cL.__state.fetches.slice(f0);
  const l1 = cL.refreshSnapshotList('no_move');
  const m1 = cL.getRateDay_('no_move', T).metrics, d1 = cL.getDashboardData('no_move', {from: T, to: T}), rows1 = C.decodeDataset(d1.dataset);
  const colOf = i => cfgNm.detail.types[i - 1].column;
  check(r1.listPending === true && r1.typeChanged === true && after1.some(f => /trajectory_monitor_total/.test(f.url)) && !after1.some(f => /trajectory_monitor_detail/.test(f.url)) &&
    l1.listNow === 'done' && rows1.reduce((a, x) => a + (Number(x.qty) || 1), 0) === m1.total && rows1.every(x => x.column === colOf(m1.refType)),
    'Tempo real: resumo primeiro (sem a lista), depois a lista da linha — só os pedidos dessa linha', {r1, l1: l1.listNow});
  // A linha mais recente passa a ser de outro tipo: até a lista nova chegar, a antiga (de outra linha) não aparece.
  const other = days[T].nm.filter(x => x.operateType.split('/')[0] !== cfgNm.detail.types[m1.refType - 1].op)[0];
  for (let i = 0; i < 30; i++) days[T].nm.push(Object.assign({}, other, {billcode: '7778' + i, operateTime: ctx.addDaysIso_(T, -1) + ' 23:5' + (i % 10) + ':00'}));
  cL.CacheService.getScriptCache().remove && cL.CacheService.getScriptCache().remove('REFRESH_no_move_' + T + '_' + T);
  cL.__state.cache = {};
  const r2 = cL.refreshNow('no_move', T, T, {listLater: true});
  const m2 = cL.getRateDay_('no_move', T).metrics, d2b = cL.getDashboardData('no_move', {from: T, to: T});
  check(r2.typeChanged === true && r2.listPending === true && m2.refType !== m1.refType && d2b.dataset.n === 0 && d2b.meta.listOtherRow === true &&
    (d2b.colAgg['Sem movimentação'] || []).every(a => a.date !== T),
    'Tempo real: linha nova de outro tipo → a lista da linha anterior sai do painel (cartões, turnos e gráficos não misturam linhas)', {r2, n: d2b.dataset.n});
  const l2 = cL.refreshSnapshotList('no_move'), rows2 = C.decodeDataset(cL.getDashboardData('no_move', {from: T, to: T}).dataset);
  check(l2.listNow === 'done' && rows2.length > 0 && rows2.every(x => x.column === colOf(m2.refType)) && rows2.reduce((a, x) => a + (Number(x.qty) || 1), 0) === m2.total,
    'Tempo real: a lista da linha nova chega e é a única no painel', {n: rows2.length});
  // Lista gravada com vários tipos (versões antigas): o painel e o relatório mostram só os pedidos da linha dos cartões.
  const mixRows = rows2.concat(rows2.map(x => Object.assign({}, x, {shipment: x.shipment + 'M', waybill: (x.waybill || '') + 'M', column: colOf(m2.refType === 1 ? 2 : 1)})));
  cL.saveDayDataset_('no_move', T, cL.encodeDayFile_(mixRows), 1, mixRows.length);
  const d3 = cL.getDashboardData('no_move', {from: T, to: T}), rows3 = C.decodeDataset(d3.dataset);
  const rep3 = cL.computeDashboard_('no_move', {from: T, to: T});
  check(rows3.length === rows2.length && rows3.every(x => x.column === colOf(m2.refType)) && rep3.rows.every(x => x.column === colOf(m2.refType)) && rep3.rows.length === rows2.length,
    'lista com vários tipos juntos: painel e relatório só com a linha dos cartões', {n3: rows3.length, n2: rows2.length});
}

// ---------- V3.36: Sem Movimentação — a linha MAIS NOVA (print do usuário: 08:37:11, 08:37:13, 08:57:27, 08:59:50) ----------
{
  const T = ctx.isoToday_(), cfgNm = ctx.getIndicatorConfig_('no_move');
  const row = (op, t, total) => ({operateType: op, operateTime: t, total: total, day1: total});
  const print = [row('发件扫描', '2026-10-05 08:37:11', 6227), row('问题件扫描', '2026-10-05 08:37:13', 6036),
    row('建包扫描', '2026-10-05 08:57:27', 1057), row('中心到件', '2026-10-05 08:59:50', 1423)];
  const sP = ctx.typedSummary_(cfgNm, 'no_move', T, print);
  check(sP.totalCount === 1423 && sP.raw.refTime === 20261005085950 && cfgNm.detail.types[sP.raw.refType - 1].op === '中心到件',
    'print do usuário: vale só a linha mais nova (08:59:50), as mais antigas são ignoradas', sP.raw);
  // Horário do JMS adiantado (outro fuso, ~11 h à frente do Brasil): continua a mais NOVA (a V3.34 pegava a mais antiga).
  const ahead = h => ctx.Utilities.formatDate(new Date(Date.now() + h * 3600000), ctx.tz_(), 'yyyy-MM-dd HH:mm:ss');
  const sA = ctx.typedSummary_(cfgNm, 'no_move', T, [row('发件扫描', ahead(10.5), 500), row('问题件扫描', ahead(10.9), 70), row('建包扫描', ahead(9), 900)]);
  check(sA.totalCount === 70 && cfgNm.detail.types[sA.raw.refType - 1].op === '问题件扫描',
    'horário do JMS em outro fuso (à frente do Brasil): continua a linha mais nova, nunca a mais antiga', sA.raw.refTimeText);
  // Linha do tempo real com a data de ontem: a tabela de agora não é descartada.
  const cD = freshCtx({[T]: makeDay(T, 66)}, {nmDateTime: ctx.addDaysIso_(T, -1)});
  const rD = cD.refreshNow('no_move', T, T);
  check(rD.updated === 1 && !!cD.getRateDay_('no_move', T) && rD.listNow === 'done',
    'Tempo real com a data de ontem na linha do JMS: a foto de agora é gravada (antes era descartada)', rD);
}

// ---------- V3.37: Sem Movimentação — sempre a foto de AGORA e só a linha mais nova com tipo de bipe ----------
{
  const T = ctx.isoToday_(), Y = ctx.addDaysIso_(T, -1), cfgNm = ctx.getIndicatorConfig_('no_move');
  const cT = freshCtx({[T]: makeDay(T, 67)});
  cT.refreshNow('no_move', T, T);
  // Foto gravada pela V3.28 (soma de todas as linhas, sem a linha escolhida): ontem e hoje — nunca aparece.
  const legacy = JSON.stringify({date: Y, source: 'JMS', rows: 4, total: 14781, day1: 5533, refTime: 20261004225955, refTimeText: '2026-10-04 22:59:55', types: []});
  cT.appendRow_('RATES', ['no_move', Y, 0.5, 14781, 14781, legacy, new Date(Date.now() - 12 * 3600000)]);
  cT.appendRow_('RATES', ['no_move', T, 0.5, 14781, 14781, legacy.replace(Y, T), new Date(Date.now() + 60000)]);
  cT.TAB_CACHE_ = {}; cT.TAB_INDEX_ = {};
  // Painel aberto vindo de outro painel (data de ontem no pedido): o Tempo real mostra HOJE.
  const dT = cT.getDashboardData('no_move', {from: Y, to: Y});
  const today = cT.getRateDay_('no_move', T);
  check(dT.meta.from === T && dT.meta.to === T && today && today.totalCount !== 14781 && Number(today.metrics.refType) > 0 &&
    !cT.getRateDay_('no_move', Y) && !dT.rates.some(r => r.totalCount === 14781),
    'Tempo real sempre hoje (nunca a data do painel anterior) e foto somada da versão antiga nunca aparece', {meta: [dT.meta.from, dT.meta.to], total: today && today.totalCount});
  // Linha de total (sem tipo de bipe) com o horário mais novo: nunca é a escolhida; tipo pelo nome da tela também vale.
  const recs = [{operateType: '发件扫描', operateTime: '2026-10-05 09:47:51', total: 1000, day1: 475},
    {operateType: 'Bipe de pacote problemático', operateTime: '2026-10-05 09:59:44', total: 6000, day1: 2380},
    {operateType: '', operateTime: '2026-10-05 09:59:44', total: 14781, day1: 5533}];
  const sR = ctx.typedSummary_(cfgNm, 'no_move', T, recs);
  check(sR.totalCount === 6000 && sR.raw.day1 === 2380 && cfgNm.detail.types[sR.raw.refType - 1].op === '问题件扫描',
    'linha mais nova COM tipo de bipe (a de total/soma de tudo nunca é escolhida); tipo reconhecido pelo nome da tela', sR.raw);
  // Linha mais nova sem tipo reconhecido: nada de baixar a lista de todos os tipos juntos.
  const cU = freshCtx({[T]: makeDay(T, 68)});
  cU.appendRow_('RATES', ['no_move', T, 1, 50, 50, JSON.stringify({date: T, source: 'JMS', rows: 1, total: 50, refType: null, refTime: null, types: []}), new Date(Date.now() + 60000)]);
  cU.TAB_CACHE_ = {}; cU.TAB_INDEX_ = {};
  let errU = null;
  try { cU.detailTypesForDay_(cfgNm, 'no_move', T); } catch (e) { errU = e.message; }
  check(/não reconhece/.test(String(errU)) && cU.getDashboardData('no_move', {from: T, to: T}).dataset.n === 0,
    'linha mais nova sem tipo reconhecido: nenhuma lista (nunca a de todos os tipos juntos)', errU);
}

// ---------- V4.1: SC→DC com o ID de viagem de SAÍDA (Rastreamento do pacote), como o PDF do usuário ----------
{
  const {dcDepartureTrip} = require('./mocks');
  const days41 = {[D19]: makeDay(D19, 41)};
  const c41 = freshCtx(days41);
  const cfg41 = c41.getIndicatorConfig_('sc_dc');
  check(!cfg41.fields.tripId && cfg41.trips && cfg41.trips.replace === 'saida' && cfg41.labels.tripId.pt === 'ID viagem de saída' &&
    cfg41.table.some(c => c[0] === 'tripId' && c[1] === 'ID viagem de saída') && !cfg41.table.some(c => /chegada/.test(c[1]) && c[0] === 'tripId') &&
    cfg41.charts.some(c => c.key === 'tripId' && c.hideNA && c.trips && /saída/.test(c.title.pt)) && cfg41.filters.indexOf('tripId') >= 0 && cfg41.topCards.indexOf('tripId') >= 0,
    'SC→DC: ID de viagem de saída no cartão, gráfico, tabela e filtro (sem o ID de chegada da tabela secundária)');
  c41.queueHistory(D19, D19, true);
  runAll(c41);
  const S41 = c41.__state, dcList = days41[D19].dc;
  const track = S41.fetches.filter(f => /keywordList$/.test(f.url));
  check(track.length > 0 && track.every(f => f.payload.trackingTypeEnum === 'WAYBILL' && f.payload.keywordList.length <= 100 && f.payload.countryId === '1'),
    'Rastreamento do pacote como a captura (keywordList, WAYBILL, até 100 remessas por consulta)', track.length);
  check(new Set([].concat(...track.map(f => f.payload.keywordList))).size === dcList.length, 'todas as remessas fora do prazo consultadas, cada uma uma vez');
  const want = {};
  dcList.forEach((x, i) => { want[x.waybillNo] = dcDepartureTrip(i) || ''; });
  const rows41 = c41.getArchivedRange_('sc_dc', D19, D19).rows;
  // V4.15: "NÃO TEM ID" (consultada, sem ID de verdade) conta como sem ID nestas comparações.
  const tid = r => (r.tripId === 'N/A' || r.tripId === 'NÃO TEM ID' ? '' : String(r.tripId || ''));
  const wrong = rows41.filter(r => want[r.shipment] !== tid(r));
  check(rows41.length === dcList.length && !wrong.length, 'cada remessa com o ID da linha "Encomenda carregada" (código 50) da SP GRU', wrong.slice(0, 3).map(r => [want[r.shipment], r.tripId]));
  check(!rows41.some(r => /^SETR2260|^SRTRFIC/.test(tid(r))), 'nunca o ID da viagem de chegada nem o carregamento em outra base');
  // Maior ofensor = soma das remessas por ID de saída (sem informação fica de fora do gráfico).
  const cnt = {};
  Object.keys(want).forEach(w => { if (want[w]) cnt[want[w]] = (cnt[want[w]] || 0) + 1; });
  const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  const comp41 = c41.computeDashboard_('sc_dc', {from: D19, to: D19});
  const card = comp41.cards.tops.filter(x => x.key === 'tripId')[0];
  const ch41 = comp41.charts.filter(x => x.key === 'tripId')[0];
  check(card && card.label === top && card.qty === cnt[top], 'cartão "ID viagem de saída ofensor" = maior soma de remessas', card);
  check(ch41 && ch41.labels[0] === top && ch41.datasets[0].data[0] === cnt[top] && ch41.labels.indexOf('N/A') < 0 && ch41.labels.length === Object.keys(cnt).length,
    'gráfico "IDs de viagem de saída mais ofensores" pela soma, sem "Sem informação"', ch41 && ch41.labels);
  const d41 = c41.getDashboardData('sc_dc', {from: D19, to: D19});
  const cov41 = d41.meta.tripCoverage && d41.meta.tripCoverage[D19];
  const nFound = Object.values(want).filter(Boolean).length;
  // V4.15: dia de 2+ dias atrás — a remessa sem o bipe de carregamento na base é resposta final: "NÃO TEM ID" (tabela e filtro),
  // fora do gráfico e do cartão de ofensor.
  check(cov41 && cov41.total === dcList.length && cov41.done === dcList.length && cov41.found === nFound && nFound < dcList.length,
    'cobertura no painel: todas consultadas; com ID e "NÃO TEM ID" (dia antigo sem o bipe = resposta final)', cov41);
  const rowsD41 = c41.JTCore_.decodeDataset(d41.dataset), semId = dcList.filter((x, i) => !dcDepartureTrip(i)).length;
  const facet41 = (c41.JTCore_.facets(rowsD41, {}, ['tripId']).tripId || []).map(o => o.value);
  check(rowsD41.filter(r => r.tripId === 'NÃO TEM ID').length === semId && !rowsD41.some(r => !r.tripId || r.tripId === 'N/A') &&
    facet41.indexOf('NÃO TEM ID') >= 0 && facet41.indexOf('N/A') < 0 && ch41.labels.indexOf('NÃO TEM ID') < 0 && card.label !== 'NÃO TEM ID',
    'SC→DC: quem realmente não tem ID mostra "NÃO TEM ID" na tabela e no filtro (nenhum "Sem informação"); fora do gráfico e do cartão',
    {semId, facet: facet41.slice(0, 6)});
  const fT = c41.JTCore_.applyFilters(c41.JTCore_.decodeDataset(d41.dataset), {tripId: [top]});
  check(fT.length === cnt[top], 'filtro "ID viagem de saída" pelo ID de saída');
  // Arquivo antigo (V4.0) com o ID de CHEGADA: o painel nunca mostra; a migração põe o dia na fila e troca pelo de saída.
  const c41b = freshCtx(days41);
  c41b.queueHistory(D19, D19, true);
  runAll(c41b);
  const df41 = c41b.dayFilesMap_('sc_dc', D19, D19)[D19];
  const old = c41b.loadDetailFile_(df41.fileId);
  delete old.tripSrc;
  const oldRows = c41b.JTCore_.decodeDataset(old);
  dcList.forEach(x => { const r = oldRows.filter(y => y.shipment === x.waybillNo)[0]; if (r) r.tripId = x.arrivalShipmentNo; });
  const oldDs = c41b.encodeDayFile_(oldRows);
  c41b.saveDayDataset_('sc_dc', D19, oldDs, df41.expectedPages, df41.expectedRecords, {skipTrips: true});
  c41b.TAB_CACHE_ = {}; c41b.TAB_INDEX_ = {}; c41b.STORAGE_CACHE_ = null;
  const seenOld = c41b.getArchivedRange_('sc_dc', D19, D19).rows;
  check(seenOld.length === dcList.length && !seenOld.some(r => /^SETR2260/.test(tid(r))), 'arquivo antigo: ID de chegada nunca aparece (coluna vazia até a consulta)');
  c41b.__state.props.MIGRATION_V41 = '';
  delete c41b.__state.props.MIGRATION_V41;
  const q41 = c41b.migrateToV41_();
  check(q41 >= 1 && c41b.pendingJobs_().some(j => j.type === 'TRIPS' && j.indicator === 'sc_dc' && j.date === D19) && c41b.migrateToV41_() === 0,
    'migração V4.1: dias já baixados na fila do ID de saída (uma vez só)', q41);
  runAll(c41b);
  const after = c41b.getArchivedRange_('sc_dc', D19, D19).rows;
  check(after.every(r => want[r.shipment] === tid(r)), 'depois da fila: ID de saída no arquivo antigo');
  // Recusa só do Rastreamento: pausa a rota TRACKING, nunca o download do SC→DC.
  check(c41.jobPauseKey_({type: 'TRIPS', indicator: 'sc_dc'}) === 'TRACKING' && c41.jobPauseKey_({type: 'DETAIL_INIT', indicator: 'sc_dc'}) === 'SC_DC',
    'rastreamento recusado não pausa o SC→DC');
  const c41c = freshCtx(days41, {intercept: (route) => (route === 'keywordList' ? [200, {code: 401, msg: 'token expired', fail: true}] : null)});
  c41c.queueHistory(D19, D19, true);
  runAll(c41c);
  const st41c = c41c.getDayStatus_('sc_dc', D19), pz = c41c.publicPauses_();
  check(st41c.summary === 'COMPLETE' && st41c.details === 'COMPLETE' && !st41c.error && pz.some(p => p.route === 'TRACKING') && !pz.some(p => p.route === 'SC_DC'),
    'rastreamento recusado: taxa e lista do SC→DC completas, só os IDs esperam', {st: st41c, pz: pz.map(p => p.route)});
  // V4.15: diagnóstico remessa por remessa — as sem ID do painel, consultadas uma por vez, com o motivo (e onde foram carregadas).
  const dg = c41.diagnosticarViagensSCDC(D19), semId41 = dcList.filter((x, i) => !dcDepartureTrip(i)).length;
  check(dg.painel && dg.painel.naoTemId === semId41 && dg.painel.aguardando === 0 && dg.amostra.length === Math.min(12, semId41) &&
    dg.amostra.every(x => x.saida === null && x.antes === 'NÃO TEM ID') && (dg.motivos.semCarregamento || 0) === dg.amostra.length &&
    /carregada em: DC GRU-SP/.test(dg.texto) && /Bases onde as remessas sem ID foram carregadas/.test(dg.texto) && !/4440\d{8}/.test(dg.texto),
    'diagnosticarViagensSCDC: remessas sem ID consultadas uma por vez, com o motivo e as bases do carregamento, sem número de remessa', dg.texto.slice(0, 900));
}

// ---------- V4.2: PAINEIS / PAINEIS_FORA · V4.26: fluxos fora do código, Lotes só no pacote dela ----------
{
  const keysOf = c => require('vm').runInContext('Object.keys(INDICATORS)', c);
  const all = keysOf(createContext({props: baseProps, jms: fakeJms({}), quiet: true}));
  check(['arrival_flow', 'send_flow'].every(k => all.indexOf(k) < 0 && !require('vm').runInContext('ALL_INDICATORS_', createContext({quiet: true}))[k]),
    'V4.26: Recebimento e Expedição (fluxo operacional) não existem mais no código', all);
  // Painel principal com um painel desligado e o nome do painel.
  const cM = freshCtx({[D19]: makeDay(D19, 42)}, null, {PAINEIS_FORA: 'damage', NOME_PAINEL: 'Indicadores'});
  const keysM = keysOf(cM);
  check(keysM.length === all.length - 1 && keysM.indexOf('damage') < 0 && cM.getPublicCatalog_().every(c => c.key !== 'damage'),
    'PAINEIS_FORA: o painel sai do menu', keysM);
  cM.queueHistory(D19, D19, true);
  runAll(cM);
  const urlsM = cM.__state.fetches.map(f => f.url);
  check(!urlsM.some(u => /BreakageRate|breakage/i.test(u)) && urlsM.some(u => /center_wrong_send/.test(u)) && urlsM.some(u => /keywordList/.test(u)),
    'painel desligado: nenhuma consulta dele (o SC→DC continua com o rastreamento dos IDs de saída)');
  check(cM.getResultsData({from: D19, to: D19}).series.every(x => x.key !== 'damage') && cM.getAppBootstrap().app.panel === 'Indicadores',
    'Resultados sem o painel desligado e nome do painel (NOME_PAINEL)');
  // V4.26: tarefas antigas do Recebimento/Expedição (fluxo operacional) não contam na fila e são encerradas uma vez.
  cM.appendRow_('JOBS', ['x1', 'DETAIL_INIT', 'arrival_flow', D19, 1, 'PENDING', 0, new Date(), new Date(), '']);
  cM.appendRow_('JOBS', ['x2', 'TRIPS', 'send_flow', D19, 0, 'ERROR', 4, new Date(), new Date(), 'erro antigo']);
  cM.TAB_CACHE_ = {}; cM.TAB_INDEX_ = {};
  check(cM.computeSyncStatus_().PENDING === 0 && cM.computeSyncStatus_().ERROR === 0 && !cM.pendingJobs_().some(j => /_flow$/.test(j.indicator) && j.indicator !== 'lot_flow'),
    'fila ignora tarefas dos painéis retirados', cM.computeSyncStatus_());
  delete cM.__state.props.MIGRATION_V426;
  const nMig = cM.migrateToV426_();
  cM.TAB_CACHE_ = {}; cM.TAB_INDEX_ = {};
  const jobsOld = cM.allTabRows_('JOBS').filter(r => r[2] === 'arrival_flow' || r[2] === 'send_flow');
  check(nMig === 2 && jobsOld.every(r => r[5] === 'DONE' && /retirado/.test(r[9])) && cM.migrateToV426_() === 0,
    'V4.26: tarefas dos fluxos encerradas uma vez, com o motivo', jobsOld.map(r => [r[5], r[9]]));
  // V4.26 (pedido "tirei o dash do lote do principal"): a Criação de Lotes fica fora do principal mesmo com PAINEIS_FORA preenchida.
  const semLotes = keysOf(createContext({props: {PAINEIS_FORA: 'damage'}, jms: fakeJms({}), quiet: true}));
  const soLotes = keysOf(createContext({props: {PAINEIS: 'lot_flow'}, jms: fakeJms({}), quiet: true}));
  check(semLotes.indexOf('lot_flow') < 0 && keysOf(createContext({props: {}, jms: fakeJms({}), quiet: true})).indexOf('lot_flow') < 0 && soLotes.join() === 'lot_flow',
    'Criação de Lotes: só no painel dela (PAINEIS = lot_flow); fora do principal, com ou sem PAINEIS_FORA', {semLotes, soLotes});
  // Nome errado não esvazia o painel.
  const cX = createContext({props: Object.assign({}, baseProps, {PAINEIS: 'recebimento'}), jms: fakeJms({}), quiet: true});
  check(keysOf(cX).length === all.length, 'PAINEIS com nome errado: todos os painéis (nunca vazio)');
}

// ---------- V4.3: pacotes gerados (painel principal / painel de Lotes), cada um já configurado ----------
{
  const os = require('os'), pathM = require('path'), fsM = require('fs'), vmM = require('vm');
  const {build} = require('../tools/gerar_paineis');
  const out = fsM.mkdtempSync(pathM.join(os.tmpdir(), 'jt-pacotes-'));
  const res = build(out);
  const keysOf = c => vmM.runInContext('Object.keys(INDICATORS)', c);
  const ctxOf = (id, props) => createContext({root: res.filter(r => r.id === id)[0].dir, props: Object.assign({}, baseProps, props || {}), jms: fakeJms({}), quiet: true});
  check(res.every(r => !fsM.existsSync(pathM.join(r.dir, 'Sorter.gs'))) && fsM.existsSync(pathM.join(res[0].dir, 'Expedicao.gs')),
    'V4.22: pacotes do Apps Script sem o Sorter.gs (o Google não enxerga a rede da base); o painel roda sem ele');
  const full = keysOf(createContext({props: baseProps, jms: fakeJms({}), quiet: true}));
  const pP = ctxOf('principal'), pL = ctxOf('lotes');
  // V4.21 (pedido): a Criação de Lotes sai do principal e tem pacote próprio. V4.26: sem o pacote dos fluxos.
  // V4.35 (pedido "adicionar o dash de eficiência no dash principal"): + a Eficiência SP GRU (painel separado; PACOTE_PAINEIS_.mais).
  // V4.40 (pedido): a Sem Movimentação também sai do principal (pacote próprio).
  check(res.map(r => r.id).join() === 'principal,lotes' && keysOf(pP).length === full.length - 1 && keysOf(pP).every(k => k !== 'lot_flow' && k !== 'no_move') &&
    keysOf(pP).indexOf('efficiency') >= 0 && pP.getAppBootstrap().app.panel === '' && pP.getPublicCatalog_().some(c => c.key === 'efficiency' && c.efficiency),
    'pacote principal: tudo menos a Criação de Lotes e a Sem Movimentação (V4.40), com a Eficiência SP GRU (V4.35), sem precisar de propriedade', keysOf(pP));
  check(keysOf(ctxOf('principal', {PAINEIS_FORA: 'efficiency'})).indexOf('efficiency') < 0 && full.indexOf('efficiency') < 0,
    'V4.35: a Eficiência no principal sai com PAINEIS_FORA = efficiency; no repositório (sem pacote) continua separada');
  check(/^## Arquivos/m.test(fsM.readFileSync(pathM.join(res[0].dir, 'LEIA_ESTE_PAINEL.md'), 'utf8')) &&
    /Eficiência SP GRU/.test(fsM.readFileSync(pathM.join(res[0].dir, 'LEIA_ESTE_PAINEL.md'), 'utf8')) &&
    !/^- Deslacre/m.test(fsM.readFileSync(pathM.join(res[0].dir, 'LEIA_ESTE_PAINEL.md'), 'utf8')), 'LEIA do principal: com a Eficiência e sem o Deslacre na lista');
  check(keysOf(pL).join() === 'lot_flow' && pL.getAppBootstrap().app.panel === 'Criação de Lotes' &&
    /painel de Lotes\/Sacas/.test(fsM.readFileSync(pathM.join(res.filter(r => r.id === 'lotes')[0].dir, 'LEIA_ESTE_PAINEL.md'), 'utf8')),
    'pacote de Lotes (Apps Script): só a Criação de Lotes, com o nome embaixo do logo', keysOf(pL));
  check(keysOf(ctxOf('principal', {PAINEIS: 'damage'})).join() === 'damage' && ctxOf('lotes', {NOME_PAINEL: 'Lotes GRU'}).getAppBootstrap().app.panel === 'Lotes GRU',
    'Propriedades do script valem mais que o pacote');
  const files = d => fsM.readdirSync(d).sort();
  const gsP = files(res[0].dir), gsF = files(res[1].dir);
  check(gsP.join() === gsF.join() && ['Config.gs', 'Code.gs', 'Expedicao.gs', 'Index.html', 'Client.html', 'Styles.html', 'Mascot.html', 'appsscript.json', 'LEIA_ESTE_PAINEL.md'].every(f => gsP.indexOf(f) >= 0),
    'os dois pacotes com todos os arquivos do Apps Script', gsP);
  const differ = gsP.filter(f => fsM.readFileSync(pathM.join(res[0].dir, f), 'utf8') !== fsM.readFileSync(pathM.join(res[1].dir, f), 'utf8'));
  check(differ.sort().join() === 'Config.gs,LEIA_ESTE_PAINEL.md', 'pacotes iguais, menos a linha do Config.gs e o LEIA', differ);
  check(res.every(r => fsM.readFileSync(r.zip).slice(0, 2).toString() === 'PK'), 'ZIP de cada pacote');
  // Repositório (sem pacote): todos os painéis, como antes.
  check(/^const PACOTE_PAINEIS_ = \{so: '', fora: '', nome: ''\};$/m.test(fsM.readFileSync(pathM.join(__dirname, '..', 'Config.gs'), 'utf8')), 'Config.gs do repositório com todos os painéis');
  fsM.rmSync(out, {recursive: true, force: true});
}

// ---------- V4.15.2 (pedido): pacote do Node.js com os painéis do principal ----------
{
  const os = require('os'), pathM = require('path'), fsM = require('fs'), vmM = require('vm'), zlibM = require('zlib');
  const {buildNode} = require('../tools/gerar_paineis');
  const out = fsM.mkdtempSync(pathM.join(os.tmpdir(), 'jt-node-'));
  const zipBuf = fsM.readFileSync(buildNode(out).zip), dir = pathM.join(out, 'extraido');
  // Extrai o ZIP (cabeçalhos locais + deflate) como ficaria em C:\dashmaster.
  for (let i = 0; zipBuf.readUInt32LE(i) === 0x04034b50;) {
    const size = zipBuf.readUInt32LE(i + 18), nameLen = zipBuf.readUInt16LE(i + 26), start = i + 30 + nameLen + zipBuf.readUInt16LE(i + 28);
    const file = pathM.join(dir, zipBuf.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipBuf.slice(start, start + size)));
    i = start + size;
  }
  const root = pathM.join(dir, 'dashmaster');
  const keysOf = c => vmM.runInContext('Object.keys(INDICATORS)', c);
  const ctxNode = props => createContext({root, props: Object.assign({}, baseProps, props || {}), jms: fakeJms({}), quiet: true});
  const full = keysOf(createContext({props: baseProps, jms: fakeJms({}), quiet: true}));
  check(keysOf(ctxNode()).length === full.length - 1 && keysOf(ctxNode()).every(k => k !== 'lot_flow' && k !== 'no_move') && keysOf(ctxNode()).indexOf('efficiency') >= 0,
    'pacote Node.js: sem a Criação de Lotes (V4.21) e sem a Sem Movimentação (V4.40), com a Eficiência SP GRU (V4.35), sem precisar de propriedade', keysOf(ctxNode()));
  // V4.40: a Sem Movimentação é separada: PAINEIS_FORA não a traz; REATIVAR_PAINEIS = no_move traz.
  check(keysOf(ctxNode({PAINEIS_FORA: 'nenhum'})).length === full.length && keysOf(ctxNode({PAINEIS_FORA: 'nenhum'})).indexOf('no_move') < 0 &&
    keysOf(ctxNode({REATIVAR_PAINEIS: 'lot_flow,no_move'})).indexOf('no_move') >= 0,
    'pacote Node.js: PAINEIS_FORA = nenhum traz todos de volta (com a Eficiência); a Sem Movimentação só com REATIVAR_PAINEIS');
  const noLine = t => t.replace(/^const PACOTE_PAINEIS_ = .*$/m, '');
  const cfgRepo = fsM.readFileSync(pathM.join(__dirname, '..', 'Config.gs'), 'utf8'), cfgNode = fsM.readFileSync(pathM.join(root, 'Config.gs'), 'utf8');
  check(noLine(cfgNode) === noLine(cfgRepo) && /^const PACOTE_PAINEIS_ = \{so: '', fora: 'lot_flow', nome: '', mais: 'efficiency'\};$/m.test(cfgNode),
    'pacote Node.js: só a linha do pacote muda no Config.gs');
  check(fsM.existsSync(pathM.join(root, 'node', 'server.js')) && !fsM.existsSync(pathM.join(root, 'node', 'test')) && !fsM.existsSync(pathM.join(root, 'node', 'padrao.json')),
    'pacote Node.js com o servidor, sem os testes e sem padrao.json (porta 3000, link na 443)');
  // V4.21: painel de Lotes separado (Node.js) — outra pasta, porta 3400, link do Tailscale na 10000, atalho próprio.
  const {LOTS_NODE} = require('../tools/gerar_paineis');
  const zipL = fsM.readFileSync(buildNode(out, {variant: LOTS_NODE}).zip), dirL = pathM.join(out, 'extraido-lotes');
  for (let i = 0; zipL.readUInt32LE(i) === 0x04034b50;) {
    const size = zipL.readUInt32LE(i + 18), nameLen = zipL.readUInt16LE(i + 26), start = i + 30 + nameLen + zipL.readUInt16LE(i + 28);
    const file = pathM.join(dirL, zipL.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipL.slice(start, start + size)));
    i = start + size;
  }
  const rootL = pathM.join(dirL, 'dashmaster-lotes');
  const ctxL = createContext({root: rootL, props: Object.assign({}, baseProps), jms: fakeJms({}), quiet: true});
  const cfgModL = require(pathM.join(rootL, 'node', 'lib', 'config.js'));
  const cfgFileL = pathM.join(out, 'config-lotes.json');
  const prevEnv = process.env.DASHMASTER_CONFIG;
  process.env.DASHMASTER_CONFIG = cfgFileL;
  const confL = cfgModL.loadConfig();
  if (prevEnv === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnv;
  const created = JSON.parse(fsM.readFileSync(cfgFileL, 'utf8'));
  const batW = fsM.readFileSync(pathM.join(rootL, 'node', 'iniciar-com-windows.bat'), 'utf8'), batI = fsM.readFileSync(pathM.join(rootL, 'node', 'iniciar.bat'), 'utf8');
  check(keysOf(ctxL).join() === 'lot_flow' && ctxL.getAppBootstrap().app.panel === 'Criação de Lotes' && confL.porta === 3400 && confL.portaLink === 10000 &&
    confL.caminho === '' && created.porta === 3400 && created.portaLink === 10000 && created.caminho === '' && created.linkVersao === 2 && /JT DashMaster Lotes\.lnk/.test(batW) && !/JT DashMaster\.lnk/.test(batW) && /DashMaster Lotes/.test(batI) &&
    fsM.existsSync(pathM.join(rootL, 'LEIA_LOTES.md')) && fsM.existsSync(pathM.join(rootL, 'node', 'link-publico.bat')),
    'pacote Node.js de Lotes: só a Criação de Lotes, porta 3400, link na porta 10000 e atalho próprio', {keys: keysOf(ctxL), porta: confL.porta, link: confL.portaLink});
  // V4.22.5 (pedido "porta diferente para cada dash"): o config.json de quem usava /lotes (V4.21.5 a 4.22.4) ou :10000 (V4.21.4)
  // passa para a porta 10000, sem caminho, uma vez só; depois vale o que a pessoa escolher.
  process.env.DASHMASTER_CONFIG = cfgFileL;
  fsM.writeFileSync(cfgFileL, JSON.stringify({porta: 3400, portaLink: 443, caminho: '/lotes', senha: 'x', linkPublico: 'https://painel.exemplo.ts.net/lotes'}, null, 2));
  const migL = cfgModL.loadConfig();
  const migFile = JSON.parse(fsM.readFileSync(cfgFileL, 'utf8'));
  fsM.writeFileSync(cfgFileL, JSON.stringify({porta: 3400, portaLink: 10000, senha: 'x', linkPublico: 'https://painel.exemplo.ts.net:10000/'}, null, 2));
  const migOld = cfgModL.loadConfig();
  fsM.writeFileSync(cfgFileL, JSON.stringify(Object.assign({}, migFile, {caminho: '/lotes', portaLink: 443})));
  const keptL = cfgModL.loadConfig();
  if (prevEnv === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnv;
  check(migL.caminho === '' && migL.portaLink === 10000 && migL.linkPublico === 'https://painel.exemplo.ts.net:10000' && migFile.senha === 'x' &&
    migFile.linkVersao === 2 && migOld.portaLink === 10000 && migOld.caminho === '' && migOld.linkPublico === 'https://painel.exemplo.ts.net:10000' &&
    keptL.caminho === '/lotes' && keptL.portaLink === 443,
    'config.json com o link /lotes (ou o :10000 antigo) vai para a porta 10000 uma vez; depois vale o que a pessoa escolher',
    {migL: [migL.caminho, migL.portaLink, migL.linkPublico], migOld: [migOld.caminho, migOld.portaLink, migOld.linkPublico], keptL: [keptL.caminho, keptL.portaLink]});
  const batLink = fsM.readFileSync(pathM.join(rootL, 'node', 'link-publico.bat'), 'utf8');
  check(/funnel --bg --https=%PORTALINK% --set-path=%CAMINHO% http:\/\/127\.0\.0\.1:%PORTA%%CAMINHO%/.test(batLink) && /\r\n/.test(batLink) &&
    /--set-path=%CAMINHO% off/.test(batLink) && /^[\x00-\x7f]*$/.test(batLink), 'link-publico.bat liga o link no caminho (/lotes) do mesmo endereço');
  // V4.22.4: com dois cliques, ele roda dentro de um "cmd /k" (não some se o Windows parar o arquivo no meio). V4.22.6: na mesma
  // janela (sem "start": a primeira janela não pisca e fecha); sem o lib\link.js (pacote antigo), segue sem a conferência.
  check(/^@echo off\r\n(?:rem [^\r\n]*\r\n)*if \/i not "%~1"=="--na-janela" \(\r\n  cmd \/k call "%~f0" --na-janela\r\n  exit \/b\r\n\)/.test(batLink) &&
    !/\bstart\b/i.test(batLink) && /if not exist "%~dp0lib\\link\.js" set "NODEOK="/.test(batLink) &&
    !/pause/i.test(batLink.split(':fim')[1]), 'link-publico.bat roda numa janela só, que fica aberta (cmd /k)');
  // V4.22.5: o .bat lê as portas pelo lib\link.js (aplica o pacote no config.json), confere se o endereço já leva para OUTRO painel
  // (pergunta antes de trocar) e desliga os links antigos deste painel.
  check(/node "%~dp0lib\\link\.js" config 2\^>nul/.test(batLink) && /node "%~dp0lib\\link\.js" livre "%TS%" %PORTALINK% %PORTA% %CAMINHO%\r\nif errorlevel 2 goto ocupado/.test(batLink) &&
    /choice \/c SN/.test(batLink) && /node "%~dp0lib\\link\.js" limpar/.test(batLink) && fsM.existsSync(pathM.join(rootL, 'node', 'lib', 'link.js')),
    'link-publico.bat confere a porta do link antes de trocar e desliga os links antigos do mesmo painel');
  {
    // Tailscale simulado: "serve status --json" com o principal na 443, a Expedição Incorreta na 8443 e o /lotes antigo na 443.
    const {execFileSync: runF} = require('child_process');
    const tsDir = fsM.mkdtempSync(pathM.join(os.tmpdir(), 'jt-ts-')), tsFake = pathM.join(tsDir, 'tailscale'), tsLog = pathM.join(tsDir, 'chamadas.txt');
    const status = {Web: {'pc.exemplo.ts.net:443': {Handlers: {'/': {Proxy: 'http://127.0.0.1:3000'}, '/lotes': {Proxy: 'http://127.0.0.1:3400/lotes'}}},
      'pc.exemplo.ts.net:8443': {Handlers: {'/': {Proxy: 'http://127.0.0.1:3300'}}}}};
    fsM.writeFileSync(tsFake, '#!/usr/bin/env node\nconst fs = require("fs");\nfs.appendFileSync(' + JSON.stringify(tsLog) + ', process.argv.slice(2).join(" ") + "\\n");\n' +
      'if (process.argv[2] === "serve") process.stdout.write(' + JSON.stringify(JSON.stringify(status)) + ');\n');
    fsM.chmodSync(tsFake, 0o755);
    const linkJs = pathM.join(rootL, 'node', 'lib', 'link.js');
    const run = args => { try { return {code: 0, out: runF(process.execPath, [linkJs].concat(args), {encoding: 'utf8'})}; } catch (e) { return {code: e.status, out: String(e.stdout || '')}; } };
    const sorter8443 = run(['livre', tsFake, '8443', '3500']), lotes10000 = run(['livre', tsFake, '10000', '3400']), same = run(['livre', tsFake, '8443', '3300']);
    const limpa = run(['limpar', tsFake, '10000', '3400']);
    const calls = fsM.readFileSync(tsLog, 'utf8');
    check(sorter8443.code === 2 && /pc\.exemplo\.ts\.net:8443 ja leva para OUTRO painel deste computador \(porta 3300\)/.test(sorter8443.out) &&
      lotes10000.code === 0 && same.code === 0 && /Link antigo deste painel desligado: https:\/\/pc\.exemplo\.ts\.net\/lotes/.test(limpa.out) &&
      /funnel --https=443 --set-path=\/lotes off/.test(calls) && !/funnel --https=443 off/.test(calls) && !/--https=8443 .*off/.test(calls),
      'link.js: avisa quando a porta do link já é de outro painel (Expedição na 8443) e desliga só o /lotes antigo do mesmo painel',
      {sorter8443, lotes10000: lotes10000.code, limpa: limpa.out, calls});
    fsM.rmSync(tsDir, {recursive: true, force: true});
  }
  // V4.21.2: a porta do painel de Lotes não pode ser a de outro app no mesmo computador (a 3100 era a do Sorter).
  const portOf = f => Number((fsM.readFileSync(pathM.join(__dirname, '..', f), 'utf8').match(/^\s*porta:\s*(\d+)/m) || [])[1]);
  const others = {DashMaster: 3000, Sorter: portOf('sorter/server.js'), Pesquisa: portOf('pesquisa/server.js'), 'Expedição Incorreta': portOf('expedicao_incorreta/server.js')};
  check(Object.keys(others).every(k => others[k] > 0 && others[k] !== LOTS_NODE.padrao.porta) && LOTS_NODE.padrao.portaLink === 10000 && LOTS_NODE.padrao.caminho === '',
    'painel de Lotes numa porta livre (nenhum outro app usa a ' + LOTS_NODE.padrao.porta + ')', others);
  // V4.22: Produção do Sorter separada — pasta dashmaster-sorter, porta 3500, link /sorter, sem JMS, atalho próprio.
  const {SORTER_NODE} = require('../tools/gerar_paineis');
  const zipS = fsM.readFileSync(buildNode(out, {variant: SORTER_NODE}).zip), dirS = pathM.join(out, 'extraido-sorter');
  for (let i = 0; zipS.readUInt32LE(i) === 0x04034b50;) {
    const size = zipS.readUInt32LE(i + 18), nameLen = zipS.readUInt16LE(i + 26), start = i + 30 + nameLen + zipS.readUInt16LE(i + 28);
    const file = pathM.join(dirS, zipS.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipS.slice(start, start + size)));
    i = start + size;
  }
  const rootS = pathM.join(dirS, 'dashmaster-sorter');
  const ctxS = createContext({root: rootS, props: {}, jms: fakeJms({}), quiet: true});
  const cfgModS = require(pathM.join(rootS, 'node', 'lib', 'config.js'));
  const cfgFileS = pathM.join(out, 'config-sorter.json');
  process.env.DASHMASTER_CONFIG = cfgFileS;
  const confS = cfgModS.loadConfig();
  if (prevEnv === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnv;
  const batWS = fsM.readFileSync(pathM.join(rootS, 'node', 'iniciar-com-windows.bat'), 'utf8');
  const pagesS = require(pathM.join(rootS, 'node', 'lib', 'pages.js'));
  const cfgPageS = pagesS.configPage({version: 'x', dataDir: 'y', semJms: true}), cfgPageM = pagesS.configPage({version: 'x', dataDir: 'y'});
  check(keysOf(ctxS).join() === 'sorter_flow' && ctxS.getAppBootstrap().app.panel === 'Produção do Sorter' && confS.porta === 3500 &&
    confS.portaLink === 8443 && confS.caminho === '' && confS.semJms === true && /JT DashMaster Sorter\.lnk/.test(batWS) &&
    fsM.existsSync(pathM.join(rootS, 'LEIA_SORTER.md')) && !fsM.existsSync(pathM.join(rootS, 'LEIA_LOTES.md')) &&
    /Sorter da base/.test(cfgPageS) && !/AuthToken do JMS/.test(cfgPageS) && /AuthToken do JMS/.test(cfgPageM) && !/Sorter da base/.test(cfgPageM) &&
    Object.keys(others).concat(['Lotes']).every(k => (k === 'Lotes' ? LOTS_NODE.padrao.porta : others[k]) !== SORTER_NODE.padrao.porta),
    'pacote Node.js da Produção do Sorter: só ela, porta 3500, link na porta 8443, Configurações com o sorter no lugar do AuthToken',
    {keys: keysOf(ctxS), porta: confS.porta, caminho: confS.caminho});
  // V4.22.5: cada painel na sua porta do link (o Funnel só aceita 443, 8443 e 10000): principal 443, Sorter 8443, Lotes 10000.
  const linkPorts = [443, SORTER_NODE.padrao.portaLink, LOTS_NODE.padrao.portaLink];
  check(new Set(linkPorts).size === 3 && linkPorts.every(p => [443, 8443, 10000].indexOf(p) >= 0) && !SORTER_NODE.padrao.caminho && !LOTS_NODE.padrao.caminho,
    'cada painel na sua porta do link do Tailscale (443, 8443, 10000)', linkPorts);
  // O painel do Sorter nunca aparece no principal (nem no pacote Node.js principal, nem com PAINEIS_FORA do usuário).
  check(keysOf(ctxNode()).indexOf('sorter_flow') < 0 && keysOf(ctxNode({PAINEIS_FORA: 'damage'})).indexOf('sorter_flow') < 0 &&
    full.indexOf('sorter_flow') < 0, 'Produção do Sorter fora do painel principal (painel separado)');
  // V4.30: PA SHEIN separado — pasta dashmaster-pa-shein, porta 3900, link /pa-shein na 443 (as 3 portas do Funnel já têm dono).
  const {PA_SHEIN_NODE} = require('../tools/gerar_paineis');
  const zipP = fsM.readFileSync(buildNode(out, {variant: PA_SHEIN_NODE}).zip), dirP = pathM.join(out, 'extraido-pa-shein');
  for (let i = 0; zipP.readUInt32LE(i) === 0x04034b50;) {
    const size = zipP.readUInt32LE(i + 18), nameLen = zipP.readUInt16LE(i + 26), start = i + 30 + nameLen + zipP.readUInt16LE(i + 28);
    const file = pathM.join(dirP, zipP.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipP.slice(start, start + size)));
    i = start + size;
  }
  const rootP = pathM.join(dirP, 'dashmaster-pa-shein');
  const ctxP = createContext({root: rootP, props: {}, jms: fakeJms({}), quiet: true});
  const cfgModP = require(pathM.join(rootP, 'node', 'lib', 'config.js'));
  const prevEnvP = process.env.DASHMASTER_CONFIG;
  process.env.DASHMASTER_CONFIG = pathM.join(out, 'config-pa-shein.json');
  const confP = cfgModP.loadConfig();
  if (prevEnvP === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnvP;
  const batWP = fsM.readFileSync(pathM.join(rootP, 'node', 'iniciar-com-windows.bat'), 'utf8');
  const usadas = Object.keys(others).map(k => others[k]).concat([LOTS_NODE.padrao.porta, SORTER_NODE.padrao.porta, 3600, 3700, 3800]);
  check(keysOf(ctxP).join() === 'pa_receipt,pa_dispatch' && ctxP.getAppBootstrap().app.panel === 'PA SHEIN' && ctxP.getAppBootstrap().center === 'PA SHEIN-GRU-SP' &&
    ctxNode().getAppBootstrap().center === 'SP GRU' && confP.porta === 3900 &&
    confP.portaLink === 10000 && confP.caminho === '' && /JT DashMaster PA SHEIN\.lnk/.test(batWP) &&
    fsM.existsSync(pathM.join(rootP, 'LEIA_PA_SHEIN.md')) && !fsM.existsSync(pathM.join(rootP, 'node', 'config.json')) &&
    usadas.indexOf(PA_SHEIN_NODE.padrao.porta) < 0 && keysOf(ctxNode()).every(k => k.indexOf('pa_') !== 0) && full.every(k => k.indexOf('pa_') !== 0),
    'pacote Node.js do PA SHEIN: só os 2 painéis dele, porta 3900 livre, link na porta 10000 (no lugar do Lotes); fora do principal',
    {keys: keysOf(ctxP), porta: confP.porta, caminho: confP.caminho});
  // V4.30.1 (pedido "Coloque no lugar dos lotes"): config.json de quem instalou com o link /pa-shein (linkVersao 2) passa para a 10000.
  const cfgAntigoP = pathM.join(out, 'config-pa-shein-antigo.json');
  fsM.writeFileSync(cfgAntigoP, JSON.stringify({porta: 3900, portaLink: 443, caminho: '/pa-shein', linkVersao: 2,
    linkPublico: 'https://computador-teste.exemplo.ts.net/pa-shein', senha: 'x'}));
  process.env.DASHMASTER_CONFIG = cfgAntigoP;
  const confAntigoP = cfgModP.loadConfig();
  if (prevEnvP === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnvP;
  const salvoP = JSON.parse(fsM.readFileSync(cfgAntigoP, 'utf8'));
  check(confAntigoP.portaLink === 10000 && confAntigoP.caminho === '' && confAntigoP.linkPublico === 'https://computador-teste.exemplo.ts.net:10000' &&
    salvoP.linkVersao === 3 && salvoP.senha === 'x', 'PA SHEIN instalado com /pa-shein: o config.json passa para a porta 10000 uma vez (senha mantida)', salvoP);
  // V4.33: Eficiência do SP GRU separada — pasta dashmaster-eficiencia, porta 4000, link /eficiencia na 443, base do Feishu em Configurações.
  const {EFICIENCIA_NODE} = require('../tools/gerar_paineis');
  const zipE = fsM.readFileSync(buildNode(out, {variant: EFICIENCIA_NODE}).zip), dirE = pathM.join(out, 'extraido-eficiencia');
  for (let i = 0; zipE.readUInt32LE(i) === 0x04034b50;) {
    const size = zipE.readUInt32LE(i + 18), nameLen = zipE.readUInt16LE(i + 26), start = i + 30 + nameLen + zipE.readUInt16LE(i + 28);
    const file = pathM.join(dirE, zipE.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipE.slice(start, start + size)));
    i = start + size;
  }
  const rootE = pathM.join(dirE, 'dashmaster-eficiencia');
  const ctxEf = createContext({root: rootE, props: {}, jms: fakeJms({}), quiet: true});
  const cfgModE = require(pathM.join(rootE, 'node', 'lib', 'config.js'));
  process.env.DASHMASTER_CONFIG = pathM.join(out, 'config-eficiencia.json');
  const confE = cfgModE.loadConfig();
  if (prevEnvP === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnvP;
  const pagE = require(pathM.join(rootE, 'node', 'lib', 'pages.js')).configPage({version: 'x', dataDir: out, semJms: false, feishuBase: confE.feishuBase});
  check(keysOf(ctxEf).join() === 'efficiency' && ctxEf.getAppBootstrap().app.panel === 'Eficiência SP GRU' && confE.porta === 4000 && confE.portaLink === 443 &&
    confE.caminho === '/eficiencia' && confE.feishuBase === true && /Planilhas do Feishu \(Eficiência\)/.test(pagE) && /Entrar com o Feishu/.test(pagE) && /AuthToken do JMS/.test(pagE) &&
    fsM.existsSync(pathM.join(rootE, 'Eficiencia.gs')) && fsM.existsSync(pathM.join(rootE, 'LEIA_EFICIENCIA.md')) && !fsM.existsSync(pathM.join(rootE, 'node', 'config.json')) &&
    usadas.concat([PA_SHEIN_NODE.padrao.porta]).indexOf(EFICIENCIA_NODE.padrao.porta) < 0 && keysOf(ctxNode()).indexOf('efficiency') >= 0 && full.indexOf('efficiency') < 0,
    'pacote Node.js da Eficiência: só o painel dela, porta 4000 livre, link /eficiencia na 443, planilhas do Feishu em Configurações; V4.35: também no principal',
    {keys: keysOf(ctxEf), porta: confE.porta, caminho: confE.caminho});
  // V4.40 (pedido): Sem Movimentação separada — pasta dashmaster-sem-movimentacao, porta 4100, link /sem-movimentacao na 443, e na
  // 1ª vez traz do banco do principal os dias já salvos e o AuthToken.
  const {SEM_MOV_NODE} = require('../tools/gerar_paineis');
  const zipM = fsM.readFileSync(buildNode(out, {variant: SEM_MOV_NODE}).zip), dirM = pathM.join(out, 'extraido-sem-mov');
  for (let i = 0; zipM.readUInt32LE(i) === 0x04034b50;) {
    const size = zipM.readUInt32LE(i + 18), nameLen = zipM.readUInt16LE(i + 26), start = i + 30 + nameLen + zipM.readUInt16LE(i + 28);
    const file = pathM.join(dirM, zipM.slice(i + 30, i + 30 + nameLen).toString('utf8'));
    fsM.mkdirSync(pathM.dirname(file), {recursive: true});
    fsM.writeFileSync(file, zlibM.inflateRawSync(zipM.slice(start, start + size)));
    i = start + size;
  }
  const rootM = pathM.join(dirM, 'dashmaster-sem-movimentacao');
  const ctxM = createContext({root: rootM, props: {}, jms: fakeJms({}), quiet: true});
  const cfgModM = require(pathM.join(rootM, 'node', 'lib', 'config.js'));
  process.env.DASHMASTER_CONFIG = pathM.join(out, 'config-sem-mov.json');
  const confM = cfgModM.loadConfig();
  if (prevEnvP === undefined) delete process.env.DASHMASTER_CONFIG; else process.env.DASHMASTER_CONFIG = prevEnvP;
  const batWM = fsM.readFileSync(pathM.join(rootM, 'node', 'iniciar-com-windows.bat'), 'utf8');
  const principalReal = keysOf(createContext({root, props: {}, jms: fakeJms({}), quiet: true}));
  check(keysOf(ctxM).join() === 'no_move' && ctxM.getAppBootstrap().app.panel === 'Sem Movimentação' && confM.porta === 4100 && confM.portaLink === 443 &&
    confM.caminho === '/sem-movimentacao' && confM.importarDoPrincipal === 'no_move' && /JT DashMaster Sem Movimentacao\.lnk/.test(batWM) &&
    fsM.existsSync(pathM.join(rootM, 'LEIA_SEM_MOVIMENTACAO.md')) && fsM.existsSync(pathM.join(rootM, 'node', 'lib', 'importar.js')) &&
    !fsM.existsSync(pathM.join(rootM, 'node', 'config.json')) &&
    usadas.concat([PA_SHEIN_NODE.padrao.porta, EFICIENCIA_NODE.padrao.porta]).indexOf(SEM_MOV_NODE.padrao.porta) < 0 &&
    principalReal.indexOf('no_move') < 0 && principalReal.indexOf('wrong_send') >= 0 && vmM.runInContext('Object.keys(HISTORY_INDICATORS_).join()', ctxM) === 'no_move_hist' &&
    vmM.runInContext('Object.keys(HISTORY_INDICATORS_).length', createContext({root, props: {}, jms: fakeJms({}), quiet: true})) === 0,
    'pacote Node.js da Sem Movimentação: só ela (e o Histórico), porta 4100 livre, link /sem-movimentacao; o principal sem ela',
    {keys: keysOf(ctxM), porta: confM.porta, caminho: confM.caminho, principal: principalReal});

  // Os dias do principal vêm para o painel novo (uma vez), com as listas; o token vem e acompanha a troca no principal.
  {
    const {openDb} = require('../node/lib/db');
    const imp = require(pathM.join(rootM, 'node', 'lib', 'importar.js'));
    const base = pathM.join(out, 'dois-paineis');
    const mainDir = pathM.join(base, 'dashmaster', 'node', 'dados'), semDir = pathM.join(base, 'dashmaster-sem-movimentacao', 'node', 'dados');
    fsM.mkdirSync(pathM.join(mainDir, 'arquivos'), {recursive: true});
    fsM.mkdirSync(semDir, {recursive: true});
    const mdb = openDb(pathM.join(mainDir, 'dashmaster.db'));
    mdb.prepare('INSERT INTO spreadsheets (id, name, tz, created) VALUES (?, ?, ?, ?)').run('db', 'Banco', 'America/Sao_Paulo', 1);
    const aba = (name, head, rows) => {
      const id = mdb.prepare('INSERT INTO sheets (ss, name, pos) VALUES (?, ?, ?)').run('db', name, 1).lastInsertRowid;
      [head].concat(rows).forEach((v, i) => mdb.prepare('INSERT INTO rows (sheet, r, v) VALUES (?, ?, ?)').run(id, i + 1, JSON.stringify(v)));
    };
    aba('RATES', ['indicator', 'date', 'rate'], [['wrong_send', '2026-12-10', 1], ['no_move', {$d: Date.UTC(2026, 11, 10, 3)}, 2], ['no_move', '2026-12-11', 3],
      ['no_move:Sem movimentação', '2026-12-11', 4], ['no_move_hist', '2026-12-09', 5]]);
    aba('DAY_FILES', ['indicator', 'date', 'fileId'], [['no_move', '2026-12-11', 'arqSemMov1'], ['wrong_send', '2026-12-11', 'arqEnvio1']]);
    aba('DAY_STATUS', ['indicator', 'date', 'summaryStatus'], [['no_move', '2026-12-11', 'COMPLETE'], ['sc_sc', '2026-12-11', 'COMPLETE']]);
    ['arqSemMov1', 'arqEnvio1'].forEach(f => {
      fsM.writeFileSync(pathM.join(mainDir, 'arquivos', f), 'conteudo-' + f);
      mdb.prepare('INSERT INTO files (id, name, folder, type, size, created) VALUES (?, ?, ?, ?, ?, ?)').run(f, f + '.json.gz', 'pasta1', 'application/gzip', 10, 1);
    });
    mdb.prepare('INSERT INTO folders (id, name, created) VALUES (?, ?, ?)').run('pasta1', 'Arquivos', 1);
    mdb.prepare('INSERT INTO props (k, v) VALUES (?, ?)').run('JMS_AUTHTOKEN', 'TOKEN_FICTICIO_PRINCIPAL_1');
    mdb.prepare('INSERT INTO props (k, v) VALUES (?, ?)').run('JMS_AUTH_MODE', 'AUTHTOKEN');
    const sdb = openDb(pathM.join(semDir, 'dashmaster.db'));
    const cfgImp = {importarDoPrincipal: 'no_move', bancoPrincipal: '', dataDir: semDir, filesDir: pathM.join(semDir, 'arquivos')};
    const logs = [];
    const lg = (n, t) => logs.push(n + ' ' + t);
    const r1 = imp.importDays(cfgImp, sdb, lg), r2 = imp.importDays(cfgImp, sdb, lg);
    const linhas = name => {
      const sh = sdb.prepare('SELECT id FROM sheets WHERE ss = ? AND name = ?').get('db', name);
      return sh ? sdb.prepare('SELECT v FROM rows WHERE sheet = ? ORDER BY r').all(sh.id).map(x => JSON.parse(x.v)) : [];
    };
    const rates = linhas('RATES');
    const t1 = imp.syncToken(cfgImp, sdb, lg);
    const tok = () => (sdb.prepare('SELECT v FROM props WHERE k = ?').get('JMS_AUTHTOKEN') || {}).v;
    const tokA = tok();
    sdb.prepare('UPDATE props SET v = ? WHERE k = ?').run('TOKEN_FICTICIO_COLADO_AQUI', 'JMS_AUTHTOKEN');
    const t2 = imp.syncToken(cfgImp, sdb, lg), tokB = tok();
    mdb.prepare('UPDATE props SET v = ? WHERE k = ?').run('TOKEN_FICTICIO_PRINCIPAL_2', 'JMS_AUTHTOKEN');
    const t3 = imp.syncToken(cfgImp, sdb, lg), tokC = tok();
    check(r1.dias === 3 && r1.arquivos === 1 && r2.pulado === 'já importado' && rates.length === 5 && rates[0][0] === 'indicator' &&
      rates.slice(1).every(r => /^no_move/.test(r[0])) && linhas('DAY_FILES').length === 2 && linhas('DAY_STATUS').length === 2 &&
      fsM.readFileSync(pathM.join(semDir, 'arquivos', 'arqSemMov1'), 'utf8') === 'conteudo-arqSemMov1' && !fsM.existsSync(pathM.join(semDir, 'arquivos', 'arqEnvio1')) &&
      sdb.prepare('SELECT COUNT(*) AS n FROM files').get().n === 1 && sdb.prepare('SELECT COUNT(*) AS n FROM folders').get().n === 1 &&
      mdb.prepare('SELECT COUNT(*) AS n FROM rows').get().n === 12,
      'Sem Movimentação separada: os dias dela (e só os dela) vêm do banco do principal uma vez, com as listas; o principal não muda',
      {r1, r2, rates: rates.length});
    check(t1 === 'copiado' && tokA === 'TOKEN_FICTICIO_PRINCIPAL_1' && t2 === 'igual' && tokB === 'TOKEN_FICTICIO_COLADO_AQUI' &&
      t3 === 'copiado' && tokC === 'TOKEN_FICTICIO_PRINCIPAL_2' && logs.every(l => !/TOKEN_FICTICIO/.test(l)),
      'AuthToken: vem do principal na 1ª vez; o colado aqui vale até o principal trocar o dele; nunca aparece no registro', {t1, t2, t3, logs});
    mdb.close(); sdb.close();
  }
  fsM.rmSync(out, {recursive: true, force: true});
}

// ---------- V4.4: Triagem errada — lote e login vazios pela Consulta das bipagens (tempo real), como o PDF ----------
{
  const {scanHash} = require('./mocks');
  const days44 = {[D19]: makeDay(D19, 44)};
  const se = days44[D19].se;
  // Como no PDF: remessas sem Número da Saca, Unidade de Empacotamento e Operador do Bipe de Envio (uma em cada 3);
  // e algumas só sem o operador.
  se.forEach((r, i) => {
    if (i % 3 === 0) { r.packageNo = null; r.scanuser = null; r.baggingNetworkName = null; }
    else if (i % 4 === 1) r.scanuser = '';
  });
  const cfgSe = createContext({props: baseProps, jms: fakeJms({}), quiet: true}).getIndicatorConfig_('sorting_error');
  check(cfgSe.scans && /scanRecordQuery\/listPage$/.test(cfgSe.scans.endpoint) && cfgSe.scans.fill.lot === 'belongNo' && cfgSe.scans.fill.login === 'scanEmp' &&
    cfgSe.scans.scanTypes[0] === 'Encomenda inserida em lote' && cfgSe.fillEmpty.offenderBase === '@center', 'Triagem: configuração da Consulta das bipagens (lote = Número do lote, login = Digitalizador)');
  const c44 = freshCtx(days44);
  c44.queueHistory(D19, D19, true);
  runAll(c44);
  const S44 = c44.__state;
  const calls = S44.fetches.filter(f => /scanRecordQuery\/listPage$/.test(f.url));
  check(calls.length > 0 && calls.every(f => f.payload.scanSite === '30001' && f.payload.billType === 1 && f.payload.scanType === '建包扫描' && f.payload.sortName === 'scanDate' &&
    f.payload.sortOrder === 'asc' && f.payload.size === 100 && f.payload.bilNos.length <= 40 && f.payload.countryId === '1' && /00:00:00$/.test(f.payload.startDates) && /23:59:59$/.test(f.payload.endDates)),
    'Consulta das bipagens como a tela (remessas, base 30001, tipo "Encomenda inserida em lote" = 建包扫描, mais antigo primeiro, 100 por página)', calls.slice(0, 1).map(f => f.payload));
  const needs = se.filter(r => !r.packageNo || !r.scanuser).map(r => r.billcode);
  const asked = [].concat(...calls.filter(f => f.payload.current === 1).map(f => f.payload.bilNos));
  check(asked.length === needs.length && new Set(asked).size === needs.length && needs.every(w => asked.indexOf(w) >= 0), 'só as remessas sem lote/login são consultadas, cada uma uma vez', [asked.length, needs.length]);
  const exp = w => { const h = scanHash(w); return h % 6 === 0 ? null : {lot: 'BRFIC' + (100 + h % 800), login: 'DIGITALIZADOR FICTICIO ' + (h % 4 + 1)}; };
  const rows44 = c44.getArchivedRange_('sorting_error', D19, D19).rows, byW = {};
  rows44.forEach(r => { byW[r.shipment] = r; });
  const bad = [];
  se.forEach(r => {
    const row = byW[r.billcode] || {}, e = exp(r.billcode);
    const wantLot = r.packageNo || (e ? e.lot : ''), wantLogin = r.scanuser || (e ? e.login : '');
    if (String(row.lot || '') !== wantLot || String(row.login || '') !== wantLogin) bad.push([row.lot, row.login, wantLot, wantLogin]);
  });
  check(rows44.length === se.length && !bad.length, 'lote = Número do lote e login = Digitalizador do 1º bipe "Encomenda inserida em lote" na SP GRU, só nos vazios', bad.slice(0, 3));
  check(!rows44.some(r => /BRFICDEPOIS|BROUTRAFIC/.test(r.lot || '') || /TARDE|OUTRO DIGITALIZADOR/.test(r.login || '')), 'nunca o bipe repetido mais tarde nem o de outra base');
  check(se.filter(r => !r.baggingNetworkName).every(r => byW[r.billcode].offenderBase === 'SP GRU'), 'Unidade de Empacotamento sem informação = SP GRU');
  const filled = needs.filter(w => exp(w)).length;
  const cov44 = c44.scanCoverage_('sorting_error', D19, D19)[D19];
  check(cov44 && cov44.total === needs.length && cov44.found === filled && c44.getDayStatus_('sorting_error', D19).details === 'COMPLETE' && !c44.getDayStatus_('sorting_error', D19).error,
    'mapa do dia: remessas consultadas e completadas; o dia segue completo', cov44);
  // Detalhe baixado de novo: o que já foi achado continua (sem consultar de novo as já completadas).
  const before = calls.length;
  c44.enqueueJobs_([['DETAIL_INIT', 'sorting_error', D19, 1]], {reset: true});
  runAll(c44);
  const again = S44.fetches.filter(f => /scanRecordQuery\/listPage$/.test(f.url)).slice(before);
  const re = [].concat(...again.filter(f => f.payload.current === 1).map(f => f.payload.bilNos));
  const rows44b = c44.getArchivedRange_('sorting_error', D19, D19).rows;
  check(re.every(w => !exp(w)) && rows44b.filter(r => /^BRFIC\d/.test(r.lot || '')).length === rows44.filter(r => /^BRFIC\d/.test(r.lot || '')).length,
    'detalhe rebaixado mantém o lote/login achado; só as sem o bipe são consultadas de novo (até 2 vezes)', re.length);
  // Recusa da consulta: a Triagem continua completa, sem erro; só o aviso no LOG.
  const c44r = freshCtx({[D19]: days44[D19]}, {scanReject: true});
  c44r.queueHistory(D19, D19, true);
  runAll(c44r);
  const st44r = c44r.getDayStatus_('sorting_error', D19);
  check(st44r.details === 'COMPLETE' && !st44r.error && c44r.getArchivedRange_('sorting_error', D19, D19).rows.length === se.length &&
    c44r.allTabRows_('LOG').some(r => /Consulta das bipagens recusada/.test(String(r[4] || r[3] || r.join(' ')))),
    'Consulta das bipagens recusada: a Triagem aparece igual, com aviso no LOG');
  // Migração V4.4: os dias já baixados entram na fila uma vez.
  delete c44.__state.props.MIGRATION_V44;
  check(c44.migrateToV44_() === 1 && c44.pendingJobs_().some(j => j.type === 'SCANS' && j.date === D19) && c44.migrateToV44_() === 0, 'V4.4: dias já baixados da Triagem entram na fila uma vez');
  const dg = c44.diagnosticarBipagensTriagem(D19);
  check(/Consulta das bipagens com/.test(dg.texto) && /Encomenda inserida em lote/.test(dg.texto) && !/\d{12,}/.test(dg.texto), 'diagnosticarBipagensTriagem() sem número de remessa', dg.texto);
}

// ---------- V4.4.1: Propriedades do script só com as configurações (o editor do Apps Script não edita mais de 50) ----------
{
  const c0 = createContext({props: baseProps, jms: fakeJms({}), quiet: true});
  const today = c0.isoToday_(), ago = n => c0.addDaysIso_(today, -n);
  // Como nas telas do usuário (painel principal depois da separação): estado interno de versões anteriores misturado
  // com as configurações nas Propriedades do script — mais de 50.
  const old = {GOOGLE_PLAN_AUTO: 'gmail', GROUPED_LAYOUT_ARRIVAL_FLOW: 'v1x', GROUPED_LAYOUT_LOT_FLOW: 'v1y', JMS_TRIP_BATCH: '50',
    MIGRATION_V41: '2026-10-05T00:00:00Z', MIGRATION_V414: '2026-10-21T00:00:00Z', MIGRATION_V4141: '2026-10-22T00:00:00Z', QUEUE_HINT_V37: '{"s":"IDLE","at":1}', STAMP_WRONG_SEND: '{"t":1,"d":{}}', V37_INSTALLED_AT: '2026-09-20T00:00:00Z'};
  ['ARRIVAL_FLOW', 'SEND_FLOW', 'LOT_FLOW', 'NO_MOVE', 'NO_MOVE_HIST'].forEach(ind => { for (let d = 0; d < 9; d++) old['GROUPED_PROG_' + ind + '_' + ago(d)] = '{"at":"x","units":' + d + '}'; });
  old['GROUPED_PROG_LOT_FLOW_' + ago(40)] = '{"units":1}';
  old['GROUPED_PLANDATA_ARRIVAL_FLOW_' + ago(1)] = '{"v":1}';
  old['GROUPED_PLAN_SEND_FLOW_' + ago(2)] = '{"o":"route"}';
  old['GROUPED_USED_MS_' + ago(1)] = '2076055'; old['GROUPED_USED_MS_' + today] = '1000'; old['GROUPED_PARALLEL_' + ago(2)] = '4';
  old['SEND_SHIFTS_' + ago(1)] = '{}';
  ['ARRIVAL_FLOW', 'DAMAGE', 'LOT_FLOW', 'MISSING_DISPATCH', 'MISSING_RECEIPT', 'NO_MOVE', 'SC_DC', 'SC_SC', 'SEND_FLOW', 'SORTING_ERROR', 'WRONG_SEND']
    .forEach(k => { old['HISTORY_FILL_' + k] = '2026-10-01T08:05:53Z'; });
  const settings = {JMS_AUTHTOKEN: 'TOKEN_ANTIGO_FICTICIO', JMS_AUTH_MODE: 'AUTHTOKEN', DATA_START_DATE: '2026-09-17', PAINEIS_FORA: 'arrival_flow,send_flow',
    GROUPED_CLIENT_ROWS: '60000', DETAIL_DAYS_ARRIVAL_FLOW: '120', ATUALIZACAO_MIN: '60', REATIVAR_PAINEIS: 'lot_flow'};
  const cP = createContext({props: Object.assign({}, settings, old), jms: fakeJms({[D19]: makeDay(D19, 61)}), quiet: true, separateUserProps: true});
  cP.setupProject();
  check(Object.keys(cP.__state.props).length > 50, 'cenário: mais de 50 Propriedades do script', Object.keys(cP.__state.props).length);
  const rP = cP.organizarPropriedades();
  const left = Object.keys(cP.__state.props).sort(), U = cP.__state.userProps;
  check(left.every(k => !cP.isInternalProp_(k)) && left.length <= 12 && ['JMS_AUTHTOKEN', 'DATA_START_DATE', 'PAINEIS_FORA', 'GROUPED_CLIENT_ROWS', 'DB_SPREADSHEET_ID'].every(k => left.indexOf(k) >= 0),
    'Propriedades do script só com as configurações e os IDs da planilha/pastas', left);
  check(!/TOKEN_ANTIGO/.test(rP.texto) && /JMS_AUTHTOKEN/.test(rP.texto) && rP.movidas > 40, 'organizarPropriedades() mostra só os nomes, nunca os valores', rP.texto);
  check(!Object.keys(U).some(k => /^GROUPED_(PROG|PLANDATA|PLAN)_(ARRIVAL|SEND)_FLOW_/.test(k)) && U['GROUPED_PROG_LOT_FLOW_' + today] && U['GROUPED_PROG_NO_MOVE_HIST_' + ago(1)] &&
    !U['GROUPED_PROG_LOT_FLOW_' + ago(40)] && !U['GROUPED_USED_MS_' + ago(1)] && U['GROUPED_USED_MS_' + today] === '1000' && !U['GROUPED_PARALLEL_' + ago(2)] &&
    !U['SEND_SHIFTS_' + ago(1)] && U.JMS_TRIP_BATCH === '50' && U.HISTORY_FILL_DAMAGE && U.GROUPED_LAYOUT_LOT_FLOW,
    'internas no armazenamento interno; apagadas as do painel desligado (Recebimento/Expedição) e de dias passados', Object.keys(U).length);
  check(cP.tripBatch_() === 50 && cP.getProp_('GROUPED_CLIENT_ROWS', '') === '60000', 'valores internos e configurações continuam valendo');
  // A fila inteira com o estado interno separado: nada interno volta para as Propriedades do script.
  cP.queueHistory(D19, D19, true);
  runAll(cP);
  check(ALL.every(k => cP.getDayStatus_(k, D19).details === 'COMPLETE') &&
    Object.keys(cP.__state.props).every(k => !cP.isInternalProp_(k)), 'fila completa; nenhuma chave interna volta para as Propriedades do script',
    Object.keys(cP.__state.props).filter(k => cP.isInternalProp_(k)));
  check(cP.organizePropsCore_(false) === null, 'organização automática: uma vez por dia (ou quando aparecer chave interna)');
  cP.__state.props.JMS_PAGE_SIZE_WRONG_SEND = '500';
  check(cP.organizePropsCore_(false).movidas === 1 && !('JMS_PAGE_SIZE_WRONG_SEND' in cP.__state.props) && U.JMS_PAGE_SIZE_WRONG_SEND === '500', 'chave interna nova nas Propriedades do script é movida na próxima execução');
  // Token vencido → pausa (estado interno); token novo nas Propriedades do script → a fila volta sozinha.
  const optsT = {appError: {code: 135010037, msg: 'token失效，请重新登录'}};
  const cT2 = createContext({props: Object.assign({}, baseProps), jms: fakeJms({[D19]: makeDay(D19, 62)}, optsT), quiet: true, separateUserProps: true});
  cT2.setupProject();
  cT2.queueHistory(D19, D19, true);
  runAll(cT2, 2);
  check(cT2.publicPauses_().length > 0 && cT2.__state.userProps.SYNC_PAUSE_V37 && !cT2.__state.props.SYNC_PAUSE_V37, 'pausa por token vencido fica no armazenamento interno');
  delete optsT.appError;
  cT2.__state.props.JMS_AUTHTOKEN = 'TOKEN_NOVO_FICTICIO';
  runAll(cT2);
  check(cT2.publicPauses_().length === 0 && ALL.every(k => cT2.getDayStatus_(k, D19).details === 'COMPLETE'), 'token novo nas Propriedades do script: a fila volta sozinha');
}

// ---------- V4.4.2: cota diária de consultas externas (UrlFetch) — sem erro vermelho e com economia antes do fim ----------
{
  const c0 = createContext({props: baseProps, jms: fakeJms({}), quiet: true});
  const today = c0.isoToday_(), ago = n => c0.addDaysIso_(today, -n), Y = ago(1), OLD = ago(5);
  // (a) Cota esgotada no meio da fila: aviso no topo (pausa de 1 h), nenhum erro gravado no dia.
  const cQ2 = freshCtx({[D19]: makeDay(D19, 71)}, null, {COTA_GOOGLE: 'gmail'});
  const realFetch = cQ2.UrlFetchApp.fetch, realAll = cQ2.UrlFetchApp.fetchAll;
  const boom = () => { throw new Error('Service invoked too many times for one day: urlfetch.'); };
  cQ2.UrlFetchApp.fetch = boom; cQ2.UrlFetchApp.fetchAll = boom;
  cQ2.queueHistory(D19, D19, true);
  runAll(cQ2, 2);
  const stQ = cQ2.allTabRows_('STATUS').filter(r => r[8]);
  check(cQ2.publicPauses_().some(p => p.kind === 'QUOTA') && !stQ.some(r => /urlfetch|Cota diária/i.test(String(r[8]))) &&
    cQ2.pendingJobs_().length > 0 && cQ2.pendingJobs_().every(j => j.attempts === 0),
    'cota esgotada: aviso no topo (nova tentativa em 1 h), nenhum erro vermelho no dia, nenhuma tentativa gasta', stQ.map(r => r[8]));
  // Gravação antiga (versões anteriores) com o erro da cota no dia: o painel não mostra mais.
  cQ2.updateDayStatus_('wrong_send', D19, {error: 'Cota diária do Google esgotada ao consultar o JMS: Service invoked too many times for one day: urlfetch.'});
  check(cQ2.lastErrorFor_('wrong_send', D19, D19) === null, 'erro antigo da cota no dia não vira o aviso vermelho');
  cQ2.UrlFetchApp.fetch = realFetch; cQ2.UrlFetchApp.fetchAll = realAll;
  // (a2) V4.15.1: a mesma cota com a mensagem em PORTUGUÊS (conta Google em português). Antes virava "Falha de rede", sem pausa,
  // e a fila tentava de novo a cada hora com o aviso vermelho. Agora: pausa, sem erro no dia, e a fila espera o dia seguinte
  // (a cota é da conta: outros projetos do Apps Script gastam e o contador daqui não vê).
  const cPT = freshCtx({[D19]: makeDay(D19, 75)}, null, {COTA_GOOGLE: 'gmail'});
  const realPT = cPT.UrlFetchApp.fetch, realPTAll = cPT.UrlFetchApp.fetchAll;
  const boomPT = () => { throw new Error('Serviço chamado muitas vezes no mesmo dia: urlfetch.'); };
  cPT.UrlFetchApp.fetch = boomPT; cPT.UrlFetchApp.fetchAll = boomPT;
  cPT.queueHistory(D19, D19, true);
  runAll(cPT, 2);
  const stPT = cPT.allTabRows_('STATUS').filter(r => r[8]);
  check(cPT.publicPauses_().some(p => p.kind === 'QUOTA') && !stPT.some(r => /urlfetch|Cota diária|Falha de rede/i.test(String(r[8]))) &&
    cPT.pendingJobs_().length > 0 && cPT.pendingJobs_().every(j => j.attempts === 0),
    'cota em português: pausa, nenhum erro vermelho no dia, nenhuma tentativa gasta', {p: cPT.publicPauses_(), st: stPT.map(r => r[8])});
  check(Number(cPT.__state.props['URLFETCH_' + today]) >= 20000 && cPT.fetchBudgetMode_() === 'stop',
    'cota recusada pelo Google: contador de hoje no limite, a fila espera o dia seguinte', cPT.__state.props['URLFETCH_' + today]);
  cPT.UrlFetchApp.fetch = realPT; cPT.UrlFetchApp.fetchAll = realPTAll;
  // (b) Contagem: cada consulta externa conta no contador do dia.
  const cC = freshCtx({[D19]: makeDay(D19, 72)}, null, {COTA_GOOGLE: 'gmail'});
  cC.queueHistory(D19, D19, true);
  runAll(cC);
  check(Number(cC.__state.props['URLFETCH_' + today]) === cC.__state.fetches.length && cC.__state.fetches.length > 50,
    'contador do dia = consultas externas feitas', [cC.__state.props['URLFETCH_' + today], cC.__state.fetches.length]);
  // (c) Perto do limite (V4.6: 90%, antes 80%): só os dias recentes; o histórico espera o dia seguinte. Acima de 97%: a fila espera.
  const daysB = {[Y]: makeDay(Y, 73), [OLD]: makeDay(OLD, 74)};
  const cB = freshCtx(daysB, null, {COTA_GOOGLE: 'gmail', DATA_START_DATE: OLD});
  cB.__state.props['URLFETCH_' + today] = '18300';
  cB.queueHistory(OLD, Y, true);
  runAll(cB);
  const pend = cB.pendingJobs_();
  check(cB.getDayStatus_('wrong_send', Y).details === 'COMPLETE' && cB.getDayStatus_('sorting_error', Y).details === 'COMPLETE' &&
    pend.some(j => j.date === OLD) && !pend.some(j => j.date === Y && j.type === 'SUMMARY') && (!cB.getDayStatus_('wrong_send', OLD) || cB.getDayStatus_('wrong_send', OLD).summary !== 'COMPLETE'),
    'economia (90%): ontem completo; o histórico fica para o dia seguinte', pend.slice(0, 3).map(j => j.type + ' ' + j.indicator + ' ' + j.date));
  const bp = cB.publicPauses_().filter(p => p.kind === 'BUDGET')[0];
  check(bp && bp.mode === 'reserve' && bp.limit === 20000 && bp.used >= 18300, 'aviso amarelo de economia com o uso de hoje', bp);
  cB.__state.props['URLFETCH_' + today] = '19500';
  const nBefore = cB.__state.fetches.length;
  runAll(cB, 2);
  check(cB.__state.fetches.length === nBefore && cB.publicPauses_().some(p => p.kind === 'BUDGET' && p.mode === 'stop'), 'acima de 97%: a fila espera o dia seguinte, sem consultar');
  cB.__state.props['URLFETCH_' + today] = '0';
  runAll(cB);
  check(cB.getDayStatus_('wrong_send', OLD).details === 'COMPLETE' && !cB.publicPauses_().some(p => p.kind === 'BUDGET'), 'cota nova: o histórico continua sozinho');
  // (d) Workspace: 100 mil; COTA_URLFETCH_DIA troca; versão Node.js: sem limite.
  check(freshCtx({}, null, {COTA_GOOGLE: 'workspace'}).fetchLimit_() === 100000 && freshCtx({}, null, {COTA_URLFETCH_DIA: '5000'}).fetchLimit_() === 5000,
    'limite da conta Workspace e propriedade COTA_URLFETCH_DIA');
  const cN = freshCtx({}, null, {PLATAFORMA: 'node'});
  cN.__state.props['URLFETCH_' + today] = '999999';
  check(cN.fetchBudgetMode_() === 'ok', 'versão Node.js: sem cota do Google');
}

// ---------- V4.5/V4.6: modo diário com AGENDA — 6h e 8h; Sem Movimentação a cada 2 h; Lotes a cada 3 h ----------
{
  const c0 = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const keys0 = require('vm').runInContext('Object.keys(INDICATORS)', c0);
  // (V4.7: o Fluxo de Lotes foi retirado. V4.18: de volta como Criação de Lotes, com a agenda dele.)
  const lotCfg = c => require('vm').runInContext('ALL_INDICATORS_.lot_flow', c);
  check(c0.dailyMode_() === true && c0.updateHours_().join() === '6,8' && c0.updateHour_() === 6 && c0.updateHoursSc_().join() === '15,17' &&
    c0.agendaEveryHours_(c0.getIndicatorConfig_('no_move')) === 2 && c0.agendaEveryHours_(lotCfg(c0)) === 3 &&
    keys0.filter(k => c0.getIndicatorConfig_(k).agendaEvery).sort().join() === 'no_move',
    'padrão: agenda às 6h e 8h; Sem Movimentação a cada 2 h; Criação de Lotes a cada 3 h');
  const c1 = createContext({props: {HORAS_ATUALIZACAO: '9h e 7h', HORAS_ATUALIZACAO_SC: '16h', SEM_MOVIMENTACAO_HORAS: '4', LOTES_HORAS: '0'}, jms: fakeJms({}), quiet: true});
  check(c1.updateHours_().join() === '7,9' && c1.updateHoursSc_().join() === '16' && c1.agendaEveryHours_(c1.getIndicatorConfig_('no_move')) === 4 &&
    c1.agendaEveryHours_(lotCfg(c1)) === 3, 'HORAS_ATUALIZACAO ("9h e 7h"), HORAS_ATUALIZACAO_SC, SEM_MOVIMENTACAO_HORAS e LOTES_HORAS (valor inválido = padrão)');
  const c2 = createContext({props: {MODO_ATUALIZACAO: 'continuo'}, jms: fakeJms({}), quiet: true});
  check(c2.dailyMode_() === false && c2.runAgenda_() === 0, 'MODO_ATUALIZACAO=continuo: sem agenda (comportamento antigo)');
  const today = c0.isoToday_(), ago = n => c0.addDaysIso_(today, -n), Y = ago(1), Y2 = ago(2), Y3 = ago(3);
  const daysD = {[Y]: makeDay(Y, 81), [Y2]: makeDay(Y2, 82), [Y3]: makeDay(Y3, 83), [today]: makeDay(today, 84)};
  const cD = freshCtx(daysD, null, {DATA_START_DATE: Y3, MODO_ATUALIZACAO: 'diario', ATUALIZACAO_MIN: '30'});
  // Relógio do teste: o horário de São Paulo que o teste escolhe (taxas gravadas e "agora" no mesmo relógio). O relógio anda
  // normalmente a partir da hora escolhida (prazos e carimbos da fila continuam valendo). dayShift: dias depois de hoje.
  const RealDate = Date;
  let offset = 0;
  const setHour = (h, dayShift) => {
    const d = c0.addDaysIso_(today, dayShift || 0);
    offset = RealDate.parse(d + 'T' + String(h).padStart(2, '0') + ':30:00-03:00') - RealDate.now();
  };
  class TestDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + offset); }
    static now() { return RealDate.now() + offset; }
    static [Symbol.hasInstance](x) { return x instanceof RealDate; } // datas das planilhas continuam sendo datas
  }
  setHour(3);
  cD.Date = TestDate;
  const S = cD.__state;
  const DAILY = ['wrong_send', 'sorting_error', 'missing_receipt', 'missing_dispatch', 'sc_sc', 'sc_dc', 'damage'];
  const epOf = k => { const c = cD.getIndicatorConfig_(k); return [c.summary && c.summary.endpoint, c.detail && c.detail.endpoint].filter(Boolean); };
  const dailyEps = [].concat(...DAILY.map(epOf)), isDaily = u => dailyEps.indexOf(u.split('?')[0]) >= 0;
  const noMoveEps = epOf('no_move'), lotEps = epOf('lot_flow');
  const since = n => S.fetches.slice(n).map(f => f.url.split('?')[0]);
  const tick = (h, dayShift) => { setHour(h, dayShift); cD.syncHourly(); runAll(cD, 3); };
  const complete = (k, d) => !!cD.getDayStatus_(k, d) && cD.getDayStatus_(k, d).details === 'COMPLETE';
  // 3h: só a agenda da Sem Movimentação (bloco 2h–3h59) e dos Lotes (3h) — nenhum painel do dia.
  tick(3);
  let u = since(0);
  check(u.length > 0 && !u.some(isDaily) && u.some(x => noMoveEps.indexOf(x) >= 0) && u.some(x => lotEps.indexOf(x) >= 0),
    'antes das 6h: só Sem Movimentação e Lotes (agenda deles), nenhum painel do dia', u.filter(isDaily).slice(0, 3));
  let n = S.fetches.length;
  tick(3);
  check(S.fetches.length === n, 'mesmo bloco de horário: nada de novo (a cada 5 min não consulta)', S.fetches.length - n);
  // 6h: 1º horário — o último dia fechado e os anteriores ainda sem o final; SC→SC/SC→DC: também a janela de ontem.
  tick(6);
  const civil = ['wrong_send', 'sorting_error', 'missing_receipt', 'missing_dispatch', 'damage'];
  check(civil.every(k => [Y, Y2, Y3].every(d => complete(k, d))) && civil.every(k => cD.dayIsFinal_(k, Y)),
    'às 6h: ontem e os dias anteriores baixados (taxa e lista) e finais', civil.map(k => k + ':' + [Y, Y2, Y3].map(d => (cD.getDayStatus_(k, d) || {}).details).join('/')));
  check(['sc_sc', 'sc_dc'].every(k => [Y, Y2, Y3].every(d => complete(k, d))) && cD.dayIsFinal_('sc_dc', Y2) && !cD.dayIsFinal_('sc_dc', Y),
    'às 6h: SC→SC e SC→DC com o último dia fechado (anteontem) e a janela de ontem, ainda aberta até 13:59');
  check(!civil.some(k => cD.getDayStatus_(k, today)), 'hoje não é baixado sozinho nos painéis do dia');
  // IDs de viagem de saída do SC→DC: chegam junto, na mesma agenda (antes ficavam no fim da fila).
  const covD = cD.tripCoverage_('sc_dc', Y3, Y);
  const {dcDepartureTrip: dTrip} = require('./mocks');
  const withId = d => daysD[d].dc.filter((x, i) => dTrip(i) !== null).length;
  check([Y, Y2, Y3].every(d => covD[d] && covD[d].total === daysD[d].dc.length && covD[d].found === withId(d)),
    'às 6h: IDs de viagem de saída do SC→DC consultados (todas as remessas com a linha "Encomenda carregada")', covD);
  // 7h: fora da agenda (Sem Movimentação 6h–7h59 e Lotes 6h–8h59 já feitos): zero consultas.
  n = S.fetches.length;
  tick(7);
  check(S.fetches.length === n, 'às 7h: nenhuma consulta (fora da agenda)', since(n).slice(0, 3));
  // 8h: 2º horário — o último dia fechado de novo (a taxa; a lista só se mudou) e a foto da Sem Movimentação (8h–9h59).
  n = S.fetches.length;
  tick(8);
  u = since(n);
  const sumWs = epOf('wrong_send')[0], detWs = epOf('wrong_send')[1];
  check(u.indexOf(sumWs) >= 0 && u.indexOf(detWs) < 0 && u.some(x => noMoveEps.indexOf(x) >= 0) && !u.some(x => lotEps.indexOf(x) >= 0),
    'às 8h: taxa de ontem conferida de novo (lista igual não é baixada de novo) e foto da Sem Movimentação', u.slice(0, 6));
  // 9h às 23h: painéis do dia nunca, a não ser SC→SC e SC→DC às 15h e 17h (V4.12.3: o dia operacional fecha às 14h);
  // Sem Movimentação a cada 2 h e Lotes a cada 3 h.
  n = S.fetches.length;
  const perHour = {};
  for (let h = 9; h <= 23; h++) {
    const m = S.fetches.length; tick(h); perHour[h] = since(m);
    if (h === 14) check(!cD.dayIsFinal_('sc_dc', Y), '14h: a janela de ontem do SC→SC/SC→DC acabou de fechar e ainda não foi baixada');
  }
  const scEps = [].concat(epOf('sc_sc'), epOf('sc_dc')), isSc = u => scEps.indexOf(u) >= 0;
  const scHours = Object.keys(perHour).filter(h => perHour[h].some(isSc)).map(Number);
  check(!since(n).some(x => isDaily(x) && !isSc(x)) && scHours.join() === '15,17',
    '9h às 23h: nenhum painel do dia consultado (só pelo botão Atualizar), a não ser SC→SC e SC→DC às 15h e 17h', {scHours, outros: since(n).filter(x => isDaily(x) && !isSc(x)).slice(0, 3)});
  check(['sc_sc', 'sc_dc'].every(k => cD.dayIsFinal_(k, Y) && complete(k, Y)) && JSON.parse(S.props.AGENDA_ESTADO).o.join() === '15,17',
    'SC→SC/SC→DC: à tarde a janela de ontem (fechada às 14h) entra com o número final — antes só no dia seguinte às 6h');
  const nmHours = Object.keys(perHour).filter(h => perHour[h].some(x => noMoveEps.indexOf(x) >= 0)).map(Number);
  const lotHours = Object.keys(perHour).filter(h => perHour[h].some(x => lotEps.indexOf(x) >= 0)).map(Number);
  check(nmHours.join() === '10,12,14,16,18,20,22' && lotHours.join() === '9,12,15,18,21',
    'Sem Movimentação às 10h, 12h…22h (a cada 2 h); Lotes às 9h, 12h…21h (a cada 3 h)', {nmHours, lotHours});
  // auditYesterday (gatilho das 7h): no modo diário não consulta nada.
  n = S.fetches.length;
  cD.auditYesterday(); runAll(cD, 2);
  check(S.fetches.length === n, 'gatilho das 7h (auditYesterday) não consulta fora da agenda');
  // Dia seguinte, 6h: a janela de ontem do SC→SC/SC→DC (fechada às 14h) entra e fica final; o dia de ontem dos outros vira final.
  tick(6, 1);
  check(cD.dayIsFinal_('sc_dc', Y) && cD.dayIsFinal_('sc_sc', Y) && complete('wrong_send', today) && cD.dayIsFinal_('wrong_send', today),
    'dia seguinte, 6h: o dia que acabou entra (taxa e lista) e a janela do SC→SC/SC→DC fechada às 14h fica final');
  // Painel: a agenda vai para o navegador.
  setHour(9, 1);
  const boot = cD.getAppBootstrap();
  const cat = k => boot.catalog.filter(c => c.key === k)[0] || {};
  check(boot.app.updateMode === 'diario' && boot.app.updateHours.join() === '6,8' && boot.app.updateHoursSc.join() === '15,17' && cat('no_move').agendaEvery === 2 && cat('lot_flow').agendaEvery === 3 && !cat('sc_dc').agendaEvery,
    'painel sabe da agenda (6h e 8h; Sem Movimentação 2 h; Lotes 3 h)', boot.app);
  // Horário perdido (instalação às 15h, gatilho parado): roda uma vez só na primeira execução depois.
  const cM = freshCtx({[Y]: makeDay(Y, 85)}, null, {DATA_START_DATE: Y, MODO_ATUALIZACAO: 'diario'});
  cM.Date = TestDate;
  setHour(15);
  const q1 = cM.runAgenda_(), q2 = cM.runAgenda_();
  check(q1 > 0 && q2 === 0 && JSON.parse(cM.__state.props.AGENDA_ESTADO).s.join() === '6,8', 'horário perdido: roda uma vez só (6h e 8h juntos)', [q1, q2]);
  cD.Date = RealDate; cM.Date = RealDate;
}

// ---------- V4.6: SC→DC — IDs de viagem de saída (material do usuário: Rastreamento do pacote) ----------
{
  const {dcDepartureTrip} = require('./mocks');
  const c6 = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const o = {trips: c6.getIndicatorConfig_('sc_dc').trips, center: 'SP GRU', centerId: 2826, route: 'DC FICTICIO-SP', time: '2026-10-06 13:58:00'};
  // Bipes no formato da resposta do keywordList (valores fictícios).
  const det = [
    {scanTypeName: 'Encomenda carregada', scanNetworkName: 'DC FICTICIO-SP', scanNetworkId: 9001, nextStopName: 'F FICTICIO-SP', remark2: 'SRTRFIC00000009', code: 1, originalScanTypeCode: 50, scanTime: '2026-10-07 03:55:12'},
    {scanTypeName: 'Coleta de chegadas', scanNetworkName: 'DC FICTICIO-SP', scanNetworkId: 9001, nextStopName: 'SP GRU', remark2: 'SETRFIC00000008', code: 91, scanTime: '2026-10-06 23:05:45'},
    {scanTypeName: 'Encomenda carregada', scanNetworkName: 'SP GRU', scanNetworkId: 2826, nextStopName: 'DC FICTICIO-SP', remark2: 'SETRFIC00000001', code: 1, originalScanTypeCode: 50, scanTime: '2026-10-06 13:58:23',
      waybillTrackingContent: 'A encomenda expressa está [SP GRU] sendo enviada, para [DC FICTICIO-SP], escaneador [EQUIPAMENTO FICTICIO], o número do pedido [SETRFIC00000001], número do voo []'},
    {scanTypeName: 'Encomenda recebida', scanNetworkName: 'SP GRU', scanNetworkId: 2826, nextStopName: 'PA FICTICIO-SP', remark2: 'SETRFIC00000007', code: 2, originalScanTypeCode: 90, scanTime: '2026-10-06 08:48:20'}
  ];
  check(c6.pickTripId_(det, o) === 'SETRFIC00000001', 'linha "Encomenda carregada" (código 50) da SP GRU: ID = número do pedido');
  const det2 = [{waybillTrackingContent: 'A encomenda expressa está [SP GRU] sendo enviada, para [DC FICTICIO-SP], escaneador [EQUIPAMENTO FICTICIO], o número do pedido [SETRFIC00000002], número do voo []',
    scanTime: '2026-10-06 13:58:23'}].concat(det.slice(0, 2));
  check(c6.pickTripId_(det2, o) === 'SETRFIC00000002', 'sem código e sem remark2: a linha e o ID saem da descrição da etapa');
  check(c6.pickTripId_(det.slice(0, 2), o) === null, 'sem carregamento na SP GRU: sem ID (não pega o de outra base nem o de chegada)');
  // V4.15: análise para localizar todos os IDs.
  const semNum = Object.assign({}, det[2], {remark2: '', waybillTrackingContent: 'A encomenda expressa está [$[scanNetworkName]] sendo enviada, para [$[nextStopName]], o número do pedido [$[remark2]]', scanTime: '2026-10-06 13:58:30'});
  check(c6.pickTripId_([semNum, Object.assign({}, det[2], {scanTime: '2026-10-06 14:40:00'})].concat(det.slice(0, 2)), o) === 'SETRFIC00000001',
    'V4.15: dois carregamentos na base — vale o que tem o número do pedido (antes: o mais perto do horário, mesmo sem número)');
  check(c6.pickTripId_([semNum].concat(det.slice(0, 2)), o) === '', 'V4.15: carregamento na base só sem número (modelo "$[remark2]" não é ID) → sem ID ("NÃO TEM ID")');
  check(c6.pickTripId_([Object.assign({}, det[2], {scanNetworkName: 'SP-GRU', scanNetworkId: 1})].concat(det.slice(0, 2)), o) === 'SETRFIC00000001',
    'V4.15: nome da base com outra grafia ("SP-GRU") é a mesma base');
  const outroNome = Object.assign({}, det[2], {scanNetworkName: 'SP GRU SORTER FICTICIO', scanNetworkId: 4242});
  check(c6.pickTripId_([outroNome].concat(det.slice(0, 2)), o) === 'SETRFIC00000001' &&
    c6.pickTripId_([Object.assign({}, outroNome, {scanTime: '2026-10-06 16:30:00'})].concat(det.slice(0, 2)), o) === null &&
    c6.pickTripId_([Object.assign({}, outroNome, {nextStopName: 'SP GRU'})].concat(det.slice(0, 2)), o) === null,
    'V4.15: base com outro nome/código no JMS — vale o carregamento PARA A PRÓXIMA PARADA no horário de expedição (até 20 min); fora disso, não');
  // Fila: os IDs vêm logo depois da lista do mesmo dia, antes das listas dos dias antigos; perto do limite, continuam.
  const today = c6.isoToday_(), Y = c6.addDaysIso_(today, -1), OLD = c6.addDaysIso_(today, -9);
  const c7 = freshCtx({[Y]: makeDay(Y, 61)}, null, {DATA_START_DATE: OLD});
  c7.enqueueJobs_([['DETAIL_INIT', 'wrong_send', OLD, 1], ['TRIPS', 'sc_dc', Y, 0], ['COMPACT', 'wrong_send', OLD, 0]], {});
  const order = c7.pendingJobs_().map(j => j.type + ' ' + j.date);
  check(order.indexOf('TRIPS ' + Y) < order.indexOf('DETAIL_INIT ' + OLD) && order.indexOf('TRIPS ' + Y) < order.indexOf('COMPACT ' + OLD),
    'IDs de viagem do SC→DC antes das listas e compactações dos dias antigos', order);
  c7.__state.props['URLFETCH_' + today] = '18500';
  check(c7.fetchBudgetMode_() === 'reserve' && c7.fetchBudgetAllows_({type: 'TRIPS', indicator: 'sc_dc', date: Y}) &&
    c7.fetchBudgetAllows_({type: 'SCANS', indicator: 'sorting_error', date: Y}) && c7.fetchBudgetAllows_({type: 'SUMMARY', indicator: 'sc_dc', date: c7.addDaysIso_(today, -2)}) &&
    !c7.fetchBudgetAllows_({type: 'TRIPS', indicator: 'sc_dc', date: OLD}),
    'perto do limite: IDs de viagem e bipagens dos dias recentes continuam (antes paravam)');
  // Botão Atualizar: taxa, lista e IDs de saída na hora (refreshNow + refreshDetailsNow), sem esperar a fila.
  const days8 = {[Y]: makeDay(Y, 62)};
  const c8 = freshCtx(days8, null, {DATA_START_DATE: Y, MODO_ATUALIZACAO: 'diario'});
  const r8 = c8.refreshNow('sc_dc', Y, Y);
  const x8 = c8.refreshDetailsNow('sc_dc', Y, Y);
  const want = {};
  days8[Y].dc.forEach((x, i) => { want[x.waybillNo] = dcDepartureTrip(i) || ''; });
  const rows8 = c8.getArchivedRange_('sc_dc', Y, Y).rows, tid = r => (r.tripId === 'N/A' || r.tripId === 'NÃO TEM ID' ? '' : String(r.tripId || ''));
  check(r8.updated === 1 && r8.detailsQueued === 1 && x8.done >= 2 && x8.pending === 0 && rows8.length === days8[Y].dc.length && rows8.every(r => want[r.shipment] === tid(r)),
    'Atualizar no SC→DC: lista e IDs de viagem de saída na hora', {r8, x8: {done: x8.done, pending: x8.pending}});
  check(c8.refreshDetailsNow('wrong_send', Y, Y).done === 0, 'sem nada na fila: nada a fazer');
  // Migração V4.6: dias com remessas sem ID (inclusive as que vieram sem a linha de carregamento) consultados de novo, uma vez.
  const map = c8.loadTripMap_('sc_dc', Y);
  Object.keys(map.ids).forEach(w => { delete map.ids[w]; map.miss[w] = 2; });
  c8.saveTripMap_('sc_dc', Y, map, days8[Y].dc.length);
  check(c8.tripCoverage_('sc_dc', Y, Y)[Y].found === 0, 'cenário: dia sem nenhum ID (consultas antigas sem a linha)');
  delete c8.__state.props.MIGRATION_V46;
  const q46 = c8.migrateToV46_();
  check(q46 === 1 && c8.pendingJobs_().some(j => j.type === 'TRIPS' && j.date === Y && j.page === 1) && c8.migrateToV46_() === 0, 'migração V4.6: o dia volta para a fila uma vez', q46);
  runAll(c8);
  const cov8 = c8.tripCoverage_('sc_dc', Y, Y)[Y];
  check(cov8.found === Object.values(want).filter(Boolean).length && c8.getArchivedRange_('sc_dc', Y, Y).rows.every(r => want[r.shipment] === tid(r)),
    'depois da migração: IDs de saída de volta no painel', cov8);
  // Migração V4.14: lote antigo aprendido (100 por consulta) apagado — volta a 1 por consulta — e dias sem todos os IDs na fila.
  const map14 = c8.loadTripMap_('sc_dc', Y);
  Object.keys(map14.ids).forEach(w => { delete map14.ids[w]; map14.miss[w] = 3; });
  c8.saveTripMap_('sc_dc', Y, map14, days8[Y].dc.length);
  c8.setProp_('JMS_TRIP_BATCH', '100');
  delete c8.__state.props.MIGRATION_V414;
  const q414 = c8.migrateToV414_();
  check(q414 >= 1 && c8.pendingJobs_().some(j => j.type === 'TRIPS' && j.indicator === 'sc_dc' && j.date === Y && j.page === 1) &&
    !c8.getProp_('JMS_TRIP_BATCH', '') && c8.tripBatch_() === 1 && c8.migrateToV414_() === 0,
    'migração V4.14: lote antigo apagado (1 remessa por consulta) e os dias sem todos os IDs voltam para a fila uma vez', [q414, c8.pendingJobs_().map(j => j.type + ' ' + j.indicator + ' ' + j.date + ' ' + j.page)]);
  runAll(c8);
  check(c8.tripCoverage_('sc_dc', Y, Y)[Y].found === Object.values(want).filter(Boolean).length,
    'depois da migração V4.14: IDs de saída de volta', c8.tripCoverage_('sc_dc', Y, Y)[Y]);
  // Migração V4.14.1: as remessas abandonadas pela V4.14 (resposta vazia do JMS contada como "sem bipe") voltam, uma vez.
  const map141 = c8.loadTripMap_('sc_dc', Y);
  Object.keys(map141.ids).forEach(w => { delete map141.ids[w]; map141.miss[w] = 3; });
  c8.saveTripMap_('sc_dc', Y, map141, days8[Y].dc.length);
  delete c8.__state.props.MIGRATION_V4141;
  const q4141 = c8.migrateToV4141_();
  check(q4141 >= 1 && c8.pendingJobs_().some(j => j.type === 'TRIPS' && j.indicator === 'sc_dc' && j.date === Y && j.page === 1) && c8.migrateToV4141_() === 0,
    'migração V4.14.1: dias com remessas sem ID voltam para a fila uma vez, sem as marcas de "sem bipe"', q4141);
  runAll(c8);
  check(c8.tripCoverage_('sc_dc', Y, Y)[Y].found === Object.values(want).filter(Boolean).length &&
    c8.getArchivedRange_('sc_dc', Y, Y).rows.every(r => want[r.shipment] === tid(r)),
    'depois da migração V4.14.1: IDs de saída de volta na tabela', c8.tripCoverage_('sc_dc', Y, Y)[Y]);
  // V4.15: o JMS devolve a remessa com outro número (pedido filho "-001" pelo pedido-mãe, minúsculas): a consulta de UMA remessa
  // usa a única remessa devolvida com bipes — o ID chega mesmo assim.
  const daysK = {[Y]: makeDay(Y, 63)};
  const cK = freshCtx(daysK, {tripLimit: 1, tripKeyword: w => 'x' + w.toLowerCase()}, {DATA_START_DATE: Y, MODO_ATUALIZACAO: 'diario'});
  cK.refreshNow('sc_dc', Y, Y);
  cK.refreshDetailsNow('sc_dc', Y, Y);
  const wantK = {};
  daysK[Y].dc.forEach((x, i) => { wantK[x.waybillNo] = dcDepartureTrip(i) || ''; });
  const covK = cK.tripCoverage_('sc_dc', Y, Y)[Y];
  check(covK && covK.found === Object.values(wantK).filter(Boolean).length && cK.getArchivedRange_('sc_dc', Y, Y).rows.every(r => wantK[r.shipment] === tid(r)),
    'V4.15: remessa devolvida pelo JMS com outro número (consulta de uma) → ID de saída achado', covK);
  // V4.15: migração — TODOS os dias do SC→DC com remessas sem ID (não só os últimos 31) voltam para a fila, do zero.
  const OLD40 = c8.addDaysIso_(c8.isoToday_(), -40);
  const daysO = {[OLD40]: makeDay(OLD40, 64)};
  const cO = freshCtx(daysO, null, {DATA_START_DATE: OLD40});
  cO.queueHistory(OLD40, OLD40, true);
  runAll(cO);
  const mapO = cO.loadTripMap_('sc_dc', OLD40);
  Object.keys(mapO.ids).forEach(w => { delete mapO.ids[w]; mapO.miss[w] = 3; });
  cO.saveTripMap_('sc_dc', OLD40, mapO, daysO[OLD40].dc.length);
  delete cO.__state.props.MIGRATION_V415;
  const q415 = cO.migrateToV415_();
  check(q415 >= 1 && cO.pendingJobs_().some(j => j.type === 'TRIPS' && j.indicator === 'sc_dc' && j.date === OLD40 && j.page === 1) && cO.migrateToV415_() === 0,
    'migração V4.15: dia de 40 dias atrás com remessas sem ID volta para a fila uma vez', q415);
  runAll(cO);
  const rowsO = cO.getArchivedRange_('sc_dc', OLD40, OLD40).rows, wantO = {};
  daysO[OLD40].dc.forEach((x, i) => { wantO[x.waybillNo] = dcDepartureTrip(i) || 'NÃO TEM ID'; });
  check(rowsO.length && rowsO.every(r => r.tripId === wantO[r.shipment]),
    'depois da migração V4.15: cada remessa com o ID de saída; as que realmente não têm o bipe = "NÃO TEM ID"', rowsO.slice(0, 3).map(r => r.tripId));
  // V4.14.1 (SC→DC, painel principal): JMS respondendo vazio com consultas demais → os IDs de saída chegam na tabela do painel.
  const daysE = {[Y]: makeDay(Y, 62)};
  const cDE = freshCtx(daysE, {tripLimit: 1, tripEmpty: 5, tripEmptyMode: 'details'}, {DATA_START_DATE: Y, MODO_ATUALIZACAO: 'diario'});
  cDE.refreshNow('sc_dc', Y, Y);
  cDE.refreshDetailsNow('sc_dc', Y, Y);
  const wantE = {};
  daysE[Y].dc.forEach((x, i) => { wantE[x.waybillNo] = dcDepartureTrip(i) || ''; });
  const dashE = cDE.getDashboardData('sc_dc', {from: Y, to: Y});
  const rowsE = C.decodeDataset(dashE.dataset);
  check(cDE.__state.tripEmptyHits > 0 && rowsE.length === daysE[Y].dc.length && rowsE.every(r => (wantE[r.shipment] || '') === (r.tripId === 'N/A' || r.tripId === 'NÃO TEM ID' ? '' : String(r.tripId || ''))) &&
    rowsE.some(r => r.tripId && r.tripId !== 'N/A'),
    'SC→DC com JMS respondendo vazio: tabela do painel com o ID de viagem de saída de cada remessa',
    {hits: cDE.__state.tripEmptyHits, rows: rowsE.length, com: rowsE.filter(r => r.tripId && r.tripId !== 'N/A').length});
}

// ---------- V4.7: Fluxo de Lotes retirado (V4.18: de volta como Criação de Lotes); Atualizar atualiza TODOS os painéis ----------
{
  const vmR = require('vm');
  const keysOf = c => vmR.runInContext('Object.keys(INDICATORS)', c);
  const cR = createContext({props: {}, jms: fakeJms({}), quiet: true});
  // V4.18 (pedido "Colocar esse dashboard no dash principal"): sem retired. V4.26 (pedido "tirei o dash do lote do principal"): a
  // Criação de Lotes é painel separado — só no pacote dela (PAINEIS = lot_flow) ou com REATIVAR_PAINEIS.
  const menuL = cR.getPublicCatalog_().filter(c => c.key === 'lot_flow')[0];
  check(keysOf(cR).indexOf('lot_flow') < 0 && !vmR.runInContext('Object.keys(ALL_INDICATORS_).some(k => ALL_INDICATORS_[k].retired)', cR) && !menuL,
    'V4.26: Criação de Lotes fora do painel principal (menu, Resultados e fila)');
  const cB = createContext({props: {REATIVAR_PAINEIS: 'lot_flow'}, jms: fakeJms({}), quiet: true});
  const cP = createContext({props: {PAINEIS: 'lot_flow,wrong_send'}, jms: fakeJms({}), quiet: true});
  const cF = createContext({props: {PAINEIS_FORA: 'damage'}, jms: fakeJms({}), quiet: true});
  check(keysOf(cB).indexOf('lot_flow') >= 0 && keysOf(cP).join() === 'wrong_send,lot_flow' && keysOf(cF).indexOf('lot_flow') < 0 && keysOf(cR).length === 9 &&
    keysOf(cR).indexOf('loss') >= 0,
    'PAINEIS escolhe os painéis; painel principal com 9 painéis (V4.26: sem Lotes e sem os fluxos; V4.35: sem o Deslacre; V4.37: + Extravio)', [keysOf(cP), keysOf(cR)]);
  // V4.35 (pedido "retirar totalmente os dashboards de Deslacre, os dois, até do arquivo do dash"): fora do código. Quem ainda
  // tem "unseal" em REATIVAR_PAINEIS / PAINEIS_FORA: o nome é ignorado, nada quebra.
  const cU = createContext({props: {REATIVAR_PAINEIS: 'unseal,unseal_trunk', PAINEIS_FORA: 'unseal'}, jms: fakeJms({}), quiet: true});
  check(['unseal', 'unseal_trunk'].every(k => keysOf(cR).indexOf(k) < 0 && keysOf(cU).indexOf(k) < 0 && !vmR.runInContext('!!ALL_INDICATORS_.' + k, cR)) &&
    !cR.getPublicCatalog_().some(c => /^unseal/.test(c.key)) && keysOf(cU).length === keysOf(cR).length &&
    ['unsealSummary_', 'runUnsealDetailJob_', 'diagnosticarDeslacre', 'diagnosticarDeslacreTroncal', 'migrateToV420_'].every(f => typeof cR[f] === 'undefined'),
    'V4.35: Deslacre (linha secundária e troncal) fora do código; propriedade antiga com "unseal" é ignorada', keysOf(cU));
  // Histórico do painel principal: sem consultar a Criação de Lotes; Resultados sem ela (V4.26).
  const today = cR.isoToday_(), ago = n => cR.addDaysIso_(today, -n), Y = ago(1), Y2 = ago(2), Y3 = ago(3);
  const daysR = {[today]: makeDay(today, 91), [Y]: makeDay(Y, 92), [Y2]: makeDay(Y2, 93), [Y3]: makeDay(Y3, 94)};
  const PRINC = {REATIVAR_PAINEIS: '', PAINEIS_FORA: 'arrival_flow,send_flow', MODO_ATUALIZACAO: 'diario', DATA_START_DATE: Y3}; // PAINEIS_FORA antiga: ignorada
  const cL = freshCtx(daysR, null, PRINC);
  cL.queueHistory(Y3, Y, true);
  runAll(cL);
  const lotEp = vmR.runInContext('ALL_INDICATORS_.lot_flow.summary.endpoint', cL);
  check(!cL.__state.fetches.some(f => f.url.split('?')[0] === lotEp) && !cL.getRateDay_('lot_flow', Y) && cL.getRateDay_('wrong_send', Y) &&
    !cL.__state.fetches.some(f => /tmsBranchTrackingDetail|tmsShipment\/page|trackingDeatil/.test(f.url)),
    'histórico do painel principal sem consultar a Criação de Lotes nem o Deslacre (V4.35)');
  const res = cL.getResultsData({from: Y3, to: Y});
  check(res && res.series.length > 0 && !res.series.some(s => s.key === 'lot_flow' || /^unseal/.test(s.key)),
    'Resultados sem a Criação de Lotes e sem o Deslacre');
  // Atualizar: todos os painéis de uma vez (taxas e cartões; depois listas, IDs de viagem e bipagens), o aberto primeiro.
  const cA = freshCtx(daysR, null, PRINC);
  const r1 = cA.refreshAllNow('wrong_send', Y, Y);
  const panels = keysOf(cA);
  check(r1.ok && r1.panels === panels.length && r1.panelsTotal === 9 && r1.failed === 0 && r1.detailsQueued >= 8,
    'Atualizar: taxa e cartões dos 9 painéis numa chamada (V4.37: + Extravio)', {panels: r1.panels, total: r1.panelsTotal, q: r1.detailsQueued, err: r1.errors});
  check(cA.refreshAllNow('wrong_send', Y, Y).cooldown === true, 'clique repetido em seguida não consulta de novo');
  const x1 = cA.refreshAllDetailsNow('wrong_send', Y, Y);
  const complete = (k, d) => !!cA.getDayStatus_(k, d) && cA.getDayStatus_(k, d).details === 'COMPLETE';
  const daily = panels.filter(k => !cA.getIndicatorConfig_(k).snapshot);
  check(x1.pending === 0 && daily.every(k => complete(k, cA.lastClosedDate_(k))) && complete('no_move', today),
    'em seguida: listas de todos os painéis (último dia fechado de cada um) e a foto da Sem Movimentação', {pending: x1.pending,
      faltam: daily.filter(k => !complete(k, cA.lastClosedDate_(k)))});
  const {dcDepartureTrip} = require('./mocks');
  const dDc = cA.lastClosedDate_('sc_dc'), covA = cA.tripCoverage_('sc_dc', dDc, dDc)[dDc];
  check(covA && covA.found === daysR[dDc].dc.filter((x, i) => dcDepartureTrip(i) !== null).length, 'e os IDs de viagem de saída do SC→DC', covA);
  // Painel aberto com outro período: o período da tela também entra.
  const cO = freshCtx(daysR, null, PRINC);
  cO.refreshAllNow('damage', Y3, Y);
  check([Y, Y2, Y3].every(d => cO.getRateDay_('damage', d)), 'painel aberto: o período da tela (3 dias) também é atualizado');
}

// ---------- V4.8: docas e rotas novas (tabela "Ajuste das docas de carregamento em 4 de outubro", atualizada em 11/10) ----------
{
  const vmD = require('vm');
  const cD8 = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CC = cD8.JTCore_, DEXP8 = vmD.runInContext('DOCKS_EXPEDICAO', cD8), DPP8 = vmD.runInContext('DOCKS_PROXIMA_PARADA', cD8);
  const V1 = '2026-10-05', V2 = '2026-10-12', OLD = '2026-09-22';
  // Transcrição independente dos prints (rota | doca), conferida contra o motor do painel.
  const bySeg = (code, date) => { const r = CC.applyDocks([{segmentRaw: CC.segmentHead2(code), segment: CC.firstSegment(code), date: date}], DEXP8)[0]; return r.dockDest + ' | ' + r.dock; };
  const byStop = (stop, date) => { const r = CC.applyDocks([{destination: stop, date: date}], DPP8)[0]; return r.dockDest + ' | ' + r.dock; };
  const SEG = {
    'GO,740-00,1': 'GO GYN | DOCA 05', 'SC,253-00,': 'SC BNU | DOCA 06', 'RS1,900-00,1': 'RS NSR | DOCA 07', 'CE,612-00,9': 'CE FOR | DOCA 09',
    'RJ1,123-00,1': 'RJ SJM | DOCA 10', 'GRU,378-02,1': 'DC SSZ-SP | DOCA 14', 'GRU,402-05,676': 'DC TBT-SP | DOCA 14', 'AL,570-00,1': 'SE AJU | DOCA 15',
    'CAC,100-00,1': 'PR SJS | DOCA 16', 'PE,540-00,1': 'PE JGS | DOCA 17', 'SNS,500-00,1': 'BA FEC | DOCA 18', 'CHV,330-00,1': 'MG CGE | DOCA 19',
    'PA,660-00,1': 'PA ANA | DOCA 20', 'BRE - SOD,018-00,1': 'SP BRE | DOCA 21/22', 'PPB,100-00,1': 'SP BRE | DOCA 21/22', 'SP,977-00,': 'SP BRE | DOCA 21/22',
    'BRE - XYZ,100-00,1': 'SP BRE | DOCA 21/22', 'SP,405-00,300': 'DC GRU | DOCA 44', 'GRU,381-16,': 'DC GRU | DOCA 44',
    'GRU,421-00,310': 'DC GRU | DOCA 44', 'gru 404-08,1': 'DC GRU | DOCA 44', 'SP-381-17-020': 'DC GRU | DOCA 44', 'MOO,430-02,1': 'MOO | DOCA 23',
    'GRU,404-09,1': 'MOO | DOCA 23', 'MS 850-00,240': 'MS CGR | DOCA 43', 'MT,956-00,565': 'MT CGB | DOCA 42', 'PI,600-00,1': 'THE | DOCA 41',
    'NE1,100-00,1': 'SP RBP | DOCA 39', 'DF,787-00,1': 'DF BSB | DOCA 38', 'XYZ,100-00,1': 'XYZ | SEM DOCA', '': ' | SEM DOCA'
  };
  // O que mudou em 11/10 (1º print) em relação a 04/10 (2º print).
  const SEG_V1 = {'SBN,375-03,420': 'SBN | DOCA 40', 'ES,290-00,1': 'ES SRR | DOCA 08', 'GRU,378-00,100': 'MOO | DOCA 23', 'BRE - SP,381-06,134': 'DC GRU | DOCA 44',
    'BRE - SP,395-07,300': 'SP BRE | DOCA 21/22', 'GRU,381-12,1': 'DC GRU | DOCA 44'};
  const SEG_V2 = {'SBN,375-03,420': 'SBN | DOCA 08', 'ES,290-00,1': 'ES SRR | DOCA 40', 'GRU,378-00,100': 'DC SSZ-SP | DOCA 14',
    'BRE - SP,395-07,300': 'DC JND 02-SP | DOCA 21/22', 'GRU,381-12,1': 'DC JND 02-SP | DOCA 21/22', 'GRU 381-07,5': 'DC JND 02-SP | DOCA 21/22',
    'BRE - SP,381-06,134': 'DC JND 02-SP | DOCA 21/22'}; // V4.10: BRE 381-06/07/12 (print das rotas)
  const wrong = (cases, date, f) => Object.keys(cases).filter(k => f(k, date) !== cases[k]).map(k => k + ' → ' + f(k, date) + ' (esperado ' + cases[k] + ')');
  const w2 = wrong(Object.assign({}, SEG, SEG_V2), V2, bySeg), w1 = wrong(Object.assign({}, SEG, SEG_V1), V1, bySeg);
  check(!w2.length, 'Falta de Bipagem na Expedição: código → rota e doca pela tabela de 11/10 (1º e 2º segmento)', w2);
  check(!w1.length, 'de 04/10 a 10/10: a tabela do 2º print (SBN na doca 40, ES na 08, GRU 378-00 no MOO)', w1);
  check(bySeg('SBN,375-03,420', OLD) === 'SBN | SEM DOCA' && bySeg('GRU,378-02,1', OLD) === 'GRU | DOCA 14' && bySeg('BRE - SOD,018-00,1', OLD) === 'BRE 2 | DOCA 21',
    'antes de 04/10: a tabela antiga da planilha (o histórico não muda)');
  const STOP = {'BA FEC': 'BA FEC | DOCA 18', 'SP BRE': 'SP BRE | DOCA 21/22', 'MG CGE': 'MG CGE | DOCA 19', 'MG BHZ': 'MG CGE | DOCA 19',
    'DC SSZ-SP': 'DC SSZ-SP | DOCA 14', 'DC TBT-SP': 'DC TBT-SP | DOCA 14', 'DC GRU-SP': 'DC GRU | DOCA 44', 'SP RBP': 'SP RBP | DOCA 39',
    'SP CPQ': 'SP BRE | DOCA 21/22', 'DC BAU-SP': 'SP BRE | DOCA 21/22', 'F ITQ-SP': 'SP BRE | DOCA 21/22', 'PI THE': 'THE | DOCA 41', 'GO GYN': 'GO GYN | DOCA 05',
    'SE AJU': 'SE AJU | DOCA 15', 'PE JGS': 'PE JGS | DOCA 17', 'PA ANA': 'PA ANA | DOCA 20', 'MS CGR': 'MS CGR | DOCA 43',
    'MOO': 'MOO | DOCA 23', 'XX YYY': 'XX | SEM DOCA', '': ' | SEM DOCA'};
  const sw2 = wrong(Object.assign({}, STOP, {'SBN': 'SBN | DOCA 08', 'ES SRR': 'ES SRR | DOCA 40', 'DC JND 02-SP': 'DC JND 02-SP | DOCA 21/22', 'AL MCZ': 'BA FEC | DOCA 18'}), V2, byStop);
  const sw1 = wrong(Object.assign({}, STOP, {'SBN': 'SBN | DOCA 40', 'ES SRR': 'ES SRR | DOCA 08', 'DC JND 02-SP': 'SP BRE | DOCA 21/22', 'AL MCZ': 'SE AJU | DOCA 15'}), V1, byStop);
  check(!sw2.length && !sw1.length, 'Envio Errado / Triagem Errada / SC→SC: próxima parada → rota e doca (nome da rota, código da base, UF)', sw2.concat(sw1));
  check(CC.dockDestination('GRU,378-00,1', DEXP8) === 'DC SSZ-SP' && CC.dockDestination('GRU,378-00,1', DEXP8, V1) === 'MOO',
    'sem data, vale a tabela mais nova');
  // Triagem Errada: docas pela base destino (DCs novos), painéis e coluna Doca.
  const cfgSE = cD8.getIndicatorConfig_('sorting_error');
  check(cfgSE.docks && cfgSE.docks.source === 'destination' && cfgSE.filters.indexOf('dock') >= 0 && cfgSE.rankPanels.map(p => p.key).join() === 'dockOverview,segmentOverview' &&
    cfgSE.table.some(c => c[0] === 'dock') && cfgSE.table.some(c => c[0] === 'dockDest') && cfgSE.pivotTables.length === 2,
    'Triagem Errada: filtro, painéis (docas e, na V4.12, segmentos) e colunas Rota de carregamento/Doca');
  const D8 = '2026-10-12', dTE = {[D8]: makeDay(D8, 88)};
  const cTE = freshCtx(dTE, null, {DATA_START_DATE: D8});
  cTE.queueHistory(D8, D8, true);
  runAll(cTE);
  const dashTE = cTE.getDashboardData('sorting_error', {from: D8, to: D8});
  const catTE = cTE.getPublicCatalog_().filter(x => x.key === 'sorting_error')[0];
  const rowsTE = CC.applyDocks(CC.decodeDataset(dashTE.dataset), catTE.docks);
  const expTE = {'DC GRU-SP': 'DOCA 44', 'F ITQ-SP': 'DOCA 21/22', 'DC BAU-SP': 'DOCA 21/22'};
  check(rowsTE.length > 0 && dashTE.dataset.fields.indexOf('date') >= 0 && rowsTE.every(r => r.dock === expTE[r.destination]),
    'Triagem Errada: cada remessa na doca da base destino (tabela do dia)', rowsTE.slice(0, 3).map(r => r.destination + '→' + r.dock));
  const compTE = cTE.computeDashboard_('sorting_error', {from: D8, to: D8, filters: {dock: ['DOCA 44']}});
  check(compTE.rows.length > 0 && compTE.rows.every(r => r.dock === 'DOCA 44' && r.dockDest === 'DC GRU'), 'Triagem Errada: filtro por doca no relatório', compTE.rows.length);
  // Falta de Bipagem na Expedição: o 2º segmento é gravado; dias desde 04/10 baixados de novo uma vez (migração V4.8).
  const dMD8 = {[V1]: makeDay(V1, 89), '2026-09-30': makeDay('2026-09-30', 90)};
  dMD8[V1].md = dMD8[V1].md.map((r, i) => Object.assign({}, r, {threeSegmentCode: ['GRU,378-01,1', 'BRE - SP,381-06,134', 'SBN,375-03,420', 'GO,740-00,1'][i % 4]}));
  const cM8 = freshCtx(dMD8, null, {DATA_START_DATE: '2026-09-30'});
  cM8.queueHistory('2026-09-30', V1, true);
  runAll(cM8);
  const dashM8 = cM8.getDashboardData('missing_dispatch', {from: V1, to: V1});
  const rowsM8 = CC.applyDocks(CC.decodeDataset(dashM8.dataset), cM8.getPublicCatalog_().filter(x => x.key === 'missing_dispatch')[0].docks);
  check(rowsM8.length > 0 && rowsM8.every(r => /,\d{3}-\d{2}$|^\S+ \d{3}-\d{2}$/.test(r.segmentRaw)) &&
    ['DC SSZ-SP|DOCA 14', 'DC GRU|DOCA 44', 'SBN|DOCA 40', 'GO GYN|DOCA 05'].every(x => rowsM8.some(r => r.dockDest + '|' + r.dock === x)),
    'Falta de Bipagem na Expedição: 1º e 2º segmento gravados e cada remessa na doca nova', rowsM8.slice(0, 4).map(r => r.segmentRaw + '→' + r.dockDest + '/' + r.dock));
  delete cM8.__state.props.MIGRATION_V48;
  // A migração olha só os últimos 31 dias: o relógio fica em 20/10/2026, a época do teste (senão o teste "vence" com o calendário).
  const RD48 = Date, off48 = RD48.parse('2026-10-20T12:00:00-03:00') - RD48.now();
  class Date48 extends RD48 {
    constructor(...a) { if (a.length) super(...a); else super(RD48.now() + off48); }
    static now() { return RD48.now() + off48; }
    static [Symbol.hasInstance](x) { return x instanceof RD48; }
  }
  cM8.Date = Date48;
  const q48 = cM8.migrateToV48_();
  const pend48 = cM8.pendingJobs_().filter(j => j.type === 'DETAIL_INIT');
  check(q48 === 1 && pend48.length === 1 && pend48[0].indicator === 'missing_dispatch' && pend48[0].date === V1 && cM8.migrateToV48_() === 0,
    'migração V4.8: só os dias desde 04/10 da Falta de Bipagem na Expedição baixados de novo, uma vez', pend48.map(j => j.indicator + ' ' + j.date));
}

// ---------- V4.9: Triagem Errada — dia com mais erros pela data do "Horário do bipe de expedição" ----------
{
  const c9 = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const C9 = c9.JTCore_;
  const dp = {'2026-10-12 08:15:00': '2026-10-12', '2026-10-12T23:59:07': '2026-10-12', '12/10/2026 08:15': '2026-10-12', '1/9/2026 10:00': '2026-09-01',
    '': '', 'sem data': ''};
  const dpWrong = Object.keys(dp).filter(k => C9.dayPart(k) !== dp[k]).map(k => k + ' → ' + C9.dayPart(k));
  check(!dpWrong.length && C9.dayPart(null) === '' && C9.dayPart(undefined) === '', 'data do horário: AAAA-MM-DD, DD/MM/AAAA e vazio', dpWrong);
  const cfg9 = c9.getIndicatorConfig_('sorting_error');
  const ch9 = cfg9.charts.filter(c => c.key === 'expDay')[0];
  const cat9 = c9.getPublicCatalog_().filter(x => x.key === 'sorting_error')[0];
  const cf9 = c9.clientFields_(cfg9);
  check(cfg9.dayOf && cfg9.dayOf.expDay === 'eventTime' && cfg9.topCards.join() === 'offenderBase,expDay,segmentPair' && ch9 && ch9.hideNA &&
    cat9.dayOf && cat9.dayOf.expDay === 'eventTime' && cat9.labels.expDay.pt === 'Data do bipe de expedição' &&
    cat9.topCardLabels.expDay.pt === 'Dia com mais erros de triagem' && cf9.indexOf('eventTime') >= 0 && cf9.indexOf('expDay') < 0,
    'Triagem Errada: cartão e gráfico do dia com mais erros (data calculada do horário do bipe de expedição; não vai no conjunto de dados)', cf9);
  // Dia 12/10 do indicador com 2/3 dos bipes de expedição em 11/10 (turno da noite): conta pela data do BIPE, não do indicador.
  const DA = '2026-10-11', DB = '2026-10-12', d9 = {[DA]: makeDay(DA, 91), [DB]: makeDay(DB, 92)};
  d9[DB].se = d9[DB].se.map((r, i) => Object.assign({}, r, {transferCenterSendTime: (i % 3 ? DA + ' 23:' : DB + ' 01:') + String(i % 60).padStart(2, '0') + ':00'}));
  const c9b = freshCtx(d9, null, {DATA_START_DATE: DA});
  c9b.queueHistory(DA, DB, true);
  runAll(c9b);
  const rows9 = C9.applyDayOf(C9.decodeDataset(c9b.getDashboardData('sorting_error', {from: DA, to: DB}).dataset), cat9.dayOf);
  const by9 = {};
  rows9.forEach(r => { by9[r.expDay] = (by9[r.expDay] || 0) + 1; });
  const want9 = Object.keys(by9).sort((a, b) => by9[b] - by9[a])[0];
  check(rows9.length > 0 && want9 === DA && Object.keys(by9).every(k => k === DA || k === DB) && by9[DA] > d9[DA].se.length,
    'navegador: cada remessa com a data do bipe de expedição (11/10 soma os bipes do indicador de 12/10)', by9);
  const comp9 = c9b.computeDashboard_('sorting_error', {from: DA, to: DB});
  const top9 = comp9.cards.tops.filter(t => t.key === 'expDay')[0];
  const chart9 = comp9.charts.filter(c => c.key === 'expDay')[0];
  check(top9 && top9.label === DA && top9.qty === by9[DA] && Math.abs(top9.pct - by9[DA] / rows9.length * 100) < 1e-9,
    'cartão "Dia com mais erros de triagem": o dia, a quantidade e a participação', top9);
  check(chart9 && chart9.labels.join() === DA + ',' + DB && chart9.datasets[0].data.join() === by9[DA] + ',' + by9[DB] && chart9.labels.indexOf('N/A') < 0,
    'gráfico "Dias com mais erros de triagem": do dia com mais erros para o com menos', chart9 && chart9.labels);
  const f9 = c9b.computeDashboard_('sorting_error', {from: DA, to: DB, filters: {shift: ['T1']}});
  check(f9.rows.length > 0 && f9.rows.length < rows9.length && f9.charts.filter(c => c.key === 'expDay')[0].datasets[0].data.reduce((a, v) => a + v, 0) === f9.rows.length,
    'com filtro, o gráfico conta só as remessas filtradas');
  check(c9b.reportValue_(cfg9, 'expDay', DA) === '11/10/2026' && c9b.reportValue_(cfg9, 'destination', DA) === DA, 'relatório: data do bipe em DD/MM/AAAA');
}

// ---------- V4.10: print "Código de alocação de carga das rotas tronco e de distribuição do SC GRU" ----------
{
  const vmR = require('vm');
  const cR = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CR = cR.JTCore_, DEXP = vmR.runInContext('DOCKS_EXPEDICAO', cR), DPP = vmR.runInContext('DOCKS_PROXIMA_PARADA', cR);
  const seg = (c, d) => { const r = CR.applyDocks([{segmentRaw: CR.segmentHead2(c), segment: CR.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CR.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  // Transcrição do print: linha → [rota | doca, paradas (código de carregamento), códigos de destino].
  const LINES = [
    ['RJ SJM | DOCA 10', ['RJ SJM', 'BA VDC'], ['RJ,1', 'RJ1,1', 'VDC,1']],
    ['MG CGE | DOCA 19', ['MG CGE'], ['MG,1', 'MG1,1', 'CHV,1']],
    ['PR SJS | DOCA 16', ['PR SJS', 'DC CAC'], ['PR,1', 'PR1,1', 'CAC,1']],
    ['SC BNU | DOCA 06', ['SC BNU'], ['SC,1', 'SC1,1']],
    ['SP RBP | DOCA 39', ['SP RBP'], ['NE,1', 'NE1,1']],
    ['DF BSB | DOCA 38', ['DF BSB'], ['DF,1']],
    ['GO GYN | DOCA 05', ['GO GYN'], ['GO,1']],
    ['RS NSR | DOCA 07', ['RS NSR'], ['RS,1', 'RS1,1']],
    ['PE JGS | DOCA 17', ['PE JGS', 'DC BYE-PB'], ['PE,1', 'BYE,1']],
    ['BA FEC | DOCA 18', ['DC MCZ-AL', 'DC SNS-PE', 'DC SBA-BA', 'BA FEC'], ['MCZ,1', 'SNS,1', 'SBA,1', 'BA,1']],
    ['ES SRR | DOCA 40', ['ES SRR'], ['ES,1']],
    ['SE AJU | DOCA 15', ['SE AJU'], ['SE,1', 'AL,1']],
    ['THE | DOCA 41', ['PI THE', 'DC IMP-MA'], ['PI,1', 'IMP,1']],
    ['CE FOR | DOCA 09', ['CE FOR'], ['CE,1']],
    ['PA ANA | DOCA 20', ['PA ANA'], ['PA,1']],
    ['MS CGR | DOCA 43', ['MS CGR'], ['MS,1']],
    ['MT CGB | DOCA 42', ['MT CGB'], ['MT,1']],
    ['SP BRE | DOCA 21/22', ['PA STM', 'PA MRB', 'RO PVH', 'TO PMW', 'DC PPB-SP', 'DC NAT-RN', 'DC XAP-SC', 'DC SJP-SP', 'DC CDG-RJ', 'DC JDF-MG',
      'DC SLZ-MA', 'DC MAO-AM', 'MGF-PR', 'DC LDB-PR', 'DC RBR-AC', 'DC BJE-PI', 'DC BAU-SP', 'DC SOD-SP', 'DC VCP-SP', 'DC JPN'],
      ['STM,1', 'MRB,1', 'PPB,1', 'NAT,1', 'JPN,1', 'BAU 484-00,1', 'SOD,1', 'VCP,1', 'MA,1', 'BRE - SOD,018-00,1']],
    ['DC JND 02-SP | DOCA 21/22', [], ['SP,395-05,1', 'SP,395-06,1', 'SP,395-07,1', 'BRE,381-06,1', 'BRE - SP,381-07,1', 'BRE - GRU,381-12,1', 'GRU,381-06,1']],
    ['DC GRU | DOCA 44', ['DC GRU', 'DC GRU-SP'], ['GRU,381-00,1', 'GRU,381-14,1', 'SP,381-04,1', 'SP,381-06,1', 'SP,381-07,1', 'SP,381-17,1', 'SP,405-00,1',
      'GRU,378-04,1', 'GRU,402-02,1', 'GRU,402-04,1', 'GRU,404-01,1', 'GRU,404-08,1']],
    ['MOO | DOCA 23', ['DC MOOCA2'], ['SP,350-00,1', 'SP,364-00,1', 'SP,365-00,1', 'SP,381-12,1', 'SP,398-00,1', 'SP,404-00,1', 'SP,430-01,1', 'SP,435-00,1',
      'GRU,404-00,1', 'GRU,404-03,1', 'GRU,404-09,1', 'GRU,404-10,1', 'MOO,430-00,1', 'MOO,430-03,1', 'MOO,430-06,1', 'MOO,1']],
    ['SBN | DOCA 08', ['DC SBN'], ['SBN,375-00,1', 'SBN,375-05,1', 'SBN,375-09,1', 'SBN,1']],
    ['DC SSZ-SP | DOCA 14', ['DC SSZ', 'DC SSZ-SP'], ['SP,378-00,1', 'SP,378-03,1', 'GRU,378-00,1', 'GRU,378-03,1']],
    ['DC TBT-SP | DOCA 14', ['DC TBT', 'DC TBT-SP'], ['SP,421-00,1', 'SP,402-01,1', 'SP,402-03,1', 'SP,402-05,1', 'GRU,402-00,1', 'GRU,402-05,1']]
  ];
  const D10 = '2026-10-13', D11 = '2026-10-11', wrongR = [];
  LINES.forEach(([want, stops, codes]) => [D10, D11].forEach(d => {
    stops.forEach(v => { const g = stop(v, d); if (g !== want) wrongR.push(d + ' parada ' + v + ' → ' + g + ' (esperado ' + want + ')'); });
    codes.forEach(c => { const g = seg(c, d); if (g !== want) wrongR.push(d + ' código ' + c + ' → ' + g + ' (esperado ' + want + ')'); });
  }));
  check(!wrongR.length, 'tabela de 11/10 completada pelo print das rotas: todas as paradas e códigos na linha e na doca certas', wrongR);
  // 04/10 a 10/10 continua como no 2º print das docas (JPN no SP BRE, MCZ no SE AJU, IMP na doca 41, SP 378-00 sem DC SSZ).
  const V1 = '2026-10-07';
  check(seg('JPN,1', V1) === 'SP BRE | DOCA 21/22' && seg('MCZ,1', V1) === 'SE AJU | DOCA 15' && seg('IMP,1', V1) === 'THE | DOCA 41' &&
    seg('SP,378-00,1', V1) === 'SP BRE | DOCA 21/22' && stop('DC JPN', V1) === 'SP BRE | DOCA 21/22',
    'de 04/10 a 10/10: tabela da época (sem as mudanças do print das rotas)');
  // "DC" sozinho não escolhe doca; parada desconhecida mostra o nome dela.
  check(stop('DC XYZ', D10) === 'DC XYZ | SEM DOCA' && stop('DC XYZ-SP', D10) === 'SP BRE | DOCA 21/22' && stop('XX YYY', D10) === 'XX | SEM DOCA',
    'parada desconhecida: "DC XYZ" fica SEM DOCA (não vai para o PE JGS pelo "DC")', [stop('DC XYZ', D10), stop('DC XYZ-SP', D10)]);
}

// ---------- V4.12: Triagem Errada — segmento "SP,391-18", painéis trocados e tabela de docas de 11/10 igual ao print ----------
{
  const vmS = require('vm');
  const cS = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CS = cS.JTCore_, DEXP = vmS.runInContext('DOCKS_EXPEDICAO', cS), DPP = vmS.runInContext('DOCKS_PROXIMA_PARADA', cS);
  // Tabela de docas: cada linha do print "Ajuste das docas de carregamento em 4 de outubro (Atualizado em 11/10)".
  const PRINT = [
    [7, 'DOCA 05', 'GO GYN', ['GO']], [7, 'DOCA 06', 'SC BNU', ['SC', 'SC1']], [7, 'DOCA 07', 'RS NSR', ['RS', 'RS1']],
    [7, 'DOCA 08', 'SBN', ['SBN 375-00', 'SBN 375-01', 'SBN 375-02', 'SBN 375-03', 'SBN 375-04', 'SBN 375-05', 'SBN 375-06', 'SBN 375-07', 'SBN 375-08', 'SBN 375-09']],
    [7, 'DOCA 09', 'CE FOR', ['CE']], [7, 'DOCA 10', 'RJ SJM', ['RJ', 'RJ1', 'VDC']],
    [4, 'DOCA 14', 'DC SSZ-SP', ['GRU 378-01', 'GRU 378-02', 'GRU 378-03', 'GRU 378-00']],
    [4, 'DOCA 14', 'DC TBT-SP', ['GRU 402-00', 'GRU 402-01', 'GRU 402-03', 'GRU 402-05']],
    [4, 'DOCA 15', 'SE AJU', ['SE', 'AL']], [4, 'DOCA 16', 'PR SJS', ['PR', 'PR1', 'CAC']], [4, 'DOCA 17', 'PE JGS', ['PE', 'BYE']],
    [4, 'DOCA 18', 'BA FEC', ['BA', 'SBA', 'SNS']], [4, 'DOCA 19', 'MG CGE', ['MG', 'MG1', 'CHV']], [4, 'DOCA 20', 'PA ANA', ['PA']],
    [2, 'DOCA 21/22', 'SP BRE', ['AC', 'AM', 'BAU', 'BVB', 'CDG', 'JDF', 'LDB', 'MIA', 'MRB', 'RO', 'SJP', 'SOD', 'SP', 'SP1', 'STM', 'TO', 'VCP', 'XAP', 'BJE',
      'MA', 'PPB', 'JPN', 'NAT']],
    [2, 'DOCA 21/22', 'DC JND 02-SP', ['GRU 381-12', 'SP 395-07', 'GRU 381-06', 'SP 395-05', 'GRU 381-07', 'SP 395-06']],
    [2, 'DOCA 23', 'MOO', ['MOO 430-00', 'MOO 430-01', 'MOO 430-02', 'MOO 430-03', 'MOO 430-04', 'MOO 430-05', 'MOO 430-06',
      'GRU 404-00', 'GRU 404-03', 'GRU 404-09', 'GRU 404-10']],
    [3, 'DOCA 44', 'DC GRU', ['GRU 381-00', 'GRU 381-01', 'GRU 381-02', 'GRU 381-03', 'GRU 381-04', 'GRU 381-05', 'GRU 381-09', 'GRU 381-10', 'GRU 381-11',
      'GRU 381-13', 'GRU 381-14', 'GRU 404-01', 'GRU 404-02', 'GRU 404-04', 'GRU 404-05', 'GRU 404-06', 'GRU 404-07', 'GRU 404-08', 'GRU 378-04',
      'GRU 402-02', 'GRU 402-04', 'SP 381-04', 'SP 381-06', 'SP 381-08', 'SP 381-13', 'SP 381-15', 'SP 381-16', 'SP 381-17', 'SP 405-00']],
    [3, 'DOCA 43', 'MS CGR', ['MS']], [3, 'DOCA 42', 'MT CGB', ['MT']], [3, 'DOCA 41', 'THE', ['PI', 'IMP']], [3, 'DOCA 40', 'ES SRR', ['ES']],
    [3, 'DOCA 39', 'SP RBP', ['NE', 'NE1']], [3, 'DOCA 38', 'DF BSB', ['DF']]
  ];
  // Código do print → código como o JMS manda ("GRU 378-01" → "GRU,378-01,020"; "GO" → "GO,795-00,002").
  const asJms = c => { const m = c.match(/^(\S+) (\d{3}-\d{2})$/); return m ? m[1] + ',' + m[2] + ',020' : c + ',795-00,002'; };
  const segD = (c, d) => { const r = CS.applyDocks([{segmentRaw: CS.segmentHead2(c), segment: CS.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stopD = (v, d) => { const r = CS.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const ver = CS.dockVersion(DEXP, '2026-10-13'), wrongP = [];
  PRINT.forEach(([line, dock, route, codes]) => {
    const e = ver.entries.filter(x => x.route === route)[0];
    if (!e || e.dock !== dock || e.line !== line) wrongP.push(route + ': linha/doca ' + (e ? e.line + ' ' + e.dock : 'não existe'));
    codes.forEach(c => ['2026-10-11', '2026-10-17'].forEach(d => {
      const g = segD(asJms(c), d);
      if (g !== route + ' | ' + dock) wrongP.push(d + ' ' + c + ' → ' + g + ' (print: ' + route + ' | ' + dock + ')');
    }));
  });
  check(!wrongP.length, 'tabela de 11/10 igual ao print: cada código na linha, na rota e na doca do print', wrongP);
  check(stopD('DC JPN', '2026-10-13') === 'SP BRE | DOCA 21/22' && stopD('DC IMP-MA', '2026-10-13') === 'THE | DOCA 41' && stopD('PI THE', '2026-10-13') === 'THE | DOCA 41' &&
    stopD('MT CGB', '2026-10-13') === 'MT CGB | DOCA 42' && stopD('DC MCZ-AL', '2026-10-13') === 'BA FEC | DOCA 18',
    'próxima parada: JPN no SP BRE e IMP no THE (print das docas); MCZ, fora do print, segue o print das rotas (BA FEC)');
  check(segD('JPN,1', '2026-10-07') === 'SP BRE | DOCA 21/22' && segD('IMP,1', '2026-10-07') === 'THE | DOCA 41' && segD('SBN,375-03,420', '2026-10-07') === 'SBN | DOCA 40',
    'de 04/10 a 10/10 continua a tabela da época');

  // Segmento "SP,391-18": 1º segmento + 2º segmento com vírgula.
  check(CS.segmentPair('SP', '391-18') === 'SP,391-18' && CS.segmentPair('GRU', 'GRU,402-03,020') === 'GRU,402-03' && CS.segmentPair('SP', '') === '' &&
    CS.segmentPair('SP', '020') === '' && CS.segmentPair('', '391-18') === '' && CS.segmentPair('MOO', '430-00') === 'MOO,430-00',
    'segmentPair: "SP" + "391-18" → "SP,391-18"; faltando uma das duas colunas, vazio (nunca só "SP")');
  const D12 = '2026-10-12', norm = raw => cS.normalizeDetailRow_('sorting_error', Object.assign({billcode: 'S1', dt: D12, transferCenterSendTime: D12 + ' 10:00:00'}, raw), D12);
  const nCases = [
    [{orderFirstCode: 'SP', orderSecondCode: '391-18'}, 'SP,391-18'],
    [{orderFirstCode: 'GRU', terminalDispatchCode: 'GRU,402-03,020'}, 'GRU,402-03'],
    [{orderFirstCode: 'SBN', terminalDispatchCode: '375-07-110'}, 'SBN,375-07'],
    [{orderFirstCode: 'MOO', orderSecondCode: '', orderThirdCode: 'MOO,430-00,001'}, 'MOO,430-00'],
    [{orderFirstCode: 'BA', terminalDispatchCode: '020'}, ''],
    [{terminalDispatchCode: 'SP,376-00,010'}, 'SP,376-00'],
    [{orderFirstCode: 'GRU', second_code: 'x', ORDERSECONDCODE: '378-03'}, 'GRU,378-03']
  ];
  const nWrong = nCases.filter(([raw, want]) => norm(raw).segmentPair !== want).map(([raw, want]) => JSON.stringify(raw) + ' → ' + norm(raw).segmentPair + ' (esperado ' + want + ')');
  check(!nWrong.length && norm({orderFirstCode: 'SP', orderSecondCode: '391-18'}).segment === 'SP',
    'leitura: 2º segmento do campo próprio ou do código de três segmentos (nunca o 3º trecho); o 1º segmento continua igual', nWrong);

  // Painéis: "Docas por turno" e "Turno + rota de carregamento + doca" saem; entram os segmentos; cartão e coluna novos.
  const cfgS = cS.getIndicatorConfig_('sorting_error'), catS = cS.getPublicCatalog_().filter(x => x.key === 'sorting_error')[0];
  const rp = cfgS.rankPanels.filter(p => p.key === 'segmentOverview')[0];
  check(cfgS.rankPanels.map(p => p.key).join() === 'dockOverview,segmentOverview' && !cfgS.rankPanels.some(p => /Docas por turno|Turno \+ rota/.test(p.title.pt)) &&
    rp && rp.dim === 'segmentPair' && rp.kind === 'overview' && rp.top === 15 && rp.title.pt === 'Segmentos mais ofensores' &&
    cfgS.topCards.indexOf('segmentPair') >= 0 && catS.topCardLabels.segmentPair.pt === 'Segmento mais ofensor' && catS.labels.segmentPair.pt === 'Segmento (1º e 2º)' &&
    cfgS.table.some(c => c[0] === 'segmentPair') && cS.clientFields_(cfgS).indexOf('segmentPair') >= 0,
    'Triagem Errada: painel de segmentos no lugar dos 2 painéis de docas por turno, cartão "Segmento mais ofensor" e coluna na tabela');
  const others = ['wrong_send', 'missing_dispatch', 'sc_sc'].map(k => cS.getIndicatorConfig_(k));
  // V4.25 (pedido): o Envio Errado também perdeu "Docas por turno".
  check(!others[0].rankPanels.some(p => p.key === 'dockByShift') && others.every(c => !c.topCards || c.topCards.indexOf('segmentPair') < 0),
    'os outros indicadores sem o cartão de segmento (V4.25: Envio Errado sem "Docas por turno")');

  // Dia baixado: segmento gravado, cartão e painel (top 15, percentual sobre todos os erros).
  const DS = '2026-10-14', dS = {[DS]: makeDay(DS, 95)};
  const cSd = freshCtx(dS, null, {DATA_START_DATE: DS});
  cSd.queueHistory(DS, DS, true);
  runAll(cSd);
  const rowsS = CS.decodeDataset(cSd.getDashboardData('sorting_error', {from: DS, to: DS}).dataset);
  const seRaw = dS[DS].se, withSeg = seRaw.filter(r => r.orderSecondCode).length;
  check(rowsS.length === seRaw.length && rowsS.filter(r => /^[A-Z]+,\d{3}-\d{2}$/.test(r.segmentPair)).length === withSeg &&
    rowsS.filter(r => !r.segmentPair).length === seRaw.length - withSeg,
    'dia baixado: "SP,391-18" gravado em cada remessa (sem o 2º segmento, vazio)', rowsS.slice(0, 3).map(r => r.segmentPair));
  const cnt = {};
  rowsS.forEach(r => { if (r.segmentPair) cnt[r.segmentPair] = (cnt[r.segmentPair] || 0) + 1; });
  const order = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b));
  const compS = cSd.computeDashboard_('sorting_error', {from: DS, to: DS});
  const topS = compS.cards.tops.filter(t => t.key === 'segmentPair')[0];
  check(topS && cnt[topS.label] === cnt[order[0]] && topS.qty === cnt[order[0]] && Math.abs(topS.pct - topS.qty / rowsS.length * 100) < 1e-9 && /,/.test(topS.label),
    'cartão "Segmento mais ofensor": o segmento, a quantidade e a participação', topS);
  const pS = CS.rankPanel(rowsS, rp);
  check(pS.items.length === Math.min(15, order.length) && pS.total === rowsS.length && pS.max.value === pS.items[0].value && pS.max.count === cnt[order[0]] &&
    Math.abs(pS.items[0].pct - cnt[order[0]] / rowsS.length * 100) < 1e-9 && pS.items.every((it, i) => !i || it.count <= pS.items[i - 1].count),
    'painel "Segmentos mais ofensores": do maior para o menor, percentual sobre todos os erros', pS.items.slice(0, 3));
  const many = [];
  for (let i = 0; i < 40; i++) for (let j = 0; j <= i % 5; j++) many.push({segmentPair: 'SP,' + (300 + i) + '-00'});
  many.push({segmentPair: ''}, {segmentPair: ''});
  const pM = CS.rankPanel(many, rp), pOld = CS.rankPanel([{segmentPair: ''}, {segmentPair: ''}], rp), pDock = CS.rankPanel(many.map(r => ({dock: r.segmentPair})), {kind: 'overview', dim: 'dock'});
  check(pM.items.length === 15 && pM.total === many.length && Math.abs(pM.items.reduce((a, it) => a + it.pct, 0) - pM.items.reduce((a, it) => a + it.count, 0) / many.length * 100) < 1e-9 &&
    pOld.total === 2 && !pOld.items.length && pDock.items.length === 40 && pDock.total === many.length - 2,
    'top 15: o total conta também os de fora do top e os sem segmento; sem top (docas) nada muda; dia antigo sem segmento = sem barras');

  // Aviso: o JMS não mandou o 2º segmento em nenhuma remessa.
  const recs = [];
  for (let i = 0; i < 25; i++) recs.push({billcode: 'W' + i, dt: D12, orderFirstCode: 'SP', transferCenterSendTime: D12 + ' 10:00:00'});
  const cW = freshCtx({}, null, {});
  cW.normalizeRecords_('sorting_error', D12, recs);
  check(cW.allTabRows_('LOG').some(r => r[1] === 'WARN' && /2º segmento do pedido não veio/.test(r[4]) && /orderSecondCode/.test(r[4])),
    'sem o 2º segmento em nenhuma remessa: aviso no SYNC_LOG com os campos procurados');
  const diagS = cSd.diagnosticoCompleto(DS);
  check(/Segmento \(1º e 2º, 1ª página, \d+ remessas\): \d+ com o 2º segmento \(campo orderSecondCode\)/.test(diagS.texto),
    'diagnosticoCompleto: de que campo veio o 2º segmento', (diagS.texto.match(/Segmento \(1º e 2º[^\n]*/) || [''])[0]);

  // Migração V4.12: os dias da Triagem Errada dos últimos 31 dias são baixados de novo uma vez (só a lista).
  const today = cS.isoToday_(), dNew = cS.addDaysIso_(today, -3), dOld = cS.addDaysIso_(today, -40);
  const dMg = {[dNew]: makeDay(dNew, 96), [dOld]: makeDay(dOld, 97)};
  const cMg = freshCtx(dMg, null, {DATA_START_DATE: dOld});
  cMg.queueHistory(dOld, dOld, true);
  cMg.queueHistory(dNew, dNew, true);
  runAll(cMg);
  delete cMg.__state.props.MIGRATION_V412;
  const q412 = cMg.migrateToV412_();
  const pend412 = cMg.pendingJobs_().filter(j => j.type === 'DETAIL_INIT');
  check(q412 === 1 && pend412.length === 1 && pend412[0].indicator === 'sorting_error' && pend412[0].date === dNew && cMg.migrateToV412_() === 0,
    'migração V4.12: só a Triagem Errada dos últimos 31 dias, uma vez', pend412.map(j => j.indicator + ' ' + j.date));
  runAll(cMg);
  const rMg = cMg.getArchivedRange_('sorting_error', dNew, dNew).rows;
  check(rMg.length === dMg[dNew].se.length && rMg.some(r => /,\d{3}-\d{2}$/.test(r.segmentPair)) && cMg.getDayStatus_('sorting_error', dNew).details === 'COMPLETE',
    'depois da migração o dia continua completo, com o segmento');
}

// ---------- V4.12.1: segmento e sacas/lotes que não apareceram no painel real ----------
{
  const {scanHash} = require('./mocks');
  const c1 = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const C1 = c1.JTCore_, DQ = '2026-10-12';
  // 2º segmento num campo de nome desconhecido (o nome real não estava nas capturas): achado pelo valor.
  const norm = raw => c1.normalizeDetailRow_('sorting_error', Object.assign({billcode: 'S1', dt: DQ, transferCenterSendTime: DQ + ' 10:00:00'}, raw), DQ);
  const cases = [
    [{orderFirstCode: 'SP', campoDesconhecido: '391-18'}, 'SP,391-18'],
    [{orderFirstCode: 'GRU', codigoX: 'GRU,402-03,020'}, 'GRU,402-03'],
    [{codigoCompleto: 'MOO 430-00,001'}, 'MOO,430-00'],
    [{orderFirstCode: 'BA', dia: '2026-10-12', hora: '10:00:00', packageNo: 'BR1045', terminalDispatchCode: '020', cep: '12345-678', cep2: '12345678'}, ''],
    [{orderFirstCode: 'SP', orderSecondCode: '376-00', outro: '391-18'}, 'SP,376-00'],
    [{orderFirstCode: 'GRU', codigoColado: 'GRU391-05'}, 'GRU,391-05'],
    [{orderFirstCode: 'GRU', pedido: {segundo: '391-05'}}, 'GRU,391-05'],
    [{orderFirstCode: 'GRU', inicio: '2026-10-12 08:15:00', fim: '12/10/2026'}, '']
  ];
  const wrongC = cases.filter(([raw, want]) => norm(raw).segmentPair !== want).map(([raw, want]) => JSON.stringify(raw) + ' → ' + norm(raw).segmentPair + ' (esperado ' + want + ')');
  check(!wrongC.length, '2º segmento achado pelo valor (391-05, GRU391-05, GRU,391-05,020, dentro de objeto) em qualquer campo; sem ele, vazio — nunca só "GRU"', wrongC);
  const cfg1 = c1.getIndicatorConfig_('sorting_error'), cat1 = c1.getPublicCatalog_().filter(x => x.key === 'sorting_error')[0];
  check(cat1.scans === true && !cat1.fillFrom && !cfg1.fillFrom && cfg1.scans.requestType === '建包扫描', 'sem o 1º segmento sozinho no lugar da junção; consulta com o filtro da tela');

  // Dia baixado ANTES da junção (arquivo sem a coluna): não mostra "GRU" sozinho; o painel pede a rebaixa e a junção aparece.
  const DO = '2026-10-13', cOld = freshCtx({[DO]: makeDay(DO, 101)}, null, {DATA_START_DATE: DO});
  cOld.queueHistory(DO, DO, true);
  runAll(cOld);
  const dfO = cOld.dayFilesMap_('sorting_error', DO, DO)[DO], dsO = cOld.loadDetailFile_(dfO.fileId);
  delete dsO.cols.segmentPair; delete dsO.dict.segmentPair; dsO.fields = dsO.fields.filter(f => f !== 'segmentPair');
  cOld.saveDayDataset_('sorting_error', DO, dsO, dfO.expectedPages, dfO.expectedRecords, {skipScans: true, keepCreatedAt: dfO.createdAt});
  cOld.__state.props.SEGMENTO_DESDE = new Date(Date.parse(dfO.createdAt) + 1).toISOString();
  const dashO = cOld.getDashboardData('sorting_error', {from: DO, to: DO}), rowsO = C1.decodeDataset(dashO.dataset);
  const topO = cOld.computeDashboard_('sorting_error', {from: DO, to: DO}).cards.tops.filter(t => t.key === 'segmentPair')[0];
  check(rowsO.length > 0 && rowsO.every(r => !r.segmentPair) && dashO.meta.segStale === 1 && topO && !topO.label,
    'arquivo antigo: nada de "GRU" sozinho; o painel sabe que o dia precisa ser baixado de novo (meta.segStale)', [dashO.meta.segStale, topO]);
  const t0 = Date.now(); while (Date.now() - t0 < 5) { /* o download novo fica depois de SEGMENTO_DESDE */ }
  const rC = cOld.completeTriagemNow('sorting_error', DO, DO);
  const dashO2 = cOld.getDashboardData('sorting_error', {from: DO, to: DO}), rowsO2 = C1.decodeDataset(dashO2.dataset);
  check(rC.staleDays === 1 && rC.done > 0 && dashO2.meta.segStale === 0 && rowsO2.some(r => /^[A-Z]+,\d{3}-\d{2}$/.test(r.segmentPair)) &&
    rowsO2.every(r => !r.segmentPair || /,/.test(r.segmentPair)),
    'ao abrir o painel (completeTriagemNow): o dia é baixado de novo e aparece "GRU,391-05"', rC);

  // Consulta das bipagens: erro do JMS NÃO é "remessa sem bipe" (antes, 2 erros e a remessa era abandonada para sempre).
  const DS = '2026-10-14', mk = seed => { const d = makeDay(DS, seed); d.se.forEach((r, i) => { if (i % 3 === 0) { r.packageNo = null; r.scanuser = null; } }); return d; };
  const exp = w => { const h = scanHash(w); return h % 6 === 0 ? null : 'BRFIC' + (100 + h % 800); };
  let failLeft = 4;
  const dA = {[DS]: mk(102)};
  const cA = freshCtx(dA, {intercept: route => route === 'listPage' && failLeft-- > 0 ? [200, {code: 500, msg: 'erro temporário do gateway', fail: true, succ: false}] : null}, {DATA_START_DATE: DS});
  cA.queueHistory(DS, DS, true);
  runAll(cA, 12);
  const needA = dA[DS].se.filter(r => !r.packageNo).map(r => r.billcode);
  const byA = {};
  cA.getArchivedRange_('sorting_error', DS, DS).rows.forEach(r => { byA[r.shipment] = r; });
  const badA = needA.filter(w => String(byA[w].lot || '') !== String(exp(w) || ''));
  check(failLeft < 0 && !badA.length && needA.some(w => exp(w)), 'duas execuções com erro e depois a consulta responde: todas as sacas achadas (nenhuma abandonada)', badA.slice(0, 3));
  const stA = cA.scanStatus_('sorting_error', DS, DS);
  check(stA.total === needA.length && stA.found === needA.filter(w => exp(w)).length && stA.gaveUp === needA.filter(w => !exp(w)).length && !stA.paused,
    'situação no painel: completadas, sem o bipe "Encomenda inserida em lote" na SP GRU e total', stA);
  check(cA.getDashboardData('sorting_error', {from: DS, to: DS}).meta.scanStatus.found === stA.found, 'a situação vai para o painel (meta.scanStatus)');

  // O JMS recusa páginas de 100: tenta 20 (o tamanho da tela) e guarda.
  const dB = {[DS]: mk(103)};
  const cB = freshCtx(dB, {intercept: (route, h, body) => route === 'listPage' && body.size > 20 ? [200, {code: 500, msg: 'size inválido', fail: true}] : null}, {DATA_START_DATE: DS});
  cB.queueHistory(DS, DS, true);
  runAll(cB);
  const byB = {};
  cB.getArchivedRange_('sorting_error', DS, DS).rows.forEach(r => { byB[r.shipment] = r; });
  const needB = dB[DS].se.filter(r => !r.packageNo).map(r => r.billcode), badB = needB.filter(w => String(byB[w].lot || '') !== String(exp(w) || ''));
  const okCalls = cB.__state.fetches.filter(f => /scanRecordQuery\/listPage$/.test(f.url) && f.payload.size === 20);
  check(!badB.length && cB.__state.props.TRIAGEM_BIPAGENS_PAGINA === '20' && okCalls.length > 0, 'páginas de 100 recusadas: a consulta segue com 20 por página', badB.slice(0, 3));

  // Mapa antigo (V4.4–V4.12) com remessas abandonadas por erro: consultadas de novo.
  let reject = true;
  const dC = {[DS]: mk(104)};
  const cC = freshCtx(dC, {intercept: route => reject && route === 'listPage' ? [200, {code: 500, msg: 'fora do ar', fail: true}] : null}, {DATA_START_DATE: DS});
  cC.queueHistory(DS, DS, true);
  runAll(cC);
  const needC = dC[DS].se.filter(r => !r.packageNo).map(r => r.billcode), stC = cC.scanStatus_('sorting_error', DS, DS);
  check(stC.error && /fora do ar|recusada/.test(stC.error.reason) && cC.getDashboardData('sorting_error', {from: DS, to: DS}).meta.scanStatus.error,
    'erro da consulta aparece no painel (meta.scanStatus.error)', stC);
  const oldMiss = {};
  needC.forEach(w => { oldMiss[w] = 2; });
  cC.saveTripMap_('sorting_error', DS, {v: 1, ids: {}, miss: oldMiss}, needC.length, 'bipagens');
  reject = false;
  cC.enqueueJobs_([['SCANS', 'sorting_error', DS, 0]], {reset: true});
  runAll(cC);
  const byC = {};
  cC.getArchivedRange_('sorting_error', DS, DS).rows.forEach(r => { byC[r.shipment] = r; });
  const badC = needC.filter(w => String(byC[w].lot || '') !== String(exp(w) || ''));
  check(!badC.length, 'mapa antigo com remessas abandonadas por erro: consultadas de novo e completadas', badC.slice(0, 3));

  // Tipo de bipagem em chinês e base "SP GRU | 30001".
  const sc = cfg1.scans, recs = [
    {billNo: 'W1', scanType: '建包扫描', inputDept: 'SP GRU | 30001', scanDate: '2026-10-14 03:00:00', belongNo: 'BRZH1', scanEmp: 'DIG ZH'},
    {billNo: 'W2', scanType: 'Encomenda inserida em lote', inputDept: 'SP GRU', scanDate: '2026-10-14 03:00:00', belongNo: 'BRPT1', scanEmp: 'DIG PT'},
    {billNo: 'W3', scanType: 'Encomenda inserida em lote', inputDept: 'SP GRUX', scanDate: '2026-10-14 03:00:00', belongNo: 'BRX', scanEmp: 'X'}];
  const fl = c1.pickScanFills_(recs, sc, 'SP GRU');
  check(fl.W1 && fl.W1.lot === 'BRZH1' && fl.W2 && fl.W2.lot === 'BRPT1' && !fl.W3, 'tipo "建包扫描" e base "SP GRU | 30001" aceitos; outra base não', fl);

  // Migração V4.12.1: os últimos 31 dias baixados de novo e a Consulta das bipagens refeita, uma vez.
  const today = c1.isoToday_(), dN = c1.addDaysIso_(today, -2), dOld = c1.addDaysIso_(today, -45);
  const cM = freshCtx({[dN]: makeDay(dN, 105), [dOld]: makeDay(dOld, 106)}, null, {DATA_START_DATE: dOld});
  cM.queueHistory(dOld, dOld, true);
  cM.queueHistory(dN, dN, true);
  runAll(cM);
  delete cM.__state.props.MIGRATION_V4121;
  const qM = cM.migrateToV4121_(), pendM = cM.pendingJobs_();
  check(qM === 1 && pendM.some(j => j.type === 'DETAIL_INIT' && j.indicator === 'sorting_error' && j.date === dN) &&
    !pendM.some(j => j.date === dOld && j.indicator === 'sorting_error') && cM.migrateToV4121_() === 0,
    'migração V4.12.1: só a Triagem dos últimos 31 dias, uma vez', pendM.map(j => j.type + ' ' + j.indicator + ' ' + j.date));
}

// ---------- V4.12.2: junção "GRU,391-05" e o processo das sacas à risca (filtro da tela), rodando ao abrir/Atualizar ----------
{
  const {scanHash} = require('./mocks');
  const DS = '2026-10-15', mk = seed => { const d = makeDay(DS, seed); d.se.forEach((r, i) => { if (i % 3 === 0) { r.packageNo = null; r.scanuser = null; r.baggingNetworkName = null; } }); return d; };
  const exp = w => { const h = scanHash(w); return h % 6 === 0 ? null : {lot: 'BRFIC' + (100 + h % 800), login: 'DIGITALIZADOR FICTICIO ' + (h % 4 + 1)}; };
  const filled = (c, d) => {
    const by = {};
    c.getArchivedRange_('sorting_error', DS, DS).rows.forEach(r => { by[r.shipment] = r; });
    return d[DS].se.filter(r => !r.packageNo).filter(r => {
      const e = exp(r.billcode), row = by[r.billcode];
      return String(row.lot || '') !== String(e ? e.lot : '') || String(row.login || '') !== String(e ? e.login : '') || row.offenderBase !== 'SP GRU';
    }).map(r => r.billcode);
  };
  // Como a tela: Tipo de bipagem "Encomenda inserida em lote" (建包扫描) e Base de escaneamento SP GRU (30001); o 1º bipe;
  // Número do lote → Número da Saca; Digitalizador → Operador; Unidade de Empacotamento sem informação → SP GRU.
  const dA = {[DS]: mk(110)}, cA = freshCtx(dA, null, {DATA_START_DATE: DS});
  cA.queueHistory(DS, DS, true);
  runAll(cA);
  const callsA = cA.__state.fetches.filter(f => /scanRecordQuery\/listPage$/.test(f.url));
  check(!filled(cA, dA).length && callsA.length > 0 && callsA.every(f => f.payload.scanType === '建包扫描' && f.payload.scanSite === '30001') && !cA.__state.props.TRIAGEM_BIPAGENS_TIPO,
    'consulta com o filtro da tela (建包扫描 + 30001): saca, operador e Unidade de Empacotamento preenchidos', filled(cA, dA).slice(0, 3));
  // O JMS não conhece o valor do filtro (não devolve nada): consulta todos os tipos e filtra aqui; depois só todos.
  const dB = {[DS]: mk(111)}, cB = freshCtx(dB, {scanTypeUnknown: true}, {DATA_START_DATE: DS});
  cB.queueHistory(DS, DS, true);
  runAll(cB);
  const callsB = cB.__state.fetches.filter(f => /scanRecordQuery\/listPage$/.test(f.url));
  const firstAll = callsB.findIndex(f => f.payload.scanType === '全部');
  check(!filled(cB, dB).length && cB.__state.props.TRIAGEM_BIPAGENS_TIPO === 'todos' && firstAll > 0 && callsB.slice(firstAll).every(f => f.payload.scanType === '全部'),
    'filtro do tipo sem resultado: consulta todos os tipos, preenche igual e guarda (TRIAGEM_BIPAGENS_TIPO = todos)', filled(cB, dB).slice(0, 3));
  // Base de escaneamento sem informação = SP GRU (pedido); outra base não.
  const sc = cA.getIndicatorConfig_('sorting_error').scans;
  const fl = cA.pickScanFills_([
    {billNo: 'W1', scanType: 'Encomenda inserida em lote', inputDept: '', scanDate: '2026-10-15 03:00:00', belongNo: 'BRVAZIO', scanEmp: 'DIG 1'},
    {billNo: 'W2', scanType: 'Encomenda inserida em lote', inputDept: null, scanDate: '2026-10-15 03:00:00', belongNo: 'BRNULO', scanEmp: 'DIG 2'},
    {billNo: 'W3', scanType: 'Encomenda inserida em lote', inputDept: 'RJ SJM', scanDate: '2026-10-15 02:00:00', belongNo: 'BROUTRA', scanEmp: 'DIG 3'}], sc, 'SP GRU');
  check(fl.W1 && fl.W1.lot === 'BRVAZIO' && fl.W2 && fl.W2.lot === 'BRNULO' && !fl.W3, 'Base de escaneamento sem informação conta como SP GRU; outra base não', fl);
  // Cota em economia: lista e Consulta das bipagens da Triagem do último mês continuam (os outros painéis esperam).
  const today = cA.isoToday_(), d20 = cA.addDaysIso_(today, -20), d40 = cA.addDaysIso_(today, -40);
  cA.__state.props['URLFETCH_' + today] = '18500';
  check(cA.fetchBudgetMode_() === 'reserve' && cA.fetchBudgetAllows_({type: 'DETAIL_INIT', indicator: 'sorting_error', date: d20}) &&
    cA.fetchBudgetAllows_({type: 'SCANS', indicator: 'sorting_error', date: d20}) && !cA.fetchBudgetAllows_({type: 'SCANS', indicator: 'sorting_error', date: d40}) &&
    !cA.fetchBudgetAllows_({type: 'DETAIL_INIT', indicator: 'wrong_send', date: d20}),
    'cota em economia: Triagem (leve) continua no último mês; os outros painéis antigos esperam');
  delete cA.__state.props['URLFETCH_' + today];
  // Ao abrir o painel: remessas ainda sem saca e nunca consultadas são consultadas na hora (completeTriagemNow).
  const dC = {[DS]: mk(112)}, cC = freshCtx(dC, null, {DATA_START_DATE: DS});
  cC.queueHistory(DS, DS, true);
  runAll(cC, 1);
  const pendC = cC.pendingJobs_().filter(j => j.type === 'SCANS').length;
  const rC = cC.completeTriagemNow('sorting_error', DS, DS);
  check(!filled(cC, dC).length && rC.ok !== false && cC.getDashboardData('sorting_error', {from: DS, to: DS}).meta.scanStatus.found > 0,
    'ao abrir a Triagem: a Consulta das bipagens do período roda na hora', [pendC, rC]);
  const needC = dC[DS].se.filter(r => !r.packageNo).length, st1 = cC.scanStatus_('sorting_error', DS, DS);
  cC.enqueueJobs_([['DETAIL_INIT', 'sorting_error', DS, 1]], {reset: true});
  runAll(cC);
  const st2 = cC.scanStatus_('sorting_error', DS, DS);
  check(st1.total === needC && st2.total === needC && st2.found === st1.found && st2.found <= st2.total,
    'dia baixado de novo depois da consulta: o selo continua "X de Y" com o total certo (antes ficava "231 de 101")', [st1, st2]);
  // Migração V4.12.2: os últimos 31 dias baixados de novo (arquivos de antes da junção) e a consulta refeita, uma vez.
  const dN = cA.addDaysIso_(today, -3), cM = freshCtx({[dN]: makeDay(dN, 113)}, null, {DATA_START_DATE: dN});
  cM.queueHistory(dN, dN, true);
  runAll(cM);
  delete cM.__state.props.MIGRATION_V4122;
  cM.__state.props.SEGMENTO_DESDE = new Date(Date.now() + 60000).toISOString();
  const qM = cM.migrateToV4122_(), pendM = cM.pendingJobs_();
  check(qM === 1 && pendM.some(j => j.type === 'DETAIL_INIT' && j.indicator === 'sorting_error' && j.date === dN) &&
    pendM.some(j => j.type === 'SCANS' && j.date === dN) && cM.migrateToV4122_() === 0, 'migração V4.12.2: rebaixa e consulta refeita, uma vez', pendM.map(j => j.type + ' ' + j.date));
}

// ---------- V4.12.5: SC→DC — IDs de viagem de saída das remessas expedidas depois da consulta ----------
{
  // O JMS real, hora a hora: a lista da janela 14:00 → 13:59 cresce com as chegadas, o horário de expedição aparece quando a
  // remessa sai, e o bipe "Encomenda carregada" só existe no rastreamento depois da expedição (remessas FICTÍCIAS).
  const RealDate = Date;
  // V4.37.1: relógio de teste que anda 1 ms a cada leitura (base = a hora simulada). Antes o tempo real corria durante a rodada e
  // o resultado dependia da velocidade da máquina (a lista gravada depois, na hora anterior, decidia se a lista de hoje era
  // rebaixada): o teste falhava às vezes. A ordem das leituras é a mesma de sempre; agora sem depender da máquina.
  let offset = 0, base = null, tick = 0;
  const clock = () => base !== null ? base + (++tick) : RealDate.now() + offset;
  class TestDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(clock()); }
    static now() { return clock(); }
    static [Symbol.hasInstance](x) { return x instanceof RealDate; }
  }
  const {dcDepartureTrip} = require('./mocks');
  const isoSP = t => new RealDate(t - 3 * 3600e3).toISOString().slice(0, 10);
  const stampSP = t => { const x = new RealDate(t - 3 * 3600e3).toISOString(); return x.slice(0, 10) + ' ' + x.slice(11, 19); };
  const msSP = s => RealDate.parse(s.replace(' ', 'T') + '-03:00');
  const D = isoSP(RealDate.now() - 3 * 864e5), next = n => isoSP(msSP(D + ' 12:00:00') + n * 864e5);
  const full = [];
  for (let i = 0; i < 240; i++) {
    const arr = msSP(D + ' 14:00:00') + (i * 79 % 1440) * 60e3, dis = arr + (60 + (i * 37 % 660)) * 60e3;
    full.push({scanTime: D, waybillNo: '4441' + D.replace(/-/g, '') + String(i).padStart(4, '0'), arrivalShipmentName: 'D107-GRU-2210-99', lastCenterName: 'GRU-SP',
      arrivalShipmentNo: 'SETRFIC' + (i % 9), arrivalScanTime: stampSP(arr), dispatchTime: stampSP(dis), sendNextStation: 'DC GRU-SP', isTimely: 'Fora do prazo', _i: i, _arr: arr, _dis: dis});
  }
  const byW = {};
  full.forEach(r => { byW[r.waybillNo] = r; });
  const now = () => base !== null ? base + tick : RealDate.now() + offset;
  const intercept = (route, h, body) => {
    if (route !== 'keywordList') return null;
    return [200, {code: 1, msg: 'ok', succ: true, fail: false, data: (body.keywordList || []).filter(w => byW[w]).map(w => {
      const x = byW[w], dep = dcDepartureTrip(x._i), det = [{scanTime: x.arrivalScanTime, scanTypeName: 'Coleta de chegadas', scanNetworkName: 'SP GRU', scanNetworkId: 2826, code: 2, remark2: x.arrivalShipmentNo}];
      if (dep !== null && x._dis <= now()) det.push({scanTime: x.dispatchTime, scanTypeName: 'Encomenda carregada', scanNetworkName: 'SP GRU', scanNetworkId: 2826,
        nextStopName: x.sendNextStation, remark2: dep, code: 1, originalScanTypeCode: 50});
      return {keyword: w, details: det.reverse()};
    })}];
  };
  const shouldHave = () => full.filter(r => dcDepartureTrip(r._i) !== null && r._dis <= now());
  const run = (mode, extra) => {
    const days = {[D]: makeDay(D, 141), [next(1)]: makeDay(next(1), 142), [next(2)]: makeDay(next(2), 143)};
    const c = createContext({props: Object.assign({JMS_AUTHTOKEN: 'FAKE', JMS_AUTH_MODE: 'AUTHTOKEN', DATA_START_DATE: D, MODO_ATUALIZACAO: mode, ATUALIZACAO_MIN: '60',
      PAINEIS: 'sc_dc', COTA_GOOGLE: 'workspace'}, extra || {}), jms: fakeJms(days, {intercept}), quiet: true});
    c.Date = TestDate;
    const setNow = s => {
      offset = msSP(s) - RealDate.now(); base = msSP(s); tick = 0;
      days[D].dc = full.filter(r => r._arr <= now()).map(r => Object.assign({}, r, {dispatchTime: r._dis <= now() ? r.dispatchTime : ''}));
    };
    setNow(D + ' 14:30:00');
    c.setupProject();
    const log = {};
    for (let t = msSP(D + ' 15:05:00'); t <= msSP(next(2) + ' 09:05:00'); t += 3600e3) {
      setNow(stampSP(t));
      c.syncHourly(); runAll(c, 4);
      const h = stampSP(t).slice(5, 13);
      if (/ (15|17|06)$/.test(h)) {
        const ids = c.loadTripMap_('sc_dc', D).ids, want = shouldHave();
        log[h] = want.filter(r => ids[r.waybillNo]).length + '/' + want.length;
      }
    }
    offset = 0; base = null;
    return {c, log};
  };
  const rN = run('continuo', {DETAIL_REFRESH_HOURS: '1'}), rG = run('diario');
  const all = shouldHave().length, final = r => { const ids = r.c.loadTripMap_('sc_dc', D).ids; return shouldHave().filter(x => ids[x.waybillNo]).length; };
  check(final(rN) === all && rN.log[next(1).slice(5) + ' 15'] === rN.log[next(1).slice(5) + ' 15'].split('/')[1] + '/' + rN.log[next(1).slice(5) + ' 15'].split('/')[1],
    'Node.js (de hora em hora): toda remessa expedida com o bipe na base fica com o ID de saída — antes 2 consultas antes da expedição a abandonavam', rN.log);
  check(final(rG) === all, 'Google (agenda 6h, 8h, 15h, 17h): remessas expedidas depois da busca das 15h também ganham o ID', rG.log);
  const cov = rN.c.tripCoverage_('sc_dc', D, D)[D], noScan = full.filter(r => dcDepartureTrip(r._i) === null).length;
  check(cov && cov.total === full.length && cov.found === all && cov.done >= all && cov.done <= full.length && noScan > 0,
    'cobertura: com ID + sem o bipe depois de todas as tentativas', cov);
  // Migração V4.12.5: mapa antigo com remessas abandonadas (2 falhas antes da expedição) — consultadas de novo uma vez.
  const c5 = rG.c, map = c5.loadTripMap_('sc_dc', D);
  Object.keys(map.ids).slice(0, 30).forEach(w => { delete map.ids[w]; map.miss[w] = 3; });
  c5.saveTripMap_('sc_dc', D, map, full.length);
  const before = Object.keys(c5.loadTripMap_('sc_dc', D).ids).length;
  delete c5.__state.props.MIGRATION_V4125;
  const q5 = c5.migrateToV4125_();
  runAll(c5, 4);
  check(q5 >= 1 && Object.keys(c5.loadTripMap_('sc_dc', D).ids).length === before + 30 && c5.migrateToV4125_() === 0,
    'migração V4.12.5: dias com remessas abandonadas consultados de novo, uma vez', {q5, before});
}

// ---------- V4.12.6: segmento pela fórmula do WPS (Envio Errado e Falta de Bipagem na Expedição) ----------
{
  const SB = C.segmentBase;
  // Um caso por ramo da fórmula (SE/ESQUERDA/PROCURAR/LOCALIZAR do usuário), na ordem dela.
  const casos = [
    ['', ''], [null, ''], ['GRU,378-00,020', 'DC SSZ-SP'], ['GRU,378-06,001', 'DC SSZ-SP'], ['GRU,402-07,100', 'DC TBT-SP'],
    ['GRU,404-00,010', 'MOOCA'], ['GRU,404-12,010', 'MOOCA'], ['GRU,381-00,020', 'DC GRU'], ['GRU,404-08,020', 'DC GRU'],
    ['GRU,378-04,020', 'DC GRU'], ['GRU,402-02,020', 'DC GRU'], ['GRU,402-04,020', 'DC GRU'], ['GRU,381-06,134', 'SP BRE'],
    ['GRU,381-12,001', 'SP BRE'], ['GRU,391-05,020', 'REVISAR GRU'], ['gru,378-01,020', 'DC SSZ-SP'],
    ['SP,977-00,000', 'SP BRE'], ['SBN,375-03,420', 'SBN'], ['SBN,999-00,000', 'REVISAR SBN'], ['MOO,430-08,001', 'MOOCA'], ['MOO,431-00,001', 'REVISAR MOO'],
    ['GO,795-00,002', 'GO GYN'], ['SC1,100-00,001', 'SC BNU'], ['RS,100-00,001', 'RS NSR'], ['CE,100-00,001', 'CE FOR'], ['RJ1_,100-00,001', 'RJ SJM'],
    ['VDC,100-00,001', 'RJ SJM'], ['AL,100-00,001', 'SE AJU'], ['CAC,100-00,001', 'PR SJS'], ['DC-BYE,100-00,001', 'PE JGS'], ['SNS,100-00,001', 'BA FEC'],
    ['CHV,A111-00,005', 'MG CGE'], ['PA,100-00,001', 'PA ANA'], ['MIA,303-01,024', 'SP BRE'], ['NAT,100-00,001', 'SP BRE'], ['MS,850-00,240', 'MS CGR'],
    ['JPN,100-00,001', 'MT CGB'], ['IMP,100-00,001', 'THE'], ['ES,100-00,001', 'ES SRR'], ['NE1,100-00,001', 'SP RBP'], ['DF,100-00,001', 'DF BSB'],
    ['PE,639-00,578', 'PE JGS'], ['XYZ,100-00,001', 'REVISAR SEGMENTO'], ['BAU 484-00,200', 'REVISAR SEGMENTO'], ['GO', 'GO GYN'], ['GRU', 'REVISAR SEGMENTO'],
    ['SP', 'REVISAR SEGMENTO']
  ];
  const errados = casos.filter(c => SB(c[0]) !== c[1]).map(c => c[0] + ' → ' + SB(c[0]) + ' (esperado ' + c[1] + ')');
  check(!errados.length, 'fórmula do WPS: cada ramo (GRU pelo 2º segmento, SP, SBN, MOO, o texto antes da 1ª vírgula e os "REVISAR")', errados);
  // Envio Errado: o código completo é guardado e o gráfico "Primeiro segmento afetado" usa a coluna da fórmula.
  const catWS = vm.runInContext('getPublicCatalog_()', ctx).filter(c => c.key === 'wrong_send')[0];
  check(catWS.segmentBase === true && catWS.charts.some(c => c.key === 'segmentBase' && c.title.pt === 'Primeiro segmento afetado' && c.title.zh === '受影响一段码') &&
    !catWS.charts.some(c => c.key === 'segment'), 'Envio Errado: "Primeiro segmento afetado / 受影响一段码" pela fórmula');
  const DR = C.addDays(ctx.isoToday_(), -3), dW = makeDay(DR, 151);
  dW.ws = dW.ws.map((r, i) => Object.assign({}, r, {orderFirstCode: ['GRU', 'SP', 'GO', 'MOO'][i % 4],
    orderThirdCode: ['GRU,378-00,020', 'SP,381-01,020', 'GO,795-00,002', 'MOO,430-02,001'][i % 4]}));
  const cW = freshCtx({[DR]: dW}, null, {DATA_START_DATE: DR});
  cW.queueHistory(DR, DR, true);
  runAll(cW);
  const dashW = cW.getDashboardData('wrong_send', {from: DR, to: DR});
  const rowsW = C.applySegmentBase(C.decodeDataset(dashW.dataset), true);
  const want = {'GRU,378-00,020': 'DC SSZ-SP', 'SP,381-01,020': 'SP BRE', 'GO,795-00,002': 'GO GYN', 'MOO,430-02,001': 'MOOCA'};
  check(dashW.dataset.fields.indexOf('segmentFull') >= 0 && rowsW.length && rowsW.every(r => r.segmentBase === want[r.segmentFull]) &&
    rowsW.some(r => r.segment === 'GRU' && r.segmentBase === 'DC SSZ-SP'), 'Envio Errado: código de três segmentos guardado; GRU,378-00 → DC SSZ-SP (o 1º segmento continua "GRU")',
    rowsW.slice(0, 4).map(r => [r.segment, r.segmentFull, r.segmentBase]));
  const repW = cW.computeDashboard_('wrong_send', {from: DR, to: DR});
  const chW = (repW.charts || []).filter(c => c.key === 'segmentBase')[0];
  check(chW && ['DC SSZ-SP', 'SP BRE', 'GO GYN', 'MOOCA'].every(v => chW.labels ? chW.labels.indexOf(v) >= 0 : JSON.stringify(chW).indexOf(v) >= 0),
    'Envio Errado: relatório (PDF/Excel) com o gráfico do segmento pela fórmula', chW && (chW.labels || chW));
  // Dia antigo (sem o código completo): a fórmula usa o 1º segmento; a migração baixa os 31 dias de novo, uma vez.
  check(C.applySegmentBase([{segment: 'GO'}, {segment: 'GRU'}], true).map(r => r.segmentBase).join() === 'GO GYN,REVISAR SEGMENTO',
    'dia antigo do Envio Errado sem o código completo: fórmula pelo que tem (GRU sozinho → REVISAR SEGMENTO)');
  delete cW.__state.props.MIGRATION_V4126;
  const q6 = cW.migrateToV4126_();
  check(q6 === 1 && cW.pendingJobs_().some(j => j.type === 'DETAIL_INIT' && j.indicator === 'wrong_send' && j.date === DR) &&
    !cW.pendingJobs_().some(j => j.indicator === 'missing_dispatch') && cW.migrateToV4126_() === 0,
    'migração V4.12.6: Envio Errado baixado de novo (a Falta de Bipagem na Expedição já tem o 1º + 2º segmento)', q6);
  // Falta de Bipagem na Expedição: dias antigos usam o 1º + 2º segmento já guardado (segmentRaw).
  check(C.applySegmentBase([{segment: 'GRU', segmentRaw: 'GRU,402-05'}, {segment: 'SBN', segmentRaw: 'SBN,375-03'}], true).map(r => r.segmentBase).join() === 'DC TBT-SP,SBN',
    'Falta de Bipagem na Expedição: dias já baixados usam o 1º + 2º segmento guardado (sem baixar de novo)');
}

// ---------- V4.16: Expedição SC → DC — rotas pela próxima parada e esteiras (tabelas de 24/10, troncal e Last Mile) ----------
{
  const EST = vm.runInContext('ESTEIRAS_SC_DC', ctx);
  const casosEst = {'S-MGUE-SP': ['S-MGUE-SP', 'Esteira 6'], 'F S-MGUE-SP': ['F S-MGUE-SP', 'Esteira 5'], 'DC SSZ-SP': ['DC SSZ-SP', 'Esteira 6'],
    'DC S-MOO 02-SP': ['DC S-MOO 02-SP', 'Esteira 5'], 'S-PENHA-SP': ['S-PENHA-SP', 'Esteira 5'], 'DC NOD-SP': ['DC NOD-SP', 'Esteira 5'],
    'RJ SJM': ['RJ SJM', 'Esteira 7'], 'BA VDC': ['RJ SJM', 'Esteira 7'], 'DC MCZ-AL': ['SE AJU', 'Esteira 4'], 'DC TBT-SP': ['DC TBT-SP', 'Esteira 2'],
    'DC GRU-SP': ['DC GRU-SP', 'Esteira 3'], 'SP BRE': ['SP BRE', 'Esteira 2'], 'PA STM': ['SP BRE', 'Esteira 2'], 'MT CGB': ['MT CGB', 'Esteira 3'],
    'XX YYY': ['XX', 'SEM ESTEIRA'], '': ['', 'SEM ESTEIRA']};
  const rowsEst = C.applyDocks(Object.keys(casosEst).map(v => ({destination: v, date: '2026-10-28'})), EST);
  check(rowsEst.every(r => r.dockDest === casosEst[r.destination][0] && r.dock === casosEst[r.destination][1]),
    'SC → DC: esteira (linha do DWS) pela próxima parada, tabelas de 24/10 da troncal e da Last Mile', rowsEst.map(r => r.destination + '→' + r.dockDest + '/' + r.dock));
  const oldDay = C.applyDocks([{destination: 'S-MGUE-SP', date: '2026-09-01'}], EST)[0];
  check(oldDay.dock === 'Esteira 6' && C.applyDocks([{destination: 'BA FEC', date: '2026-10-28'}], DPP)[0].dock !== 'Esteira 4',
    'SC → DC: a tabela de 24/10 vale para todo o histórico do painel; as docas do SC → SC e do Envio Errado não mudam');
  const DSC = C.addDays(ctx.isoToday_(), -2), dSC = makeDay(DSC, 77);
  const pars = ['S-MGUE-SP', 'DC SSZ-SP', 'DC S-MOO 02-SP', 'RJ SJM'];
  dSC.dc = dSC.dc.map((r, i) => Object.assign({}, r, {sendNextStation: pars[i % 4]}));
  const cDC = freshCtx({[DSC]: dSC}, null, {DATA_START_DATE: DSC});
  cDC.queueHistory(DSC, DSC, true);
  runAll(cDC);
  const catDC = cDC.getPublicCatalog_().filter(x => x.key === 'sc_dc')[0];
  const chartKeys = catDC.charts.map(c => c.key), tabKeys = catDC.table.map(c => c[0]);
  check(chartKeys.indexOf('destination') >= 0 && chartKeys.indexOf('dock') >= 0 && chartKeys.indexOf('route') < 0 &&
    catDC.charts.filter(c => c.key === 'destination')[0].title.pt === 'Rotas com mais ofensores (próxima parada)' &&
    catDC.filters.some(f => f.key === 'dock') && catDC.filters.some(f => f.key === 'destination') && tabKeys.indexOf('destination') >= 0 &&
    tabKeys.indexOf('dock') >= 0 && catDC.labels.dock.pt === 'Esteira',
    'SC → DC: gráfico das rotas pela próxima parada, gráfico/filtro/coluna "Esteira"', {chartKeys, tabKeys});
  const rowsDC = C.applyDocks(C.decodeDataset(cDC.getDashboardData('sc_dc', {from: DSC, to: DSC}).dataset), catDC.docks);
  // O dia do teste é "hoje − 2": desde 16/11 valem as esteiras das tabelas de 16/11 (DC S-MOO 02-SP na 6, RJ SJM na 4).
  // V4.36.6: desde 30/11 o RJ SJM fica nas DOCAS 21/22 (esteira 2).
  const novasDC = DSC >= '2026-11-16', rjDC = DSC >= '2026-11-30' ? 'Esteira 2' : 'Esteira 4';
  const espDC = novasDC ? {'S-MGUE-SP': 'Esteira 6', 'DC SSZ-SP': 'Esteira 6', 'DC S-MOO 02-SP': 'Esteira 6', 'RJ SJM': rjDC}
    : {'S-MGUE-SP': 'Esteira 6', 'DC SSZ-SP': 'Esteira 6', 'DC S-MOO 02-SP': 'Esteira 5', 'RJ SJM': 'Esteira 7'};
  const filtroDC = novasDC ? [rjDC, 'RJ SJM'] : ['Esteira 5', 'DC S-MOO 02-SP'];
  check(rowsDC.length > 0 && rowsDC.every(r => r.dock === espDC[r.destination]), 'SC → DC: a esteira sai da próxima parada já gravada (sem baixar de novo)',
    rowsDC.slice(0, 4).map(r => r.destination + '→' + r.dock));
  const repDC = cDC.computeDashboard_('sc_dc', {from: DSC, to: DSC, filters: {dock: [filtroDC[0]]}});
  check(repDC.rows.length > 0 && repDC.rows.every(r => r.dock === filtroDC[0] && r.destination === filtroDC[1]),
    'SC → DC: relatório com filtro de esteira', repDC.rows.length);
}

// ---------- V4.19: rotas de 01/11 (TO, MRB, RO e AC pelo DF BSB) e unidades novas do DC TBT-SP de 30/10 ----------
{
  const vmV = require('vm');
  const cV = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CV = cV.JTCore_, DEXP = vmV.runInContext('DOCKS_EXPEDICAO', cV), DPP = vmV.runInContext('DOCKS_PROXIMA_PARADA', cV);
  const EST = vmV.runInContext('ESTEIRAS_SC_DC', cV);
  const seg = (c, d) => { const r = CV.applyDocks([{segmentRaw: CV.segmentHead2(c), segment: CV.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CV.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d) => { const r = CV.applyDocks([{destination: v, date: d}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  const BEFORE = '2026-10-31', AFTER = '2026-11-01', wrong = [];
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  // Comunicado de 01/11: TO, MRB, RO e AC (códigos e paradas) saem do SP BRE para o DF BSB. Antes, continua SP BRE.
  [['TO,1', 'TO PMW'], ['MRB,1', 'PA MRB'], ['RO,1', 'RO PVH'], ['AC,1', 'DC RBR-AC']].forEach(([c, p]) => {
    want(seg(c, BEFORE), 'SP BRE | DOCA 21/22', 'código ' + c + ' em 31/10');
    want(seg(c, AFTER), 'DF BSB | DOCA 38', 'código ' + c + ' em 01/11');
    want(stop(p, BEFORE), 'SP BRE | DOCA 21/22', 'parada ' + p + ' em 31/10');
    want(stop(p, AFTER), 'DF BSB | DOCA 38', 'parada ' + p + ' em 01/11');
    want(est(p, BEFORE), 'SP BRE | Esteira 2', 'esteira de ' + p + ' em 31/10');
    want(est(p, AFTER), 'DF BSB | Esteira 3', 'esteira de ' + p + ' em 01/11');
  });
  want(seg('BRE - TO', AFTER), 'DF BSB | DOCA 38', 'código antigo "BRE - TO" em 01/11');
  // V4.21.1: tabela atualizada — "AC RBR" no SP GRU-BSB.
  want(stop('AC RBR', AFTER), 'DF BSB | DOCA 38', 'parada AC RBR em 01/11');
  want(est('AC RBR', AFTER), 'DF BSB | Esteira 3', 'esteira de AC RBR em 01/11');
  want(stop('AC RBR', BEFORE), 'SP BRE | DOCA 21/22', 'parada AC RBR em 31/10');
  // AC = RBR: o código RBR e uma parada com RBR no nome também vão pelo DF BSB.
  want(seg('RBR,1', AFTER), 'DF BSB | DOCA 38', 'código RBR em 01/11');
  want(stop('DC RBR', AFTER), 'DF BSB | DOCA 38', 'parada DC RBR em 01/11');
  want(est('DC RBR', AFTER), 'DF BSB | Esteira 3', 'esteira de DC RBR em 01/11');
  // Tabela de 01/11: CDG no SP GRU-SJM, JPN no SP GRU-CGB; o resto do SP BRE continua lá.
  want(seg('CDG,1', AFTER), 'RJ SJM | DOCA 10', 'CDG em 01/11');
  want(stop('DC CDG-RJ', AFTER), 'RJ SJM | DOCA 10', 'parada DC CDG-RJ em 01/11');
  want(seg('JPN,1', AFTER), 'MT CGB | DOCA 42', 'JPN em 01/11');
  want(seg('CDG,1', BEFORE), 'SP BRE | DOCA 21/22', 'CDG em 31/10 (tabela de 11/10)');
  ['STM,1', 'PPB,1', 'NAT,1', 'BAU 484-00,1', 'SOD,1', 'VCP,1', 'MA,1', 'AM,1'].forEach(c => want(seg(c, AFTER), 'SP BRE | DOCA 21/22', 'código ' + c + ' em 01/11'));
  ['PA STM', 'DC PPB-SP', 'DC MAO-AM', 'DC VCP-SP'].forEach(p => { want(stop(p, AFTER), 'SP BRE | DOCA 21/22', 'parada ' + p + ' em 01/11'); want(est(p, AFTER), 'SP BRE | Esteira 2', 'esteira de ' + p); });
  want(seg('DF,1', AFTER), 'DF BSB | DOCA 38', 'DF em 01/11');
  // Comunicado de 30/10: F SJC-SP (402-08), F UBT-SP (402-09) e F CRZ-SP (402-10) pelo DC TBT-SP.
  // V4.25: desde 24/10 o DC TBT-SP é a DOCA 23 (tabela de 24/10; antes, 14).
  ['GRU,402-08,1', 'GRU,402-09,1', 'GRU,402-10,1'].forEach(c => { want(seg(c, '2026-10-30'), 'DC TBT-SP | DOCA 23', 'código ' + c + ' em 30/10'); want(seg(c, AFTER), 'DC TBT-SP | DOCA 23', 'código ' + c + ' em 01/11'); });
  ['F SJC-SP', 'F UBT-SP', 'F CRZ-SP'].forEach(p => {
    want(stop(p, '2026-10-30'), 'DC TBT-SP | DOCA 23', 'parada ' + p + ' em 30/10');
    want(est(p, '2026-10-30'), 'DC TBT-SP | Esteira 2', 'esteira de ' + p + ' em 30/10');
  });
  check(!wrong.length, 'rotas de 01/11 (TO, MRB, RO, AC pelo DF BSB; CDG no SJM; JPN no CGB) e unidades novas do DC TBT-SP de 30/10, com o histórico da época', wrong);
  // Segmento (base) pela fórmula do WPS (Envio Errado e Falta de Bipagem na Expedição): pelo dia da remessa.
  const sb = (code, date) => CV.applySegmentBase([{segmentFull: code, date: date}], true)[0].segmentBase;
  check(sb('TO,123-00,000', BEFORE) === 'SP BRE' && sb('TO,123-00,000', AFTER) === 'DF BSB' && sb('AC,1', AFTER) === 'DF BSB' && sb('MRB,2', AFTER) === 'DF BSB' &&
    sb('RO,3', AFTER) === 'DF BSB' && sb('RBR,6', AFTER) === 'DF BSB' && sb('CDG,4', AFTER) === 'RJ SJM' && sb('CDG,4', BEFORE) === 'SP BRE' && sb('STM,5', AFTER) === 'SP BRE' &&
    sb('GRU,402-09,1', BEFORE) === 'DC TBT-SP' && sb('GRU,402-10,1', AFTER) === 'DC TBT-SP' && sb('GRU,402-08,1', AFTER) === 'DC TBT-SP',
    'segmento (base): TO/MRB/RO/AC no DF BSB e CDG no RJ SJM a partir de 01/11; GRU 402-08/09/10 no DC TBT-SP',
    [sb('TO,123-00,000', AFTER), sb('GRU,402-09,1', BEFORE), sb('CDG,4', AFTER)]);
}

// ---------- V4.24.2: aviso de 10/11 — TO, MRB, RO e AC (RBR) voltam do DF BSB para o SP BRE ----------
{
  const vmB = require('vm');
  const cB = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CB = cB.JTCore_, DEXP = vmB.runInContext('DOCKS_EXPEDICAO', cB), DPP = vmB.runInContext('DOCKS_PROXIMA_PARADA', cB);
  const EST = vmB.runInContext('ESTEIRAS_SC_DC', cB);
  const seg = (c, d) => { const r = CB.applyDocks([{segmentRaw: CB.segmentHead2(c), segment: CB.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CB.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d) => { const r = CB.applyDocks([{destination: v, date: d}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  const MID = '2026-11-09', BACK = '2026-11-10', LATER = '2026-11-15', wrong = []; // V4.28: de 16/11 valem as tabelas novas
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  [['TO,1', 'TO PMW'], ['MRB,1', 'PA MRB'], ['RO,1', 'RO PVH'], ['AC,1', 'AC RBR'], ['RBR,1', 'DC RBR-AC']].forEach(([c, p]) => {
    want(seg(c, MID), 'DF BSB | DOCA 38', 'código ' + c + ' em 09/11 (histórico)');
    want(seg(c, BACK), 'SP BRE | DOCA 21/22', 'código ' + c + ' em 10/11');
    want(seg(c, LATER), 'SP BRE | DOCA 21/22', 'código ' + c + ' em 15/11');
    want(stop(p, MID), 'DF BSB | DOCA 38', 'parada ' + p + ' em 09/11');
    want(stop(p, BACK), 'SP BRE | DOCA 21/22', 'parada ' + p + ' em 10/11');
    want(est(p, MID), 'DF BSB | Esteira 3', 'esteira de ' + p + ' em 09/11');
    want(est(p, BACK), 'SP BRE | Esteira 2', 'esteira de ' + p + ' em 10/11');
  });
  want(stop('DC RBR', BACK), 'SP BRE | DOCA 21/22', 'parada DC RBR em 10/11');
  want(seg('BRE - TO', BACK), 'SP BRE | DOCA 21/22', 'código antigo "BRE - TO" em 10/11');
  // O resto da tabela de 01/11 continua: SP GRU-BSB só com DF, CDG no SJM, JPN no CGB.
  want(seg('DF,1', BACK), 'DF BSB | DOCA 38', 'DF em 10/11');
  want(seg('CDG,1', BACK), 'RJ SJM | DOCA 10', 'CDG em 10/11');
  want(stop('DC CDG-RJ', BACK), 'RJ SJM | DOCA 10', 'parada DC CDG-RJ em 10/11');
  want(est('DC CDG-RJ', BACK), 'RJ SJM | Esteira 7', 'esteira de DC CDG-RJ em 10/11');
  want(seg('JPN,1', BACK), 'MT CGB | DOCA 42', 'JPN em 10/11');
  want(stop('DC JPN', BACK), 'MT CGB | DOCA 42', 'parada DC JPN em 10/11');
  ['STM,1', 'PPB,1', 'NAT,1', 'SOD,1', 'VCP,1', 'MA,1', 'AM,1', 'BJE,1', 'XAP,1'].forEach(c => want(seg(c, BACK), 'SP BRE | DOCA 21/22', 'código ' + c + ' em 10/11'));
  ['GRU,402-08,1', 'GRU,402-10,1'].forEach(c => want(seg(c, BACK), 'DC TBT-SP | DOCA 23', 'código ' + c + ' em 10/11'));
  check(!wrong.length, 'rotas de 10/11: TO, MRB, RO e AC (RBR) de volta ao SP BRE (docas 21/22, Esteira 2); 01/11 a 09/11 continua DF BSB', wrong);
  const sb = (code, date) => CB.applySegmentBase([{segmentFull: code, date: date}], true)[0].segmentBase;
  const mix = CB.applySegmentBase([{segmentFull: 'TO,1', date: '2026-10-31'}, {segmentFull: 'TO,1', date: MID}, {segmentFull: 'TO,1', date: BACK}], true).map(r => r.segmentBase);
  check(sb('TO,123-00,000', MID) === 'DF BSB' && sb('TO,123-00,000', BACK) === 'SP BRE' && sb('AC,1', BACK) === 'SP BRE' && sb('MRB,2', BACK) === 'SP BRE' &&
    sb('RO,3', BACK) === 'SP BRE' && sb('RBR,6', BACK) === 'SP BRE' && sb('RBR,6', MID) === 'DF BSB' && sb('CDG,4', BACK) === 'RJ SJM' && sb('DF,1', BACK) === 'DF BSB' &&
    sb('JPN,1', BACK) === 'MT CGB' && mix.join('|') === 'SP BRE|DF BSB|SP BRE',
  'segmento (base) de 10/11: TO/MRB/RO/AC/RBR no SP BRE; de 01/11 a 09/11 no DF BSB; CDG no RJ SJM', [sb('TO,1', BACK), sb('RBR,6', BACK), mix.join('|')]);
}

// ---------- V4.28: tabelas de 16/11 — docas novas da linha principal e da secundária ----------
{
  const vmN = require('vm');
  const cN = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CN = cN.JTCore_, DEXP = vmN.runInContext('DOCKS_EXPEDICAO', cN), DPP = vmN.runInContext('DOCKS_PROXIMA_PARADA', cN);
  const EST = vmN.runInContext('ESTEIRAS_SC_DC', cN);
  const seg = (c, d) => { const r = CN.applyDocks([{segmentRaw: CN.segmentHead2(c), segment: CN.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CN.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d) => { const r = CN.applyDocks([{destination: v, date: d}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  // LATER = último dia antes da tabela de 22/11 (V4.29.3: NAT, BJE, MA, SJP e PPB saem do SP BRE).
  const OLD = '2026-11-15', NEW = '2026-11-16', LATER = '2026-11-21', wrong = [];
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  // [código de três segmentos, rota, doca, linha de desvio do DWS] — como nas duas tabelas de 16/11.
  const TAB = [
    ['GO,100-00,1', 'GO GYN', 'DOCA 05', 7], ['SC1,1', 'SC BNU', 'DOCA 06', 7], ['RS,1', 'RS NSR', 'DOCA 07', 7],
    ['GRU,402-03,1', 'DC TBT-SP', 'DOCA 08', 7], ['SP,421-00,1', 'DC TBT-SP', 'DOCA 08', 7], ['GRU,402-04,1', 'DC TBT-SP', 'DOCA 08', 7],
    ['GRU,402-10,1', 'DC TBT-SP', 'DOCA 08', 7], ['SNS,1', 'BA FEC', 'DOCA 09', 7], ['CHV,1', 'MG CGE', 'DOCA 10', 7],
    ['CE,1', 'CE FOR', 'DOCA 15', 4], ['CAC,1', 'PR SJS', 'DOCA 16', 4], ['BYE,1', 'PE JGS', 'DOCA 17', 4],
    ['SP,368-00,1', 'SP BRE', 'DOCA 21/22', 2], ['SP,397-00,1', 'SP BRE', 'DOCA 21/22', 2], ['NAT,1', 'SP BRE', 'DOCA 21/22', 2], ['LDB,1', 'SP BRE', 'DOCA 21/22', 2],
    ['MIA,1', 'SP BRE', 'DOCA 21/22', 2], ['MA,1', 'SP BRE', 'DOCA 21/22', 2], ['GRU,381-07,1', 'DC JND 02-SP', 'DOCA 21/22', 2], ['AL,1', 'SE AJU', 'DOCA 19', 4],
    ['AM,1', 'AM MAO', 'DOCA 20', 2], ['BVB,1', 'AM MAO', 'DOCA 20', 2], ['RJ1,1', 'RJ SJM', 'DOCA 18', 4], ['CDG,1', 'RJ SJM', 'DOCA 18', 4],
    ['SP,395-05,1', 'DC GRU-SP', 'DOCA 23', 2], ['GRU,381-00,1', 'DC GRU-SP', 'DOCA 23', 2], ['GRU,378-04,1', 'DC GRU-SP', 'DOCA 23', 2],
    ['DF,1', 'DF BSB', 'DOCA 44', 3], ['MRB,1', 'DF BSB', 'DOCA 44', 3], ['RO,1', 'DF BSB', 'DOCA 44', 3], ['TO,1', 'DF BSB', 'DOCA 44', 3],
    ['AC,1', 'DF BSB', 'DOCA 44', 3], ['RBR,1', 'DF BSB', 'DOCA 44', 3], ['SBN,375-10,1', 'DC SBN-SP', 'DOCA 43', 3], ['SBN,375-11,1', 'DC SBN-SP', 'DOCA 43', 3], ['IMP,1', 'PI THE', 'DOCA 42', 3],
    ['PA,1', 'PA ANA', 'DOCA 41', 3], ['NE1,1', 'SP RBP', 'DOCA 40', 3], ['JPN,1', 'MT CGB', 'DOCA 39', 3], ['ES,1', 'ES SRR', 'DOCA 38', 3],
    // Rotas secundárias: "Esteira" + o número da tabela; o DC SSZ-SP é doca.
    ['VLANA,1', 'DC S-VLANA-SP', 'Esteira 01', 6], ['GRU,404-09,1', 'F S-PQBOTU-SP', 'Esteira 02', 6], ['GRU,404-08,1', 'F S-MGUE 02-SP', 'Esteira 03', 6],
    ['GRU,404-10,1', 'F VLMT-SP', 'Esteira 04', 6], ['GRU,404-01,1', 'S-MGUE-SP', 'Esteira 05', 6], ['GRU,404-11,1', 'F S-JBO-SP', 'Esteira 06', 6],
    ['GRU,378-05,1', 'DC SSZ-SP', 'DOCA 07 · DC SSZ-SP', 6], ['GRU,404-13,1', 'S-MGUE 02-SP', 'Esteira 09', 6],
    ['MOO,430-03,1', 'DC S-MOO 02-SP', 'Esteira 10', 6], ['SP,364-00,1', 'DC S-MOO 02-SP', 'Esteira 10', 6],
    ['GRU,404-12,1', 'F S-SAP 02-SP', 'Esteira 12', 5], ['GRU,404-06,1', 'F S-PENHA 03-SP', 'Esteira 13', 5], ['GRU,404-00,1', 'S-SRAF-SP', 'Esteira 15', 5],
    ['GRU,404-05,1', 'F S-PENHA-SP', 'Esteira 17', 5], ['NOD,1', 'DC NOD-SP', 'Esteira 18', 5], ['GRU,404-04,1', 'F S-MGUE-SP', 'Esteira 19', 5],
    ['GRU,404-03,1', 'S-SAPOP-SP', 'Esteira 20', 5], ['JDF,1', 'DC JDF-MG', 'Esteira 21', 5], ['BAU,1', 'DC BAU-SP', 'Esteira 22', 5],
    ['MS,1', 'MS CGR', 'Esteira 23', 5], ['GRU,404-02,1', 'S-PENHA-SP', 'Esteira 24', 5], ['GRU,404-07,1', 'F S-PENHA 02-SP', 'Esteira 25', 5]
  ];
  TAB.forEach(([c, r, d]) => { want(seg(c, NEW), r + ' | ' + d, 'código ' + c + ' em 16/11'); want(seg(c, LATER), r + ' | ' + d, 'código ' + c + ' em 21/11'); });
  // Até 15/11 o histórico continua com as docas da época.
  [['SP,368-00,1', 'SP BRE | DOCA 21/22'], ['AM,1', 'SP BRE | DOCA 21/22'], ['BAU,1', 'SP BRE | DOCA 21/22'], ['MRB,1', 'SP BRE | DOCA 21/22'],
    ['CE,1', 'CE FOR | DOCA 09'], ['MS,1', 'MS CGR | DOCA 43'], ['RJ,1', 'RJ SJM | DOCA 10'], ['GRU,404-02,1', 'S-PENHA-SP | Esteira 13'],
    ['GRU,402-03,1', 'DC TBT-SP | DOCA 23'], ['SBN,375-01,1', 'SBN | DOCA 08'], ['GRU,378-05,1', 'DC SSZ-SP | DOCA 08/09']]
    .forEach(([c, e]) => want(seg(c, OLD), e, 'código ' + c + ' em 15/11 (histórico)'));
  // Próxima parada (Envio Errado, Triagem Errada, SC → SC) e esteira do SC → DC (linha de desvio do DWS).
  [['SP BRE', 'SP BRE', 'DOCA 21/22', 2], ['DC MAO-AM', 'AM MAO', 'DOCA 20', 2], ['AM MAO', 'AM MAO', 'DOCA 20', 2], ['TO PMW', 'DF BSB', 'DOCA 44', 3],
    ['DC RBR-AC', 'DF BSB', 'DOCA 44', 3], ['PA MRB', 'DF BSB', 'DOCA 44', 3], ['DC BAU-SP', 'DC BAU-SP', 'Esteira 22', 5], ['DC JDF-MG', 'DC JDF-MG', 'Esteira 21', 5],
    ['MS CGR', 'MS CGR', 'Esteira 23', 5], ['DC CDG-RJ', 'RJ SJM', 'DOCA 18', 4], ['RJ SJM', 'RJ SJM', 'DOCA 18', 4], ['BA FEC', 'BA FEC', 'DOCA 09', 7], ['MG BHZ', 'MG CGE', 'DOCA 10', 7],
    ['DC SBN', 'DC SBN-SP', 'DOCA 43', 3], ['DC SBN-SP', 'DC SBN-SP', 'DOCA 43', 3], ['PI THE', 'PI THE', 'DOCA 42', 3], ['F SJC-SP', 'DC TBT-SP', 'DOCA 08', 7],
    ['DC GRU-SP', 'DC GRU-SP', 'DOCA 23', 2], ['DC SSZ-SP', 'DC SSZ-SP', 'DOCA 07 · DC SSZ-SP', 6], ['DC MOOCA2', 'DC S-MOO 02-SP', 'Esteira 10', 6],
    ['S-PENHA-SP', 'S-PENHA-SP', 'Esteira 24', 5], ['DC JPN', 'MT CGB', 'DOCA 39', 3]].forEach(([p, r, d, l]) => {
    want(stop(p, NEW), r + ' | ' + d, 'parada ' + p + ' em 16/11');
    want(est(p, NEW), r + ' | Esteira ' + l, 'esteira de ' + p + ' em 16/11');
  });
  want(stop('SP BRE', OLD), 'SP BRE | DOCA 21/22', 'parada SP BRE em 15/11');
  want(est('SP BRE', OLD), 'SP BRE | Esteira 2', 'esteira do SP BRE em 15/11');
  want(est('DC BAU-SP', OLD), 'SP BRE | Esteira 2', 'esteira do DC BAU-SP em 15/11');
  check(!wrong.length, 'tabelas de 16/11 (versão atualizada): docas novas da linha principal (RJ SJM na 18, AM MAO na 20, SP BRE na 21/22, DF BSB com MRB/RO/TO/AC, SBN 375-11…) ' +
    'e da secundária (JDF, BAU e MS na tabela secundária); até 15/11 continua como era', wrong);
  // Expedição A/B/C pela doca nova.
  const exps = vmN.runInContext('EXPEDICOES_', cN), ex = d => CN.expeditionOf(d, exps);
  check(ex('DOCA 18') === 'Expedição B' && ex('DOCA 21/22') === 'Expedição B' && ex('DOCA 08') === 'Expedição A' && ex('DOCA 44') === 'Expedição C' && ex('DOCA 07 · DC SSZ-SP') === 'Expedição A' &&
    ex('Esteira 22') === 'Esteiras', 'Expedição A/B/C com as docas de 16/11 (DC SSZ-SP continua doca)', [ex('DOCA 18'), ex('DOCA 07 · DC SSZ-SP')]);
  // Segmento (base) pela fórmula do WPS, pelo dia da remessa.
  const sb = (code, date) => CN.applySegmentBase([{segmentFull: code, date: date}], true)[0].segmentBase;
  const got = {AM: sb('AM,1', NEW), BVB: sb('BVB,1', NEW), BAU: sb('BAU,1', NEW), JDF: sb('JDF,1', NEW), MRB: sb('MRB,1', NEW), RBR: sb('RBR,1', NEW),
    TO: sb('TO,1', LATER), CDG: sb('CDG,1', NEW), STM: sb('STM,1', NEW), JPN: sb('JPN,1', NEW), MRBold: sb('MRB,1', OLD), BAUold: sb('BAU,1', OLD)};
  check(got.AM === 'AM MAO' && got.BVB === 'AM MAO' && got.BAU === 'DC BAU-SP' && got.JDF === 'DC JDF-MG' && got.MRB === 'DF BSB' && got.RBR === 'DF BSB' &&
    got.TO === 'DF BSB' && got.CDG === 'RJ SJM' && got.STM === 'SP BRE' && got.JPN === 'MT CGB' && got.MRBold === 'SP BRE' && got.BAUold === 'SP BRE',
  'segmento (base) de 16/11: AM/BVB no AM MAO, BAU no DC BAU-SP, JDF no DC JDF-MG, MRB/RO/TO/AC no DF BSB; até 15/11 no SP BRE', got);
}

// ---------- V4.29.2: comunicado de 18/11 — XAP do SP BRE para o SC BNU a partir das 11h30 ----------
{
  const vmX = require('vm');
  const cX = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CX = cX.JTCore_, DEXP = vmX.runInContext('DOCKS_EXPEDICAO', cX), DPP = vmX.runInContext('DOCKS_PROXIMA_PARADA', cX);
  const EST = vmX.runInContext('ESTEIRAS_SC_DC', cX);
  const seg = (c, d, t) => { const r = CX.applyDocks([{segmentRaw: CX.segmentHead2(c), segment: CX.firstSegment(c), date: d, eventTime: t}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d, t) => { const r = CX.applyDocks([{destination: v, date: d, eventTime: t}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d, t) => { const r = CX.applyDocks([{destination: v, date: d, eventTime: t}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  const sb = (c, d, t) => CX.applySegmentBase([{segmentFull: c, date: d, eventTime: t}], true)[0].segmentBase;
  const D = '2026-11-18', got = {
    antes: seg('XAP,1', D, D + ' 11:29:59'), depois: seg('XAP,1', D, D + ' 11:30:00'), br: seg('XAP,1', D, '18/11/2026 14:05'), semHora: seg('XAP,1', D, ''),
    dia17: seg('XAP,1', '2026-11-17', '2026-11-17 15:00:00'), dia19: seg('XAP,1', '2026-11-19', ''), dia30: seg('XAP,1', '2026-11-30', '2026-11-30 03:00:00'),
    sc: seg('SC1,1', D, D + ' 12:00:00'), bre: seg('LDB,1', D, D + ' 12:00:00'), am: seg('AM,1', D, D + ' 12:00:00'), rj: seg('RJ,1', D, D + ' 12:00:00'),
    parada: stop('DC XAP-SC', D, D + ' 13:00:00'), paradaAntes: stop('DC XAP-SC', D, D + ' 09:00:00'), esteira: est('DC XAP-SC', D, D + ' 13:00:00'),
    esteiraAntes: est('DC XAP-SC', D, D + ' 09:00:00'), breParada: stop('SP BRE', D, D + ' 13:00:00'),
    sbDepois: sb('XAP,1', D, D + ' 11:45:00'), sbAntes: sb('XAP,1', D, D + ' 08:00:00'), sb19: sb('XAP,1', '2026-11-19', ''), sb17: sb('XAP,1', '2026-11-17', ''),
    sbAm: sb('AM,1', D, D + ' 12:00:00'), sbStm: sb('STM,1', D, D + ' 12:00:00')
  };
  check(got.antes === 'SP BRE | DOCA 21/22' && got.depois === 'SC BNU | DOCA 06' && got.br === 'SC BNU | DOCA 06' && got.semHora === 'SC BNU | DOCA 06' &&
    got.dia17 === 'SP BRE | DOCA 21/22' && got.dia19 === 'SC BNU | DOCA 06' && got.dia30 === 'SC BNU | DOCA 06' && got.sc === 'SC BNU | DOCA 06' &&
    got.bre === 'SP BRE | DOCA 21/22' && got.am === 'AM MAO | DOCA 20' && got.rj === 'RJ SJM | DOCA 18' &&
    got.parada === 'SC BNU | DOCA 06' && got.paradaAntes === 'SP BRE | DOCA 21/22' && got.esteira === 'SC BNU | Esteira 7' && got.esteiraAntes === 'SP BRE | Esteira 2' &&
    got.breParada === 'SP BRE | DOCA 21/22' && got.sbDepois === 'SC BNU' && got.sbAntes === 'SP BRE' && got.sb19 === 'SC BNU' && got.sb17 === 'SP BRE' &&
    got.sbAm === 'AM MAO' && got.sbStm === 'SP BRE',
    'V4.29.2: XAP do SP BRE para o SC BNU (DOCA 06, esteira 7) a partir das 11h30 de 18/11, pelo horário do bipe; antes continua SP BRE', got);
  // O horário do bipe vai para o navegador nos painéis com docas (a tabela começa às 11h30), e a tabela de 18/11 só mexe no XAP.
  const comHora = vmX.runInContext("Object.keys(INDICATORS).filter(k => INDICATORS[k].docks).map(k => k + ':' + (clientFields_(getIndicatorConfig_(k)).indexOf('eventTime') >= 0))", cX);
  const t16 = vmX.runInContext('DOCK_TABLE_2026_11_16_', cX), t18 = vmX.runInContext('DOCK_TABLE_2026_11_18_', cX);
  const mudou = t18.map((e, i) => JSON.stringify(e) === JSON.stringify(t16[i]) ? '' : e.route).filter(Boolean);
  check(comHora.length >= 4 && comHora.every(x => /:true$/.test(x)) && mudou.join() === 'SC BNU,SP BRE' && t18.length === t16.length,
    'V4.29.2: o horário do bipe vai junto para o navegador; a tabela de 18/11 só muda o SC BNU e o SP BRE', {comHora, mudou});
}

// ---------- V4.29.3: tabelas de 22/11 — NAT, BJE, MA, SJP e PPB saem do SP BRE ----------
{
  const vmY = require('vm');
  const cY = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CY = cY.JTCore_, DEXP = vmY.runInContext('DOCKS_EXPEDICAO', cY), DPP = vmY.runInContext('DOCKS_PROXIMA_PARADA', cY);
  const EST = vmY.runInContext('ESTEIRAS_SC_DC', cY);
  const seg = (c, d) => { const r = CY.applyDocks([{segmentRaw: CY.segmentHead2(c), segment: CY.firstSegment(c), date: d, eventTime: d + ' 12:00:00'}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CY.applyDocks([{destination: v, date: d, eventTime: d + ' 12:00:00'}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d) => { const r = CY.applyDocks([{destination: v, date: d, eventTime: d + ' 12:00:00'}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  const sb = (c, d) => CY.applySegmentBase([{segmentFull: c, date: d, eventTime: d + ' 12:00:00'}], true)[0].segmentBase;
  const NEW = '2026-11-22', OLD = '2026-11-21', LATER = '2026-12-05', wrong = [];
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  // [código, rota de 22/11, doca de 22/11] e, antes (21/11), SP BRE nas docas 21/22.
  [['NAT,1', 'CE FOR', 'DOCA 15'], ['BJE,1', 'PI THE', 'DOCA 42'], ['MA,1', 'PI THE', 'DOCA 42'], ['SJP,1', 'SP RBP', 'DOCA 40'], ['PPB,1', 'DC BAU-SP', 'Esteira 22']]
    .forEach(([c, r, d]) => { want(seg(c, NEW), r + ' | ' + d, c + ' em 22/11'); want(seg(c, LATER), r + ' | ' + d, c + ' em 05/12'); want(seg(c, OLD), 'SP BRE | DOCA 21/22', c + ' em 21/11'); });
  // O SP BRE continua com LDB, MIA, SOD, SP, SP1, STM e VCP; o resto da tabela não muda.
  [['LDB,1', 'SP BRE', 'DOCA 21/22'], ['MIA,1', 'SP BRE', 'DOCA 21/22'], ['SOD,1', 'SP BRE', 'DOCA 21/22'], ['SP,368-00,1', 'SP BRE', 'DOCA 21/22'],
    ['SP1,1', 'SP BRE', 'DOCA 21/22'], ['STM,1', 'SP BRE', 'DOCA 21/22'], ['VCP,1', 'SP BRE', 'DOCA 21/22'], ['XAP,1', 'SC BNU', 'DOCA 06'], ['CE,1', 'CE FOR', 'DOCA 15'],
    ['PI,1', 'PI THE', 'DOCA 42'], ['IMP,1', 'PI THE', 'DOCA 42'], ['NE,1', 'SP RBP', 'DOCA 40'], ['BAU,1', 'DC BAU-SP', 'Esteira 22'], ['AM,1', 'AM MAO', 'DOCA 20'],
    ['MRB,1', 'DF BSB', 'DOCA 44'], ['JDF,1', 'DC JDF-MG', 'Esteira 21'], ['RJ,1', 'RJ SJM', 'DOCA 18'], ['GRU,381-07,1', 'DC JND 02-SP', 'DOCA 21/22']]
    .forEach(([c, r, d]) => want(seg(c, NEW), r + ' | ' + d, c + ' em 22/11'));
  // Próxima parada (Envio Errado, Triagem Errada, SC → SC) e esteira do SC → DC.
  [['DC NAT-RN', 'CE FOR', 'DOCA 15', 4], ['DC BJE-PI', 'PI THE', 'DOCA 42', 3], ['DC SLZ-MA', 'PI THE', 'DOCA 42', 3], ['MA SLZ', 'PI THE', 'DOCA 42', 3],
    ['DC SJP-SP', 'SP RBP', 'DOCA 40', 3], ['DC PPB-SP', 'DC BAU-SP', 'Esteira 22', 5], ['SP BRE', 'SP BRE', 'DOCA 21/22', 2], ['DC LDB-PR', 'SP BRE', 'DOCA 21/22', 2]]
    .forEach(([p, r, d, l]) => { want(stop(p, NEW), r + ' | ' + d, 'parada ' + p + ' em 22/11'); want(est(p, NEW), r + ' | Esteira ' + l, 'esteira de ' + p + ' em 22/11'); });
  [['DC NAT-RN', 'SP BRE | DOCA 21/22'], ['DC PPB-SP', 'SP BRE | DOCA 21/22'], ['DC SLZ-MA', 'SP BRE | DOCA 21/22']]
    .forEach(([p, e]) => want(stop(p, OLD), e, 'parada ' + p + ' em 21/11'));
  // Segmento (base) pela fórmula do WPS.
  [['NAT,1', 'CE FOR', 'SP BRE'], ['BJE,1', 'THE', 'SP BRE'], ['MA,1', 'THE', 'SP BRE'], ['SJP,1', 'SP RBP', 'SP BRE'], ['PPB,1', 'DC BAU-SP', 'SP BRE'],
    ['LDB,1', 'SP BRE', 'SP BRE'], ['XAP,1', 'SC BNU', 'SC BNU'], ['AM,1', 'AM MAO', 'AM MAO']]
    .forEach(([c, n, o]) => { want(sb(c, NEW), n, 'segmento ' + c + ' em 22/11'); want(sb(c, OLD), o, 'segmento ' + c + ' em 21/11'); });
  check(!wrong.length, 'V4.29.3: tabelas de 22/11 — NAT no CE FOR, BJE e MA no PI THE, SJP no SP RBP, PPB no DC BAU-SP; SP BRE só com LDB/MIA/SOD/SP/SP1/STM/VCP; até 21/11 como era', wrong);
  const exps = vmY.runInContext('EXPEDICOES_', cY), ex = d => CY.expeditionOf(d, exps);
  check(ex('DOCA 15') === 'Expedição B' && ex('DOCA 42') === 'Expedição C' && ex('DOCA 40') === 'Expedição C' && ex('Esteira 22') === 'Esteiras',
    'V4.29.3: Expedição A/B/C das rotas que mudaram (CE FOR na B, PI THE e SP RBP na C, DC BAU-SP nas Esteiras)');
}

// ---------- V4.36.6: tabelas de 23/11 (LDB e MIA no PR SJS, RJ2) e de 30/11 (GRU 378-04 no DC SSZ-SP, SP BRE ↔ RJ SJM) ----------
{
  const vmZ = require('vm');
  const cZ = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CZ = cZ.JTCore_, DEXP = vmZ.runInContext('DOCKS_EXPEDICAO', cZ), DPP = vmZ.runInContext('DOCKS_PROXIMA_PARADA', cZ);
  const EST = vmZ.runInContext('ESTEIRAS_SC_DC', cZ);
  const seg = (c, d) => { const r = CZ.applyDocks([{segmentRaw: CZ.segmentHead2(c), segment: CZ.firstSegment(c), date: d, eventTime: d + ' 12:00:00'}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CZ.applyDocks([{destination: v, date: d, eventTime: d + ' 12:00:00'}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const est = (v, d) => { const r = CZ.applyDocks([{destination: v, date: d, eventTime: d + ' 12:00:00'}], EST)[0]; return r.dockDest + ' | ' + r.dock; };
  const sb = (c, d) => CZ.applySegmentBase([{segmentFull: c, date: d, eventTime: d + ' 12:00:00'}], true)[0].segmentBase;
  const D22 = '2026-11-22', D23 = '2026-11-23', D29 = '2026-11-29', D30 = '2026-11-30', LATER = '2026-12-10', wrong = [];
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  // 23/11: LDB e MIA do SP BRE para o PR SJS (DOCA 16); RJ2 no RJ SJM (DOCA 18 até 29/11, 21/22 desde 30/11).
  [['LDB,1', 'PR SJS', 'DOCA 16'], ['MIA,1', 'PR SJS', 'DOCA 16'], ['BRE - LDB', 'PR SJS', 'DOCA 16']].forEach(([c, r, d]) => {
    want(seg(c, D23), r + ' | ' + d, c + ' em 23/11'); want(seg(c, D30), r + ' | ' + d, c + ' em 30/11'); want(seg(c, D22), 'SP BRE | DOCA 21/22', c + ' em 22/11');
  });
  want(seg('RJ2,1', D23), 'RJ SJM | DOCA 18', 'RJ2 em 23/11'); want(seg('RJ2,1', D30), 'RJ SJM | DOCA 21/22', 'RJ2 em 30/11');
  // 30/11: GRU 378-04 do DC GRU-SP (DOCA 23) para o DC SSZ-SP (DOCA 07 · DC SSZ-SP); o resto do DC GRU-SP fica.
  want(seg('GRU,378-04,020', D29), 'DC GRU-SP | DOCA 23', 'GRU 378-04 em 29/11'); want(seg('GRU,378-04,020', D30), 'DC SSZ-SP | DOCA 07 · DC SSZ-SP', 'GRU 378-04 em 30/11');
  want(seg('GRU,378-04,020', LATER), 'DC SSZ-SP | DOCA 07 · DC SSZ-SP', 'GRU 378-04 em 10/12');
  [['GRU,378-00,1', 'DC SSZ-SP', 'DOCA 07 · DC SSZ-SP'], ['GRU,378-06,1', 'DC SSZ-SP', 'DOCA 07 · DC SSZ-SP'], ['GRU,381-21,1', 'DC GRU-SP', 'DOCA 23'],
    ['SP,395-05,1', 'DC GRU-SP', 'DOCA 23'], ['GRU,404-04,1', 'F S-MGUE-SP', 'Esteira 19']].forEach(([c, r, d]) => want(seg(c, D30), r + ' | ' + d, c + ' em 30/11'));
  // 30/11: SP BRE na DOCA 18 (com o DC JND 02-SP) e RJ SJM nas DOCAS 21/22; até 29/11 como era.
  [['SP,368-00,1', 'SP BRE'], ['SOD,1', 'SP BRE'], ['STM,1', 'SP BRE'], ['VCP,1', 'SP BRE'], ['SP1,1', 'SP BRE'], ['BRE - SP', 'SP BRE'], ['GRU,381-07,1', 'DC JND 02-SP']]
    .forEach(([c, r]) => { want(seg(c, D30), r + ' | DOCA 18', c + ' em 30/11'); want(seg(c, D29), r + ' | DOCA 21/22', c + ' em 29/11'); });
  [['RJ,1', 'RJ SJM'], ['RJ1,1', 'RJ SJM'], ['VDC,1', 'RJ SJM'], ['CDG,1', 'RJ SJM']]
    .forEach(([c, r]) => { want(seg(c, D30), r + ' | DOCA 21/22', c + ' em 30/11'); want(seg(c, D29), r + ' | DOCA 18', c + ' em 29/11'); });
  // O resto da tabela de 30/11 não muda.
  [['GO,1', 'GO GYN', 'DOCA 05'], ['XAP,1', 'SC BNU', 'DOCA 06'], ['GRU,402-10,1', 'DC TBT-SP', 'DOCA 08'], ['SNS,1', 'BA FEC', 'DOCA 09'], ['NAT,1', 'CE FOR', 'DOCA 15'],
    ['CAC,1', 'PR SJS', 'DOCA 16'], ['PE,1', 'PE JGS', 'DOCA 17'], ['AL,1', 'SE AJU', 'DOCA 19'], ['BVB,1', 'AM MAO', 'DOCA 20'], ['AC,1', 'DF BSB', 'DOCA 44'],
    ['SBN,375-11,1', 'DC SBN-SP', 'DOCA 43'], ['MA,1', 'PI THE', 'DOCA 42'], ['PA,1', 'PA ANA', 'DOCA 41'], ['SJP,1', 'SP RBP', 'DOCA 40'], ['JPN,1', 'MT CGB', 'DOCA 39'],
    ['ES,1', 'ES SRR', 'DOCA 38'], ['PPB,1', 'DC BAU-SP', 'Esteira 22'], ['MOO,430-03,1', 'DC S-MOO 02-SP', 'Esteira 10'], ['NOD,1', 'DC NOD-SP', 'Esteira 18']]
    .forEach(([c, r, d]) => want(seg(c, D30), r + ' | ' + d, c + ' em 30/11'));
  // Próxima parada (Envio Errado, Triagem Errada, SC → SC) e esteira do SC → DC.
  [['DC LDB-PR', 'PR SJS', 'DOCA 16', 4, D23], ['MGF-PR', 'PR SJS', 'DOCA 16', 4, D23], ['DC MGF-PR', 'PR SJS', 'DOCA 16', 4, D30], ['SP BRE', 'SP BRE', 'DOCA 18', 4, D30],
    ['RJ SJM', 'RJ SJM', 'DOCA 21/22', 2, D30], ['DC SSZ-SP', 'DC SSZ-SP', 'DOCA 07 · DC SSZ-SP', 6, D30], ['DC GRU-SP', 'DC GRU-SP', 'DOCA 23', 2, D30]]
    .forEach(([p, r, d, l, dt]) => { want(stop(p, dt), r + ' | ' + d, 'parada ' + p + ' em ' + dt); want(est(p, dt), r + ' | Esteira ' + l, 'esteira de ' + p + ' em ' + dt); });
  [['DC LDB-PR', 'SP BRE | DOCA 21/22'], ['SP BRE', 'SP BRE | DOCA 21/22'], ['RJ SJM', 'RJ SJM | DOCA 18']].forEach(([p, e]) => want(stop(p, D22), e, 'parada ' + p + ' em 22/11'));
  want(stop('SP BRE', D29), 'SP BRE | DOCA 21/22', 'parada SP BRE em 29/11');
  // Segmento (base) pela fórmula do WPS.
  [['LDB,1', 'PR SJS', 'SP BRE'], ['MIA,1', 'PR SJS', 'SP BRE'], ['RJ2,1', 'RJ SJM', 'REVISAR SEGMENTO']]
    .forEach(([c, n, o]) => { want(sb(c, D23), n, 'segmento ' + c + ' em 23/11'); want(sb(c, D30), n, 'segmento ' + c + ' em 30/11'); want(sb(c, D22), o, 'segmento ' + c + ' em 22/11'); });
  want(sb('GRU,378-04,020', D30), 'DC SSZ-SP', 'segmento GRU 378-04 em 30/11'); want(sb('GRU,378-04,020', D29), 'DC GRU', 'segmento GRU 378-04 em 29/11');
  want(sb('GRU,378-01,020', D30), 'DC SSZ-SP', 'segmento GRU 378-01 em 30/11'); want(sb('GRU,381-05,020', D30), 'DC GRU', 'segmento GRU 381-05 em 30/11');
  want(sb('NAT,1', D30), 'CE FOR', 'segmento NAT em 30/11'); want(sb('STM,1', D30), 'SP BRE', 'segmento STM em 30/11');
  // Linha do segmento (Recebimento): GRU,378-04 continua na secundária.
  want(CZ.applySegLines([{segmentFull: 'GRU,378-04,020'}], true)[0].segLine, 'Secundária', 'linha do GRU,378-04');
  check(!wrong.length, 'V4.36.6: 23/11 LDB/MIA no PR SJS e RJ2 no RJ SJM; 30/11 GRU 378-04 no DC SSZ-SP, SP BRE na DOCA 18 e RJ SJM nas 21/22; antes como era', wrong);
  // A tabela de 30/11 só muda as 5 rotas (SP BRE, DC JND 02-SP, RJ SJM, DC GRU-SP e DC SSZ-SP; a das esteiras não tem o DC JND 02-SP);
  // a de 23/11, o SP BRE, o PR SJS e o RJ SJM.
  const tb = n => vmZ.runInContext(n, cZ), diff = (a, b) => b.map((e, i) => JSON.stringify(e) === JSON.stringify(a[i]) ? '' : e.route).filter(Boolean).sort().join();
  const t22 = tb('DOCK_TABLE_2026_11_22_'), t23 = tb('DOCK_TABLE_2026_11_23_'), t30 = tb('DOCK_TABLE_2026_11_30_');
  const e22 = tb('ESTEIRA_TABLE_2026_11_22_'), e23 = tb('ESTEIRA_TABLE_2026_11_23_'), e30 = tb('ESTEIRA_TABLE_2026_11_30_');
  check(diff(t22, t23) === 'PR SJS,RJ SJM,SP BRE' && diff(t23, t30) === 'DC GRU-SP,DC JND 02-SP,DC SSZ-SP,RJ SJM,SP BRE' && t30.length === t22.length &&
    diff(e22, e23) === 'PR SJS,RJ SJM,SP BRE' && diff(e23, e30) === 'DC GRU-SP,DC SSZ-SP,RJ SJM,SP BRE' &&
    tb('DOCKS_EXPEDICAO.versions.slice(-1)[0].from') === '2026-11-30' && tb('ESTEIRAS_SC_DC.versions.slice(-1)[0].from') === '2026-11-30',
    'V4.36.6: as tabelas de 23/11 e 30/11 só mexem nas rotas do comunicado', {d23: diff(t22, t23), d30: diff(t23, t30)});
  const exps = tb('EXPEDICOES_'), ex = d => CZ.expeditionOf(d, exps);
  check(ex('DOCA 18') === 'Expedição B' && ex('DOCA 21/22') === 'Expedição B' && ex('DOCA 16') === 'Expedição B' && ex('DOCA 07 · DC SSZ-SP') === 'Expedição A',
    'V4.36.6: Expedição A/B/C das rotas que mudaram (SP BRE, RJ SJM e PR SJS na B; DC SSZ-SP como antes)');
}

// ---------- V4.24.3: Falta de Bipagem na Expedição com mais de 10 mil remessas no dia (lista travada no limite do JMS) ----------
{
  const DT = '2026-09-19';
  // Dia como o de 04/11 da planilha do usuário: 10.906 remessas espalhadas no dia (remessas, operador e cliente fictícios).
  const bigMd = (n, date) => {
    const o = {}; o[date] = makeDay(date, 5);
    o[date].md = new Array(n).fill(0).map((_, i) => ({billcode: 'TST' + String(i).padStart(9, '0'), threeSegmentCode: 'SP,977-00,000',
      unloadArriveTime: date + ' ' + String(Math.floor(i * 24 / n)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0') + ':00',
      unloadPackageEmp: 'OPERADOR FICTICIO 01', customerName: 'CLIENTE TESTE', arriveOrder: 'TESTE-1', nextStop: 'SP BRE'}));
    return o;
  };
  const runMd = (n, opts, props) => {
    const c = freshCtx(bigMd(n, DT), opts, props);
    c.queueHistory(DT, DT, true);
    runAll(c);
    const st = c.getDayStatus_('missing_dispatch', DT);
    return {c, st, rows: c.getArchivedRange_('missing_dispatch', DT, DT).rows.length};
  };
  // (a) O JMS informa no máximo 10 mil no total da lista e não entrega além disso; a hora é respeitada → fatias pegam tudo.
  const a = runMd(10906, {totalCap: 10000});
  const fa = a.c.__state.fetches.filter(f => /center_missscan_next_detail/.test(f.url) && f.payload.detailType === 'billcodeOut');
  check(a.rows === 10906 && a.st.details === 'COMPLETE' && a.st.savedRows === 10906 && fa.some(f => f.payload.startTime !== DT + ' 00:00:00') &&
    !a.c.__state.props.JMS_NO_SLICE_MISSING_SCAN,
    'lista travada em 10 mil (dia com 10.906): o painel divide o dia em horários e grava as 10.906 (antes: 10 mil como se fosse o dia todo)',
    {rows: a.rows, st: a.st});
  // (b) Dia bem maior (25 mil) também travado em 10 mil: as fatias se dividem até ficarem abaixo do limite.
  const b = runMd(25000, {totalCap: 10000});
  check(b.rows === 25000 && b.st.details === 'COMPLETE', 'lista travada com 25 mil no dia: fatias menores até caber, 25 mil gravadas', {rows: b.rows, st: b.st});
  // (c) O JMS ignora a hora E trava em 10 mil: não tem como pegar o resto; grava 10 mil, mas o dia NÃO fica como completo.
  const cc = runMd(10906, {totalCap: 10000, ignoreTime: true});
  check(cc.rows === 10000 && cc.st.details === 'CHECK_COUNTS' && cc.st.expectedRecords === 10906 && cc.c.__state.props.JMS_NO_SLICE_MISSING_SCAN === '1',
    'JMS que ignora a hora e trava em 10 mil: grava o que vem, com o dia marcado "contagem diferente" (10.906 no resumo)', cc.st);
  const shortC = cc.c.getDashboardData('missing_dispatch', {from: DT, to: DT}).meta.shortDays, shortA = a.c.getDashboardData('missing_dispatch', {from: DT, to: DT}).meta.shortDays;
  check(shortC.length === 1 && shortC[0].date === DT && shortC[0].saved === 10000 && shortC[0].expected === 10906 && shortA.length === 0,
    'painel avisa os dias em que o JMS entregou menos que o resumo (10.000 de 10.906); dia completo sem aviso', {shortC, shortA});
  // (d) O JMS ignora a hora e recusa as páginas além de 10 mil: antes o dia ficava com ERRO (e a lista de horas antes);
  // agora grava as 10 mil que o JMS entrega, com o aviso.
  const d = runMd(10906, {resultWindow: 10000, ignoreTime: true});
  check(d.rows === 10000 && d.st.details === 'CHECK_COUNTS' && d.st.expectedRecords === 10906,
    'JMS que ignora a hora e recusa a paginação além de 10 mil: grava as 10 mil com aviso, sem erro no dia', d.st);
  // (e) Sem trava (o JMS informa 10.906 e pagina tudo): igual a antes.
  const e = runMd(10906, {});
  check(e.rows === 10906 && e.st.details === 'COMPLETE', 'sem trava do JMS: 10.906 gravadas como antes', e.st);
  // (f) Conferência das fatias: lista travada (cada fatia com o dia inteiro = hora ignorada) × fatias travadas (hora respeitada).
  const cf = createContext({props: {}, jms: fakeJms({}), quiet: true});
  check(cf.sliceProblem_([10000, 10000], 10000, 10906, DT, 10000) === '' && /dia inteiro/.test(cf.sliceProblem_([5000, 5000], 5000, 5000, DT, 10000)) &&
    cf.sliceProblem_([2400, 3100, 3300, 2106], 10000, 10906, DT, 10000) === '' && /< total/.test(cf.sliceProblem_([2000, 2000, 2000, 2000], 10000, 10906, DT, 10000)) &&
    /dia inteiro/.test(cf.sliceProblem_([10000, 0, 0, 0], 10000, 10906, DT, 10000)) && cf.sliceProblem_([10000, 10000, 3000, 2000], 10000, 25000, DT, 10000) === '',
    'conferência das fatias: fatias no limite são divididas de novo (não desligam as fatias); hora ignorada continua desligando');
  // (g) Atualização: os dias gravados travados em 10 mil (versão anterior) são baixados de novo uma vez, com as fatias testadas de novo.
  // A atualização olha os últimos 31 dias: aqui, ontem.
  const DG = cf.addDaysIso_(cf.isoToday_(), -1);
  const g = freshCtx(bigMd(10906, DG), {totalCap: 10000}, {DATA_START_DATE: DG});
  const ds = g.encodeDayFile_(new Array(10000).fill(0).map((_, i) => ({date: DG, shipment: 'TST' + String(i).padStart(9, '0'), shift: 'T1'})),
    require('vm').runInContext('STORE_FIELDS_', g));
  g.queueHistory(DG, DG, true);
  runAll(g);
  g.saveDayDataset_('missing_dispatch', DG, ds, 10, 10000);
  g.updateDayStatus_('missing_dispatch', DG, {detailsStatus: 'COMPLETE', expectedPages: 10, savedPages: 10, expectedRecords: 10000, savedRows: 10000});
  g.__state.props.JMS_NO_SLICE_MISSING_SCAN = '1';
  delete g.__state.props.MIGRATION_V4243;
  const nG = g.migrateToV4243_(), againG = g.migrateToV4243_();
  runAll(g);
  check(nG >= 1 && againG === 0 && g.getArchivedRange_('missing_dispatch', DG, DG).rows.length === 10906 && g.getDayStatus_('missing_dispatch', DG).details === 'COMPLETE',
    'V4.24.3: uma vez, os dias travados em 10 mil voltam para a fila (fatias testadas de novo) e ficam com as 10.906', {nG, againG, st: g.getDayStatus_('missing_dispatch', DG)});
}

// ---------- V4.25: mudanças nos gráficos (PDF "Mudanças nos gráficos dos dashboards") ----------
{
  const vmV = require('vm');
  const cV = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const CV5 = cV.JTCore_, DEXP = vmV.runInContext('DOCKS_EXPEDICAO', cV), DPP = vmV.runInContext('DOCKS_PROXIMA_PARADA', cV);
  const seg = (c, d) => { const r = CV5.applyDocks([{segmentRaw: CV5.segmentHead2(c), segment: CV5.firstSegment(c), date: d}], DEXP)[0]; return r.dockDest + ' | ' + r.dock; };
  const stop = (v, d) => { const r = CV5.applyDocks([{destination: v, date: d}], DPP)[0]; return r.dockDest + ' | ' + r.dock; };
  const NOV = '2026-11-05', OCT20 = '2026-10-20', wrong = [];
  const want = (got, exp, what) => { if (got !== exp) wrong.push(what + ' → ' + got + ' (esperado ' + exp + ')'); };
  // Esteiras (Last Mile, tabela de 24/10): "Esteira" + o número da doca da tabela regional.
  [['GRU,404-11,1', 'F S-JBO-SP | Esteira 02'], ['GRU,404-04,020', 'F S-MGUE-SP | Esteira 20'], ['GRU,404-00,1', 'S-SRAF-SP | Esteira 15/16'],
    ['VLANA,1', 'DC S-VLANA-SP | Esteira 01'], ['NOD,1', 'DC NOD-SP | Esteira 17/18'], ['MOO,430-02,1', 'DC S-MOO 02-SP | Esteira 11/12'],
    ['SP,364-00,1', 'DC S-MOO 02-SP | Esteira 11/12'], ['GRU,404-13,1', 'S-MGUE 02-SP | Esteira 10'], ['GRU,404-06,1', 'F S-PENHA 03-SP | Esteira 24'],
    // Docas: DC SSZ-SP é doca (08/09), DC TBT-SP na 23, DC GRU-SP na 44 (com SP 395-05/06/07), SBN na 08 (até 375-10).
    ['GRU,378-05,1', 'DC SSZ-SP | DOCA 08/09'], ['GRU,378-00,1', 'DC SSZ-SP | DOCA 08/09'], ['GRU,402-02,1', 'DC TBT-SP | DOCA 23'], ['SP,402-01,1', 'DC TBT-SP | DOCA 23'],
    ['SP,395-06,1', 'DC GRU-SP | DOCA 44'], ['GRU,381-20,1', 'DC GRU-SP | DOCA 44'], ['SBN,375-10,1', 'SBN | DOCA 08'], ['GO,1', 'GO GYN | DOCA 05'],
    ['SP,977-00,1', 'SP BRE | DOCA 21/22']].forEach(([c, e]) => want(seg(c, NOV), e, 'código ' + c + ' em 05/11'));
  // Antes de 24/10 o histórico continua com as docas da época.
  want(seg('GRU,404-04,1', OCT20), 'DC GRU | DOCA 44', 'código GRU,404-04 em 20/10');
  want(seg('MOO,430-02,1', OCT20), 'MOO | DOCA 23', 'código MOO em 20/10');
  want(seg('GRU,402-05,1', OCT20), 'DC TBT-SP | DOCA 14', 'código GRU,402-05 em 20/10');
  // Pela próxima parada (Envio Errado, Triagem Errada): o nome da unidade da Last Mile → esteira.
  [['F S-MGUE-SP', 'F S-MGUE-SP | Esteira 20'], ['S-MGUE-SP', 'S-MGUE-SP | Esteira 07'], ['DC NOD-SP', 'DC NOD-SP | Esteira 17/18'],
    ['DC MOOCA2', 'DC S-MOO 02-SP | Esteira 11/12'], ['DC SSZ-SP', 'DC SSZ-SP | DOCA 08/09'], ['DC GRU-SP', 'DC GRU-SP | DOCA 44'],
    ['DC TBT-SP', 'DC TBT-SP | DOCA 23'], ['BA FEC', 'BA FEC | DOCA 18']].forEach(([v, e]) => want(stop(v, NOV), e, 'parada ' + v + ' em 05/11'));
  check(!wrong.length, 'V4.25: docas × esteiras desde 24/10 (esteira = "Esteira" + nº da tabela regional; DC SSZ-SP continua doca)', wrong);
  // Expedição A/B/C pela doca.
  const EX = vmV.runInContext('EXPEDICOES_', cV), ex = d => CV5.expeditionOf(d, EX);
  check(ex('DOCA 05') === 'Expedição A' && ex('DOCA 14') === 'Expedição A' && ex('DOCA 08/09') === 'Expedição A' && ex('DOCA 15') === 'Expedição B' &&
    ex('DOCA 21/22') === 'Expedição B' && ex('DOCA 23') === 'Expedição B' && ex('DOCA 38') === 'Expedição C' && ex('DOCA 44') === 'Expedição C' &&
    ex('Esteira 20') === 'Esteiras' && ex('SEM DOCA') === '' && ex('DOCA 30') === '' && ex('') === '',
    'Expedição A = docas 05–14, B = 15–23, C = 38–44; esteira = Esteiras; sem doca = sem informação');
  // Linha troncal × secundária (Falta de Bipagem no Recebimento). V4.25.1: secundária = só os pares das tabelas de 24/10;
  // o resto é da troncal (principal). segMain só na troncal, segSub só na secundária.
  const ln = c => { const x = CV5.segLineOf(c); return x.line + '|' + x.main + '|' + x.sub; };
  const LN = {'GO,795-00,002': 'Troncal|GO|', 'PA,722-00,1': 'Troncal|PA|', 'RJ,314-00,1': 'Troncal|RJ|', 'SP,977-00,1': 'Troncal|SP|',
    'BAU 484-00,200': 'Troncal|BAU|', 'GRU,391-18,1': 'Troncal|GRU|', 'GRU': 'Troncal|GRU|', 'SP,378-00,1': 'Troncal|SP|', '': '||',
    'GRU,404-04,020': 'Secundária||GRU,404-04', 'GRU,404-11,1': 'Secundária||GRU,404-11', 'GRU,378-06,1': 'Secundária||GRU,378-06',
    'SP,364-00,1': 'Secundária||SP,364-00', 'SP,430-09,1': 'Secundária||SP,430-09', 'MOO,430-02,1': 'Secundária||MOO,430-02', 'NOD,1': 'Secundária||NOD',
    'VLANA': 'Secundária||VLANA', 'SBN,375-10,420': 'Secundária||SBN,375-10', 'SBN,375-11,1': 'Secundária||SBN,375-11', 'SP,402-01,1': 'Secundária||SP,402-01', 'GRU,402-04,1': 'Secundária||GRU,402-04',
    'SP,395-06,1': 'Secundária||SP,395-06', 'GRU,381-21,1': 'Secundária||GRU,381-21', 'GRU,378-04,1': 'Secundária||GRU,378-04', 'SP,381-04,1': 'Secundária||SP,381-04'};
  const lnWrong = Object.keys(LN).filter(k => ln(k) !== LN[k]).map(k => k + ' → ' + ln(k) + ' (esperado ' + LN[k] + ')');
  check(!lnWrong.length, 'V4.25.1: linha secundária só com os pares das tabelas (GRU,404-04…); PA,722-00 e RJ,314-00 ficam na principal', lnWrong);
  // Catálogo: gráficos e filtros pedidos.
  const cat = k => cV.getPublicCatalog_().filter(x => x.key === k)[0];
  const mr = cat('missing_receipt'), md = cat('missing_dispatch'), ws = cat('wrong_send'), se = cat('sorting_error'), dm = cat('damage');
  check(mr.charts.map(c => c.key).join() === 'shift,segTrunk,segSecondary,client,interval' && mr.segLines === true &&
    mr.filters.map(f => f.key).join() === 'shift,login,interval,client,destination,segMain,segSub' &&
    mr.filters.find(f => f.key === 'segMain').label.pt === 'Segmentos Principais' && mr.filters.find(f => f.key === 'segSub').label.pt === 'Segmentos Secundários' &&
    cV.clientFields_(cV.getIndicatorConfig_('missing_receipt')).indexOf('segmentFull') >= 0 && cV.clientFields_(cV.getIndicatorConfig_('missing_receipt')).indexOf('segLine') < 0,
    'Falta de Bipagem no Recebimento: sem logins e destinos; segmentos em linha troncal e secundária; filtros Segmentos Principais e Secundários', mr.charts.map(c => c.key));
  check(ws.charts.some(c => c.key === 'expedition') && ws.filters.some(f => f.key === 'expedition') && ws.expeditions && md.expeditions &&
    md.charts.some(c => c.key === 'expedition') && ws.filters.find(f => f.key === 'expedition').label.pt === 'Expedição',
    'Envio Errado e Falta de Bipagem na Expedição: gráfico "Expedições ofensoras" e filtro Expedição');
  check(se.naLabel.text.pt === 'VOLUMOSOS' && se.naLabel.fields.join() === 'lot' && cV.reportValue_(cV.getIndicatorConfig_('sorting_error'), 'lot', '') === 'VOLUMOSOS' &&
    cV.reportValue_(cV.getIndicatorConfig_('sorting_error'), 'offenderBase', '') !== 'VOLUMOSOS',
    'Triagem Errada: lote sem numeração = VOLUMOSOS (tela e relatório)');
  check(dm.goal.value === 120 && dm.goal.unit === 'ppm', 'Avaria: meta 120 ppm');
  // V4.25.2 (pedido): o cartão "Sobre o indicador" saiu de todos os painéis.
  check(cV.getPublicCatalog_().every(x => x.about === undefined), 'V4.25.2: sem a explicação do indicador no catálogo');
  // Página: sem o aviso do Maomao e sem o cartão "Sobre o indicador" (V4.25.2).
  const fsV = require('fs'), pathV = require('path');
  const idx = fsV.readFileSync(pathV.join(__dirname, '..', 'Index.html'), 'utf8'), cli = fsV.readFileSync(pathV.join(__dirname, '..', 'Client.html'), 'utf8');
  check(idx.indexOf('targetBanner') < 0 && idx.indexOf("include('Mascot')") < 0 && idx.indexOf('aboutCard') < 0 && cli.indexOf('renderAbout') < 0 &&
    cli.indexOf('renderTarget') < 0, 'aviso "Fora da meta" do Maomao e cartão "Sobre o indicador" fora de todos os painéis');
  // Dados de ponta a ponta: Recebimento com o código completo gravado; Expedição filtrada por Expedição B.
  const DN = cV.addDaysIso_(cV.isoToday_(), -2), dd = {};
  dd[DN] = makeDay(DN, 9);
  dd[DN].mr = [['GO,795-00,002', 'T1'], ['GRU,404-04,020', 'T1'], ['GRU,404-04,021', 'T2'], ['SP,402-01,1', 'T2'], ['SP,977-00,1', 'T3'], ['MG,330-00,1', 'T1']]
    .map((x, i) => ({billcode: 'TST' + i, threeSegmentCode: x[0], loadPackageTime: DN + ' ' + {T1: '08', T2: '15', T3: '23'}[x[1]] + ':00:00',
      nextStop: 'SP BRE', loadPackageEmp: 'OPERADOR FICTICIO 01', customerName: 'CLIENTE TESTE'}));
  // O dia do teste é "hoje − 2": AM fica na Expedição B antes (SP BRE, 21/22) e depois de 16/11 (AM MAO, 20); a esteira do GRU 404-04 muda em 16/11.
  const estE = DN >= '2026-11-16' ? 'Esteira 19' : 'Esteira 20';
  // V4.36.6: o SP BRE vai para a DOCA 18 em 30/11 (continua na Expedição B).
  dd[DN].md = [['GO,1', 'DOCA 05'], ['SP,977-00,1', DN >= '2026-11-30' ? 'DOCA 18' : 'DOCA 21/22'], ['AM,1', 'DOCA 20'], ['DF,1', 'DOCA 38'], ['GRU,404-04,1', estE]]
    .map((x, i) => ({billcode: 'TSD' + i, threeSegmentCode: x[0], unloadArriveTime: DN + ' 10:00:00', unloadPackageEmp: 'OPERADOR FICTICIO 02',
      customerName: 'CLIENTE TESTE', arriveOrder: 'TESTE-1', nextStop: ''}));
  const cE = freshCtx(dd, {}, {DATA_START_DATE: DN});
  cE.queueHistory(DN, DN, true);
  runAll(cE);
  const catE = k => cE.getPublicCatalog_().filter(x => x.key === k)[0];
  const rowsR = CV5.applyV425(CV5.decodeDataset(cE.getDashboardData('missing_receipt', {from: DN, to: DN}).dataset), catE('missing_receipt'));
  const trunk = CV5.buildChart(catE('missing_receipt').charts[1], rowsR), sec = CV5.buildChart(catE('missing_receipt').charts[2], rowsR);
  const fac = CV5.facets(rowsR, {}, ['segMain', 'segSub']), vals = k => fac[k].map(o => o.value).filter(v => v !== 'N/A').sort().join();
  check(vals('segMain') === 'GO,MG,SP' && vals('segSub') === 'GRU,404-04,SP,402-01' && catE('missing_receipt').hideNAFilters.join() === 'segMain,segSub',
    'V4.25.1: filtro Segmentos Secundários só com os pares das tabelas; Segmentos Principais só com a troncal (sem "Sem informação")',
    {main: vals('segMain'), sub: vals('segSub')});
  check(trunk.total === 3 && trunk.labels.join() === 'GO,MG,SP' && sec.total === 3 && sec.labels.join() === 'GRU,404-04,SP,402-01' && sec.datasets[0].data.join() === '2,1',
    'gráficos de segmentos: linha troncal (GO, MG, SP) e linha secundária (GRU,404-04 = 2; SP,402-01 = 1), cada um com o total da sua linha',
    {trunk: trunk.labels, sec: sec.labels});
  const compR = cE.computeDashboard_('missing_receipt', {from: DN, to: DN, filters: {segSub: ['GRU,404-04']}});
  const compD = cE.computeDashboard_('missing_dispatch', {from: DN, to: DN, filters: {expedition: ['Expedição B']}});
  const rowsD = CV5.applyV425(CV5.applyDocks(CV5.decodeDataset(cE.getDashboardData('missing_dispatch', {from: DN, to: DN}).dataset), catE('missing_dispatch').docks), catE('missing_dispatch'));
  const byExp = cnt => rowsD.filter(r => r.expedition === cnt).length;
  check(compR.rows.length === 2 && compR.rows.every(r => r.segSub === 'GRU,404-04') && compD.rows.length === 2 && compD.rows.every(r => r.expedition === 'Expedição B') &&
    byExp('Expedição A') === 1 && byExp('Expedição C') === 1 && byExp('Esteiras') === 1 && rowsD.find(r => r.shipment === 'TSD4').dock === estE,
    'filtros novos no servidor (relatório): Segmentos Secundários e Expedição; doca → Expedição A/B/C e Esteiras', rowsD.map(r => r.dock + '→' + r.expedition));
  // Atualização: o Recebimento baixa de novo os últimos 31 dias uma vez (para guardar o 2º segmento).
  delete cE.__state.props.MIGRATION_V425;
  const nM = cE.migrateToV425_(), againM = cE.migrateToV425_();
  check(nM >= 1 && againM === 0 && cE.allTabRows_('JOBS').some(r => r[1] === 'DETAIL_INIT' && r[2] === 'missing_receipt' && r[5] === 'PENDING'),
    'V4.25: a Falta de Bipagem no Recebimento é baixada de novo uma vez (2º segmento)', {nM, againM});
}

// ---------- V4.22: Produção do Sorter (monitor do sorter da base, gravado como os painéis do JMS) ----------
{
  const {createFakeSorter, dayTotals, feederTotals, hourRow} = require('./sorter_falso');
  const DS = '2026-10-31', DS2 = '2026-11-01';
  const TROCA_A = JSON.stringify({metodo: 'POST', caminho: '/home/switchDevice', corpo: '_token=copiado-do-navegador&device_id=3'});
  const sorterCtx = (props, fakeOpts) => {
    const site = createFakeSorter(fakeOpts), jmsF = fakeJms({});
    const c = createContext({props: Object.assign({DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', SORTER_MAX_BALANCAS: '15', SORTER_TROCA_A: TROCA_A}, props || {}),
      jms: (url, req, state) => (/^http:\/\/sorter\.falso/.test(url) ? site.fetchMock(url, req) : jmsF(url, req, state)), quiet: true});
    c.setupProject();
    return {c, site};
  };
  const {c: cS, site: siteS} = sorterCtx();
  const A = dayTotals('A', DS), B = dayTotals('B', DS);
  // Sem AuthToken do JMS: o projeto só com o Sorter baixa o histórico (o JMS não é consultado).
  const histS = cS.startFullHistory();
  runAll(cS);
  const st = cS.getDayStatus_('sorter_flow', DS), rate = cS.getRateDay_('sorter_flow', DS);
  check(histS.ok && st.summary === 'COMPLETE' && st.details === 'COMPLETE' && cS.__state.fetches.length === 0,
    'Sorter: Baixar histórico sem AuthToken do JMS (nenhuma consulta ao JMS)', {st, jms: cS.__state.fetches.length});
  check(rate.totalCount === A.total + B.total && rate.errorCount === A.noInfo + B.noInfo && rate.metrics.sortTotalA === A.total &&
    rate.metrics.sortTotalB === B.total && rate.metrics.validTotal === A.valid + B.valid && rate.metrics.abnormal === A.abnormal + B.abnormal &&
    Math.abs(rate.rate - (A.noInfo + B.noInfo) / (A.total + B.total) * 100) < 1e-9,
    'Sorter: resumo do dia = Sorter A + Sorter B (Sort total, Valid total, No Sort Code, Anormais)', {rate, A, B});
  // A troca leva o _token da sessão (o copiado do navegador é trocado; o site falso recusa outro com 419).
  check(siteS.log.some(x => x.method === 'POST' && x.path === '/home/switchDevice') && siteS.log.some(x => x.path === '/statis/summary.data' && x.device === 'A'),
    'Sorter: troca para o Sorter A com o _token da sessão (lido da página)');
  const rowsS = cS.getArchivedRange_('sorter_flow', DS, DS).rows;
  const sumOf = (col, f) => rowsS.filter(r => r.column === col && (!f || f(r))).reduce((a, r) => a + Number(r.qty), 0);
  check(sumOf('Sort total') === A.total + B.total && sumOf('Valid total') === A.valid + B.valid && sumOf('No Sort Code') === A.noInfo + B.noInfo &&
    sumOf('Anormais') === A.abnormal + B.abnormal && sumOf('Sort total', r => r.sorter === 'Sorter A') === A.total &&
    sumOf('Layer1 total') + sumOf('Layer2 total') + sumOf('Layer3 total') === A.total + B.total,
    'Sorter: linhas do dia (hora × balança × sorter) somam o resumo em cada número da tela', {st: sumOf('Sort total'), A, B});
  // V4.22.8: a quantidade de cada balança vem da tela "feeder feed quantity" (lista Alimentação); os totais não têm balança.
  const fA = feederTotals('A', DS), fB = feederTotals('B', DS);
  const feedOk = Object.keys(fA).every(n => sumOf('Alimentação', r => r.sorter === 'Sorter A' && r.induction === 'Balança ' + String(n).padStart(2, '0')) === fA[n] &&
    sumOf('Alimentação', r => r.sorter === 'Sorter B' && r.induction === 'Balança ' + String(n).padStart(2, '0')) === fB[n]);
  check(feedOk && !rowsS.some(r => r.induction === 'Balança 13' || r.induction === 'Balança 14') &&
    rowsS.filter(r => r.column !== 'Alimentação').every(r => !r.induction || r.induction === 'N/A') &&
    rowsS.every(r => /^(T[123])$/.test(r.shift) && /^\d{2}h - \d{2}h$/.test(r.interval)),
    'Sorter: quantidade por balança pela tela "feeder feed quantity" (total_1…; nulas ficam de fora); turno e horário de cada hora',
    {a1: sumOf('Alimentação', r => r.sorter === 'Sorter A' && r.induction === 'Balança 01'), fA1: fA[1]});
  // Painel: cartões e gráficos (evolução por hora em ordem, 24 horas; motivos; balanças sem o N/A).
  const dS = cS.getDashboardData('sorter_flow', {from: DS, to: DS, filters: {}});
  const cfgS = cS.getIndicatorConfig_('sorter_flow'), chDefS = k => cfgS.charts.filter(x => x.key === k)[0];
  const rowsD = cS.JTCore_.decodeDataset(dS.dataset || dS.rows);
  const hourCh = cS.JTCore_.buildChart(chDefS('byHour'), rowsD, {}), indCh = cS.JTCore_.buildChart(chDefS('topInd'), rowsD, {});
  const reasonCh = cS.JTCore_.buildChart(chDefS('reasons'), rowsD, {});
  check(hourCh.labels.length === 24 && hourCh.labels[0] === '00h - 01h' && hourCh.labels[23] === '23h - 00h' && hourCh.datasets[0].data[4] === 0 &&
    hourCh.datasets[0].data.reduce((a, v) => a + v, 0) === A.total + B.total && indCh.labels.indexOf('N/A') < 0 && indCh.labels.length === 10 &&
    reasonCh.labels.every(l => ['No Sort Code', 'No plan', 'Chute', 'Intercept', 'No Read', 'Multi', 'Outros'].indexOf(l) >= 0) &&
    reasonCh.total === A.abnormal + B.abnormal,
    'Sorter: gráficos — evolução por hora (24 h em ordem), top 10 balanças sem o N/A, motivos de falha = Anormais',
    {h: hourCh.labels.slice(0, 3), ind: indCh.labels, r: reasonCh.labels, rt: reasonCh.total});
  // V4.22.8: o filtro de balança vale só para a quantidade alimentada (filterScopes): o Sort total do sorter não some.
  cS.JTCore_.setFilterScopes(cfgS.filterScopes);
  const fRows = cS.JTCore_.applyFilters(rowsD, {induction: ['Balança 01']});
  const fSum = col => fRows.filter(r => r.column === col).reduce((x, r) => x + Number(r.qty), 0);
  check(fSum('Sort total') === A.total + B.total && fSum('Alimentação') === fA[1] + fB[1],
    'Sorter: filtro de balança só na quantidade alimentada (os totais do sorter continuam)', {st: fSum('Sort total'), al: fSum('Alimentação')});
  cS.JTCore_.setFilterScopes({});
  // Período grande (totais no servidor): mesmos totais por balança.
  cS.__state.props.GROUPED_CLIENT_ROWS = '10';
  const dSum = cS.getDashboardData('sorter_flow', {from: DS, to: DS, filters: {sorter: ['Sorter A']}});
  delete cS.__state.props.GROUPED_CLIENT_ROWS;
  const mSum = cS.JTCore_.marginalsByDim(dSum.summary.marginals);
  const indSum = cS.JTCore_.buildChart(chDefS('topInd'), cS.JTCore_.summaryChartRows(chDefS('topInd'), mSum, {sorter: ['Sorter A']}), {});
  const indRow = cS.JTCore_.buildChart(chDefS('topInd'), rowsD.filter(r => r.sorter === 'Sorter A'), {});
  check(dSum.summary && indSum.total === indRow.total && indSum.labels.join() === indRow.labels.join(),
    'Sorter: período grande com filtro de sorter (totais no servidor) = os mesmos números', {s: indSum.total, r: indRow.total});
  // Catálogo: separado, com a tabela por horário e a fonte "sorter" (a tela troca "JMS" por "sorter").
  const catS = cS.getPublicCatalog_()[0];
  check(catS.key === 'sorter_flow' && catS.crossTables[0].rowDim === 'interval' && catS.source.pt === 'sorter' &&
    catS.filters.map(f => f.key).join() === 'sorter,induction,shift,interval',
    'Sorter: catálogo com filtros (sorter, balança, turno, horário), tabela por horário e a fonte "sorter"');

  // Sem a troca do Sorter A (e o site sem jeito de trocar): só o B é lido, com aviso no LOG (uma vez por dia).
  const {c: cB} = sorterCtx({SORTER_TROCA_A: ''}, {modo: 'nenhum'});
  cB.queueHistory(DS, DS2, true);
  runAll(cB);
  const warns = cB.allTabRows_('LOG').filter(r => /Sorter A fora da leitura/.test(String(r[4])));
  check(cB.getRateDay_('sorter_flow', DS).totalCount === B.total && cB.getRateDay_('sorter_flow', DS).metrics.sortTotalA === null && warns.length === 1,
    'Sorter: sem a troca do Sorter A, lê só o B e avisa uma vez', {t: cB.getRateDay_('sorter_flow', DS).totalCount, B: B.total, warns: warns.length});
  // Troca que não troca (device errado): os dois sorters com os mesmos números — o dia não é gravado e o erro diz o motivo.
  const {c: cE} = sorterCtx({SORTER_TROCA_A: JSON.stringify({metodo: 'POST', caminho: '/home/switchDevice', corpo: 'device_id=9'})});
  cE.queueHistory(DS, DS, true);
  runAll(cE);
  const stE = cE.getDayStatus_('sorter_flow', DS);
  check(stE.summary !== 'COMPLETE' && /mesmos números: a troca de sorter não funcionou/.test(stE.error) && !cE.getRateDay_('sorter_flow', DS),
    'Sorter: troca que não troca nada não grava o dia (o mesmo sorter somado duas vezes)', stE);
  // Sorter fora do ar: erro claro (sem pausar a fila como credencial).
  const {c: cD} = sorterCtx({}, {down: true});
  cD.queueHistory(DS, DS, true);
  runAll(cD);
  const stD = cD.getDayStatus_('sorter_flow', DS);
  check(/O sorter respondeu código 500/.test(stD.error) && cD.errorKind_(stD.error) === 'OTHER', 'Sorter: site fora do ar — erro claro, nova tentativa', stD.error);
  // V4.22.1: sem SORTER_TROCA_A, o painel descobre sozinho como o site troca para o Sorter A e grava (auto).
  const {c: cP} = sorterCtx({SORTER_TROCA_A: ''});
  cP.queueHistory(DS, DS, true);
  runAll(cP);
  const trP = JSON.parse(cP.__state.props.SORTER_TROCA_A || '{}');
  check(cP.getRateDay_('sorter_flow', DS).totalCount === A.total + B.total && trP.auto === true && trP.caminho === '/home/switchDevice' &&
    trP.corpo === 'device_id=3' && cP.allTabRows_('LOG').some(r => /troca descoberta sozinha/.test(String(r[4]))),
    'Sorter A: troca descoberta sozinha (pedido no script da página) e o dia com A + B', trP);
  const discover = modo => {
    const {c, site} = sorterCtx({SORTER_TROCA_A: ''}, {modo});
    return {d: c.diagnosticarSorter(), c, site};
  };
  const dJs = discover('js'), dCk = discover('cookie'), dGl = discover('global'), dXa = discover('xadmin');
  // V4.22.3: o site real (HTML do usuário): "switch device" abre a janela /dbselectview?from=top; o botão (data-connectionname DB2 = A)
  // vai para o campo oculto "selecteddb" e o $.ajax manda POST /dbselect {_token, selecteddb}; a página fica "(A套)".
  const trX = JSON.parse(dXa.c.__state.props.SORTER_TROCA_A || '{}');
  check(trX.metodo === 'POST' && trX.caminho === '/dbselect' && trX.corpo === 'selecteddb=DB2' && trX.pagina === '/dbselectview?from=top' &&
    dXa.d.sorters[1].hoje.sortTotal === dayTotals('A', dXa.c.isoToday_()).total && /\(A套\)/.test(dXa.d.sorters[1].pagina) && /\(B套\)/.test(dXa.d.sorters[0].pagina) &&
    dXa.d.sorters[1].descoberta.some(l => /janela \/dbselectview\?from=top: lida/.test(l)) &&
    dXa.d.sorters[1].descoberta.some(l => /connectionname=DB2 \[atributo data-connectionname\]/.test(l)) &&
    dXa.d.sorters[1].descoberta.some(l => /✓ POST \/dbselect \(selecteddb=DB2\).*\(A套\)/.test(l)) && !dXa.site.log.some(x => x.method === 'GET' && x.path === '/dbselect'),
    'Sorter A: troca do site real descoberta (janela /dbselectview, botão DB2 → selecteddb, POST /dbselect; página "(A套)")', {trX, rel: dXa.d.sorters[1].descoberta});
  const dXo = discover('xadmin-oculto'), trO = JSON.parse(dXo.c.__state.props.SORTER_TROCA_A || '{}');
  check(trO.caminho === '/dbselect' && trO.corpo === 'selecteddb=DB2' && dXo.d.sorters[1].hoje.sortTotal === dayTotals('A', dXo.c.isoToday_()).total,
    'Sorter A: só pelo formulário (action /dbselect, campo oculto vazio selecteddb), sem o script', trO);
  // Troca descoberta que parou de valer (A e B iguais): esquecida, para ser descoberta de novo.
  cP.__state.props.SORTER_TROCA_A = JSON.stringify({metodo: 'POST', caminho: '/home/switchDevice', corpo: 'device_id=9', auto: true});
  cP.queueHistory(DS2, DS2, true);
  runAll(cP);
  const A2 = dayTotals('A', DS2), B2 = dayTotals('B', DS2), trP2 = JSON.parse(cP.__state.props.SORTER_TROCA_A || '{}');
  check(cP.getRateDay_('sorter_flow', DS2).totalCount === A2.total + B2.total && trP2.corpo === 'device_id=3' && trP2.auto === true &&
    cP.allTabRows_('LOG').some(r => /mesmos números/.test(String(r[4]))),
    'Sorter A: troca descoberta que parou de valer é esquecida e descoberta de novo na próxima tentativa (o dia fica certo)', trP2);
  // V4.22.7 (PDF "ALTERAÇÃO NO DASH SORTER"): as 40 balanças vinham com o total do sorter (o site devolve o total para um número de
  // balança que não vale para ele) e o painel somava 40 vezes; A e B podiam estar trocados.
  const runS = (fakeOpts, props) => {
    const {c, site} = sorterCtx(Object.assign({SORTER_TROCA_A: '', SORTER_MAX_BALANCAS: '40'}, props || {}), Object.assign({modo: 'xadmin'}, fakeOpts));
    c.queueHistory(DS, DS, true);
    runAll(c);
    const rows = c.getArchivedRange_('sorter_flow', DS, DS).rows;
    const sum = (col, f) => rows.filter(r => r.column === col && (!f || f(r))).reduce((x, r) => x + Number(r.qty), 0);
    return {c, site, rows, sum, rate: c.getRateDay_('sorter_flow', DS), logs: c.allTabRows_('LOG').map(r => String(r[4]))};
  };
  const kL = runS({codigos: true}), kN = runS({semOutlets: true}), kA = runS({padraoA: true});
  check(kL.sum('Sort total') === A.total + B.total && kL.sum('Alimentação') === Object.values(fA).concat(Object.values(fB)).reduce((x, v) => x + v, 0) &&
    kL.rows.some(r => r.induction === 'Balança 12') && !kL.rows.some(r => r.column !== 'Alimentação' && /^Balança/.test(r.induction)),
    'Sorter: os números 1…40 do summary.data não são mais usados: Sort total certo (não 40 vezes) e as balanças pela tela feeder feed quantity',
    {total: kL.sum('Sort total'), esperado: A.total + B.total});
  check(kN.sum('Sort total') === A.total + B.total && !kN.rows.some(r => r.column === 'Alimentação') &&
    kN.c.getDayStatus_('sorter_flow', DS).details === 'COMPLETE' && kN.logs.some(l => /Quantidade por balança \(feeder feed quantity\) — os totais do sorter estão certos: .*código 500/.test(l)),
    'Sorter: sem a tela feeder feed quantity, o dia fica com os totais (aviso no LOG)', {total: kN.sum('Sort total')});
  // V4.22.9: o horário da tela "feeder feed quantity" em outros formatos não apaga as balanças (antes ficavam vazias); a linha
  // "Total" não é somada.
  const feedAll = Object.values(fA).concat(Object.values(fB)).reduce((x, v) => x + v, 0);
  const hCurto = runS({horario: 'curto', linhaTotal: true}), hSem = runS({horario: 'semZero'}), hEst = runS({horario: 'estranho'});
  const h7 = k => k.sum('Alimentação', r => r.interval === '07h - 08h');
  const want7 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((x, n) => x + ['A', 'B'].reduce((y, dv) => y + ((hourRow(dv, DS, n, 7) || {}).sorter_sorttotal || 0), 0), 0);
  check([hCurto, hSem, hEst].every(k => k.sum('Alimentação') === feedAll) && [hCurto, hSem, hEst].every(k => h7(k) === want7) &&
    hEst.logs.some(l => /formato desconhecido \(ex\.: "Período 1"\), lido pela ordem das linhas/.test(l)) && !hCurto.logs.some(l => /formato desconhecido/.test(l)),
    'Sorter: horário da tela feeder feed quantity em outros formatos ("07:00", "2026-11-4 7:00", desconhecido) — as balanças aparecem, sem somar a linha Total',
    {curto: hCurto.sum('Alimentação'), sem: hSem.sum('Alimentação'), est: hEst.sum('Alimentação'), feedAll, h7: [h7(hCurto), h7(hSem), h7(hEst)], want7});
  // V4.22.11 (print do usuário: "Sorter B 1.122.969" no filtro): o número de cada opção do filtro é o Sort total, não a soma de
  // todos os números da tela (Sort total + Valid total + andares + balanças…); o filtro de balança conta a quantidade alimentada.
  const Cf = cS.JTCore_;
  Cf.setFilterScopes(cfgS.filterScopes); Cf.setFacetColumns(cfgS.facetColumns);
  const fc = Cf.facets(rowsD, {}, ['sorter', 'induction', 'shift']), optOf = (k, v) => (fc[k].filter(o => o.value === v)[0] || {});
  const fcA = Cf.facets(rowsD, {sorter: ['Sorter A']}, ['shift']);
  check(optOf('sorter', 'Sorter A').total === A.total && optOf('sorter', 'Sorter B').total === B.total &&
    optOf('induction', 'Balança 01').total === fA[1] + fB[1] && fc.shift.reduce((a, o) => a + o.total, 0) === A.total + B.total &&
    fcA.shift.reduce((a, o) => a + o.count, 0) === A.total,
    'Sorter: o número ao lado de cada opção do filtro é o Sort total (não a soma de todos os números da tela)',
    {A: optOf('sorter', 'Sorter A'), B: optOf('sorter', 'Sorter B'), want: [A.total, B.total]});
  // V4.22.12 (pedido "quando troco os filtros, cartões e gráficos ficam fixos"): com o filtro de balança, os gráficos por hora,
  // turno e sorter usam a quantidade alimentada (o site não dá o Sort total por balança); sem ele, o Sort total.
  const fB1 = {induction: ['Balança 01']}, bh = Cf.chartDefFor(chDefS('byHour'), fB1), bh0 = Cf.chartDefFor(chDefS('byHour'), {sorter: ['Sorter A']});
  const chB1 = Cf.buildChart(bh, Cf.applyFilters(rowsD, fB1), {});
  check(bh.where.column === 'Alimentação' && /alimentada/.test(bh.title.pt) && bh0.where.column === 'Sort total' && chB1.total === fA[1] + fB[1] &&
    ['shiftPie', 'bySorter'].every(k => Cf.chartDefFor(chDefS(k), fB1).where.column === 'Alimentação') && cfgS.scopeNotes && cfgS.scopeNotes.induction &&
    cfgS.heroMetric.byFilter.induction.column === 'Alimentação',
    'Sorter: com o filtro de balança, os gráficos por hora/turno/sorter mostram a quantidade alimentada (e o aviso explica)', {total: chB1.total, want: fA[1] + fB[1]});
  // V4.22.13: com o filtro de balança, as listas dos outros filtros contam a quantidade alimentada (como os gráficos).
  Cf.setFacetColumns(cfgS.facetByFilter.induction);
  const fcB = Cf.facets(rowsD, fB1, ['sorter']), oB = v => (fcB.sorter.filter(o => o.value === v)[0] || {}).count;
  check(oB('Sorter A') === fA[1] && oB('Sorter B') === fB[1], 'Sorter: com o filtro de balança, a lista de sorters bate com o gráfico (quantidade alimentada)',
    {a: oB('Sorter A'), fA1: fA[1], b: oB('Sorter B'), fB1: fB[1]});
  // A lista do dia é refeita junto com o resumo (cartões, filtros e gráficos do mesmo momento), mesmo logo depois da última.
  const stS = cS.getDayStatus_('sorter_flow', DS);
  check(cS.detailNeedsRefresh_('sorter_flow', DS, {errorCount: 1, totalCount: 1}, {errorCount: 2, totalCount: 5}, stS, false) === true &&
    cS.detailNeedsRefresh_('sorter_flow', DS, {errorCount: 2, totalCount: 5}, {errorCount: 2, totalCount: 5}, stS, false) === false,
    'Sorter: a lista do dia acompanha o resumo (sem esperar 1 h), e não é refeita se nada mudou', stS);
  // V4.23.1 (pedido "Eliminar Tabela de remessas"): a Produção do Sorter sem a tabela de remessas; os outros painéis continuam com ela.
  const catHT = cS.getAppBootstrap().catalog || [];
  check(cfgS.hideDetailTable === true && catHT.filter(x => x.key === 'sorter_flow').every(x => x.hideDetailTable === true) &&
    (require('fs').readFileSync(require('path').join(__dirname, '..', 'Config.gs'), 'utf8').match(/^\s*hideDetailTable: true,/gm) || []).length === 1,
    'Produção do Sorter sem a tabela de remessas (só ela)', {cfg: cfgS.hideDetailTable, cat: catHT.map(x => [x.key, x.hideDetailTable])});
  // V4.23.3 (pedido "ao trocar os filtros, a Evolução diária deve mostrar o resultado do filtro"): a série do dia com o filtro.
  const ds = (col, f) => cS.getDailySeries('sorter_flow', {from: DS, to: DS, column: col, filters: f}).values[DS];
  const dsBad = (() => { try { cS.getDailySeries('sorter_flow', {from: DS, to: DS, column: 'Valid total', filters: {}}); return false; } catch (e) { return true; } })();
  check(ds('Sort total', {}) === A.total + B.total && ds('Sort total', {sorter: ['Sorter A']}) === A.total &&
    ds('Alimentação', {induction: ['Balança 01']}) === fA[1] + fB[1] && ds('Sort total', {shift: ['T1']}) === sumOf('Sort total', r => r.shift === 'T1') &&
    dsBad && Cf.chartDefFor(chDefS('mDaily'), {induction: ['Balança 01']}).detail === 'Alimentação',
    'Sorter: Evolução diária com filtro = a lista de cada dia com o filtro (sorter, turno; balança = quantidade alimentada)',
    {all: ds('Sort total', {}), a: ds('Sort total', {sorter: ['Sorter A']}), b1: ds('Alimentação', {induction: ['Balança 01']})});
  Cf.setFacetColumns(null);
  const fcOld = Cf.facets(rowsD, {}, ['sorter']);
  check(fcOld.sorter.filter(o => o.value === 'Sorter A')[0].total > A.total * 3, 'sem facetColumns, a lista soma todas as linhas (como nos outros painéis)');
  Cf.setFilterScopes({});
  const dgH = hSem.c.diagnosticarSorter().sorters[0];
  check(dgH.telaBalancas && dgH.telaBalancas.linhas === 1 && /^\d{4}-\d{2}-\d{2} 00:00~\d{4}-\d{2}-\d{2} 23:59$/.test(dgH.telaBalancas.exemploHorario) &&
    dgH.telaBalancas.linhasPorHora === 24 && dgH.telaBalancas.colunas === 14 && /^2026-\d+-\d+ \d+:00$/.test(dgH.telaBalancas.exemploHora) &&
    dgH.hoje.balancas === 14 && dgH.hoje.alimentacao > 0, 'diagnosticarSorter mostra o que a tela feeder feed quantity devolveu (linhas, horário, colunas)', dgH.telaBalancas);
  // V4.22.10 (print do usuário: a tela "no group by" mostra "2026-11-04 00:00~2026-11-04 23:59" e as balanças): o pedido igual ao
  // da tela (data sem zero, sem page/limit) e, sem a quantidade por hora, o total do dia de cada balança (sem turno e horário).
  const today = hSem.c.isoToday_(), siteDay = today.split('-').map(Number).join('-');
  const outQ = hSem.site.log.filter(x => x.path === '/statis/outlets' && /start=/.test(x.query)).map(x => new URLSearchParams(x.query));
  const dayQ = outQ.filter(q => q.get('start') === siteDay + ' 00:00:00' && q.get('end') === siteDay + ' 23:59:59');
  check(dayQ.some(q => q.get('group') === '0' && q.get('page') === '1' && q.get('limit') === '10' && q.has('nc')) &&
    dayQ.some(q => q.get('group') === '60') && outQ.every(q => q.has('nc')),
    'Sorter: balanças com o pedido dos prints (data "' + siteDay + '", 00:00:00 → 23:59:59, no group by, page 1 / limit 10) e por hora',
    outQ.map(q => q.toString()));
  const sumQ = hSem.site.log.filter(x => x.path === '/statis/summary.data').map(x => new URLSearchParams(x.query));
  check(sumQ.some(q => q.get('start') === siteDay + ' 00:00:00' && q.get('group') === '0' && q.get('inductionno') === '0' && q.get('layerno') === '0' &&
    q.get('limit') === '10'), 'Sorter: total do dia com os filtros dos prints (no group by, Induction All, By Layer All)', sumQ.map(q => q.toString()));
  const pVaz = runS({porHora: 'vazio'}), pErr = runS({porHora: 'erro'}), pIgn = runS({porHora: 'ignora'});
  const diaOk = k => k.sum('Alimentação') === feedAll && k.rows.filter(r => r.column === 'Alimentação').every(r => r.shift === 'N/A' && r.interval === 'N/A') &&
    k.sum('Sort total') === A.total + B.total && k.sum('Alimentação', r => r.induction === 'Balança 01') === fA[1] + fB[1];
  check(diaOk(pVaz) && diaOk(pErr) && diaOk(pIgn),
    'Sorter: sem a quantidade por hora (vazio, erro ou só o dia), as balanças aparecem com o total do dia (no group by)',
    {vaz: pVaz.sum('Alimentação'), err: pErr.sum('Alimentação'), ign: pIgn.sum('Alimentação'), feedAll});
  check(pVaz.logs.some(l => /sem a quantidade por hora \(por hora veio sem quantidade .*usei o total do dia de cada balança/.test(l)) &&
    pErr.logs.some(l => /sem a quantidade por hora \(.*código 500.*usei o total do dia/.test(l)) &&
    pIgn.logs.some(l => /por hora veio sem quantidade \(1 linha\(s\), ex\.: "\d{4}-\d{2}-\d{2} 00:00~\d{4}-\d{2}-\d{2} 23:59"\)/.test(l)) &&
    !pIgn.rows.some(r => r.column === 'Alimentação' && r.interval === '00h - 01h'),
    'Sorter: o dia inteiro ("00:00~23:59") não vai para a hora 0, e o LOG diz de onde veio', pIgn.logs.filter(l => /balança/i.test(l)));
  const dgV = pVaz.c.diagnosticarSorter().sorters[0];
  check(dgV.telaBalancas && dgV.telaBalancas.horas === 'dia inteiro' && /por hora veio sem quantidade/.test(dgV.telaBalancas.porHora) && dgV.hoje.alimentacao > 0,
    'diagnosticarSorter mostra quando as balanças vieram do total do dia (e por quê)', dgV.telaBalancas);
  const chV = cS.JTCore_.buildChart(chDefS('topInd'), pVaz.rows, {});
  check(chV.total === feedAll && chV.labels.length === 10 && chV.labels.every(l => /^Balança \d{2}$/.test(l)),
    'Sorter: o Top 10 balanças mostra o total do dia (sem turno)', {total: chV.total, labels: chV.labels});
  // O total do dia sem agrupar (prints) manda: o que as horas não têm fica sem turno e horário, nos cartões e nas balanças.
  const pX = runS({diaExtra: 7});
  check(pX.rate.metrics.sortTotal === A.total + B.total + 14 && pX.rate.metrics.sortTotalA === A.total + 7 && pX.sum('Sort total') === A.total + B.total + 14 &&
    pX.sum('Sort total', r => r.interval === 'N/A') === 14 && pX.sum('Sort total', r => r.interval !== 'N/A') === A.total + B.total &&
    pX.sum('Alimentação', r => r.induction === 'Balança 01') === fA[1] + fB[1] + 14 &&
    pX.sum('Alimentação', r => r.induction === 'Balança 01' && r.interval === 'N/A') === 14 && pX.sum('Alimentação') === feedAll + 14 &&
    !pX.logs.some(l => /Quantidade por balança/.test(l)),
    'Sorter: os números do dia são os da tela sem agrupar (prints); as horas dividem o dia e o resto fica sem horário',
    {st: pX.rate.metrics.sortTotal, want: A.total + B.total + 14, b1: pX.sum('Alimentação', r => r.induction === 'Balança 01'), fb1: fA[1] + fB[1] + 14});
  const dgX = pX.c.diagnosticarSorter().sorters[0];
  check(dgX.hoje.sortTotal === dgX.hoje.somaDasHoras + 7 && dgX.telaBalancas.horas === 'hora' && dgX.telaBalancas.semHora === 7,
    'diagnosticarSorter: hoje com os números da tela sem agrupar (como nos prints) e a soma das horas', dgX.hoje);
  check(kA.rate.metrics.sortTotalA === A.total && kA.rate.metrics.sortTotalB === B.total && kA.sum('Sort total', r => r.sorter === 'Sorter A') === A.total &&
    JSON.parse(kA.c.__state.props.SORTER_TROCA_A).corpo === 'selecteddb=DB2' && JSON.parse(kA.c.__state.props.SORTER_TROCA_B).corpo === 'selecteddb=DB1',
    'Sorter: o site com o A como padrão — A (DB2) e B (DB1) escolhidos de propósito, sem trocar os números', kA.rate.metrics);
  // Trocas configuradas invertidas (A = DB1, B = DB2): o título da página ("(A套)" / "(B套)") manda.
  const pg = '/dbselectview?from=top';
  const kT = runS({}, {SORTER_TROCA_A: JSON.stringify({metodo: 'POST', caminho: '/dbselect', corpo: 'selecteddb=DB1', pagina: pg}),
    SORTER_TROCA_B: JSON.stringify({metodo: 'POST', caminho: '/dbselect', corpo: 'selecteddb=DB2', pagina: pg})});
  check(kT.rate.metrics.sortTotalA === A.total && kT.rate.metrics.sortTotalB === B.total && kT.logs.some(l => /Os sorters estavam trocados/.test(l)),
    'Sorter: sessões invertidas são corrigidas pelo nome que o site mostra (A套 / B套)', kT.rate.metrics);
  // Uma vez: os dias já baixados entram na fila de novo e a troca antiga (só a do A) é esquecida.
  kL.c.__state.props.SORTER_TROCA_A = JSON.stringify({metodo: 'POST', caminho: '/dbselect', corpo: 'selecteddb=DB2', auto: true});
  delete kL.c.__state.props.SORTER_TROCA_B;
  delete kL.c.__state.props.SORTER_DADOS_VERSAO;
  const mig1 = kL.c.migrateSorterDados_(), mig2 = kL.c.migrateSorterDados_();
  check(mig1 === 1 && mig2 === 0 && !kL.c.__state.props.SORTER_TROCA_A && kL.c.pendingJobs_().some(j => j.indicator === 'sorter_flow' && j.type === 'DETAIL_INIT' && j.date === DS),
    'V4.22.7/V4.22.8: os dias da Produção do Sorter são baixados de novo, uma vez por versão (e a troca só do A é descoberta de novo)', {mig1, mig2});
  const diag = cS.diagnosticarSorter();
  check(diag.sorters.length === 2 && diag.sorters.every(x => x.hoje && x.hoje.sortTotal > 0) && !/tok\d+k|sess\d+x/.test(JSON.stringify(diag)) &&
    diag.sorters[1].cookies.indexOf('laravel_session') >= 0, 'diagnosticarSorter: os dois sorters, sem mostrar token nem cookie (só os nomes)', diag);
  // V4.23 (pedido "bot que avise no grupo do Feishu") + V4.23.5 ("tem que mandar em 1 hora, 1 hora: das 01h até 02h, os dados desse
  // período"): às HH:05, os dados da hora que fechou direto do site (janela HH:00:00 → HH:59:59, "no group by") — Sort total (A + B),
  // Valid total, No Sort Code, as balanças (3 que mais, 3 que menos e todas); no fim de cada turno, o total do turno.
  {
    const msgs = [];
    let reply = {code: 0, msg: 'success'}, longe = false;
    const siteF = createFakeSorter({modo: 'xadmin'}), jmsFF = fakeJms({});
    const HOOK = 'https://open.feishu.cn/open-apis/bot/v2/hook/teste-falso', SEG = 'segredo-falso';
    const cF = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', FEISHU_WEBHOOK: HOOK, FEISHU_SEGREDO: SEG},
    jms: (url, req, state) => {
      if (url.indexOf('https://open.feishu.cn/') === 0) {
        msgs.push(JSON.parse(req.payload));
        const r = reply;
        return {getResponseCode: () => 200, getContentText: () => JSON.stringify(r)};
      }
      if (/^http:\/\/sorter\.falso/.test(url)) {
        if (longe) throw new Error('Exception: Address unavailable: http://sorter.falso');
        return siteF.fetchMock(url, req);
      }
      return jmsFF(url, req, state);
    }, quiet: true});
    cF.setupProject();
    const at = (h, m, d) => Date.parse((d || DS) + 'T' + String(h + 3).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00Z');  // São Paulo = UTC-3
    const tot = (h, d, f) => ['A', 'B'].reduce((a, dv) => a + ((hourRow(dv, d || DS, 0, h) || {})[f || 'sorter_sorttotal'] || 0), 0);
    const early = cF.feishuSorterTick_(at(12, 3)), t1 = cF.feishuSorterTick_(at(12, 7)), t2 = cF.feishuSorterTick_(at(12, 20));
    const m = msgs[0] || {}, text = JSON.stringify(m.card || {});
    // A hora 11h–12h: só os números dessa hora.
    const feeds = [];
    ['A', 'B'].forEach(dv => { for (let n = 1; n <= 12; n++) feeds.push({name: 'Sorter ' + dv + ' · Balança ' + String(n).padStart(2, '0'), q: hourRow(dv, DS, n, 11).sorter_sorttotal}); });
    feeds.sort((a, b) => b.q - a.q || (a.name < b.name ? -1 : 1));
    const low = feeds.slice().sort((a, b) => a.q - b.q || (a.name < b.name ? -1 : 1));
    const sign = require('crypto').createHmac('sha256', m.timestamp + '\n' + SEG).update('').digest('base64');
    const hourQs = siteF.log.filter(x => /^\/statis\/(summary\.data|outlets)$/.test(x.path)).map(x => new URLSearchParams(x.query))
      .filter(q => /11:00:00$/.test(q.get('start') || ''));
    check(early === null && t1 && t1.ok && t2 === null && msgs.length === 1 && m.msg_type === 'interactive' && /11h–12h/.test(m.card.header.title.content) &&
      text.indexOf('📦 **' + cF.feishuN_(tot(11)) + '** volumes') >= 0 && text.indexOf('✅ Deu certo (Valid total) / 有效: **' + cF.feishuN_(tot(11, DS, 'sorter_validtotal')) + '**') >= 0 &&
      text.indexOf('无分拣码: **' + cF.feishuN_(tot(11, DS, 'sorter_noinfototal')) + '**') >= 0 && text.indexOf('🌅 Turno T1 (06h–14h)') >= 0 &&
      text.indexOf('🥇 ' + feeds[0].name + ' / 供包台' + feeds[0].name.slice(-2) + ': **' + cF.feishuN_(feeds[0].q) + '**') >= 0 &&
      text.indexOf('🔻 ' + low[0].name + ' / 供包台' + low[0].name.slice(-2) + ': **' + cF.feishuN_(low[0].q) + '**') >= 0 &&
      text.indexOf('Fechamento do turno') < 0 && text.indexOf('11:00 às 11:59') >= 0 && m.sign === sign &&
      hourQs.length >= 4 && hourQs.every(q => q.get('group') === '0' && /11:59:59$/.test(q.get('end'))),
      'Bot do Feishu: às 12:07 manda só a hora 11h–12h (janela 11:00:00 → 11:59:59 no site, sem agrupar): Sort total, Valid, No Sort Code e balanças',
      {early, t1, t2, n: msgs.length, tot: tot(11), top: feeds[0], low: low[0], text: text.slice(0, 700)});
    // Todas as balanças de cada sorter na hora, em duas colunas (V4.23.2), "Balança / 供包台" (V4.23.4).
    const fieldsOf = sn => ((m.card.elements || []).map((e, i, a) => (/Todas as balanças · /.test(JSON.stringify(e)) &&
      JSON.stringify(e).indexOf(sn) >= 0 ? a[i + 1] : null)).filter(Boolean)[0] || {}).fields || [];
    const cellOk = (fd, dv) => fd.length === 14 && fd.every((f, i) => f.is_short && f.text.content === 'Balança ' + String(i + 1).padStart(2, '0') + ' / 供包台' +
      String(i + 1).padStart(2, '0') + ': ' + (i < 12 ? '**' + cF.feishuN_(hourRow(dv, DS, i + 1, 11).sorter_sorttotal) + '**' : '0'));
    check(cellOk(fieldsOf('Sorter A'), 'A') && cellOk(fieldsOf('Sorter B'), 'B'),
      'Bot do Feishu: todas as balanças de cada sorter na hora (as sem produção com 0)', fieldsOf('Sorter A').slice(0, 3));
    // Fim do turno: às 14:07 (hora 13h–14h), o fechamento do T1; às 06:07, o do T3 (22h do dia anterior → 06h).
    const t1Tot = [6, 7, 8, 9, 10, 11, 12, 13].reduce((a, h) => a + tot(h), 0);
    cF.feishuSorterTick_(at(14, 7));
    const mT1 = JSON.stringify((msgs[msgs.length - 1] || {}).card || {});
    const D0 = DS, Dm1 = new Date(Date.parse(DS + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    cF.feishuSorterTick_(at(6, 56, D0));  // 05h–06h: sorter parado no simulado (hora vazia) — sai no minuto 55
    const mT3 = JSON.stringify((msgs[msgs.length - 1] || {}).card || {}), t3Tot = tot(22, Dm1) + tot(23, Dm1) + [0, 1, 2, 3, 4, 5].reduce((a, h) => a + tot(h, D0), 0);
    check(/13h–14h/.test(mT1) && mT1.indexOf('🏁 **Fechamento do turno T1 (06h–14h) / 班次结束**\\n📦 **' + cF.feishuN_(t1Tot) + '**') >= 0 &&
      /05h–06h/.test(mT3) && mT3.indexOf('Fechamento do turno T3 (22h–06h) / 班次结束**\\n📦 **' + cF.feishuN_(t3Tot) + '**') >= 0,
      'Bot do Feishu: no fim do turno, o total do turno (T1 às 14h; T3 das 22h do dia anterior às 06h)', {t1Tot, t3Tot});
    reply = {code: 19021, msg: 'sign match fail or timestamp is not within one hour from current time'};
    const bad = cF.testarFeishu(), bad1 = cF.feishuSorterTick_(at(15, 6)), bad2 = cF.feishuSorterTick_(at(15, 7)), bad3 = cF.feishuSorterTick_(at(15, 8));
    const bad4 = cF.feishuSorterTick_(at(15, 9));
    check(bad.ok === false && /assinatura não confere/.test(bad.erro) && bad1.ok === false && bad2.ok === false && bad3.ok === false && bad4 === null &&
      cF.__state.props.FEISHU_ULTIMA === DS + ' 14' && cF.allTabRows_('LOG').some(r => /Bot do Feishu \(.* tentativa 3\)/.test(String(r[4]))),
      'Bot do Feishu: recusa com dica (assinatura) e no máximo 3 tentativas por hora (aviso no LOG)', {bad, bad1, ultima: cF.__state.props.FEISHU_ULTIMA});
    reply = {code: 0, msg: 'success'};
    // Sem acesso ao sorter: UM aviso no grupo (não cartões com zero a cada hora); quando volta, o cartão diz que voltou.
    longe = true;
    const n0 = msgs.length;
    [6, 7, 8].forEach(mi => cF.feishuSorterTick_(at(16, mi)));
    [6, 7, 8].forEach(mi => cF.feishuSorterTick_(at(17, mi)));
    const avisos = msgs.slice(n0);
    longe = false;
    cF.feishuSorterTick_(at(18, 6));
    const back = JSON.stringify((msgs[msgs.length - 1] || {}).card || {});
    check(avisos.length === 1 && /sem acesso ao sorter/.test(avisos[0].card.header.title.content) && /O acesso ao sorter voltou/.test(back) && /17h–18h/.test(back) &&
      !cF.__state.props.FEISHU_FALHA, 'Bot do Feishu: sem acesso ao sorter, um aviso só; quando volta, segue com a hora', {avisos: avisos.length});
    // V4.23.8 (pedido "quando o sorter não produzir nada, deixar zerado"): hora sem produção sai ZERADA (espera só até o minuto 15,
    // caso o site ainda feche a hora): os dois sorters com 0, sem lista de balanças nem número de outro período.
    const nV = msgs.length, w1 = cF.feishuSorterTick_(at(4, 7)), w2 = cF.feishuSorterTick_(at(4, 9)), w3 = cF.feishuSorterTick_(at(4, 13)),
      w5 = cF.feishuSorterTick_(at(4, 16)), w4 = cF.feishuSorterTick_(at(4, 56));
    const zc = JSON.stringify((msgs[nV] || {}).card || {});
    check(w1 && w1.aguardando && w2 === null && w3 && w3.aguardando && w5 && w5.ok && w4 === null && msgs.length === nV + 1 &&
      /03h–04h/.test(msgs[nV].card.header.title.content) && zc.indexOf('📦 **0** volumes (Sorter A 0 · Sorter B 0)') >= 0 &&
      /Sem produção nesta hora/.test(zc) && zc.indexOf('Todas as balanças · Sorter A / 所有供包台** — 03h–04h: **0** (sem produção nesta hora') >= 0 &&
      zc.indexOf('Todas as balanças · Sorter B / 所有供包台** — 03h–04h: **0**') >= 0 && !/供包台01: \*\*/.test(zc) && !/fields/.test(zc),
      'Bot do Feishu: hora sem produção sai zerada (Sorter A 0 · Sorter B 0, sem números de outro período), no máximo no minuto 15', {w1, w2, w3, w5, w4, zc: zc.slice(0, 400)});
    const ok = cF.testarFeishu(), js = JSON.stringify(ok);
    check(ok.ok && /Mensagem enviada/.test(ok.enviado) && ok.numeros.maisProcessaram.length === 3 && ok.numeros.menosProcessaram.length === 3 &&
      /:00:00 → .*:59:59$/.test(ok.periodo) && js.indexOf('teste-falso') < 0 && js.indexOf(SEG) < 0,
      'testarFeishu: manda a última hora e mostra o período e os números, sem o webhook nem o segredo', ok);
    delete cF.__state.props.FEISHU_WEBHOOK;
    const nMsgs = msgs.length;
    check(cF.feishuSorterTick_(at(19, 10)) === null && msgs.length === nMsgs && cF.testarFeishu().ok === false, 'Bot do Feishu: sem webhook, nada é enviado');
  }
  // V4.23.8: o bot mostra exatamente o que o site mostra na janela da hora — site zerado (nenhuma linha ou linha com nulos) = cartão
  // zerado, sem buscar números de outra consulta; e um sorter parado na hora aparece com 0 enquanto o outro mostra a produção.
  ['janelaVazia', 'janelaNula', 'paradoB'].forEach(modoJ => {
    const msgs = [], fo = {modo: 'xadmin'};
    if (modoJ === 'paradoB') fo.parado = {B: [13]}; else fo[modoJ] = true;
    const siteV = createFakeSorter(fo), jmsV = fakeJms({});
    const cV = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', FEISHU_WEBHOOK: 'https://open.feishu.cn/open-apis/bot/v2/hook/teste-v'},
    jms: (url, req, state) => url.indexOf('https://open.feishu.cn/') === 0 ? (msgs.push(JSON.parse(req.payload)), {getResponseCode: () => 200, getContentText: () => '{"code":0}'})
      : /^http:\/\/sorter\.falso/.test(url) ? siteV.fetchMock(url, req) : jmsV(url, req, state), quiet: true});
    cV.setupProject();
    const r = cV.testarFeishu(DS + ' 13'), txt = JSON.stringify((msgs[0] || {}).card || {});
    if (modoJ === 'paradoB') {
      const a13 = hourRow('A', DS, 0, 13).sorter_sorttotal;
      check(r.ok && txt.indexOf('📦 **' + cV.feishuN_(a13) + '** volumes (Sorter A ' + cV.feishuN_(a13) + ' · Sorter B 0)') >= 0 &&
        txt.indexOf('Todas as balanças · Sorter B / 所有供包台** — 13h–14h: **0** (sem produção nesta hora') >= 0 &&
        txt.indexOf('Balança 01 / 供包台01: **' + cV.feishuN_(hourRow('A', DS, 1, 13).sorter_sorttotal) + '**') >= 0 && !/Sorter B · Balança/.test(txt),
        'Bot do Feishu: o Sorter B parado na hora aparece com 0 (sem números de antes); o Sorter A com a produção da hora', txt.slice(0, 500));
    } else {
      check(r.ok && txt.indexOf('📦 **0** volumes (Sorter A 0 · Sorter B 0)') >= 0 && /Sem produção nesta hora/.test(txt) &&
        txt.indexOf('Fechamento do turno T1 (06h–14h) / 班次结束**\\n📦 **0**') >= 0 && !/供包台01: \*\*/.test(txt) && !cV.__state.props.FEISHU_ULTIMA,
        'Bot do Feishu: site zerado na janela (' + modoJ + ') = cartão zerado, sem buscar números de outra consulta', {r, txt: txt.slice(0, 500)});
    }
  });
  // V4.23.9 (pedido "adicionar o bot em outro grupo que mostre os mesmos valores"): até 5 grupos, um webhook (e segredo) por grupo;
  // a mesma mensagem vai para todos; numa nova tentativa, só para os que faltaram (sem repetir no grupo que já recebeu).
  {
    const sent = [];
    let falha2 = 1;
    const siteG = createFakeSorter({modo: 'xadmin'}), jmsG = fakeJms({});
    const cG = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', FEISHU_WEBHOOK: 'https://open.feishu.cn/open-apis/bot/v2/hook/g1',
      FEISHU_WEBHOOK_2: 'https://open.feishu.cn/open-apis/bot/v2/hook/g2', FEISHU_SEGREDO_2: 'seg2'},
    jms: (url, req, state) => {
      if (url.indexOf('https://open.feishu.cn/') === 0) {
        const g = url.slice(-2);
        let body = {code: 0, msg: 'success'};
        if (g === 'g2' && falha2 > 0) { falha2--; body = {code: 9499, msg: 'Bad Request'}; }
        sent.push({g, p: JSON.parse(req.payload)});
        return {getResponseCode: () => 200, getContentText: () => JSON.stringify(body)};
      }
      return /^http:\/\/sorter\.falso/.test(url) ? siteG.fetchMock(url, req) : jmsG(url, req, state);
    }, quiet: true});
    cG.setupProject();
    const at = (h, m) => Date.parse(DS + 'T' + String(h + 3).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00Z');
    const g1 = cG.feishuSorterTick_(at(12, 7)), g2 = cG.feishuSorterTick_(at(12, 8)), g3 = cG.feishuSorterTick_(at(12, 9));
    const s1 = sent.filter(x => x.g === 'g1'), s2 = sent.filter(x => x.g === 'g2'), last2 = (s2[s2.length - 1] || {}).p || {};
    const sig2 = require('crypto').createHmac('sha256', last2.timestamp + '\n' + 'seg2').update('').digest('base64');
    check(g1 && g1.ok === false && /Grupo 2: o Feishu recusou/.test(g1.erro) && g2 && g2.ok && g3 === null && s1.length === 1 && s2.length === 2 &&
      !s1[0].p.sign && last2.sign === sig2 && JSON.stringify(s1[0].p.card) === JSON.stringify(last2.card),
      'Bot do Feishu: a mesma mensagem nos 2 grupos (cada um com o seu segredo); a nova tentativa manda só para o grupo que faltou',
      {g1, g2, g3, s1: s1.length, s2: s2.length});
    const n0 = sent.length, tg2 = cG.testarFeishu('', 2), tAll = cG.testarFeishu(''), tg3 = cG.testarFeishu('', 3);
    const after = sent.slice(n0).map(x => x.g);
    check(tg2.ok && /grupo\(s\) 2:/.test(tg2.enviado) && tAll.ok && /grupo\(s\) 1, 2:/.test(tAll.enviado) && after.join(',') === 'g2,g1,g2' &&
      tg3.ok === false && /grupo 3 não tem webhook/.test(tg3.erro) && tAll.gruposLigados.join('|') === 'Grupo 1 (sem segredo)|Grupo 2 (com segredo)' &&
      !/hook\/g[12]|seg2/.test(JSON.stringify([tg2, tAll])),
      'testarFeishu: um grupo (o do botão) ou todos; grupo sem webhook avisa; sem mostrar webhook nem segredo', {tg2, after});
  }
  // V4.32 (pedido "bot que mostra a hora mais produzida, a balança que teve maior número no turno correspondente; solta os dados no
  // grupo principal no final do turno; também a quantidade total produzida no sorter pelo turno"): bot à parte (FEISHU_TURNO_WEBHOOK).
  {
    const sent = [];
    const siteT = createFakeSorter({modo: 'xadmin'}), jmsT = fakeJms({});
    const HOOK_T = 'https://open.feishu.cn/open-apis/bot/v2/hook/principal-falso', SEG_T = 'segredo-turno';
    const cT = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', FEISHU_TURNO_WEBHOOK: HOOK_T, FEISHU_TURNO_SEGREDO: SEG_T},
    jms: (url, req, state) => {
      if (url.indexOf('https://open.feishu.cn/') === 0) {
        sent.push({url, p: JSON.parse(req.payload)});
        return {getResponseCode: () => 200, getContentText: () => '{"code":0,"msg":"success"}'};
      }
      return /^http:\/\/sorter\.falso/.test(url) ? siteT.fetchMock(url, req) : jmsT(url, req, state);
    }, quiet: true});
    cT.setupProject();
    const at = (h, m, d) => Date.parse((d || DS) + 'T' + String(h + 3).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00Z');  // São Paulo = UTC-3
    const tot = (h, d) => ['A', 'B'].reduce((a, dv) => a + ((hourRow(dv, d || DS, 0, h) || {}).sorter_sorttotal || 0), 0);
    const Dm1 = new Date(Date.parse(DS + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    // Números esperados do T1 (06h–14h de DS): total, a hora mais produzida e a balança com o maior número no turno.
    // V4.32.1: as 3 horas e as 3 balanças que mais produziram (empate: a hora que veio antes; a balança de menor número, A antes do B).
    const turnoEsperado = hs => {
      const total = hs.reduce((a, x) => a + tot(x.h, x.d), 0);
      const tops = hs.map((x, i) => ({h: x.h, q: tot(x.h, x.d), i})).filter(o => o.q > 0).sort((a, b) => b.q - a.q || a.i - b.i).slice(0, 3);
      const bal = [];
      ['A', 'B'].forEach(dv => { for (let n = 1; n <= 12; n++) bal.push({name: 'Sorter ' + dv + ' · Balança ' + String(n).padStart(2, '0'), n,
        q: hs.reduce((a, x) => a + ((hourRow(dv, x.d, n, x.h) || {}).sorter_sorttotal || 0), 0)}); });
      bal.sort((a, b) => b.q - a.q || (a.name < b.name ? -1 : 1));
      return {total, top: tops[0], tops, bal: bal[0], bals: bal.slice(0, 3)};
    };
    const hT1 = [6, 7, 8, 9, 10, 11, 12, 13].map(h => ({h, d: DS})), e1 = turnoEsperado(hT1);
    const hh = h => String(h).padStart(2, '0') + 'h–' + String((h + 1) % 24).padStart(2, '0') + 'h';
    const pctTxt = q => ' (' + String(Math.round(q / e1.total * 1000) / 10).replace('.', ',') + '%)';
    // V4.32.1 (pedido "mudar o horário de envio para a hora exata"): sai às 14:00, não às 14:05.
    const n13 = cT.feishuTurnoTick_(at(13, 7)), n14a = cT.feishuTurnoTick_(at(13, 59)), hourly = cT.feishuSorterTick_(at(14, 0));
    const s14 = cT.feishuTurnoTick_(at(14, 0)), s14b = cT.feishuTurnoTick_(at(14, 30));
    const m1 = (sent[0] || {}).p || {}, t1 = JSON.stringify(m1.card || {});
    const sign = require('crypto').createHmac('sha256', m1.timestamp + '\n' + SEG_T).update('').digest('base64');
    const fields = ((m1.card || {}).elements || []).filter(e => e.fields).map(e => e.fields.map(f => f.text.content))[0] || [];
    check(n13 === null && n14a === null && hourly === null && s14 && s14.ok && s14b === null && sent.length === 1 && sent[0].url === HOOK_T && m1.sign === sign &&
      /Fechamento do turno T1 \(06h–14h\)/.test(m1.card.header.title.content) &&
      t1.indexOf('📦 **Total produzido no turno / 班次总产量**\\n**' + cT.feishuN_(e1.total) + '** volumes (Sorter A ') >= 0 &&
      t1.indexOf('⏰ **3 horários mais produzidos / 产量最高的3个时段** (% do turno / 占班次)\\n🥇 **' + hh(e1.top.h) + '**') >= 0 &&
      e1.tops.length === 3 && e1.tops.every((o, i) => t1.indexOf(['🥇', '🥈', '🥉'][i] + ' **' + hh(o.h) + '**: **' + cT.feishuN_(o.q) + '** volumes' + pctTxt(o.q) + ' · Sorter A ') >= 0) &&
      t1.indexOf('🏆 **3 balanças mais produzidas no turno / 班次供包量最多的3个供包台** (% do turno / 占班次)\\n🥇 ' + e1.bal.name + ' / 供包台' + String(e1.bal.n).padStart(2, '0') +
        ': **' + cT.feishuN_(e1.bal.q) + '**' + pctTxt(e1.bal.q)) >= 0 &&
      e1.bals.every((b, i) => t1.indexOf(['🥇', '🥈', '🥉'][i] + ' ' + b.name + ' / 供包台' + String(b.n).padStart(2, '0') + ': **' + cT.feishuN_(b.q) + '**') >= 0) &&
      fields.length === 8 && fields.every((f, i) => f.replace(/^(🥇|🥈|🥉) /, '') === hh(6 + i) + ': **' + cT.feishuN_(tot(6 + i)) + '**') &&
      fields.filter(f => /^(🥇|🥈|🥉) /.test(f)).length === 3 && e1.tops.every((o, i) => fields[o.h - 6].indexOf(['🥇', '🥈', '🥉'][i] + ' ') === 0) &&
      t1.indexOf('06:00 às') >= 0 && t1.indexOf('13:59') >= 0,
      'Bot do fechamento do turno: às 14:00 (hora exata), no grupo principal (com assinatura), o total do T1, os 3 horários e as 3 balanças mais produzidas e cada hora',
      {n13, n14a, s14, s14b, e1, t1: t1.slice(0, 900)});
    // T3 (22h de ontem → 06h): a última hora (05h–06h) zerada no simulado — espera até o minuto 15 e manda como está.
    const hT3 = [{h: 22, d: Dm1}, {h: 23, d: Dm1}].concat([0, 1, 2, 3, 4, 5].map(h => ({h, d: DS}))), e3 = turnoEsperado(hT3);
    const n0 = sent.length, w1 = cT.feishuTurnoTick_(at(6, 0)), w2 = cT.feishuTurnoTick_(at(6, 3)), w3 = cT.feishuTurnoTick_(at(6, 16));
    const t3 = JSON.stringify(((sent[n0] || {}).p || {}).card || {});
    check(w1 && w1.aguardando && w2 === null && w3 && w3.ok && sent.length === n0 + 1 && /Fechamento do turno T3 \(22h–06h\)/.test(t3) &&
      t3.indexOf('**' + cT.feishuN_(e3.total) + '** volumes') >= 0 && t3.indexOf('🥇 **' + hh(e3.top.h) + '**: **' + cT.feishuN_(e3.top.q) + '**') >= 0 &&
      t3.indexOf('🥇 ' + e3.bal.name + ' / 供包台') >= 0 && t3.indexOf('22h–23h: **') >= 0 && t3.indexOf('05h–06h: 0') >= 0 &&
      t3.indexOf(Dm1.slice(8, 10) + '/' + Dm1.slice(5, 7) + ' 22:00 às ' + DS.slice(8, 10) + '/' + DS.slice(5, 7) + ' 05:59') >= 0,
      'Bot do fechamento do turno: T3 das 22h de ontem às 06h; última hora ainda zerada espera até o minuto 15', {w1, w2, w3, e3, t3: t3.slice(0, 600)});
    // Teste pela tela (um turno escolhido), sem mostrar o webhook nem o segredo; turno inválido; sem webhook nada sai.
    const tt = cT.testarFeishuTurno(DS + ' T2'), bad = cT.testarFeishuTurno('T9'), js = JSON.stringify(tt);
    const e2 = turnoEsperado([14, 15, 16, 17, 18, 19, 20, 21].map(h => ({h, d: DS})));
    check(tt.ok && /turno T2 \(14h–22h\) de /.test(tt.enviado) && tt.numeros.totalDoTurno === e2.total &&
      tt.numeros.horasMaisProduzidas.join('|') === e2.tops.map(o => hh(o.h) + ': ' + o.q).join('|') &&
      tt.numeros.balancasMaisProduzidas.join('|') === e2.bals.map(b => b.name.replace('Balança 0', 'Balança ') + ': ' + b.q).join('|') &&
      tt.numeros.porHora.length === 8 && js.indexOf('principal-falso') < 0 && js.indexOf(SEG_T) < 0 && bad.ok === false && /Turno inválido/.test(bad.erro),
      'testarFeishuTurno: manda o turno escolhido e mostra os números, sem o webhook nem o segredo', {tt, bad});
    delete cT.__state.props.FEISHU_TURNO_WEBHOOK;
    const nS = sent.length;
    check(cT.feishuTurnoTick_(at(22, 7)) === null && sent.length === nS && cT.testarFeishuTurno().ok === false,
      'Bot do fechamento do turno: sem webhook, nada é enviado');
  }
  // Os dois bots ligados: às 14:07 o de hora em hora (13h–14h, com o fechamento) vai para o grupo dele e o do turno para o grupo principal.
  {
    const sent = [];
    const siteB = createFakeSorter({modo: 'xadmin'}), jmsB = fakeJms({});
    const cB = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home', FEISHU_WEBHOOK: 'https://open.feishu.cn/open-apis/bot/v2/hook/hora', FEISHU_TURNO_WEBHOOK: 'https://open.feishu.cn/open-apis/bot/v2/hook/turno',
      FEISHU_MINUTO: '0', FEISHU_TURNO_MINUTO: '5'},
    jms: (url, req, state) => url.indexOf('https://open.feishu.cn/') === 0 ? (sent.push({g: url.split('/').pop(), p: JSON.parse(req.payload)}),
      {getResponseCode: () => 200, getContentText: () => '{"code":0}'}) : /^http:\/\/sorter\.falso/.test(url) ? siteB.fetchMock(url, req) : jmsB(url, req, state), quiet: true});
    cB.setupProject();
    const at = (h, m) => Date.parse(DS + 'T' + String(h + 3).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00Z');
    // FEISHU_MINUTO "0" (o de hora em hora na hora exata) e FEISHU_TURNO_MINUTO "5" (o do turno 5 minutos depois).
    const a = cB.feishuSorterTick_(at(14, 0)), b0 = cB.feishuTurnoTick_(at(14, 0)), b = cB.feishuTurnoTick_(at(14, 5));
    const msgOf = g => JSON.stringify((sent.filter(x => x.g === g)[0] || {}).p || {});
    check(a && a.ok && b0 === null && b && b.ok && sent.length === 2 && /13h–14h/.test(msgOf('hora')) && /Fechamento do turno T1/.test(msgOf('turno')) &&
      /3 horários mais produzidos/.test(msgOf('turno')) && !/3 horários mais produzidos/.test(msgOf('hora')),
      'Os dois bots: o de hora em hora no grupo dele e o fechamento do turno no grupo principal; minuto de cada um configurável (0 vale)',
      {a, b0, b, grupos: sent.map(x => x.g)});
  }
  // V4.34 (pedido "dashboard que mostre o resultado de premiação … medir a meta por balanças, de uma em uma hora … puxar
  // diretamente do sorter"): quantidade alimentada por balança e hora no dia de trabalho (06h → 06h), direto do site.
  {
    const feedP = (dv, d, n, h) => {
      if (h === 12 && n === 4) return null;  // pausa: hora sem produção não entra na média
      const s = (n * 7919 + h * 104729 + (dv === 'A' ? 17 : 3) * 1299709 + Number(d.slice(8, 10)) * 31) % 1000;
      return Math.round(1650 + (n % 5) * 110 + (dv === 'A' ? 60 : 0) + (s - 500) * 0.95);
    };
    const siteP = createFakeSorter({modo: 'xadmin', feed: feedP}), jmsP = fakeJms({});
    const cP = createContext({props: {DATA_START_DATE: DS, MODO_ATUALIZACAO: 'continuo', ATUALIZACAO_MIN: '60', PAINEIS: 'sorter_flow',
      SORTER_URL: 'http://sorter.falso/home'},
    jms: (url, req, state) => (/^http:\/\/sorter\.falso/.test(url) ? siteP.fetchMock(url, req) : jmsP(url, req, state)), quiet: true});
    cP.setupProject();
    const D1 = new Date(Date.parse(DS + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
    const HORAS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
    const turnoDe = h => (h >= 6 && h < 14 ? 'T1' : h >= 14 && h < 22 ? 'T2' : 'T3');
    // O esperado, calculado aqui com a mesma regra: média = total ÷ horas com produção; top 3 com média ≥ 1.800; maior hora ≥ 2.400.
    const esp = {};
    ['T1', 'T2', 'T3'].forEach(t => {
      const bal = [], horas = [];
      ['A', 'B'].forEach(dv => { for (let n = 1; n <= 12; n++) {
        const nome = 'Sorter ' + dv + ' · Balança ' + String(n).padStart(2, '0');
        const vs = HORAS.filter(h => turnoDe(h) === t).map(h => ({h, q: feedP(dv, h >= 6 ? DS : D1, n, h) || 0})).filter(x => x.q > 0);
        vs.forEach(x => { if (x.q >= 2400) horas.push({nome, hora: x.h, qtd: x.q}); });
        if (vs.length) bal.push({nome, media: Math.round(vs.reduce((a, x) => a + x.q, 0) / vs.length * 10) / 10, total: vs.reduce((a, x) => a + x.q, 0), horas: vs.length});
      } });
      bal.sort((a, b) => b.media - a.media || b.total - a.total || (a.nome < b.nome ? -1 : 1));
      horas.sort((a, b) => b.qtd - a.qtd || HORAS.indexOf(a.hora) - HORAS.indexOf(b.hora) || (a.nome < b.nome ? -1 : 1));
      esp[t] = {top3: bal.filter(x => x.media >= 1800).slice(0, 3), hora: horas[0] || null, n: bal.length, todas: bal};
    });
    const r = cP.getSorterAwards(DS), nLog = siteP.log.length, r2 = cP.getSorterAwards(DS), nLog2 = siteP.log.length, r3 = cP.getSorterAwards(DS, true);
    const ok = ['T1', 'T2', 'T3'].every(t => JSON.stringify(r.turnos[t].top3.map(x => [x.nome, x.media])) === JSON.stringify(esp[t].top3.map(x => [x.nome, x.media])) &&
      JSON.stringify(r.turnos[t].campeaoHora) === JSON.stringify(esp[t].hora) && r.turnos[t].balancas === esp[t].n);
    const a04 = r.balancas.filter(b => b.nome === 'Sorter A · Balança 04')[0] || {};
    // V4.34.2: campeão geral = quem mais produziu no turno (total), entre todas as balanças de T1, T2 e T3 (sem média).
    const geralEsp = [].concat(...['T1', 'T2', 'T3'].map(t => esp[t].todas.map(x => Object.assign({turno: t}, x))))
      .sort((a, b) => b.total - a.total || a.horas - b.horas || (a.nome < b.nome ? -1 : 1))[0];
    check(ok && r.data === DS && r.fechado === true && r.balancas.length === 24 && a04.horas[HORAS.indexOf(12)] === 0 &&
      a04.horas[HORAS.indexOf(0)] === feedP('A', D1, 4, 0) && r.campeaoGeral && r.campeaoGeral.nome === geralEsp.nome && r.campeaoGeral.turno === geralEsp.turno && r.campeaoGeral.total === geralEsp.total &&
      r.turnos.T1.top3.every(x => x.faixa === (x.media >= 2400 ? 'excepcional' : x.media >= 2200 ? 'excelente' : x.media >= 2000 ? 'bom' : 'atingiu')) &&
      nLog2 === nLog && siteP.log.length > nLog2 && r3.data === DS,
      'V4.34 Premiação: direto do site, por balança e hora (06h → 06h, T3 até 06h do dia seguinte); top 3 por turno pela média (≥ 1.800), maior hora ≥ 2.400, campeão geral; memória e "ler de novo"',
      {T1: r.turnos.T1.top3, esp: esp.T1, hora: r.turnos.T1.campeaoHora, geral: r.campeaoGeral});
    check(['T1', 'T2', 'T3'].every(t => r.turnos[t].outrosNaMeta.length === Math.max(0, r.turnos[t].naMeta - 3) &&
      r.turnos[t].outrosNaMeta.every(x => x.media >= 1800 && x.media <= (r.turnos[t].top3[2] || {media: Infinity}).media)),
      'V4.34.1 Premiação: "também na meta" = as outras balanças com média ≥ 1.800 (do 4º em diante)', r.turnos.T1.outrosNaMeta);
    check(['T1', 'T2', 'T3'].every(t => { const rk = r.turnos[t].ranking;
      return rk.length === r.turnos[t].balancas && rk.every((x, i) => !i || rk[i - 1].media >= x.media) &&
        JSON.stringify(rk.slice(0, 3).filter(x => x.media >= 1800).map(x => x.nome)) === JSON.stringify(r.turnos[t].top3.map(x => x.nome)) &&
        rk.filter(x => x.media >= 1800).length === r.turnos[t].naMeta; }) &&
      (() => { const x = r.turnos.T1.ranking.filter(b => b.nome === 'Sorter A · Balança 04')[0];
        const vs = [6, 7, 8, 9, 10, 11, 12, 13].map(h => feedP('A', DS, 4, h) || 0).filter(q => q > 0);
        return x && x.horas === vs.length && x.horas2000 === vs.filter(q => q >= 2000).length && x.horas2400 === vs.filter(q => q >= 2400).length &&
          x.horasNaMeta === vs.filter(q => q >= 1800).length; })(),
      'V4.34.2 Premiação: ranking de todas as balanças do turno pela média, com as horas ≥ 1.800 / ≥ 2.000 / ≥ 2.400', r.turnos.T1.ranking.slice(0, 4));
    // Regra pura: hora parada fora da média; ninguém com 2.400; menos de 3 na meta (os mais perto, para mostrar quanto faltou).
    const sl = [];
    [6, 7, 8].forEach(h => sl.push({sorter: 'Sorter A', n: 1, hour: h, qty: h === 8 ? 0 : 1900}));
    [6, 7, 8].forEach(h => sl.push({sorter: 'Sorter A', n: 2, hour: h, qty: 1700}));
    [6, 7].forEach(h => sl.push({sorter: 'Sorter B', n: 3, hour: h, qty: 2399}));
    const pf = cP.sorterPremioFrom_(DS, sl);
    check(pf.turnos.T1.top3.map(x => x.nome + ' ' + x.media).join('|') === 'Sorter B · Balança 03 2399|Sorter A · Balança 01 1900' &&
      pf.turnos.T1.top3[0].faixa === 'excelente' && pf.turnos.T1.campeaoHora === null && pf.turnos.T1.melhorHora.qtd === 2399 &&
      pf.turnos.T1.perto.map(x => x.nome).join() === 'Sorter A · Balança 02' && pf.turnos.T2.top3.length === 0 && pf.campeaoGeral.nome === 'Sorter A · Balança 02' && pf.campeaoGeral.total === 5100 && pf.turnos.T1.maisProduziu.nome === 'Sorter A · Balança 02' &&
      pf.contagem.excelente === 2 && pf.contagem.atingiu === 2 && pf.contagem.nao === 3,
      'V4.34 Premiação: hora parada fora da média, sem campeão da hora abaixo de 2.400, os mais perto da meta e a contagem por classificação; ' +
      'V4.34.2: o campeão geral é quem mais produziu (A-02: 5.100 pacotes com média 1.700), não a melhor média', {T1: pf.turnos.T1, geral: pf.campeaoGeral});
  }
  // Sem nenhum painel do JMS, o AuthToken não é exigido; com o JMS, continua exigido.
  check((() => { try { cS.validateJmsAuth_(); return true; } catch (e) { return false; } })() &&
    (() => { try { createContext({props: {}, jms: fakeJms({}), quiet: true}).validateJmsAuth_(); return false; } catch (e) { return true; } })(),
    'AuthToken exigido só quando algum painel usa o JMS');
}

// V4.24 (pedido): Triagem Errada na meta com a taxa MENOR OU IGUAL a 0,50% (0,50% está na meta), comparando com 2 casas como na tela;
// gráficos dois por linha no painel principal (Lotes e Produção do Sorter continuam um por linha).
{
  const cM = createContext({props: {}, jms: fakeJms({}), quiet: true});
  const gS = cM.getIndicatorConfig_('sorting_error').goal, gW = cM.getIndicatorConfig_('wrong_send').goal, met = (r, g) => cM.JTCore_.goalMet(r, g);
  // V4.38.1 (pedido): Envio Errado e Falta de bipagem (recebimento e expedição) na meta ATÉ 1% (1,00% está na meta; 1,01% fora).
  const gR = cM.getIndicatorConfig_('missing_receipt').goal, gD = cM.getIndicatorConfig_('missing_dispatch').goal;
  check(met(0.50, gS) === true && met(0.504, gS) === true && met(0.49, gS) === true && met(0.51, gS) === false && met(0.6, gS) === false &&
    [gW, gR, gD].every(g => met(1.00, g) === true && met(1.004, g) === true && met(0.99, g) === true && met(1.01, g) === false && met(1.2, g) === false && g.strict === false),
    'Triagem Errada: 0,50% está na meta (≤ 0,50%, com 2 casas: 0,504% = 0,50%); 0,51% fora; Envio Errado e Falta de bipagem: até 1,00% na meta, 1,01% fora',
    {a: met(0.50, gS), b: met(0.504, gS), c: met(0.51, gS)});
  const catM = cM.getAppBootstrap().catalog || [], cfgTxt = require('fs').readFileSync(require('path').join(__dirname, '..', 'Config.gs'), 'utf8');
  check(catM.length && catM.every(x => x.chartsFull === (x.key === 'lot_flow' || x.key === 'sorter_flow')) &&
    (cfgTxt.match(/^\s*chartsFull: true,/gm) || []).length === 2,
    'gráficos dois por linha no painel principal; Lotes e Produção do Sorter com chartsFull (um por linha)', catM.map(x => [x.key, x.chartsFull]));
}

// ---------- V4.25.4 (pedido "os dados não estão batendo com o JMS"): Triagem Errada e Falta de Bipagem com 9.140 no JMS e 8.140 no
// painel — o JMS pagina a lista sem ordem fixa e devolveu uma página de 1.000 repetida no lugar de outra; o robô conferia o total
// BRUTO (9.140 recebidos = 9.140 do JMS) e o dia ficava "completo" com 8.140 remessas diferentes. ----------
{
  const DT = '2026-09-19', N = 9140;
  const hora = (date, i) => {
    // 40% das remessas entre 14h e 15h (pico: a fatia do pico é dividida de novo até caber numa página).
    const h = i % 10 < 4 ? 14 : (i * 7) % 24;
    return date + ' ' + String(h).padStart(2, '0') + ':' + String((i * 13) % 60).padStart(2, '0') + ':' + String((i * 31) % 60).padStart(2, '0');
  };
  const bigDay = date => {
    const o = {}; o[date] = makeDay(date, 5);
    o[date].md = Array.from({length: N}, (_, i) => ({billcode: 'TST' + String(i).padStart(9, '0'), threeSegmentCode: 'SP,977-00,000',
      unloadArriveTime: hora(date, i), unloadPackageEmp: 'OPERADOR FICTICIO 01', customerName: 'CLIENTE TESTE', arriveOrder: 'TESTE-1', nextStop: 'SP BRE'}));
    o[date].se = Array.from({length: N}, (_, i) => ({billcode: 'TSTE' + String(i).padStart(9, '0'), dt: date, orderFirstCode: 'SP', orderSecondCode: '402-03',
      packageNo: 'BR1043', scanuser: 'OPERADOR FICTICIO 02', baggingNetworkName: 'SP GRU', transferCenterNextName: 'DC GRU-SP', transferCenterSendTime: hora(date, i),
      orderSourceName: 'CLIENTE TESTE', wrongType: '末端人为错分一错扫|Erro humano de triagem Last Mile — bipe incorreto'}));
    return o;
  };
  const runD = (opts, props, date) => {
    const d = date || DT, c = freshCtx(bigDay(d), opts, Object.assign({DATA_START_DATE: d}, props || {}));
    c.queueHistory(d, d, true);
    runAll(c);
    const r = k => ({rows: c.getArchivedRange_(k, d, d).rows.length, st: c.getDayStatus_(k, d)});
    return {c, md: r('missing_dispatch'), se: r('sorting_error')};
  };
  const isMd = f => /center_missscan_next_detail/.test(f.url) && f.payload.detailType === 'billcodeOut';
  const isSe = f => /center_error_rate_new_detail/.test(f.url);
  // (a) O caso do print: a página 5 volta repetida (a 4 de novo) toda vez. Com fatias de uma página não há página 2 em diante.
  const a = runD({repeatPage: {page: 5}});
  const fa = a.c.__state.fetches.filter(isMd), fs = a.c.__state.fetches.filter(isSe);
  check(a.md.rows === N && a.md.st.details === 'COMPLETE' && a.md.st.savedRows === N && a.se.rows === N && a.se.st.details === 'COMPLETE' &&
    fa.every(f => f.payload.current === 1) && fs.every(f => f.payload.current === 1) && fa.length < 90 && fs.length < 90 && !a.c.__state.repeated,
    'V4.25.4: JMS repetindo uma página (9.140 no JMS) — Falta de Bipagem e Triagem Errada gravam as 9.140, em fatias de horário de uma página (sem paginação)',
    {md: a.md, se: a.se, consultas: [fa.length, fs.length]});
  const md = a.c.getDashboardData('missing_dispatch', {from: DT, to: DT});
  check(md.meta.rowsLoaded === N && md.meta.shortDays.length === 0 && md.meta.archive.fullyLoaded, 'V4.25.4: o painel mostra as 9.140 (o número dos erros do JMS)', md.meta.rowsLoaded);
  // (b) Antes: mesmo JMS, só com paginação (JMS_PAGINAR) e conferência pelo total bruto, ficava com 8.140 e "completo".
  //     Agora a conferência é pelos registros DIFERENTES: as páginas são baixadas de novo, uma por vez e com outros cortes.
  const b = runD({repeatPage: {page: 5}}, {JMS_PAGINAR: '1'});
  const logB = b.c.allTabRows_('LOG').map(r => String(r[4]));
  check(b.md.rows === N && b.md.st.details === 'COMPLETE' && b.se.rows === N && b.se.st.details === 'COMPLETE' && b.c.__state.repeated > 0 &&
    logB.some(t => /repetiu registros entre as páginas da lista \(8140 diferentes de 9140 recebidos/.test(t)),
    'V4.25.4: só com paginação — 8.140 diferentes de 9.140 é percebido e as páginas baixadas de novo recuperam as 1.000 (antes: "completo" com 8.140)',
    {md: b.md, se: b.se});
  // (c) Paginação e uma falha que nunca se resolve (a última página sempre repetida, em qualquer tamanho): grava o que veio,
  //     sem dizer "completo", e o painel avisa quantas faltam.
  const c = runD({repeatPage: {page: 'last'}, ignoreTime: true});
  const shortC = c.c.getDashboardData('missing_dispatch', {from: DT, to: DT}).meta.shortDays;
  check(c.md.rows === 9000 && c.md.st.details === 'CHECK_COUNTS' && c.md.st.savedRows === 9000 && c.md.st.expectedRecords === N &&
    c.c.__state.props.JMS_NO_SLICE_MISSING_SCAN === '1' && shortC.length === 1 && shortC[0].saved === 9000 && shortC[0].expected === N,
    'V4.25.4: JMS sem hora e com a última página sempre repetida — grava 9.000, marca "contagem diferente" e o painel avisa (9.000 de 9.140)', {st: c.md.st, shortC});
  // (d) Atualização: dia gravado antes com 8.140 de 9.140 (marcado completo) volta para a fila uma vez e fica com as 9.140.
  const cfx = createContext({props: {}, jms: fakeJms({}), quiet: true}), DG = cfx.addDaysIso_(cfx.isoToday_(), -1);
  const g = runD({repeatPage: {page: 5}}, {}, DG).c;
  const FIELDS = require('vm').runInContext('STORE_FIELDS_', g);
  g.saveDayDataset_('missing_dispatch', DG, g.encodeDayFile_(Array.from({length: 8140}, (_, i) => ({date: DG, shipment: 'TST' + String(i).padStart(9, '0'), shift: 'T1'})), FIELDS), 10, N);
  g.updateDayStatus_('missing_dispatch', DG, {detailsStatus: 'COMPLETE', expectedPages: 10, savedPages: 10, expectedRecords: N, savedRows: N});
  g.__state.props.JMS_NO_SLICE_MISSING_SCAN = '1';
  delete g.__state.props.MIGRATION_V4254;
  const nG = g.migrateToV4254_(), againG = g.migrateToV4254_();
  const slicedAgain = !g.__state.props.JMS_NO_SLICE_MISSING_SCAN;
  runAll(g);
  check(nG === 1 && againG === 0 && slicedAgain && g.getArchivedRange_('missing_dispatch', DG, DG).rows.length === N && g.getDayStatus_('missing_dispatch', DG).details === 'COMPLETE',
    'V4.25.4: uma vez, os dias gravados com menos remessas que o JMS são baixados de novo (fatias testadas de novo) e ficam com as 9.140',
    {nG, againG, st: g.getDayStatus_('missing_dispatch', DG)});
  // (d2) V4.25.5: conferência de hora em hora (não só a atualização, uma vez) e aviso no painel. Dia fechado com a lista menor que
  //      os erros do JMS: o painel diz "baixando de novo"; com a lista gravada há mais de 1 h, volta para a fila sozinho.
  const h = runD({}, {}, DG).c;
  h.saveDayDataset_('missing_dispatch', DG, h.encodeDayFile_(Array.from({length: 8140}, (_, i) => ({date: DG, shipment: 'TST' + String(i).padStart(9, '0'), shift: 'T1'})), FIELDS), 10, N);
  h.updateDayStatus_('missing_dispatch', DG, {detailsStatus: 'COMPLETE', expectedPages: 10, savedPages: 10, expectedRecords: N, savedRows: N});
  const gap0 = h.detailGapDays_('missing_dispatch', DG, DG), fresh = h.healDetailGaps_();
  const view0 = h.getDashboardData('missing_dispatch', {from: DG, to: DG}).meta.detailGap;
  const realFiles = h.dayFilesMap_;
  h.dayFilesMap_ = function (ind, f, t) { const m = realFiles(ind, f, t); Object.keys(m).forEach(d => { m[d].createdAt = '2026-01-01T00:00:00.000Z'; }); return m; };
  const nH = h.healDetailGaps_(), againH = h.healDetailGaps_();
  const view1 = h.getDashboardData('missing_dispatch', {from: DG, to: DG}).meta.detailGap;
  h.dayFilesMap_ = realFiles;
  runAll(h);
  const view2 = h.getDashboardData('missing_dispatch', {from: DG, to: DG}).meta.detailGap;
  check(gap0.length === 1 && gap0[0].saved === 8140 && gap0[0].expected === N && fresh === 0 && view0 && view0.days[0].queued === false &&
    nH === 1 && againH === 0 && view1.days[0].queued === true && view2 === null && h.getArchivedRange_('missing_dispatch', DG, DG).rows.length === N &&
    /healDetailGaps_\(\)/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'Triggers.gs'), 'utf8')),
    'V4.25.5: dia com 8.140 de 9.140 — o painel avisa, a conferência de hora em hora põe na fila (uma vez) e o dia fica com as 9.140',
    {gap0, fresh, view0, nH, againH, view1, view2});
  // Hoje (dia aberto) não entra: a lista acompanha o resumo de hora em hora.
  check(h.detailGapDays_('missing_dispatch', h.isoToday_(), h.isoToday_()).length === 0, 'V4.25.5: hoje fora da conferência (dia ainda aberto no JMS)');
  // (e) Registro igual repetido x mesma remessa com outro bipe: só o igual conta como repetido.
  check(g.recordKey_({billcode: 'TST1', t: '10:00', ROW_ID: 1}) === g.recordKey_({ROW_ID: 7, t: '10:00', billcode: 'TST1'}) &&
    g.recordKey_({billcode: 'TST1', t: '10:00'}) !== g.recordKey_({billcode: 'TST1', t: '10:01'}),
    'V4.25.4: identidade do registro (sem o número da linha; outro horário = outro registro)');
}

// ---------- V4.25.7 (pedido "Avaria: coloco 30 dias e os gráficos não somam o período"): dias do período sem a lista (download com
// erro) ficavam esperando a autocorreção diária (12 h) e os gráficos somavam só os dias com lista ("PARCIAL"). Agora o painel pede
// esses dias na hora em que o período é aberto. ----------
{
  const {makeDamage} = require('./mocks');
  const c0 = createContext({props: {}, jms: fakeJms({}), quiet: true}), hoje = c0.isoToday_(), add = (d, n) => c0.addDaysIso_(d, n);
  const dias = {};
  for (let i = 1; i <= 12; i++) { const d = add(hoje, -i); dias[d] = makeDay(d, 20 + i); Object.assign(dias[d], makeDamage(d, 200 + i)); }
  const corte = add(hoje, -3);
  let falhar = true;
  const cD = createContext({props: Object.assign({}, baseProps, {DATA_START_DATE: add(hoje, -12), PAINEIS: 'damage', REPEDIR_LISTA_MIN: '0'}),
    jms: fakeJms(dias, {intercept: (route, h, body) => falhar && route === 'detailBreakageRateData' && String(body.statisticalStartDate) < corte
      ? [200, {code: 500, msg: 'Erro temporário do JMS (teste)', fail: true, succ: false}] : null}), quiet: true});
  cD.setupProject();
  cD.queueHistory(add(hoje, -12), add(hoje, -1), true);
  for (let k = 0; k < 6; k++) runAll(cD);
  falhar = false;
  const de = add(hoje, -10), ate = add(hoje, -1);
  const r1 = cD.getDashboardData('damage', {from: de, to: ate});
  const pend = cD.pendingJobs_().filter(j => j.type === 'DETAIL_INIT' && j.indicator === 'damage').length;
  runAll(cD);
  const r2 = cD.getDashboardData('damage', {from: de, to: ate});
  const total = Object.keys(dias).filter(d => d >= de && d <= ate).reduce((a, d) => a + dias[d].dm.length, 0);
  check(!r1.meta.archive.fullyLoaded && r1.meta.detailFetch && r1.meta.detailFetch.days === 7 && r1.meta.detailFetch.queued >= 7 && pend >= 7 &&
    r2.meta.archive.fullyLoaded && !r2.meta.detailFetch && r2.meta.rowsLoaded === total,
    'V4.25.7: Avaria com 7 de 10 dias sem a lista (erro do JMS) — ao abrir o período, os 7 dias vão para a fila e o painel fica com o período inteiro',
    {f1: r1.meta.detailFetch, pend, linhas: [r1.meta.rowsLoaded, r2.meta.rowsLoaded, total]});
  // Dia que acabou de dar erro não é pedido de novo a cada abertura (padrão: 10 min).
  const cE = createContext({props: Object.assign({}, baseProps, {DATA_START_DATE: add(hoje, -12), PAINEIS: 'damage'}),
    jms: fakeJms(dias, {intercept: (route) => route === 'detailBreakageRateData' ? [200, {code: 500, msg: 'Erro do JMS (teste)', fail: true}] : null}), quiet: true});
  cE.setupProject();
  cE.queueHistory(add(hoje, -4), add(hoje, -1), true);
  for (let k = 0; k < 6; k++) runAll(cE);
  const fE = cE.getDashboardData('damage', {from: add(hoje, -4), to: add(hoje, -1)}).meta.detailFetch;
  check(fE && fE.days === 4 && fE.queued === 0, 'V4.25.7: dia com erro há menos de 10 min não é pedido de novo (sem repetir a consulta que falhou)', fE);
}

// V4.25.3 (pedido "No dash principal está faltando dados para analisar"): no Node.js, "30 dias" da Falta de Bipagem na Expedição
// (~11 mil remessas por dia) carregava só 13 dias — limite de 150 mil remessas por consulta, feito para o Apps Script — e o
// relatório Excel parava em 60 mil remessas. No Node os arquivos são locais: o painel e o Excel recebem o período inteiro.
{
  const T0 = Date.now();
  const FIELDS = require('vm').runInContext('STORE_FIELDS_', freshCtx({}));
  const DIAS = 30, POR_DIA = 5100, from = '2026-10-01', to = '2026-10-30';
  const segs = ['GO,795-00,002', 'SP,977-00,000', 'GRU,404-04,020', 'MG,330-00,1', 'BA,500-00,1'];
  const semear = c => {
    c.dateRangeIso_(from, to).forEach(d => {
      const rows = Array.from({length: POR_DIA}, (_, k) => ({date: d, shipment: 'TST' + d.replace(/-/g, '') + String(k).padStart(6, '0'),
        eventTime: d + ' ' + String(k % 24).padStart(2, '0') + ':10:00', shift: ['T1', 'T2', 'T3'][k % 3], login: 'OPERADOR FICTICIO 0' + (k % 9),
        segment: segs[k % 5].split(',')[0], segmentRaw: segs[k % 5].split(',').slice(0, 2).join(','), segmentFull: segs[k % 5], client: 'CLIENTE TESTE',
        interval: String(k % 24).padStart(2, '0') + 'h - ' + String((k + 1) % 24).padStart(2, '0') + 'h', tripId: 'TESTE-' + (k % 50)}));
      c.saveDayDataset_('missing_dispatch', d, c.encodeDayFile_(rows, FIELDS), 1, POR_DIA);
      c.upsertRate_({indicator: 'missing_dispatch', date: d, rate: 0.5, errorCount: POR_DIA, totalCount: POR_DIA * 100, raw: {}});
      c.updateDayStatus_('missing_dispatch', d, {summaryStatus: 'COMPLETE', detailsStatus: 'COMPLETE', expectedPages: 1, savedPages: 1,
        expectedRecords: POR_DIA, savedRows: POR_DIA});
    });
    return c;
  };
  const gs = semear(freshCtx({})), nd = semear(freshCtx({}, null, {PLATAFORMA: 'node'}));
  check(gs.maxClientRows_() === 150000 && nd.maxClientRows_() === 1000000 && nd.maxDetailFiles_() >= 3000 && nd.loadBudgetMs_() >= 60000 &&
    gs.maxDetailFiles_() === 150 && gs.loadBudgetMs_() === 22000 &&
    freshCtx({}, null, {PLATAFORMA: 'node', DASHBOARD_MAX_ROWS: '800000'}).maxClientRows_() === 800000 &&
    freshCtx({}, null, {DASHBOARD_MAX_ROWS: '800000'}).maxClientRows_() === 400000,
    'V4.25.3: limites por consulta — Apps Script como antes (150 mil, 150 arquivos, 22 s); Node 1 milhão (V4.27; DASHBOARD_MAX_ROWS muda, até 1 milhão)');
  const total = DIAS * POR_DIA;
  const rG = gs.getDashboardData('missing_dispatch', {from, to}), rN = nd.getDashboardData('missing_dispatch', {from, to});
  check(!rG.meta.archive.fullyLoaded && rG.meta.rowsLoaded <= 150000 && rG.meta.archive.notLoaded.length > 0 &&
    rN.meta.archive.fullyLoaded && rN.meta.archive.loadedDates.length === DIAS && rN.meta.rowsLoaded === total && rN.meta.archive.maxRows === 1000000,
    'V4.25.3: Node — os 30 dias da Falta de Bipagem na Expedição chegam ao painel (antes: dias fora por causa do limite do Apps Script)',
    {gs: [rG.meta.rowsLoaded, rG.meta.archive.loadedDates.length], node: [rN.meta.rowsLoaded, rN.meta.archive.loadedDates.length]});
  [gs, nd].forEach(c => { c.UrlFetchApp.fetch = () => ({getResponseCode: () => 200, getBlob: () => c.Utilities.newBlob('PK', 'application/zip', 'x')}); });
  const xG = gs.generateReport('missing_dispatch', {from, to}, 'xlsx'), xN = nd.generateReport('missing_dispatch', {from, to}, 'xlsx');
  check(xG.ok && xG.rows <= 60000 && !xG.coverageComplete && xN.ok && xN.rows === total && xN.coverageComplete,
    'V4.25.3: Node — o relatório Excel leva as mesmas remessas do painel (antes parava em 60 mil)', {gs: xG.rows, node: xN.rows});
  // Recebimento/Expedição/Sem Movimentação (agrupados): no Node, as combinações vão ao navegador até o limite do painel.
  const ga = freshCtx({}, null, {PLATAFORMA: 'node'}), gb = freshCtx({});
  const big = c => { c.saveDayDataset_('no_move', '2026-10-10', c.encodeDayFile_([{date: '2026-10-10', shipment: 'TST1'}], FIELDS), 1, 1);
    c.dayFilesMap_ = () => ({'2026-10-10': {rows: 120000, fileId: 'x'}}); return c.groupedNeedsSummary_('no_move', '2026-10-10', '2026-10-10', {}); };
  check(big(gb) === true && big(ga) === false, 'V4.25.3: agrupados com 120 mil combinações — Apps Script em totais por campo; Node manda tudo (tabela completa)');
  check(Date.now() - T0 < 120000, 'V4.25.3: testes de volume em menos de 2 min', Date.now() - T0);
}

// ---------- V4.27 (pedido "abrir 2 meses demora; quero que puxe os dados e armazena eles"): lista de cada dia guardada no navegador ----------
{
  const c = freshCtx({}, null, {PLATAFORMA: 'node'});
  const days = Array.from({length: 5}, (_, i) => c.addDaysIso_('2026-10-20', -i)).reverse();
  const rowsOf = d => Array.from({length: 40}, (_, k) => ({date: d, shipment: 'TST' + d.replace(/-/g, '') + String(k).padStart(4, '0'), eventTime: d + ' 1' + (k % 10) + ':00:00',
    shift: ['T1', 'T2', 'T3'][k % 3], login: 'OPERADOR FICTICIO ' + (k % 4), segment: 'SP', segmentRaw: 'SP,977-00', segmentFull: 'SP,977-00,000', client: 'CLIENTE TESTE', lot: 'BR' + (k % 5)}));
  days.forEach(d => {
    c.saveDayDataset_('wrong_send', d, c.encodeDayFile_(rowsOf(d)), 1, 40);
    c.upsertRate_({indicator: 'wrong_send', date: d, rate: 0.5, errorCount: 40, totalCount: 8000, raw: {}});
    c.updateDayStatus_('wrong_send', d, {summaryStatus: 'COMPLETE', detailsStatus: 'COMPLETE', expectedPages: 1, savedPages: 1, expectedRecords: 40, savedRows: 40});
  });
  const from = days[0], to = days[4], keyOf = r => r.date + '|' + r.shipment;
  const plain = c.getDashboardData('wrong_send', {from, to});
  const all = C.decodeDataset(plain.dataset).map(keyOf).sort().join();
  // 1ª vez (navegador sem nada guardado): cada dia vai separado, com a assinatura.
  const r1 = c.getDashboardData('wrong_send', {from, to, dayCache: {}});
  const sigs = {};
  Object.keys(r1.dayData.days).forEach(d => { sigs[d] = r1.dayData.days[d].sig; });
  const rows1 = [].concat(C.decodeDataset(r1.dataset), ...Object.keys(r1.dayData.days).map(d => C.decodeDataset(r1.dayData.days[d].ds)));
  check(!plain.dayData && r1.dayData && Object.keys(sigs).sort().join() === days.join() && r1.dataset.n === 0 && r1.dayData.cached.length === 0 &&
    rows1.map(keyOf).sort().join() === all && r1.meta.rowsLoaded === 200 && plain.meta.rowsLoaded === 200,
    'V4.27: sem nada guardado — cada dia vai separado, com a assinatura (as mesmas remessas de antes)', {sigs, n: r1.dataset.n});
  // 2ª vez com os 5 dias guardados: nenhum arquivo lido, nenhuma remessa mandada.
  const reads0 = c.__state.fileReads || 0;
  const r2 = c.getDashboardData('wrong_send', {from, to, dayCache: sigs});
  check(r2.dayData.cached.slice().sort().join() === days.join() && Object.keys(r2.dayData.days).length === 0 && r2.dataset.n === 0 &&
    r2.meta.rowsLoaded === 200 && r2.meta.archive.fullyLoaded && r2.meta.archive.loadedDates.length === 5 && r2.meta.archive.readFiles === 0,
    'V4.27: com os dias guardados — o servidor não lê nem manda nada (o painel usa o que está no navegador)', {cached: r2.dayData.cached, read: r2.meta.archive.readFiles});
  // Dia regravado (ex.: download novo, IDs de viagem) muda a assinatura: só ele vai de novo.
  const rows3 = rowsOf(days[2]).concat([{date: days[2], shipment: 'TSTNOVA0001', shift: 'T1', segment: 'SP', segmentRaw: 'SP,977-00', segmentFull: 'SP,977-00,000'}]);
  c.saveDayDataset_('wrong_send', days[2], c.encodeDayFile_(rows3), 1, 41);
  const r3 = c.getDashboardData('wrong_send', {from, to, dayCache: sigs});
  check(Object.keys(r3.dayData.days).join() === days[2] && r3.dayData.days[days[2]].sig !== sigs[days[2]] && r3.dayData.days[days[2]].ds.n === 41 &&
    r3.dayData.cached.length === 4 && r3.meta.rowsLoaded === 201,
    'V4.27: dia regravado — assinatura nova, só esse dia vai de novo', {days: Object.keys(r3.dayData.days), cached: r3.dayData.cached});
  // Assinatura de fora, de outro painel ou de outra versão: o dia vai inteiro.
  const r4 = c.getDashboardData('wrong_send', {from, to, dayCache: {[days[0]]: 'x:40:velha', 'não-é-data': 'y'}});
  check(Object.keys(r4.dayData.days).length === 5 && r4.dayData.cached.length === 0, 'V4.27: assinatura que não bate (outra versão) — o dia vai inteiro');
  // Painéis agrupados (Lotes, Sem Movimentação) e o Histórico ficam como antes.
  const g = freshCtx({}, null, {PLATAFORMA: 'node', REATIVAR_PAINEIS: 'lot_flow'});
  check(!g.getDashboardData('lot_flow', {from, to, dayCache: {}}).dayData && !g.getDashboardData('no_move', {dayCache: {}}).dayData,
    'V4.27: painéis agrupados e a foto do momento continuam vindo inteiros (sem guardar no navegador)');
  // Fila: as listas dos dias abertos na tela passam na frente das listas dos outros painéis (depois das taxas).
  const f = freshCtx({}, null, {PLATAFORMA: 'node'});
  const OLD = f.addDaysIso_(f.isoToday_(), -40), NEW = f.addDaysIso_(f.isoToday_(), -2);
  f.enqueueJobs_([['DETAIL_INIT', 'damage', NEW, 1], ['DETAIL_INIT', 'sorting_error', OLD, 1], ['SUMMARY', 'wrong_send', NEW, 0], ['SCANS', 'sorting_error', NEW, 0]], {});
  const antes = f.pendingJobs_().map(j => j.indicator + ':' + j.type).join();
  f.markScreenDays_('sorting_error', [OLD]);
  reset(f);
  const depois = f.pendingJobs_().map(j => j.indicator + ':' + j.type).join();
  check(antes === 'wrong_send:SUMMARY,sorting_error:SCANS,damage:DETAIL_INIT,sorting_error:DETAIL_INIT' &&
    depois === 'wrong_send:SUMMARY,sorting_error:DETAIL_INIT,sorting_error:SCANS,damage:DETAIL_INIT',
    'V4.27: a lista do dia aberto na tela vem logo depois das taxas (antes das listas dos outros painéis)', {antes, depois});
  // V4.27.1 (pedido "de 1 a 2 meses ele trava"): contas mais rápidas no navegador, com o mesmo resultado de antes.
  const enc = C.encodeDataset([{date: 'D1', shipment: 'A', shift: 'T1'}, {date: 'D1', shipment: 'B', shift: 'T2'}, {date: 'D1', shipment: 'A', shift: 'T3'},
    {date: 'D2', shipment: 'A', shift: 'T1', qty: 3}], ['date', 'shipment', 'shift', 'qty']);
  const one = C.encodeDataset([{date: 'D1', shipment: 'A'}, {date: 'D1', shipment: 'A'}, {date: 'D1', shipment: 'B'}], ['date', 'shipment']);
  const dec = C.decodeDataset(enc), dec1 = C.decodeDataset(one);
  const slow = list => { const seen = {}; let n = 0; list.forEach(r => { const id = r.date + '|' + r.shipment; if (!seen[id]) { seen[id] = 1; n += r.qty ? Number(r.qty) : 1; } }); return n; };
  check(dec.length === 3 && dec.map(r => r.date + r.shipment + r.shift).join() === 'D1AT1,D1BT2,D2AT1' && dec1.length === 2 && dec.__unique === true &&
    Object.keys(dec).indexOf('__unique') < 0 && C.distinctCount(dec) === 5 && C.distinctCount(dec) === slow(dec),
    'V4.27.1: remessa repetida continua fora (um dia ou vários) e a contagem é a mesma de antes', dec);
  const fil = C.applyFilters(dec, {shift: ['T1']}), copia = dec.slice();
  check(fil.__unique === true && C.distinctCount(fil) === 4 && !copia.__unique && C.distinctCount(copia.concat(copia)) === 5,
    'V4.27.1: filtro mantém a lista "sem repetição"; lista comum com repetição continua contada sem repetir');
  const cb1 = C.countBy(dec, 'shift');
  cb1[0].value = 999; cb1.push({label: 'X', value: 1});
  const cb2 = C.countBy(dec, 'shift');
  dec.push({date: 'D3', shipment: 'Z', shift: 'T2'});
  const cb3 = C.countBy(dec, 'shift');
  check(cb2.length === 2 && cb2.find(x => x.label === 'T1').value === 4 && cb3.find(x => x.label === 'T2').value === 2,
    'V4.27.1: contagem guardada devolve cópias e refaz quando a lista muda', {cb2, cb3});
  const tri = C.decodeDataset(C.encodeDataset([{date: '2026-10-01', shipment: 'A', ev: '2026-10-05 10:00:00'}, {date: '2026-10-02', shipment: 'A', ev: '2026-10-05 11:00:00'}], ['date', 'shipment', 'ev']));
  C.applyDayOf(tri, {date: 'ev'});
  check(tri.__unique === false && C.distinctCount(tri) === 1, 'V4.27.1: data trocada pelo horário (Triagem Errada) — a mesma remessa no mesmo dia conta uma vez', tri);
  // V4.27.1 (erro "Falha de rede ao consultar o JMS: fetch failed (ENOTFOUND)"): sem internet/DNS a fila espera, sem gastar tentativas.
  let semRede = true;
  const DN = '2026-09-19';
  const cn = freshCtx({[DN]: makeDay(DN, 7)}, {onFetch: url => { if (semRede) throw new Error('Exception: fetch failed (ENOTFOUND): ' + String(url).split('?')[0]); }}, {PLATAFORMA: 'node'});
  cn.queueHistory(DN, DN, true);
  cn.processSyncQueue({budgetMs: 600000});
  const pn = cn.publicPauses_(), jn = cn.pendingJobs_();
  check(pn.length === 1 && pn[0].route === '*' && pn[0].kind === 'NET' && /Sem conexão com o JMS: o computador do painel não alcançou gw\.jtjms-br\.com \(internet ou DNS, ENOTFOUND\)/.test(pn[0].reason) &&
    jn.length > 0 && jn.every(j => j.attempts === 0) && !(cn.getDayStatus_('wrong_send', DN) || {}).error,
    'V4.27.1: sem internet/DNS — a fila pausa (aviso claro), sem gastar tentativa nem marcar erro no dia', {pn, n: jn.length});
  const fetN = cn.__state.fetches.length;
  cn.processSyncQueue({budgetMs: 600000});
  check(cn.__state.fetches.length === fetN, 'V4.27.1: durante a pausa a fila não insiste (nenhuma consulta)');
  semRede = false;
  const store = JSON.parse(cn.__state.props.SYNC_PAUSE_V37 || cn.getProp_('SYNC_PAUSE_V37', '{}'));
  Object.keys(store).forEach(k => { store[k].until = Date.now() - 1000; });
  cn.setProp_('SYNC_PAUSE_V37', JSON.stringify(store));
  runAll(cn);
  check(cn.publicPauses_().length === 0 && ['wrong_send', 'sorting_error', 'missing_dispatch'].every(k => cn.getDayStatus_(k, DN).details === 'COMPLETE'),
    'V4.27.1: a internet voltou — depois dos 5 min a fila baixa tudo sozinha', cn.publicPauses_());
  // Pedido "pensei que foi tirado essa questão de cota": no Node não há cota do Google, com ou sem COTA_GOOGLE.
  const q = freshCtx({}, null, {PLATAFORMA: 'node', COTA_GOOGLE: 'gmail'});
  check(q.googlePlan_() === 'workspace' && q.fetchBudgetMode_() === 'ok' && freshCtx({}, null, {COTA_GOOGLE: 'gmail'}).googlePlan_() === 'gmail',
    'V4.27: Node sem cota do Google (COTA_GOOGLE não vale no Node; no Apps Script continua)');
}

// ---------- V4.30: painel PA SHEIN — falta de bipagem no recebimento da coleta e na expedição (dados FICTÍCIOS) ----------
{
  const vmP = require('vm');
  const DP = '2026-11-23', DP0 = '2026-11-22', hh = n => String(n).padStart(2, '0');
  const H = [5, 6, 14, 22, 9, 15, 23, 13, 7, 21, 2, 10];
  const centros = ['BA FEC', 'RJ SJM', 'BA VDC', 'PR SJS', 'MG CGE'], clientes = ['CLIENTE TESTE A', 'CLIENTE TESTE B', 'CLIENTE TESTE C'];
  const reg = (day, kind, i) => ({
    billcode: 'TSTPA' + kind + day.replace(/-/g, '') + hh(i), packageNumber: 1 + i % 3,
    centerArriverTime: day + ' ' + hh((i * 2) % 24) + ':' + hh((i * 7) % 60) + ':00', centerName: centros[i % 5], centerCode: '0000' + (i % 5),
    customerCode: 'J000TESTE' + (i % 3), customerName: clientes[i % 3], orderSourceCode: 'D102', orderSourceName: 'SHEIN',
    takingScanuser: '2026-11-19 08:00:00', takingNetworkName: 'PA SHEIN-GRU-SP',
    // Recebimento: sem o bipe de recebimento da coleta (o turno sai do bipe de expedição; o 1º nem tem esse bipe).
    warehouseScantime: kind === 'R' ? null : '2026-11-21 ' + hh(H[(i + 3) % 12]) + ':20:00',
    sendScantime: kind === 'E' ? null : i === 0 ? null : '2026-11-20 ' + hh(H[i % 12]) + ':10:00'
  });
  const DIAS = {[DP]: {total: 1000, R: 12, E: 8}, [DP0]: {total: 800, R: 5, E: 4}};
  Object.keys(DIAS).forEach(d => { DIAS[d].rec = Array.from({length: DIAS[d].R}, (_, i) => reg(d, 'R', i)); DIAS[d].env = Array.from({length: DIAS[d].E}, (_, i) => reg(d, 'E', i)); });
  const pct = (a, b) => (a / b * 100).toFixed(2) + '%';
  const seen = [];
  const intercept = (route, headers, body) => {
    if (route !== 'collect_take_missscan_new' && route !== 'detail_take_missscan_new') return null;
    seen.push({route, headers, body});
    if (body.networkCode !== '311040' || body.agentCode !== '370000' || JSON.stringify(body.orderSourceCode) !== '["D102"]') return [200, {code: 500, msg: 'filtro errado', fail: true}];
    const day = String(body.startTime).slice(0, 10), d = DIAS[day];
    if (route === 'collect_take_missscan_new') {
      const recs = d ? [{createTime: day, dayKey: 'day', agentCode: '370000', agentName: 'SPE', networkCode: '311040', networkName: 'PA SHEIN-GRU-SP',
        orderSourceCode: 'D102', orderSourceName: 'SHEIN', totalNum: d.total, warehouseNum: d.R, warehouseRatio: pct(d.R, d.total), takingNum: 3,
        takingRatio: pct(3, d.total), sendNum: d.E, sendRatio: pct(d.E, d.total), totalRatio: pct(d.R + d.E + 3, d.total * 3)}] : [];
      return [200, {code: 1, msg: '请求成功', data: {records: recs, total: recs.length, size: 1, current: 1, pages: 1, other: null, heads: null}, fail: false, succ: true}];
    }
    const lista = ((d || {})[body.missing === 'warehouseNum' ? 'rec' : body.missing === 'sendNum' ? 'env' : 'x'] || [])
      .filter(r => r.centerArriverTime >= body.startTime && r.centerArriverTime <= body.endTime);
    const sz = Math.min(1000, Number(body.size) || 20), cur = Number(body.current) || 1;
    return [200, {code: 1, msg: '请求成功', data: {records: lista.slice((cur - 1) * sz, cur * sz), total: lista.length, size: sz, current: cur,
      pages: Math.max(1, Math.ceil(lista.length / sz)), other: null, heads: null}, fail: false, succ: true}];
  };
  const cP = freshCtx({}, {intercept}, {PAINEIS: 'pa_receipt,pa_dispatch', DATA_START_DATE: DP0});
  cP.queueHistory(DP0, DP, true);
  runAll(cP);
  const keysP = vmP.runInContext('Object.keys(INDICATORS)', cP);
  const turnoDe = t => { if (!t) return 'N/A'; const h = Number(t.slice(11, 13)); return h >= 6 && h < 14 ? 'T1' : h >= 14 && h < 22 ? 'T2' : 'T3'; };
  const contar = (lista, campo) => lista.reduce((o, r) => { const k = turnoDe(r[campo]); o[k] = (o[k] || 0) + 1; return o; }, {});
  const checar = (key, lista, campo, n, n0) => {
    const rep = cP.computeDashboard_(key, {from: DP, to: DP}), k = rep.cards, esp = contar(lista, campo);
    const turnos = {}; k.shifts.forEach(x => { turnos[x.shift] = x.qty; });
    const rows = cP.JTCore_.decodeDataset(cP.getDashboardData(key, {from: DP, to: DP}).dataset);
    const r0 = rows.filter(r => r.shipment === lista[1].billcode)[0] || {};
    const ok = Math.abs(k.rate - n / 10) < 1e-9 && k.currentErrors === n && k.previousErrors === n0 && rows.length === n &&
      ['T1', 'T2', 'T3'].every(s => (turnos[s] || 0) === (esp[s] || 0)) &&
      r0.shift === turnoDe(lista[1][campo]) && r0.destination === lista[1].centerName && r0.client === lista[1].customerName &&
      r0.scArrival === lista[1].centerArriverTime && r0.collectTime === '2026-11-19 08:00:00' && String(r0.pieces) === String(lista[1].packageNumber) &&
      r0.orderSource === 'SHEIN' && rows.filter(r => r.shift === 'N/A').length === (esp['N/A'] || 0);
    return {ok, rate: k.rate, erros: k.currentErrors, antes: k.previousErrors, turnos, esp, r0};
  };
  const rRec = checar('pa_receipt', DIAS[DP].rec, 'sendScantime', 12, 5), rEnv = checar('pa_dispatch', DIAS[DP].env, 'warehouseScantime', 8, 4);
  check(keysP.join() === 'pa_receipt,pa_dispatch' && rRec.ok && rEnv.ok,
    'V4.30 PA SHEIN: taxa e quantidade do JMS, dia anterior, turno pelo bipe de expedição (Recebimento) e pelo bipe de recebimento da coleta (Expedição), SC de chegada, cliente e colunas da lista',
    {keysP, rRec, rEnv});
  const sumBody = seen.filter(x => x.route === 'collect_take_missscan_new').map(x => x.body)[0] || {};
  const detBodies = seen.filter(x => x.route === 'detail_take_missscan_new').map(x => x.body);
  check(sumBody.dayKey === 'day' && sumBody.groupKey === 'network' && [DP0, DP].some(d => sumBody.startTime === d + ' 00:00:00' && sumBody.endTime === d + ' 23:59:59'),
    'V4.30 PA SHEIN: resumo como na captura (dayKey day, groupKey network, dia inteiro)', sumBody);
  check(detBodies.some(b => b.missing === 'warehouseNum') && detBodies.some(b => b.missing === 'sendNum') && detBodies.every(b => b.countryId === '1') &&
    seen.every(x => x.headers.Routename === 'NetworkCollectLeakage'),
    'V4.30 PA SHEIN: lista do número vermelho de cada coluna (missing warehouseNum / sendNum) e o cabeçalho de rota da tela', detBodies.slice(0, 2));
  const cat = cP.getPublicCatalog_().filter(x => x.key === 'pa_receipt')[0];
  const rowsI = cP.JTCore_.decodeDataset(cP.getDashboardData('pa_receipt', {from: DP, to: DP}).dataset);
  const linhaI = rowsI.filter(r => r.shipment === DIAS[DP].rec[2].billcode)[0] || {};
  check(linhaI.interval === DIAS[DP].rec[2].sendScantime.slice(11, 13) + 'h - ' + hh((Number(DIAS[DP].rec[2].sendScantime.slice(11, 13)) + 1) % 24) + 'h' &&
    (rowsI.filter(r => r.shipment === DIAS[DP].rec[0].billcode)[0] || {}).interval === 'N/A',
    'V4.30.2 PA SHEIN: intervalo de horário pelo mesmo horário do turno (bipe de expedição no Recebimento)', linhaI.interval);
  check(cat.charts.map(c => c.key).join() === 'shift,interval,client,destination' && cat.labels.destination.pt === 'SC de chegada' &&
    cat.table.map(c => c[0]).indexOf('expeditionTime') >= 0 && cat.table.map(c => c[0]).indexOf('scArrival') >= 0,
    'V4.30 PA SHEIN: gráficos de turnos, intervalo de horário, clientes e segmentos (SC de chegada) e a tabela com todas as colunas', cat.charts.map(c => c.key));
}

// ---------- V4.33: Eficiência do SP GRU. V4.36: planilhas da matriz no Feishu, lidas com a conta do usuário (dados FICTÍCIOS) ----------
{
  const vmE = require('vm');
  const c0 = createContext({props: Object.assign({}, baseProps), jms: fakeJms({}), quiet: true});
  const HOJE = c0.isoToday_(), dAdd = (d, n) => c0.addDaysIso_(d, n);
  const DE0 = dAdd(HOJE, -4), DE = dAdd(HOJE, -3), DE1 = dAdd(HOJE, -2), DV = dAdd(HOJE, -45);
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const txtDia = d => d.slice(8, 10) + '-' + MES[Number(d.slice(5, 7)) - 1];
  const serial = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86400000);
  const PROC = {[DE0]: 400000, [DE]: 420000, [DE1]: 390000};
  // Planilha 1: presentes / programados por categoria (fictícios). Ordem: Adm, Assist, Oper, Temp, Diar.
  const CATS = ['职能人员 Qtd. Colab. Administrativo', '操作助理 Assistente Operacional', '操作员工 Operacional', '月结工总数 Temporário Total', '日结工总数 Diarista Total'];
  const P1 = {[DE0]: [[30, 32], [40, 42], [500, 520], [300, 320], [150, 160]], [DE]: [[31, 32], [41, 42], [505, 520], [310, 320], [155, 160]],
    [DE1]: [[29, 32], [39, 42], [490, 520], [290, 320], [140, 160]], [dAdd(HOJE, 5)]: [[null, 32], [null, 42], [null, 520], [null, 320], [null, 160]]};
  // Aba de presença: 3 turnos sem nome e a linha do total (a soma), efetivos / temporários.
  // Cabeçalho longo como o da matriz: 8 dias antes de DE0 (fora do histórico do painel).
  for (let k = 1; k <= 8; k++) P1[dAdd(DE0, -k)] = [[20 + k, 30], [5, 5], [400, 450], [200, 250], [100, 120]];
  const PR = {[DE0]: [[118, 290], [108, 195], [148, 175]], [DE]: [[120, 300], [110, 200], [150, 180]], [DE1]: [[115, 280], [105, 190], [140, 170]]};
  let EFF = {[DV]: 401, [DE0]: 398, [DE]: 412, [DE1]: ''};
  const grids = {};
  const montar = () => {
    // Planilha 1: datas em texto "dd-mmm" (mescladas em 2 colunas) a partir da coluna 191 (atravessa o bloco de 100 colunas).
    const g1 = Array.from({length: 8}, () => []);
    g1[0][0] = 'GRU';
    Object.keys(P1).sort().forEach((d, k) => {
      const c = 190 + 2 * k;
      // V4.36.3: o dia DE digitado errado no cabeçalho (10 dias depois) — os números são do DE (a posição manda).
      g1[0][c] = txtDia(d === DE ? dAdd(DE, 10) : d); g1[1][c] = '出勤人数 Colaboradores Presentes'; g1[1][c + 1] = '应出勤人数 Efetivo Programado';
      P1[d].forEach((v, j) => { g1[2 + j][0] = CATS[j]; if (v[0] !== null) g1[2 + j][c] = v[0]; g1[2 + j][c + 1] = v[1]; });
    });
    // Erro de digitação no cabeçalho: uma data fora de ordem no fim (não pode derrubar a linha de datas inteira).
    const cx = 190 + 2 * Object.keys(P1).length;
    g1[0][cx] = txtDia(dAdd(DE0, -1)); g1[1][cx] = '出勤人数 Colaboradores Presentes'; g1[1][cx + 1] = '应出勤人数 Efetivo Programado';
    CATS.forEach((x, j) => { g1[2 + j][cx] = 5; g1[2 + j][cx + 1] = 6; });
    grids.r0 = [['Resumo', txtDia(DE0), txtDia(DE)], ['Total', 1, 2]];
    // Aba da eficiência: um bloco por mês (o antigo em cima), datas "aaaa/mm/dd", subtítulo e a linha dos números.
    const ge = Array.from({length: 8}, () => []);
    ge[0][0] = 'SP GRU'; ge[0][2] = DV.replace(/-/g, '/'); ge[0][3] = dAdd(DV, 1).replace(/-/g, '/');
    ge[1][2] = ge[1][3] = '操作效率 Eficiência Operacional'; ge[2][2] = EFF[DV]; ge[2][3] = 399;
    ge[4][0] = 'SP GRU';
    [DE0, DE, DE1].forEach((d, k) => { ge[4][2 + k] = d.replace(/-/g, '/'); ge[5][2 + k] = '操作效率 Eficiência Operacional'; ge[6][2 + k] = EFF[d]; });
    // Aba de presença: datas como número de série (mescladas em 2 colunas); 3 linhas de turno sem nome e o total.
    const gp = Array.from({length: 7}, () => []);
    gp[0][0] = 'SP GRU';
    Object.keys(PR).sort().forEach((d, k) => {
      const c = 2 + 2 * k;
      gp[0][c] = serial(d); gp[1][c] = '正式工出勤 Presença de colaboradores efetivos'; gp[1][c + 1] = '临时工出勤 Presença de colaboradores temporários';
      if (!PR[d]) return;
      gp[2][0] = 'GRU'; gp[2][1] = 'TI'; gp[3][1] = 'T2'; gp[4][1] = 'T3'; gp[5][0] = '合计';
      PR[d].forEach((v, j) => { gp[2 + j][c] = v[0]; gp[2 + j][c + 1] = v[1]; });
      gp[5][c] = PR[d].reduce((a, v) => a + v[0], 0); gp[5][c + 1] = PR[d].reduce((a, v) => a + v[1], 0);
    });
    grids.p1 = g1; grids['44cb2d'] = ge; grids.pr1 = gp;
  };
  montar();
  const TABS = {shtPRES: [{sheet_id: 'r0', title: 'Resumo', grid_properties: {row_count: 2, column_count: 3}},
    {sheet_id: 'p1', title: 'GRU', grid_properties: {row_count: 8, column_count: 250}}],
    shtEFIC: [{sheet_id: 'zCbCFd', title: '日操作量 Volume operacional diário', grid_properties: {row_count: 5, column_count: 10}},
      {sheet_id: 'old9', title: '效率 antigo', hidden: true, grid_properties: {row_count: 5, column_count: 10}},
      {sheet_id: '44cb2d', title: '日均效率 Eficiência média diária', grid_properties: {row_count: 8, column_count: 40}},
      {sheet_id: 'pr1', title: '人员出勤 Presença de colaboradores', grid_properties: {row_count: 7, column_count: 40}}],
    // V4.36.4: planilhas DENTRO do documento da tabela EFI GRU (cada bloco "planilha" do documento é uma planilha com uma aba).
    shtRES: [{sheet_id: 'r0', title: 'Resumo', grid_properties: {row_count: 2, column_count: 3}}],
    shtEMB: [{sheet_id: 'p1', title: 'GRU', grid_properties: {row_count: 8, column_count: 250}}]};
  const colIdx = s => s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
  const feishu = [], seenE = [];
  let secret = 'segredo-teste', tokN = 1, validos = {}, refreshOk = {}, semDocx = false;
  const feishuFake = (url, req) => {
    const body = req && req.payload ? JSON.parse(req.payload) : {}, auth = ((req && req.headers) || {}).Authorization || '';
    feishu.push({url, auth, body});
    let r, http = 200;
    if (/\/open-apis\/authen\/v2\/oauth\/token$/.test(url)) {
      const novo = () => { tokN++; validos['u-' + tokN] = 1; refreshOk['r-' + tokN] = 1; return {code: 0, access_token: 'u-' + tokN, expires_in: 7200, refresh_token: 'r-' + tokN,
        refresh_token_expires_in: 604800, scope: 'sheets:spreadsheet:readonly wiki:wiki:readonly docx:document:readonly offline_access', token_type: 'Bearer'}; };
      if (body.client_id !== 'cli_teste' || body.client_secret !== secret) { http = 400; r = {code: 20002, error: 'invalid_client', error_description: 'client secret invalid'}; }
      else if (body.grant_type === 'authorization_code') r = body.code === 'codigo-teste' && body.redirect_uri === 'http://localhost:4000/config/feishu/retorno' ? novo() : (http = 400, {code: 20003, error: 'invalid_grant', error_description: 'authorization code expired'});
      else if (body.grant_type === 'refresh_token' && refreshOk[body.refresh_token]) { delete refreshOk[body.refresh_token]; r = novo(); }
      else { http = 400; r = {code: 20037, error: 'invalid_grant', error_description: 'refresh token expired'}; }
    }
    else if (!validos[auth.replace(/^Bearer /, '')]) r = {code: 99991677, msg: 'user access token expired'};
    else if (/\/wiki\/v2\/spaces\/get_node\?token=WIKIPRES&obj_type=wiki$/.test(url)) r = {code: 0, data: {node: {obj_type: 'sheet', obj_token: 'shtPRES', title: 'Presença'}}};
    else if (/\/wiki\/v2\/spaces\/get_node\?token=WIKIEFIC&obj_type=wiki$/.test(url)) r = {code: 0, data: {node: {obj_type: 'sheet', obj_token: 'shtEFIC', title: 'SP GRU 效能监控表'}}};
    else if (/\/wiki\/v2\/spaces\/get_node\?token=WIKIDOCS&/.test(url)) r = {code: 0, data: {node: {obj_type: 'docx', obj_token: 'doxPRES', title: 'EFI GRU'}}};
    else if (/\/wiki\/v2\/spaces\/get_node\?token=WIKIDOC&/.test(url)) r = {code: 0, data: {node: {obj_type: 'docx', obj_token: 'doxTESTE'}}};
    else if (/\/docx\/v1\/documents\//.test(url) && semDocx) r = {code: 99991679, msg: 'Unauthorized. required one of these privileges: [docx:document:readonly]'};
    else if (/\/docx\/v1\/documents\/doxPRES\/blocks\?page_size=500&document_revision_id=-1$/.test(url)) {
      r = {code: 0, data: {has_more: true, page_token: 'pg2', items: [{block_id: 'doxPRES', block_type: 1, page: {}}, {block_id: 'b1', block_type: 2, text: {}},
        {block_id: 'b2', block_type: 30, sheet: {token: 'shtRES_r0'}}]}};
    } else if (/\/docx\/v1\/documents\/doxPRES\/blocks\?.*page_token=pg2/.test(url)) r = {code: 0, data: {has_more: false, items: [{block_id: 'b3', block_type: 30, sheet: {token: 'shtEMB_p1'}}]}};
    else if (/\/docx\/v1\/documents\/doxTESTE\/blocks/.test(url)) r = {code: 0, data: {has_more: false, items: [{block_id: 'doxTESTE', block_type: 1, page: {}}]}};
    else if (/\/sheets\/v3\/spreadsheets\/(sht\w+)\/sheets\/query$/.test(url) && TABS[/\/spreadsheets\/(sht\w+)\//.exec(url)[1]]) r = {code: 0, data: {sheets: TABS[/\/spreadsheets\/(sht\w+)\//.exec(url)[1]]}};
    else if (/\/sheets\/v2\/spreadsheets\/(sht\w+)\/values\//.test(url)) {
      const rng = decodeURIComponent(/\/values\/([^?]+)/.exec(url)[1]), m = /^(\w+)!([A-Z]+)1:([A-Z]+)(\d+)$/.exec(rng);
      const g = grids[m[1]] || [], a = colIdx(m[2]) - 1, b = colIdx(m[3]) - 1, rows = Number(m[4]);
      const values = g.slice(0, rows).map(row => { const out = []; for (let c = a; c <= b; c++) out.push(row[c] === undefined ? null : row[c]); return out; });
      r = /valueRenderOption=UnformattedValue&dateTimeRenderOption=FormattedString/.test(url) ? {code: 0, data: {revision: 1, spreadsheetToken: 'x', valueRange: {range: rng, values}}} : {code: 9999, msg: 'sem opção'};
    } else r = {code: 1310214, msg: 'not found'};
    return {getResponseCode: () => http, getContentText: () => JSON.stringify(r)};
  };
  const intercept = (route, headers, body) => {
    if (route !== 'transit_out_ports_list') return null;
    seenE.push({headers, body});
    const day = String(body.startTime).slice(0, 10), recs = PROC[day] ? [{scantime: day, agentName: 'SPE', agentCode: '370000', inputsite: 'SP GRU',
      scansitecode: '30001', operateArrivalNum: 200000, operateSendNum: 180000, operateNum: 380000, inboundNum: 12, cityNum: 34, outboundNum: 56, transferNum: 7,
      otherNum: PROC[day] - 109, transhipmentNum: PROC[day], PAGEHELPER_ROW_ID: 1, ROW_ID: 1}] : [];
    return [200, {code: 1, msg: '请求成功', data: {records: recs, total: recs.length, size: 1, current: 1, pages: 1, other: null, heads: null}, fail: false, succ: true}];
  };
  const LINKS = {FEISHU_APP_ID: 'cli_teste', FEISHU_APP_SECRET: 'segredo-teste', FEISHU_LINK_PRESENCA: 'https://empresa-teste.feishu.cn/wiki/WIKIDOCS',
    FEISHU_LINK_EFICIENCIA: 'https://empresa-teste.feishu.cn/wiki/WIKIEFIC?sheet=zCbCFd'};
  const ctxE = props => {
    const base = fakeJms({}, {intercept});
    const c = createContext({props: Object.assign({}, baseProps, {PAINEIS: 'efficiency', DATA_START_DATE: DE0}, props || {}),
      jms: (url, req, state) => (/^https:\/\/(open|accounts)\.feishu\.cn\//.test(url) ? feishuFake(url, req) : base(url, req, state)), quiet: true});
    c.setupProject();
    return c;
  };
  const RET = 'http://localhost:4000/config/feishu/retorno';
  const cE = ctxE(LINKS);
  // Datas do cabeçalho: série, aaaa/mm/dd, dd/mm/aaaa, "01-nov" (ano pelo dia de hoje) e 11月14日; o resto não é data.
  check(cE.efCellDate_(serial(DE)) === DE && cE.efCellDate_('2026/11/14') === '2026-11-14' && cE.efCellDate_('14/11/2026') === '2026-11-14' &&
    cE.efCellDate_(txtDia(DE)) === DE && cE.efCellDate_(Number(DE.slice(5, 7)) + '月' + Number(DE.slice(8, 10)) + '日') === DE &&
    cE.efCellDate_('01-' + MES[(Number(HOJE.slice(5, 7)) + 5) % 12]) < HOJE && ['GRU', 547, '', null, 'Total', '32/13/2026'].every(v => cE.efCellDate_(v) === ''),
    'V4.36 Eficiência: datas do cabeçalho das planilhas (número de série, aaaa/mm/dd, dd/mm/aaaa, "01-nov", 11月14日)');
  const yWrap = (() => { let y = Number(HOJE.slice(0, 4)) + 1; while (y + '-12-31' > dAdd(HOJE, 7)) y--; return y; })();
  const gW = cE.efGridRecords_([['GRU', '30-dez', null, '31-dez', null, '01-jan', null, '02-jan'],
    [null, 'Presentes', 'Programado', 'Presentes', 'Programado', 'Presentes', 'Programado', 'Presentes', 'Programado'],
    ['操作员工 Operacional', 10, 11, 12, 13, null, 14, null, 15]]);
  check(['GRU TI', 'TII', 'T3', '早班', 'turno 2'].map(cE.efShiftOf_).join() === 'T1,T2,T3,T1,T2' && ['合计', 'Total', 'GRU', 'Temporários'].every(x => cE.efShiftOf_(x) === '') &&
    gW.filter(x => x.kind === 'present').map(x => x.date).join() === yWrap + '-12-30,' + yWrap + '-12-31' &&
    gW.filter(x => x.kind === 'program').map(x => x.date).join() === [yWrap + '-12-30', yWrap + '-12-31', (yWrap + 1) + '-01-01', (yWrap + 1) + '-01-02'].join(),
    'V4.36.1 Eficiência: turno "TI" (letra I) = T1; datas sem ano pela linha inteira (dezembro → janeiro = ano seguinte)', gW);
  const kOld = cE.efKeep_({presStatus: 0}, {catFonte: 4, presentAdm: 99, efOficial: 5}), kNew = cE.efKeep_({presStatus: 0}, {catFonte: 5, presentAdm: 99});
  const kFail = cE.efKeep_({presStatus: 2}, {catFonte: 4, presentAdm: 99}), kNull = cE.efKeep_(null, {catFonte: 4, presentAdm: 99});
  const kForm = cE.efKeep_({presStatus: 2}, {presentAdm: 120, presentOper: 3501, efOficial: 7}), kFormN = cE.efKeep_(null, {presentAdm: 120});
  check(kOld.presentAdm === null && kOld.efOficial === 5 && kNew.presentAdm === 99 && kFail.presentAdm === 99 && kNull.presentAdm === 99 &&
    kForm.presentAdm === null && kForm.presentOper === null && kForm.efOficial === 7 && kFormN.presentAdm === null && kNew.catFonte === 5 && kForm.catFonte === null,
    'V4.36.3/V4.36.4 Eficiência: categorias só da tabela EFI GRU (as da base do formulário antiga nunca ficam; leitura antiga trocada pela atual)',
    {kOld, kNew, kFail, kNull, kForm, kFormN});
  const t0 = cE.testarPlanilhasFeishu();
  const login = cE.efLoginUrl_(RET, 'estado-1');
  check(t0.ok === false && /Conta do Feishu não conectada/.test(t0.erro) &&
    login.indexOf('https://accounts.feishu.cn/open-apis/authen/v1/authorize?client_id=cli_teste&response_type=code&redirect_uri=' + encodeURIComponent(RET)) === 0 &&
    login.indexOf('scope=' + encodeURIComponent('sheets:spreadsheet:readonly wiki:wiki:readonly docx:document:readonly offline_access')) > 0 && /state=estado-1$/.test(login) && login.indexOf('segredo') < 0,
    'V4.36 Eficiência: sem a conta conectada o teste pede o login; o endereço do login oficial do Feishu leva as permissões de leitura e o state', {t0, login});
  const con = cE.efConectar_('codigo-teste', RET);
  let errCod = '';
  try { cE.efConectar_('codigo-velho', RET); } catch (e) { errCod = e.message; }
  check(con.ok && con.renovavel && con.faltamPermissoes.length === 0 && cE.__state.props.FEISHU_USER_TOKEN === 'u-2' && cE.__state.props.FEISHU_USER_SEGREDO === 'r-2' &&
    /login demorou ou já foi usado/.test(errCod), 'V4.36 Eficiência: volta do login troca o código pelo acesso da conta (renovável); código vencido: dica', {con, errCod});
  const tb = cE.testarPlanilhasFeishu(), tbJs = JSON.stringify(tb);
  const linhaDE = (tb.ultimosDias || []).filter(x => x.indexOf(DE + ':') === 0)[0] || '';
  check(tb.ok && tb.abas.eficiencia === '日均效率 Eficiência média diária' && tb.abas.presenca === '人员出勤 Presença de colaboradores' &&
    tb.categorias.every(x => /✓$/.test(x)) && tb.planilha1.abasDaPlanilha.join() === 'planilha 1 do documento (Resumo),planilha 2 do documento (GRU)' &&
    tb.abas.presentesProgramados === 'planilha 2 do documento (GRU)' && tb.planilha1.categorias.length === 5 &&
    tb.planilha1.cabecalhoCorrigido.some(a => /^coluna [A-Z]+ \(linha 1\): ".+" lido como /.test(a) && a.indexOf('lido como ' + DE) > 0) &&
    tb.planilha1.cabecalhoCorrigido.some(a => /já apareceu antes na linha — ignorada/.test(a)) &&
    new RegExp('^' + DE + ' \\(colunas [A-Z]+-[A-Z]+\\): Administrativo 31/32 · Assistente Operacional 41/42').test(tb.planilha1.ultimosDias[1] || '') && /eficiência da matriz 412 · presença 380 efetivos \+ 680 temporários \(T1 120\+300 · T2 110\+200 · T3 150\+180\)/.test(linhaDE) &&
    /planilha 1: 1042 presentes de 1074 programados/.test(linhaDE) && tb.ultimoDia === DE1 && !tb.aviso && /3 dia\(s\) novo\(s\) na fila/.test(tb.diasNaFila) &&
    ['segredo-teste', 'u-2', 'r-2'].every(x => tbJs.indexOf(x) < 0) && JSON.parse(cE.__state.props.FEISHU_NODES).WIKIDOCS === 'docx:doxPRES' && JSON.parse(cE.__state.props.FEISHU_NODES).WIKIEFIC === 'shtEFIC',
    'V4.36 Eficiência: teste das planilhas (abas pelo nome, categorias, turnos sem nome + total, últimos dias), sem tokens; ' +
    'V4.36.4: tabela EFI GRU = planilha dentro de um documento do Feishu (blocos do documento em 2 páginas)', tb);
  // A mesma tabela num link de planilha comum (wiki → planilha): as abas, a das categorias primeiro achada.
  const cSh = ctxE(Object.assign({}, LINKS, {FEISHU_LINK_PRESENCA: 'https://empresa-teste.feishu.cn/wiki/WIKIPRES'}));
  cSh.efConectar_('codigo-teste', RET);
  const tSh = cSh.testarPlanilhasFeishu();
  // Sem a permissão de documentos no aplicativo: a dica diz qual falta.
  semDocx = true;
  const cNd = ctxE(LINKS);
  cNd.efConectar_('codigo-teste', RET);
  const tNd = cNd.testarPlanilhasFeishu();
  semDocx = false;
  check(tSh.ok && tSh.planilha1.abasDaPlanilha.join() === 'Resumo,GRU' && tSh.categorias.every(x => /✓$/.test(x)) &&
    tNd.ok && /docx:document:readonly/.test(tNd.aviso) && tNd.categorias.every(x => /✗/.test(x)),
    'V4.36.4 Eficiência: planilha comum também serve; sem a permissão de documentos a dica diz qual adicionar', {tSh: tSh.planilha1, tNd: tNd.aviso});
  cE.queueHistory(DE0, DE1, true);
  runAll(cE);
  const keysE = vmE.runInContext('Object.keys(INDICATORS)', cE);
  const mt = d => (cE.getRateDay_('efficiency', d) || {}).metrics || {};
  const mE = mt(DE), m1 = mt(DE1), m0 = mt(DE0);
  const cat = d => P1[d].reduce((a, v) => a + v[0], 0), prog = d => P1[d].reduce((a, v) => a + v[1], 0);
  check(keysE.join() === 'efficiency' && mE.efficiency === 412 && mE.efSource === 1 && mE.efOficial === 412 && mE.processed === PROC[DE] &&
    mE.presentEfetivos === 380 && mE.presentTemporarios === 680 && mE.present === 1060 && mE.presentT1 === 420 && mE.presentEfT2 === 110 && mE.presentTpT3 === 180 &&
    mE.presentAdm === 31 && mE.programDiar === 160 && mE.presentCat === cat(DE) && mE.program === prog(DE) &&
    mE.presenceRate === Math.round(cat(DE) / prog(DE) * 10000) / 100 && mE.efCalc === Math.round(PROC[DE] / 1060 * 100) / 100 && mE.hcLastDay === Number(DE1.replace(/-/g, '')) &&
    m0.efficiency === 398 && m1.efSource === 2 && m1.efOficial === null && m1.efficiency === Math.round(PROC[DE1] / (360 + 640) * 100) / 100 && m1.present === 1000,
    'V4.36 Eficiência: a da matriz quando ela tem o dia; sem ela, Qtd processada (JMS) ÷ efetivos + temporários; presença por turno e por categoria',
    {mE, m1});
  const dsE = cE.JTCore_.decodeDataset(cE.getDashboardData('efficiency', {from: DE, to: DE}).dataset);
  const sumE = (col, f) => dsE.filter(r => r.column === col && (!f || f(r))).reduce((a, r) => a + Number(r.qty), 0);
  const catE = cE.getPublicCatalog_().filter(x => x.key === 'efficiency')[0];
  check(sumE('Efetivos') === 380 && sumE('Temporários') === 680 && sumE('Efetivos', r => r.shift === 'T3') === 150 && sumE('Presentes') === cat(DE) &&
    sumE('Programados') === prog(DE) && sumE('Presentes', r => r.role === 'Temporário') === 310 && catE.efficiency === true &&
    catE.filters.map(x => x.key).join() === 'shift,role' && catE.charts.map(x => x.key).join() === 'mEff,mQty,shiftPresent,rolePresent' &&
    catE.crossTables.map(x => x.rowDim + ':' + x.cols.join('+')).join() === 'shift:Efetivos+Temporários,role:Presentes+Programados',
    'V4.36 Eficiência: lista do dia (efetivos/temporários por turno; presentes/programados por categoria); filtros, gráficos e tabelas',
    {n: dsE.length, charts: catE.charts.map(x => x.key)});
  const b0 = (seenE[0] || {}).body || {};
  check(b0.agentCode === '370000' && b0.scansitecode === '30001' && b0.mergeWaybill === 1 && b0.countryId === '1' && /^\d{4}-\d{2}-\d{2} 00:00:00$/.test(b0.startTime) &&
    /23:59:59$/.test(b0.endTime) && seenE.every(x => x.headers.Routename === 'TransitPortNew') &&
    feishu.filter(f => /\/values\//.test(f.url)).some(f => /p1!CW1:GR8\?/.test(decodeURIComponent(f.url))),
    'V4.33 Eficiência: pedido do JMS como na captura (SPE 370000, SP GRU 30001, Pedido principal, dia inteiro); planilha larga lida em blocos de 100 colunas', b0);
  // Acesso vencido: renova sozinho (uma vez; o token de renovação troca).
  cE.setProp_('FEISHU_USER_EXPIRA', '0');
  const nOauth = () => feishu.filter(f => /oauth\/token$/.test(f.url)).length, n1 = nOauth();
  const tokEsperado = tokN + 1, tk = cE.efUserToken_(), tk2 = cE.efUserToken_();
  check(tk === 'u-' + tokEsperado && tk2 === tk && nOauth() === n1 + 1 && cE.__state.props.FEISHU_USER_SEGREDO === 'r-' + tokEsperado && !cE.__state.props.FEISHU_USER_ERRO,
    'V4.36 Eficiência: acesso da conta vencido é renovado sozinho, uma vez (o token de renovação troca)', {tk, n: nOauth() - n1});
  // A matriz muda as planilhas à mão: a conferência de hora em hora põe na fila só os dias que mudaram (e espera 50 min para conferir de novo).
  EFF[DE] = 430; PR[DE][0] = [125, 300]; EFF[DE1] = 405; montar();
  cE.setProp_('EF_CONFERENCIA_AT', '0');
  const hr = cE.syncHourly(), nQ = cE.efQueueSheetChanges_();
  runAll(cE);
  const mE2 = mt(DE), m12 = mt(DE1);
  check(hr.ok && nQ === 0 && mE2.efficiency === 430 && mE2.presentEfetivos === 385 && mE2.presentEfT1 === 125 && m12.efficiency === 405 && m12.efSource === 1 &&
    cE.allTabRows_('LOG').some(r => /Eficiência: 2 dia\(s\) com números novos ou mudados/.test(String(r[4]))),
    'V4.36 Eficiência: de hora em hora os dias mudados nas planilhas voltam para a fila (a matriz preenche depois); 50 min até a próxima conferência', {mE2, m12, nQ});
  // V4.36.2: só a divisão dos turnos e as categorias mudam (o total do dia é o mesmo): a lista do dia (gráfico e tabelas) acompanha
  // o cartão — antes ela só era refeita quando o total mudava (o T1 "TI" aparecia no cartão e não no gráfico). Categorias com os
  // números do print do usuário (26-nov da planilha EFI GRU).
  PR[DE][0] = [130, 300]; PR[DE][1] = [105, 200]; P1[DE] = [[30, 30], [7, 7], [541, 655], [277, 383], [432, 433]]; montar();
  cE.setProp_('EF_CONFERENCIA_AT', '0');
  const jmsAntes = seenE.length, nS = cE.efQueueSheetChanges_(), mNaHora = mt(DE);
  const filaDE = cE.pendingJobs_().filter(j => j.indicator === 'efficiency' && j.date === DE && j.type === 'SUMMARY').length;
  check(mNaHora.presentCat === 1287 && mNaHora.presentOper === 541 && mNaHora.presentEfT1 === 130 && mNaHora.processed === PROC[DE] && mNaHora.efficiency === 430 &&
    filaDE === 0 && seenE.length === jmsAntes,
    'V4.36.5 Eficiência: os números das planilhas entram na hora nos dias gravados (sem a fila e sem consultar o JMS)', {mNaHora, filaDE});
  runAll(cE);
  const dsS = cE.JTCore_.decodeDataset(cE.getDashboardData('efficiency', {from: DE, to: DE}).dataset);
  const sumS = (col, f) => dsS.filter(r => r.column === col && (!f || f(r))).reduce((a, r) => a + Number(r.qty), 0);
  check(nS === 1 && mt(DE).present === mE2.present && sumS('Efetivos', r => r.shift === 'T1') === 130 && sumS('Efetivos', r => r.shift === 'T2') === 105 &&
    sumS('Temporários', r => r.shift === 'T1') === 300 && sumS('Presentes') === 1287 && sumS('Programados') === 1508 &&
    sumS('Presentes', r => r.role === 'Operacional') === 541 && sumS('Programados', r => r.role === 'Diarista') === 433 && mt(DE).presentCat === 1287 &&
    cE.__state.props.EF_LISTAS_REFEITAS === '4.36.2',
    'V4.36.2 Eficiência: turnos e categorias mudam sem mudar o total — a lista do dia (gráfico e tabelas) é refeita junto com o cartão',
    {nS, n: dsS.length, t1: sumS('Efetivos', r => r.shift === 'T1'), pres: sumS('Presentes')});
  // V4.36.3: gráficos, tabelas e relatórios montados dos números do cartão — mesmo com o arquivo do dia velho (sem o T1 e sem as
  // categorias, como ficou no computador do usuário até a fila refazer), o painel mostra o mesmo que o cartão.
  const cfgEf = cE.getIndicatorConfig_('efficiency'), velho = cE.GroupAccumulator_(cfgEf);
  velho.addRow({date: DE, column: 'Efetivos', shift: 'T2', role: '', qty: 1}); velho.addRow({date: DE, column: 'Temporários', shift: 'T3', role: '', qty: 1});
  cE.saveDayDataset_('efficiency', DE, velho.build(), 1, 2);
  const dsV = cE.JTCore_.decodeDataset(cE.getDashboardData('efficiency', {from: DE, to: DE}).dataset);
  const sumV = (col, f) => dsV.filter(r => r.column === col && (!f || f(r))).reduce((a, r) => a + Number(r.qty), 0);
  const repV = cE.getArchivedRange_('efficiency', DE, DE), mV3 = mt(DE);
  check(sumV('Efetivos', r => r.shift === 'T1') === mV3.presentEfT1 && sumV('Temporários', r => r.shift === 'T3') === mV3.presentTpT3 &&
    sumV('Presentes', r => r.role === 'Operacional') === mV3.presentOper && sumV('Programados') === mV3.program && mV3.presStatus === 0 &&
    repV.rows.filter(r => r.column === 'Efetivos' && r.shift === 'T1').reduce((a, r) => a + Number(r.qty), 0) === mV3.presentEfT1 && repV.fullyLoaded,
    'V4.36.3 Eficiência: gráficos, tabelas e relatórios vêm dos números do cartão (arquivo do dia velho não aparece mais)', {n: dsV.length, mV3});
  // Uma vez, ao atualizar: as listas dos dias gravados antes são refeitas.
  cE.setProp_('EF_LISTAS_REFEITAS', '');
  cE.setProp_('EF_CONFERENCIA_AT', String(Date.now()));
  cE.efQueueSheetChanges_();
  const pendE = cE.pendingJobs_().filter(j => j.indicator === 'efficiency' && j.type === 'DETAIL_INIT').map(j => j.date);
  check([DE0, DE, DE1].every(d => pendE.indexOf(d) >= 0) && cE.__state.props.EF_LISTAS_REFEITAS === '4.36.2',
    'V4.36.2 Eficiência: ao atualizar, as listas dos dias já gravados são refeitas uma vez', pendE);
  runAll(cE);
  // A matriz apaga um dia antigo da planilha: o painel continua com o que leu.
  EFF[DE0] = ''; delete PR[DE0]; P1[DE0] = P1[DE0].map(v => [null, v[1]]); montar();
  cE.enqueueJobs_([['SUMMARY', 'efficiency', DE0, 0]], {reset: true});
  runAll(cE);
  const m02 = mt(DE0);
  check(m02.efficiency === 398 && m02.efSource === 1 && m02.presentEfetivos === 374 && m02.presentAdm === 30 && m02.processed === PROC[DE0],
    'V4.36 Eficiência: dia lido fica gravado — apagado depois na planilha, o painel continua com os números lidos', m02);
  const dg = cE.diagnosticarEficiencia(DE), st = cE.statusPlanilhasFeishu(), stJs = JSON.stringify(st);
  check(dg.planilhas.eficienciaDaMatriz === 430 && /430 \(da matriz\)/.test(String(dg.eficiencia)) && dg.jms.processed === PROC[DE] && dg.gravado.origem === 'matriz' &&
    st.conectado && st.renovavel && st.app && st.linkPresenca && st.linkEficiencia && [tk, 'r-' + tokEsperado, 'segredo-teste'].every(x => stJs.indexOf(x) < 0),
    'V4.36 Eficiência: diagnosticarEficiencia e a situação da conexão (sem tokens)', {dg, st});
  // Token de renovação recusado: aviso para entrar de novo; os dias gravados continuam e o dia avisa que o Feishu não foi lido.
  cE.setProp_('FEISHU_USER_SEGREDO', 'r-invalido'); cE.setProp_('FEISHU_USER_EXPIRA', '0');
  const tV = cE.testarPlanilhasFeishu();
  cE.setProp_('EF_AVISO_FEISHU', '');
  cE.enqueueJobs_([['SUMMARY', 'efficiency', DE, 0]], {reset: true});
  runAll(cE);
  const mV = mt(DE);
  check(tV.ok === false && /venceu — entre de novo/.test(tV.erro) && /Entrar com o Feishu/.test(tV.erro) && /venceu/.test(cE.__state.props.FEISHU_USER_ERRO || '') &&
    mV.efficiency === 430 && mV.feishuFail === 1 && mV.presentEfetivos === 385 && cE.allTabRows_('LOG').some(r => /Eficiência: planilhas do Feishu não lidas/.test(String(r[4]))),
    'V4.36 Eficiência: acesso recusado pede para entrar de novo; o painel continua com os dias gravados', {tV, mV});
  const off = cE.desconectarFeishu(), st2 = cE.statusPlanilhasFeishu();
  check(off.ok && !st2.conectado && !cE.__state.props.FEISHU_USER_TOKEN && !cE.__state.props.FEISHU_USER_SEGREDO && cE.efQueueSheetChanges_(true) === 0,
    'V4.36 Eficiência: desconectar apaga o acesso da conta (e a conferência de hora em hora para)', st2);
  // V4.36.4: dias gravados com as categorias da base do formulário antiga (V4.33): saem uma vez (ao abrir o painel), a eficiência fica.
  const cF = ctxE({});
  cF.upsertRate_({indicator: 'efficiency', date: DE, rate: 412, errorCount: 1060, totalCount: PROC[DE], empty: false,
    raw: {date: DE, processed: PROC[DE], efOficial: 412, efficiency: 412, efSource: 1, presentEfetivos: 380, presentTemporarios: 680, present: 1060,
      presentAdm: 120, presentAssist: 478, presentOper: 3501, presentTemp: 1259, presentDiar: 6811, presentCat: 12169, program: 22403, presenceRate: 54.32,
      programAdm: 200, programAssist: 500, programOper: 9000, programTemp: 2703, programDiar: 10000, headcountRows: 3}});
  const antes = (cF.getRateDay_('efficiency', DE) || {}).metrics || {};
  cF.getDashboardData('efficiency', {from: DE, to: DE});
  const depois = (cF.getRateDay_('efficiency', DE) || {}).metrics || {};
  check(antes.presentAdm === 120 && depois.presentAdm === null && depois.presentDiar === null && depois.presentCat === null && depois.program === null &&
    depois.presenceRate === null && depois.efficiency === 412 && depois.present === 1060 && depois.presentEfetivos === 380 && cF.__state.props.EF_CATEGORIAS_LIMPAS === '1' &&
    cF.allTabRows_('LOG').some(r => /categorias da base do formulário antiga tiradas de 1 dia/.test(String(r[4]))),
    'V4.36.4 Eficiência: as categorias da base do formulário antiga saem dos dias gravados (a eficiência e a presença da matriz ficam)', {antes, depois});
  // Sem nada configurado: o volume do JMS entra (sem a eficiência) e o LOG avisa; App Secret errado; link que não é de planilha.
  const cN = ctxE({});
  cN.queueHistory(DE, DE, true);
  runAll(cN);
  const mN = (cN.getRateDay_('efficiency', DE) || {}).metrics || {}, tN = cN.testarPlanilhasFeishu();
  secret = 'outro';
  let errS = '';
  try { ctxE(LINKS).efConectar_('codigo-teste', RET); } catch (e) { errS = e.message; }
  secret = 'segredo-teste';
  const cD = ctxE(Object.assign({}, LINKS, {FEISHU_LINK_PRESENCA: 'https://empresa-teste.feishu.cn/wiki/WIKIDOC', FEISHU_LINK_EFICIENCIA: ''}));
  cD.efConectar_('codigo-teste', RET);
  const tD = cD.testarPlanilhasFeishu(), tX = ctxE(Object.assign({}, LINKS, {FEISHU_LINK_PRESENCA: 'https://empresa-teste.feishu.cn/base/ABC'})).testarPlanilhasFeishu();
  check(mN.processed === PROC[DE] && mN.present === null && mN.efficiency === null && mN.feishuFail === 1 && mN.presStatus === 1 &&
    cN.allTabRows_('LOG').some(r => /Eficiência: planilhas do Feishu não lidas/.test(String(r[4]))) &&
    tN.ok === false && /falta App ID e App Secret/.test(tN.erro) && /confira o App ID e o App Secret/.test(errS) &&
    tD.ok === false && /não tem planilha dentro/.test(tD.erro) && tX.ok === false && /não reconhecido/.test(tX.erro),
    'V4.36 Eficiência: sem as planilhas entra só o JMS (aviso no LOG); App Secret errado e link que não é de planilha: mensagens com a dica', {mN, tN, errS, tD, tX});
}

// ---------- V4.37: Extravio (Relatório de Taxa de Extravio) ----------
{
  const DL = '2026-09-19', DL0 = '2026-09-18', dl = {[DL0]: makeDay(DL0, 41), [DL]: makeDay(DL, 43)};
  const ls = dl[DL].ls, sumW = l => l.reduce((a, r) => a + Number(r.responsibilityCount), 0);
  // Cabeçalhos capturados (PDF): Routename lossRate e Routernamelist 服务质量>报表管理>遗失率报表 (codificado, como o navegador).
  const hL = ctx.jmsHeaders_('https://gw.jtjms-br.com/servicequality/missingStatisticsReport/page');
  const hLd = ctx.jmsHeaders_('https://gw.jtjms-br.com/servicequality/missingStatisticsReport/detailPage');
  check(hL.Routename === 'lossRate' && hLd.Routename === 'lossRate' &&
    hL.Routernamelist === '%E6%9C%8D%E5%8A%A1%E8%B4%A8%E9%87%8F%3E%E6%8A%A5%E8%A1%A8%E7%AE%A1%E7%90%86%3E%E9%81%97%E5%A4%B1%E7%8E%87%E6%8A%A5%E8%A1%A8',
    'Extravio: Routename/Routernamelist iguais à captura do PDF', hL);
  // (a) Descoberta do "transit center": o 1º candidato (3) devolve a linha da base; a resposta serve de 1ª página (sem consulta repetida).
  const cL = freshCtx(dl, null, {DATA_START_DATE: DL0});
  cL.queueHistory(DL0, DL, true);
  runAll(cL);
  const lossF = cL.__state.fetches.filter(f => /missingStatisticsReport/.test(f.url));
  // Todos (sem mainSubCode); as consultas de cada opção de "Pedidos principais/filhos" ficam à parte.
  const allF = lossF.filter(f => f.payload.mainSubCode === undefined), optF = lossF.filter(f => f.payload.mainSubCode !== undefined);
  const sumF = allF.filter(f => /\/page$/.test(f.url) && f.payload.startDate === DL), detF = allF.filter(f => /detailPage$/.test(f.url));
  const rL = cL.getRateDay_('loss', DL), stL = cL.getDayStatus_('loss', DL);
  const expPpm = Math.round(sumW(ls) / dl[DL].lsBase * 1e6 * 100) / 100;
  check(cL.__state.props.JMS_EXTRAVIO_ORGTYPE_AUTO === '3' && sumF.length >= 1 && lossF.filter(f => /\/page$/.test(f.url)).every(f => f.payload.orgType === 3) && sumF.every(f => f.payload.orgType === 3 && f.payload.networkCode === '30001' &&
      f.payload.dateType === 1 && f.payload.startDate === f.payload.endDate && f.payload.countryId === '1') &&
    detF.length > 0 && detF.every(f => f.payload.agentCode === '370000' && f.payload.networkCode === '30001' && f.payload.orgType === 3 &&
      f.payload.beginDate === f.payload.endDate && f.payload.size === 100),
    'Extravio: transit center descoberto (orgType 3) e guardado; resumo e lista com os filtros fixos (SP GRU 30001, Todos)',
    {auto: cL.__state.props.JMS_EXTRAVIO_ORGTYPE_AUTO, sum: sumF.map(f => f.payload), det: detF.slice(0, 1).map(f => f.payload)});
  check(rL && Math.abs(rL.rate - expPpm) < 0.011 && rL.errorCount === sumW(ls) && rL.totalCount === dl[DL].lsBase && stL.details === 'COMPLETE' &&
    rL.metrics && Math.abs(rL.metrics.realMissTotal + rL.metrics.exceedSlaMissTotal - rL.errorCount) < 0.001 && rL.metrics.missingAmount > 0,
    'Extravio: taxa do JMS em ppm, extraviados com meio pedido (responsabilidade dividida), real + fora do prazo = total', {rL, expPpm, w: sumW(ls)});
  check(ls.some(r => r.responsibilityCount === '0.50') && rL.errorCount < ls.length, 'Extravio: tickets com meio pedido (0,5) contam meio no total do JMS',
    {w: sumW(ls), n: ls.length});
  // Dia com número ímpar de meios pedidos: o total fica com ",5" (como "5463.50" na tela).
  const odd = Object.keys(dl).map(d => sumW(dl[d].ls)).concat([1, 2, 3, 4, 5].map(k => sumW(makeDay(DL, 50 + k).ls))).some(v => v % 1 === 0.5);
  check(odd, 'Extravio: o simulado tem dia com meio pedido no total', odd);
  // (b) Lista: um ticket por linha, com ticket, tipos, valor, origem, unidade responsável e extravio real / fora do prazo.
  const C = cL.JTCore_, dash = cL.getDashboardData('loss', {from: DL, to: DL}), rows = C.decodeDataset(dash.dataset);
  const byWb = {}; ls.forEach(r => { byWb[r.waybillNo] = r; });
  const okRow = r => { const o = byWb[r.shipment]; return o && r.ticket === o.orderNo && r.reason === o.firstTypeName && r.errorType === o.secondTypeName &&
    Number(r.amount) === Number(o.missingAmount) && r.client === o.orderSourceName && r.station === 'SP GRU' && r.regDay === o.orderCreateTime.slice(0, 10) &&
    r.lossKind === (/SLA/.test(o.firstTypeName) ? 'Fora do prazo (SLA)' : 'Extravio real') && r.closeTime === o.orderFinishTime; };
  check(rows.length === ls.length && rows.every(okRow), 'Extravio: lista do número vermelho com os campos da tela', {n: rows.length, exp: ls.length, r0: rows[0]});
  // (b2) "Pedidos principais/filhos" (como a tela do JMS): principal = MAIN, secundário descoberto (SUB); taxa do JMS de cada opção e as
  // remessas de cada uma marcadas pela lista do JMS.
  const child = r => /-\d{3}$/.test(r.waybillNo), lsMain = ls.filter(r => !child(r)), lsSub = ls.filter(child);
  const okMap = JSON.parse(cL.__state.props.JMS_ORDERKIND_LOSS || '{}'), rMain = cL.getRates_('loss:main', DL, DL)[0], rSub = cL.getRates_('loss:sub', DL, DL)[0];
  const subBase = Math.round(dl[DL].lsBase * 0.12);
  // A marcação de cada remessa é feita na tela (Core.applyOrderKinds), pela lista do JMS de cada opção (orderKindTags).
  const rowsK = C.applyOrderKinds(rows.map(r => Object.assign({}, r)), {field: 'orderKind', values: {main: 'Pedido principal', sub: 'Pedido secundário'}}, dash.orderKindTags);
  const kindsOk = rowsK.every(r => r.orderKind === (child(byWb[r.shipment]) ? 'Pedido secundário' : 'Pedido principal')) &&
    !!(dash.orderKindTags && dash.orderKindTags[DL] && dash.orderKindTags[DL].kind === 'sub' && dash.orderKindTags[DL].w.length === lsSub.length);
  check(okMap.main === 'MAIN' && okMap.sub === 'SUB' && rMain && rSub && rMain.errorCount === sumW(lsMain) && rSub.errorCount === sumW(lsSub) &&
    rSub.totalCount === subBase && Math.abs(rSub.rate - Math.round(sumW(lsSub) / subBase * 1e6 * 100) / 100) < 0.011 && kindsOk &&
    optF.every(f => ['MAIN', 'SUB', 'CHILD', 'SON', 'SECONDARY', 'SUBORDER'].indexOf(f.payload.mainSubCode) >= 0),
    'Extravio: "Pedidos principais/filhos" com a taxa do JMS de cada opção (principal MAIN, secundário descoberto) e as remessas separadas',
    {okMap, rMain, rSub, kindsOk});
  const dMain = cL.getDashboardData('loss', {from: DL, to: DL, filters: {orderKind: ['Pedido secundário']}});
  const vSub = ((dMain.rateVariants || {}).sub || []).filter(v => v.date === DL)[0];
  check(vSub && Math.abs(vSub.errorCount - sumW(lsSub)) < 0.001 && vSub.totalCount === subBase && !vSub.estimated,
    'Extravio: escolhendo "Pedido secundário", o painel recebe a taxa do JMS dessa opção', dMain.rateVariants);
  // (b3) V4.37.2: a opção guarda os outros números da linha do JMS dela (valor extraviado, extravio real, fora do prazo) e, quando
  // qualquer número de Todos muda no JMS (mesmo só o valor, com a mesma quantidade), as opções são consultadas de novo.
  const money = l => Math.round(l.reduce((a, r) => a + Number(r.missingAmount), 0) * 100) / 100;
  const mSub = vSub && vSub.metrics;
  check(mSub && Math.abs(mSub.missingAmount - money(lsSub)) < 0.01 && Math.abs(mSub.realMissTotal + mSub.exceedSlaMissTotal - sumW(lsSub)) < 0.001,
    'Extravio: a opção traz o valor extraviado e o extravio real / fora do prazo da linha do JMS dela', mSub);
  const alvo = lsSub[0], antes = alvo.missingAmount;
  alvo.missingAmount = (Number(antes) + 100).toFixed(2);
  cL.enqueueJobs_([['SUMMARY', 'loss', DL, 0]], {reset: true});
  runAll(cL);
  const vSub2 = ((cL.getDashboardData('loss', {from: DL, to: DL}).rateVariants || {}).sub || []).filter(v => v.date === DL)[0];
  check(vSub2 && vSub2.metrics && Math.abs(vSub2.metrics.missingAmount - money(lsSub)) < 0.01 && vSub2.errorCount === sumW(lsSub),
    'Extravio: mudou só o valor no JMS (mesma quantidade) — a opção é consultada de novo e segue o JMS', {antes: mSub && mSub.missingAmount, depois: vSub2 && vSub2.metrics});
  alvo.missingAmount = antes;
  // (c) Catálogo: painel do principal, em ppm, sem meta informada, com os gráficos do pedido.
  const catL = cL.getPublicCatalog_().filter(x => x.key === 'loss')[0];
  check(catL && catL.goal.unit === 'ppm' && catL.goal.value === 800 && catL.goal.direction === 'max' && catL.goal.strict === true && catL.hideShiftCards === true &&
    ['lossKind', 'reason', 'errorType', 'client', 'station', 'regDay'].every(k => catL.charts.some(ch => ch.key === k)) &&
    catL.table.some(t => t[0] === 'ticket') && catL.order > cL.getPublicCatalog_().filter(x => x.key === 'damage')[0].order &&
    catL.filters.some(f => (f.key || f) === 'orderKind') && catL.orderKinds && catL.orderKinds.values.sub === 'Pedido secundário',
    'Extravio: painel no principal (depois da Avaria), em ppm, meta abaixo de 800 ppm, gráficos e tabela', catL && {goal: catL.goal, charts: catL.charts.map(c => c.key)});
  const gL = v => cL.JTCore_.goalMet(v, catL.goal);
  check(gL(799.99) === true && gL(800) === false && gL(4957.14) === false, 'Extravio: meta abaixo de 800 ppm (800 já fica fora)', [gL(799.99), gL(800), gL(4957.14)]);
  // (d) Outro número de transit center (2): a descoberta acha; com a Propriedade, nenhuma descoberta.
  const c2 = freshCtx({[DL]: makeDay(DL, 43)}, {lossOrgType: 2}, {DATA_START_DATE: DL});
  c2.queueHistory(DL, DL, true); runAll(c2);
  const f2 = c2.__state.fetches.filter(f => /missingStatisticsReport\/page$/.test(f.url)).map(f => f.payload.orgType);
  const c3 = freshCtx({[DL]: makeDay(DL, 43)}, {lossOrgType: 5}, {DATA_START_DATE: DL, JMS_EXTRAVIO_ORGTYPE: '5'});
  c3.queueHistory(DL, DL, true); runAll(c3);
  const f3 = c3.__state.fetches.filter(f => /missingStatisticsReport\/page$/.test(f.url)).map(f => f.payload.orgType);
  // (as consultas de cada opção de "Pedidos principais/filhos" também vão com o número achado)
  check(c2.__state.props.JMS_EXTRAVIO_ORGTYPE_AUTO === '2' && f2[0] === 3 && f2.length > 1 && f2.slice(1).every(x => x === 2) && c2.getRateDay_('loss', DL) &&
    f3.length && f3.every(x => x === 5) && !c3.__state.props.JMS_EXTRAVIO_ORGTYPE_AUTO && c3.getDayStatus_('loss', DL).details === 'COMPLETE',
    'Extravio: transit center 2 descoberto na 2ª consulta; JMS_EXTRAVIO_ORGTYPE manda (sem descoberta)', {f2, f3});
  // (e) Nenhum candidato devolve a base (só a Regional, com orgType 1): erro claro, nada gravado, a Regional não entra.
  const c4 = freshCtx({[DL]: makeDay(DL, 43)}, {lossOrgType: 9}, {DATA_START_DATE: DL});
  c4.queueHistory(DL, DL, true); runAll(c4);
  const err4 = c4.allTabRows_('LOG').map(r => String(r[4] || '')).filter(m => /Extravio/.test(m)).join(' | ');
  check(!c4.getRateDay_('loss', DL) && !c4.__state.props.JMS_EXTRAVIO_ORGTYPE_AUTO && /JMS_EXTRAVIO_ORGTYPE/.test(err4) && /transit center/.test(err4),
    'Extravio: sem a linha da base, erro com o passo a passo (JMS_EXTRAVIO_ORGTYPE) e nada gravado', err4.slice(0, 400));
  // (f) Payload direto (orgType já conhecido): resumo e lista.
  const cP = freshCtx({}, null, {JMS_EXTRAVIO_ORGTYPE: '3'});
  const pS = cP.buildPayload_('loss', DL, 1, 20, false), pD = cP.buildPayload_('loss', DL, 2, 100, true);
  check(JSON.stringify(pS) === JSON.stringify({current: 1, size: 20, networkCode: '30001', dateType: 1, orgType: 3, startDate: DL, endDate: DL, countryId: '1'}) &&
    JSON.stringify(pD) === JSON.stringify({current: 2, size: 100, agentCode: '370000', networkCode: '30001', orgType: 3, beginDate: DL, endDate: DL, countryId: '1'}),
    'Extravio: payloads no formato da captura', {pS, pD});
}

console.log('OK: ' + passed + ' verificações do servidor passaram (JMS simulado; não valida o acesso real).');
