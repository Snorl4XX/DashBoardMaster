/** Normalização dos detalhes do JMS e montagem dos dados enviados ao dashboard. */

const SEGMENT_FIRST_CODE_ = {wrong_send: 1, sorting_error: 1, missing_receipt: 1, missing_dispatch: 1};

/** Campos guardados nos arquivos diários (formato colunar da V3.7). */
const STORE_FIELDS_ = ['date', 'shipment', 'eventTime', 'receiptTime', 'expeditionTime', 'login', 'segment', 'destination',
  'lot', 'client', 'offenderBase', 'errorType', 'tripId', 'route', 'reason', 'idealTime', 'idealTimeFull', 'correctDest',
  'shift', 'receiptShift', 'expeditionShift', 'interval', 'segmentRaw', 'station', 'product', 'content', 'amount', 'regDay',
  'locationMain', 'locationSub', 'column', 'destCenter', 'destBase', 'qty', 'port', 'sackType', 'items', 'packType', 'source', 'chip',
  'waybill', 'pieces', 'scanType', 'aging', 'problem', 'senderRegional', 'senderBase', 'recentBase', 'orderSource', 'destRegional', 'destState', 'deliveryBase',
  // V4.12 (Triagem Errada): 1º + 2º segmento ("SP,391-18"). V4.12.6: código de três segmentos completo (fórmula do WPS).
  'segmentPair', 'segmentFull',
  // V4.30 (PA SHEIN): hora de chegada ao SC e horário do bipe de coleta (colunas da lista do JMS).
  'scArrival', 'collectTime',
  // V4.37 (Extravio): número do ticket, conclusão do ticket, peso da responsabilidade e extravio real / fora do prazo.
  'ticket', 'closeTime', 'respShare', 'lossKind',
  // V4.40 (Envio Errado, eventRows): 2º, 3º… registro da mesma remessa no mesmo dia ('' no 1º): regNo.
  'regNo'];
/**
 * Campos extras lidos quando o indicador os configura (Fluxo de Lotes: entrada/saída, saca ecológica, itens, tipo, origem, chip;
 * Sem Movimentação: remessa, pedidos, tipo da última operação, aging, problemático, bases e destino).
 */
const EXTRA_FIELDS_ = ['port', 'sackType', 'items', 'packType', 'source', 'chip',
  'waybill', 'pieces', 'scanType', 'aging', 'problem', 'senderRegional', 'senderBase', 'recentBase', 'orderSource', 'destRegional', 'destState', 'deliveryBase',
  // V4.30 (PA SHEIN): hora de chegada ao SC e horário do bipe de coleta.
  'scArrival', 'collectTime',
  // V4.37 (Extravio).
  'ticket', 'closeTime', 'respShare', 'lossKind'];
/** Versão das regras de rederiveRow_. Arquivos com outra versão são recalculados na leitura. */
const DERIVE_VERSION_ = 1;

function normalizeDetailRow_(indicatorKey, raw, fallbackDate) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const f = cfg.fields || {};
  const read = fieldReader_(raw);
  const str = keys => { const v = read(keys || []).value; return v === null || v === undefined ? '' : String(v).trim(); };
  const eventTime = str(f.eventTime), receiptTime = str(f.receiptTime), expeditionTime = str(f.expeditionTime);
  const date = fallbackDate || normalizeDateFromValue_(str(f.date) || eventTime || receiptTime || expeditionTime, '');
  const shipment = str(f.shipment);
  if (!shipment) return null;
  const row = {
    indicator: indicatorKey, date: date, shipment: shipment,
    eventTime: eventTime, receiptTime: receiptTime, expeditionTime: expeditionTime,
    login: str(f.login), segment: str(f.segment), destination: str(f.destination), lot: str(f.lot),
    client: str(f.client), offenderBase: str(f.offenderBase), errorType: str(f.errorType), tripId: str(f.tripId),
    route: str(f.route), reason: str(f.reason), idealTime: str(f.idealTime), correctDest: str(f.correctDest)
  };
  // Campos da Avaria (e de indicadores futuros que os configurarem).
  if (f.station) row.station = str(f.station);
  if (f.product) row.product = str(f.product);
  if (f.content) row.content = str(f.content);
  if (f.amount) row.amount = str(f.amount);
  if (f.destCenter) row.destCenter = str(f.destCenter);
  if (f.destBase) row.destBase = str(f.destBase);
  if (f.locationMain) row.locationMain = str(f.locationMain);
  if (f.locationSub) row.locationSub = str(f.locationSub);
  EXTRA_FIELDS_.forEach(k => { if (f[k]) row[k] = str(f[k]); });
  // Valores reescritos antes (Config.gs → valueTransforms; Sem Movimentação: "Exceed 4 days with no track" → 4).
  Object.keys(cfg.valueTransforms || {}).forEach(k => {
    const t = cfg.valueTransforms[k], v = row[k];
    if (v) row[k] = String(v).replace(new RegExp(t.re, 'i'), t.to).trim();
  });
  // Valores do JMS em chinês/código como a tela mostra (Config.gs → valueMaps; ex.: 出港 → Partida, Y → Ecológica).
  Object.keys(cfg.valueMaps || {}).forEach(k => { const m = cfg.valueMaps[k], v = row[k]; if (v !== undefined && m[v] !== undefined) row[k] = m[v]; });
  // V4.37: classe do valor pela 1ª regra que casar (Config.gs → valueClasses; Extravio: tipo primário → real / fora do prazo).
  Object.keys(cfg.valueClasses || {}).forEach(k => {
    const v = row[k];
    if (!v) return;
    const hit = cfg.valueClasses[k].filter(c => new RegExp(c.re, 'i').test(v))[0];
    if (hit) row[k] = hit.to;
  });
  // Indicadores com docas guardam o 1º segmento COMPLETO ("BRE - SP"); o campo segment continua
  // só com o código ("BRE"), como nos gráficos de sempre. Destino e doca saem daqui (Core.applyDocks).
  // V4.8: com o 2º segmento ("BRE - SP,381-06"): os DCs novos (DC GRU, DC SSZ-SP, MOO…) saem por ele.
  if (cfg.docks && (cfg.docks.source || 'segment') === 'segment') row.segmentRaw = JTCore_.segmentHead2(row.segment);
  // V4.12 (Triagem Errada): segmento "SP,391-18" = 1º segmento + 2º segmento (segmentPairOf_).
  if (f.segment2) row.segmentPair = segmentPairOf_(raw, row, f.segment2).pair;
  // V4.12.6: código de três segmentos completo ("GRU,378-00,020"), para a coluna segmentBase (fórmula do WPS).
  if (f.segmentFull) row.segmentFull = str(f.segmentFull);
  return rederiveRow_(indicatorKey, row);
}

/**
 * V4.12.1/V4.12.2: 1º + 2º segmento de uma remessa da Triagem Errada ("GRU,391-05" = "primeiro segmento de pedido JMS" +
 * "Código de 2º Segmento do Pedido"). O nome do campo do 2º segmento no JMS não estava nas capturas: vale o 1º campo de `keys`
 * com um 2º segmento; sem nenhum, QUALQUER campo (texto, também dentro de um objeto) com um código "391-05" — sozinho
 * ("391-05"), colado ("GRU391-05") ou no código de três segmentos ("GRU,391-05,020"). Datas ("2026-10-08"), CEP
 * ("01234-567") e o 3º trecho ("020") não são 2º segmento. Sem o 1º segmento, ele sai das letras antes do código.
 * Devolve {pair, key} (key = campo de onde veio o 2º segmento, para o diagnóstico); pair vazio sem os dois.
 */
const SEG2_IN_TEXT_RE_ = /(^|[^0-9])(\d{3})\s*-\s*(\d{2})(?![0-9])/;
const SEG1_LEAD_RE_ = /^\s*(?:主\s*[:：]\s*)?([A-Za-z]{1,4}\d?)(?=[\s,，\-]*\d{3}\s*-\s*\d{2})/;
function segmentPairOf_(raw, row, keys) {
  const read = fieldReader_(raw || {});
  let first = JTCore_.firstSegment(row.segment), second = '', key = '';
  for (let i = 0; i < keys.length && !second; i++) {
    const hit = read([keys[i]]);
    const s = hit.value === null || hit.value === undefined || typeof hit.value === 'object' ? '' : JTCore_.secondSegment(hit.value);
    if (s) { second = s; key = hit.key || keys[i]; }
  }
  const look = (v, k) => {
    if (second || typeof v !== 'string' || v.length > 40) return;
    const m = SEG2_IN_TEXT_RE_.exec(v);
    if (!m) return;
    second = m[2] + '-' + m[3];
    key = k;
    const lead = SEG1_LEAD_RE_.exec(v);
    if (!first && lead) first = lead[1].toUpperCase();
  };
  if (!second && raw) {
    Object.keys(raw).forEach(k => {
      const v = raw[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach(k2 => look(v[k2], k + '.' + k2));
      else look(v, k);
    });
  }
  if (!second) second = JTCore_.secondSegment(row.segment);
  return {pair: JTCore_.segmentPair(first, second), key: key};
}

/**
 * Normaliza uma página/fatia do JMS. Se o JMS mandou registros mas NENHUM tem o
 * campo da remessa, é erro de mapeamento: antes o dia era gravado vazio e os
 * gráficos ficavam "sem dados" sem nenhum aviso.
 */
/** V4.24.3: dias do período com a lista gravada abaixo do total do JMS (CHECK_COUNTS): {date, saved, expected}. */
function shortDetailDays_(indicatorKey, from, to) {
  const sm = statusMap_(indicatorKey, from, to), out = [];
  Object.keys(sm).forEach(key => {
    const st = sm[key];
    if (st.details !== 'CHECK_COUNTS' || !(st.expectedRecords > st.savedRows + countTolerance_(st.expectedRecords))) return;
    out.push({date: key.slice(indicatorKey.length + 1), saved: st.savedRows, expected: st.expectedRecords});
  });
  return out.sort((a, b) => a.date < b.date ? -1 : 1);
}

function normalizeRecords_(indicatorKey, date, records, type) {
  // Avaria: antes de normalizar, junta os dados da Consulta de Pacote Problemático (tabela 2).
  if (getIndicatorConfig_(indicatorKey).registration && records.length) enrichRegistrations_(indicatorKey, records);
  // Detalhe com várias listas (Recebimento): a coluna principal de cada remessa e os campos que não valem nela.
  const cfgN = getIndicatorConfig_(indicatorKey);
  const td = type ? (cfgN.detail.types || []).filter(t => t.type === type)[0] : null;
  // Campos agrupados que esta lista não usa ficam vazios (keep); copy: ID de viagem/turno no campo da lista.
  const drop = td && td.keep ? (cfgN.groupFields || []).filter(k => k !== 'column' && td.keep.indexOf(k) < 0) : [];
  const copy = td && td.copy ? Object.keys(td.copy) : [];
  // Fluxo de Lotes: cada saca da lista traz a base (proxySiteName). Saca de outra base = o JMS ignorou o filtro da base
  // no payload; nada é gravado (as páginas teriam as sacas de todas as bases).
  const siteF = cfgN.detail && cfgN.detail.siteNameField;
  if (siteF && records.length) {
    const key = v => String(v).toUpperCase().replace(/\s+/g, ' ').trim(), site = key(centerName_());
    const other = records.filter(r => r && r[siteF] && key(r[siteF]) !== site)[0];
    if (other) {
      throw new Error('Detalhe de ' + indicatorKey + ' ' + date + ' trouxe registros de outra base (' + String(other[siteF]).slice(0, 40) +
        '): payload do detalhe sem filtro. Importação bloqueada para não gravar dados errados.');
    }
  }
  const rows = [];
  for (let i = 0; i < records.length; i++) {
    const x = normalizeDetailRow_(indicatorKey, records[i], date);
    if (!x) continue;
    if (td) {
      // Coluna principal pela própria remessa (Fluxo de Lotes: saca ecológica ou não) ou pela lista baixada.
      x.column = cfgN.columnFrom ? (x[cfgN.columnFrom] || 'N/A') : td.column;
      copy.forEach(k => { x[k] = x[td.copy[k]]; });
      drop.forEach(k => { x[k] = ''; });
      (td.blank || []).forEach(k => { x[k] = ''; });
    }
    rows.push(x);
  }
  // V4.12: nenhuma remessa com o 2º segmento (o segmento fica só com o 1º, "SP"): avisa uma vez, com os campos recebidos.
  const f2 = cfgN.fields && cfgN.fields.segment2;
  if (f2 && rows.length >= 20 && !SEG2_WARNED_[indicatorKey] && !rows.some(r => String(r.segmentPair || '').indexOf(',') > 0)) {
    SEG2_WARNED_[indicatorKey] = 1;
    logSync_('WARN', indicatorKey, date, '2º segmento do pedido não veio no detalhe: o segmento fica só com o 1º (ex.: "SP"). Campos procurados: ' +
      f2.join('/') + '. Campos recebidos: ' + Object.keys(records[0] || {}).slice(0, 40).join(', ') + '. Rode diagnosticoCompleto.');
  }
  if (records.length && !rows.length) {
    const cfg = getIndicatorConfig_(indicatorKey);
    throw new Error('Nenhuma remessa reconhecida no detalhe de ' + indicatorKey + ' ' + date + ': o campo da remessa (' +
      (cfg.fields.shipment || []).join('/') + ') não veio. Campos recebidos: ' + Object.keys(records[0] || {}).slice(0, 40).join(', ') +
      '. Ajuste "fields" em Config.gs.');
  }
  return rows;
}

/**
 * Amostra das docas no detalhe do JMS (usada pelo diagnosticoCompleto): como o código de três
 * segmentos chega, em que destino/doca cada formato cai e quais 1os segmentos ficaram SEM DOCA
 * (para incluir em DOCKS_EXPEDICAO, Config.gs). Só códigos de roteamento; nada de remessa/cliente.
 */
function dockSampleReport_(indicatorKey, records) {
  const cfg = getIndicatorConfig_(indicatorKey);
  if (!cfg.docks || !records || !records.length) return null;
  const rows = [], raws = [];
  records.forEach(rec => {
    const row = normalizeDetailRow_(indicatorKey, rec, '');
    if (!row) return;
    rows.push(row);
    const v = fieldReader_(rec)(cfg.fields[cfg.docks.source || 'segment'] || []).value;
    raws.push(v === null || v === undefined ? '' : String(v).trim());
  });
  JTCore_.applyDocks(rows, cfg.docks);
  const byDock = {}, noDock = {}, examples = {};
  rows.forEach((r, i) => {
    byDock[r.dock] = (byDock[r.dock] || 0) + 1;
    const dest = r.dockDest || '(em branco)';
    if (r.dock === cfg.docks.fallback) noDock[dest] = (noDock[dest] || 0) + 1;
    if (raws[i] && !examples[dest]) examples[dest] = {codigo: raws[i].slice(0, 40), destino: dest, doca: r.dock, n: 0};
    if (examples[dest]) examples[dest].n++;
  });
  const top = obj => Object.keys(obj).map(k => ({valor: k, n: obj[k]})).sort((a, b) => b.n - a.n);
  return {
    amostra: rows.length,
    docas: top(byDock).map(x => ({doca: x.valor, n: x.n, pct: Math.round(x.n / rows.length * 1000) / 10})),
    semDoca: top(noDock),
    exemplos: Object.keys(examples).map(k => examples[k]).sort((a, b) => b.n - a.n).slice(0, 6)
  };
}

/**
 * V4.12: amostra do segmento "SP,391-18" (Triagem Errada, diagnosticoCompleto): quantas remessas trouxeram o 2º segmento, de
 * que campo do JMS ele veio e os mais ofensores da amostra. Só códigos de roteamento.
 */
function segmentSampleReport_(indicatorKey, records) {
  const cfg = getIndicatorConfig_(indicatorKey), keys = (cfg.fields && cfg.fields.segment2) || [];
  if (!keys.length || !records || !records.length) return null;
  const by = {}, from = {};
  let n = 0, com2 = 0;
  records.forEach(rec => {
    const row = normalizeDetailRow_(indicatorKey, rec, '');
    if (!row) return;
    n++;
    const v = String(row.segmentPair || '');
    if (v) by[v] = (by[v] || 0) + 1;
    if (v.indexOf(',') < 0) return;
    com2++;
    const k = segmentPairOf_(rec, row, keys).key;
    if (k) from[k] = (from[k] || 0) + 1;
  });
  const top = obj => Object.keys(obj).map(k => ({valor: k, n: obj[k]})).sort((a, b) => b.n - a.n);
  return {amostra: n, com2: com2, campo: (top(from)[0] || {}).valor || '', top: top(by).slice(0, 5),
    campos: Object.keys(records[0] || {}).slice(0, 60)};
}

/**
 * Avisa (SYNC_LOG) quando um campo USADO no painel veio vazio em TODAS as remessas do dia
 * (o gráfico/filtro daquela dimensão fica só com "Sem informação").
 * `emptyDims` = dimensões vazias no dia (DayAccumulator_.emptyFields).
 */
var FIELD_WARNED_ = {}, SEG2_WARNED_ = {};
function warnEmptyFields_(indicatorKey, date, emptyDims, sampleRaw, n) {
  if (FIELD_WARNED_[indicatorKey] || n < 20) return;
  const cfg = getIndicatorConfig_(indicatorKey);
  const used = clientFields_(cfg);
  const empty = emptyDims.filter(d => used.indexOf(d) >= 0 && cfg.fields[d]);
  if (!empty.length) return;
  FIELD_WARNED_[indicatorKey] = 1;
  logSync_('WARN', indicatorKey, date, 'Campos sempre vazios no detalhe (gráficos/filtros dessas dimensões ficam "N/A"): ' +
    empty.map(d => d + ' (' + cfg.fields[d].join('/') + ')').join(', ') + '. Campos recebidos: ' +
    Object.keys(sampleRaw || {}).slice(0, 40).join(', ') + '. Rode diagnosticoCompleto para conferir.');
}

/**
 * Recalcula os campos derivados a partir dos horários gravados. Aplicado também
 * ao ler arquivos antigos: correções de regra (turno, intervalo, 1º segmento)
 * valem para todo o histórico sem precisar baixar tudo de novo.
 */
function rederiveRow_(indicatorKey, row) {
  const cfg = indicatorCfg_(indicatorKey) || {};
  const r = row;
  const fill = fillEmpty_(cfg);
  Object.keys(fill).forEach(k => { if (r[k] === null || r[k] === undefined || String(r[k]).trim() === '') r[k] = fill[k]; });
  if (SEGMENT_FIRST_CODE_[indicatorKey]) r.segment = JTCore_.firstSegment(r.segment);
  if ((!r.lot || !String(r.lot).trim()) && cfg.emptyLotLabel) r.lot = cfg.emptyLotLabel.pt;
  if (indicatorKey === 'wrong_send' && !r.correctDest && r.route) r.correctDest = r.route; // arquivos da V2
  if (r.idealTime && /\d{4}-\d{2}-\d{2}/.test(r.idealTime)) {
    if (!r.idealTimeFull) r.idealTimeFull = r.idealTime;
    r.idealTime = JTCore_.timePart(r.idealTime) || r.idealTime;
  } else if (r.idealTime && !r.idealTimeFull) r.idealTimeFull = r.idealTime;
  const main = r.eventTime || r.expeditionTime || r.receiptTime;
  // Linha agrupada (Recebimento: qty, sem horário): o turno já vem gravado na combinação.
  if (cfg.grouped && !main && r.qty !== undefined && r.qty !== '') return r;
  r.shift = JTCore_.shiftOf(main);
  r.receiptShift = JTCore_.shiftOf(r.receiptTime);
  r.expeditionShift = JTCore_.shiftOf(r.expeditionTime || r.eventTime);
  r.interval = JTCore_.intervalOf(main);
  // Dia do bipe/registro (ex.: Avaria: "data do registro mais ofensora"), quando o indicador pede.
  if (cfg.eventDay) r.regDay = normalizeDateFromValue_(r.eventTime, '');
  return r;
}

/** Pedido principal ('main') ou filho ('sub' = remessa com sufixo "-001", "-002"…, como na remessa-mãe). */
function orderKindOf_(shipment) { return /-\d{1,4}$/.test(String(shipment === null || shipment === undefined ? '' : shipment).trim()) ? 'sub' : 'main'; }

/**
 * Campos que o JMS manda vazios com significado conhecido (Config.gs → fillEmpty).
 * '@center' = nome da base (JMS_CENTER_NAME). Vale na leitura, então corrige também o histórico.
 */
function fillEmpty_(cfg) {
  const out = {};
  Object.keys((cfg && cfg.fillEmpty) || {}).forEach(k => { const v = cfg.fillEmpty[k]; out[k] = v === '@center' ? centerName_() : v; });
  return out;
}

/** Uma linha por (data, remessa): mantém o primeiro bipe do dia. V4.40: com eventRows, uma linha por registro do JMS. */
function dedupeDetailRows_(rows, events) {
  const seen = {}, perShip = {};
  return rows.slice().sort((a, b) => String(a.eventTime || '').localeCompare(String(b.eventTime || ''))).filter(r => {
    const base = r.date + '|' + r.shipment, key = events ? base + '|' + eventSignature_(k => r[k]) : base;
    if (seen[key]) return false;
    seen[key] = 1;
    if (events) { const c = (perShip[base] || 0) + 1; perShip[base] = c; r.regNo = c > 1 ? String(c) : ''; }
    return true;
  });
}
/**
 * V4.40 — o que diferencia dois registros da mesma remessa no mesmo dia (Envio Errado: outro horário, outra próxima parada, outra
 * saca, outro login). Registro igual em tudo isso é o mesmo registro vindo duas vezes (páginas que se sobrepõem): fica um só.
 */
const EVENT_KEY_FIELDS_ = ['eventTime', 'destination', 'lot', 'login', 'correctDest', 'segmentFull'];
function eventSignature_(get) {
  return EVENT_KEY_FIELDS_.map(f => { const v = get(f); return v === null || v === undefined ? '' : String(v); }).join('\u0001');
}

// ------------------------------------------------------------------ formato colunar
/** Arquivo diário V3.7: {kind:'jt-day', v:2, dv, n, fields, dict, cols} (bem menor que uma lista de objetos). */
function encodeDayFile_(rows, fields) {
  const ds = JTCore_.encodeDataset(rows, fields || STORE_FIELDS_);
  ds.kind = 'jt-day'; ds.v = 2; ds.dv = DERIVE_VERSION_;
  return ds;
}
function isDayDataset_(x) { return !!(x && !Array.isArray(x) && x.kind === 'jt-day' && x.cols && x.dict); }
/** Pedaço do download (até 1000 remessas) guardado em formato colunar: ~10× menos memória que objetos. */
function chunkDataset_(rows) { return encodeDayFile_(rows); }

/**
 * Junta as remessas de um dia SEM manter um objeto por remessa (um dia de SC→SC
 * passa de 70 mil: como objetos, ~150 MB — perto do limite de memória do Apps
 * Script). Colunar + deduplicação por (data, remessa) mantendo o primeiro bipe,
 * exatamente como dedupeDetailRows_.
 */
function DayAccumulator_(events) {
  const fields = STORE_FIELDS_;
  const dict = {}, idx = {}, cols = {};
  fields.forEach(f => { dict[f] = []; idx[f] = new Map(); cols[f] = []; });
  const byKey = new Map(), perShip = new Map();
  let n = 0;
  function intern(f, v) {
    const s = v === null || v === undefined ? '' : String(v);
    const m = idx[f];
    let j = m.get(s);
    if (j === undefined) { j = dict[f].length; dict[f].push(s); m.set(s, j); }
    return j;
  }
  function add(get0) {
    const base = get0('date') + '|' + get0('shipment');
    // V4.40 (eventRows, Envio Errado): cada registro do JMS é uma linha; o 2º, 3º… da mesma remessa no dia levam regNo = 2, 3…
    const key = events ? base + '|' + eventSignature_(get0) : base;
    const at = byKey.get(key);
    if (at !== undefined) {
      const ev = get0('eventTime');
      if (!(String(ev === null || ev === undefined ? '' : ev) < dict.eventTime[cols.eventTime[at]])) return;
      fields.forEach(f => { if (f !== 'regNo') cols[f][at] = intern(f, get0(f)); });
      return;
    }
    let evNo = '';
    if (events) { const c = (perShip.get(base) || 0) + 1; perShip.set(base, c); evNo = c > 1 ? String(c) : ''; }
    const get = f => (f === 'regNo' ? evNo : get0(f));
    byKey.set(key, n);
    fields.forEach(f => { cols[f].push(intern(f, get(f))); });
    n++;
  }
  return {
    count: function () { return n; },
    addRow: function (r) { add(f => r[f]); },
    addRows: function (rows) { rows.forEach(r => add(f => r[f])); },
    addDataset: function (ds) {
      for (let i = 0; i < ds.n; i++) add(f => (ds.dict[f] && ds.cols[f] ? ds.dict[f][ds.cols[f][i]] : ''));
    },
    shiftCounts: function () {
      const c = {T1: 0, T2: 0, T3: 0, NA: 0};
      cols.shift.forEach(j => { const s = dict.shift[j]; if (c[s] !== undefined) c[s]++; else c.NA++; });
      return c;
    },
    /** Dimensões sem nenhum valor preenchido no dia. */
    emptyFields: function (list) { return list.filter(f => dict[f] && !dict[f].some(v => v !== '')); },
    build: function () { return {kind: 'jt-day', v: 2, dv: DERIVE_VERSION_, n: n, fields: fields, dict: dict, cols: cols}; }
  };
}
/**
 * Dia AGRUPADO (Recebimento: centenas de milhares de remessas por dia): soma as remessas por combinação dos
 * campos de cfg.groupFields, guardando a quantidade em qty. Mesma interface do DayAccumulator_. Aceita
 * remessas (qty vazio = 1) e linhas já agrupadas (soma qty). A "remessa" de cada linha é um código da
 * combinação (G1, G2…), para a linha não ser confundida com outra na leitura.
 */
function GroupAccumulator_(cfg) {
  const keys = cfg.groupFields;
  const fields = ['date', 'shipment'].concat(keys).concat(['qty']);
  const groups = new Map();
  let total = 0;
  function add(get) {
    const date = String(get('date') || '');
    const vals = keys.map(k => { const v = get(k); return v === null || v === undefined ? '' : String(v); });
    const key = date + '\u0001' + vals.join('\u0001');
    const q = get('qty'), n = q === undefined || q === null || q === '' ? 1 : (Number(q) || 0);
    total += n;
    const g = groups.get(key);
    if (g) { g.qty += n; return; }
    groups.set(key, {date: date, vals: vals, qty: n});
  }
  return {
    count: function () { return groups.size; },
    total: function () { return total; },
    addRow: function (r) { add(f => r[f]); },
    addRows: function (rows) { rows.forEach(r => add(f => r[f])); },
    addDataset: function (ds) {
      for (let i = 0; i < ds.n; i++) add(f => (ds.dict[f] && ds.cols[f] ? ds.dict[f][ds.cols[f][i]] : ''));
    },
    shiftCounts: function () {
      const c = {T1: 0, T2: 0, T3: 0, NA: 0}, si = keys.indexOf('shift');
      groups.forEach(g => { const s = si >= 0 ? g.vals[si] : ''; if (c[s] !== undefined) c[s] += g.qty; else c.NA += g.qty; });
      return c;
    },
    emptyFields: function (list) {
      return list.filter(f => { const i = keys.indexOf(f); if (i < 0) return false; for (const g of groups.values()) if (g.vals[i] !== '') return false; return true; });
    },
    build: function () {
      const rows = [];
      let i = 0;
      groups.forEach(g => {
        const r = {date: g.date, shipment: 'G' + (++i), qty: String(g.qty)};
        keys.forEach((k, j) => { r[k] = g.vals[j]; });
        rows.push(r);
      });
      const ds = encodeDayFile_(rows, fields);
      return ds;
    }
  };
}
/** Acumulador do dia conforme o indicador: remessa a remessa ou agrupado. */
function dayAccumulatorFor_(indicatorKey) {
  const cfg = getIndicatorConfig_(indicatorKey);
  return cfg.grouped ? GroupAccumulator_(cfg) : DayAccumulator_(!!cfg.eventRows);
}

/** Linhas (objetos) de um arquivo: aceita a lista antiga ou o formato colunar. */
function fileRows_(x) { return isDayDataset_(x) ? JTCore_.decodeDataset(x) : x; }

/**
 * Junta dias sem criar um objeto por remessa (o servidor do Apps Script tem pouca
 * memória). Saída idêntica ao encodeDataset que o navegador já decodifica.
 */
function DatasetBuilder_(fields, fill) {
  const dict = {}, idx = {}, cols = {};
  fields.forEach(f => { dict[f] = []; idx[f] = new Map(); cols[f] = []; });
  let n = 0;
  function intern(f, v) {
    if (fill && fill[f] && String(v).trim() === '') v = fill[f];
    const m = idx[f];
    let j = m.get(v);
    if (j === undefined) { j = dict[f].length; dict[f].push(v); m.set(v, j); }
    return j;
  }
  return {
    count: function () { return n; },
    addRows: function (rows) {
      rows.forEach(r => {
        fields.forEach(f => { const v = r[f]; cols[f].push(intern(f, v === null || v === undefined ? '' : String(v))); });
        n++;
      });
    },
    addEncoded: function (ds) {
      const maps = {};
      fields.forEach(f => {
        const src = ds.dict && ds.dict[f];
        maps[f] = src && ds.cols[f] ? src.map(v => intern(f, v)) : null;
        if (!maps[f]) maps[f] = intern(f, '');
      });
      fields.forEach(f => {
        const m = maps[f], out = cols[f];
        if (typeof m === 'number') { for (let i = 0; i < ds.n; i++) out.push(m); }
        else { const src = ds.cols[f]; for (let i = 0; i < ds.n; i++) out.push(m[src[i]]); }
      });
      n += ds.n;
    },
    build: function () { return {v: 1, n: n, fields: fields, dict: dict, cols: cols}; }
  };
}
/** Coletor de linhas (relatórios): mesmo contrato do DatasetBuilder_. */
function RowsCollector_(fill) {
  const rows = [], keys = Object.keys(fill || {});
  const push = r => {
    keys.forEach(k => { if (r[k] === null || r[k] === undefined || String(r[k]).trim() === '') r[k] = fill[k]; });
    rows.push(r);
  };
  return {
    rows: rows,
    count: function () { return rows.length; },
    addRows: function (list) { list.forEach(push); },
    addEncoded: function (ds) { JTCore_.decodeDataset(ds).forEach(push); }
  };
}

/** Mantido para relatórios e testes: filtros no formato {chave: [valores]} ou {chave: 'valor'}. */
/**
 * Indicador agrupado com muitas combinações no período (Recebimento no SP GRU: ~150 mil por dia — uma
 * semana não cabe no navegador). Em vez das combinações, totais prontos:
 *  - por campo de filtro/gráfico, a quantidade por (dia, coluna, valor) com os OUTROS filtros aplicados
 *    (cada gráfico e a lista de cada filtro ficam certos, inclusive com o próprio filtro marcado);
 *  - por (dia, coluna) com todos os filtros (cartões);
 *  - as maiores combinações com todos os filtros (tabela).
 * Lê cada dia colunar pelos índices do dicionário, sem criar um objeto por linha.
 */
function groupSummaryDims_(cfg) {
  const set = {column: 1};
  (cfg.filters || []).forEach(k => { set[k] = 1; });
  (cfg.charts || []).forEach(d => { if (!d.metric) set[d.dim || d.key] = 1; });
  return Object.keys(set).filter(k => (cfg.groupFields || []).indexOf(k) >= 0);
}
function GroupSummarySink_(cfg, filters, topLimit) {
  const dims = groupSummaryDims_(cfg), fill = fillEmpty_(cfg), fields = clientFields_(cfg);
  const active = dims.filter(k => filters && filters[k] && filters[k].length);
  const sets = {}, scopes = cfg.filterScopes || {};
  active.forEach(k => { sets[k] = {}; filters[k].forEach(v => { sets[k][String(v)] = 1; }); });
  // V4.18: valores antigos com o nome novo (Config.gs → valueAliases), como na leitura normal (JTCore_.applyAliases).
  const al = cfg.valueAliases || {};
  const alias = (f, v) => (al[f] && v !== null && v !== undefined && Object.prototype.hasOwnProperty.call(al[f], v) ? al[f][v] : v);
  const norm = (f, v) => {
    v = alias(f, v);
    v = v === null || v === undefined ? '' : String(v);
    if (fill[f] && v.trim() === '') v = fill[f];
    return v.trim() === '' ? 'N/A' : v;
  };
  const marg = {}, totals = new Map();
  dims.forEach(k => { marg[k] = new Map(); });
  // Gráfico que soma um campo (Fluxo de Lotes: itens na embalagem por saca): total do campo por valor ("lot:items").
  const sums = [];
  // V4.20: sumDefs = somas sem gráfico próprio (Criação de Lotes: remessas por turno, para os cartões com filtro).
  (cfg.charts || []).concat(cfg.sumDefs || []).forEach(c => {
    const d = c.dim || c.key;
    if (c.sumField && dims.indexOf(d) >= 0 && (cfg.groupFields || []).indexOf(c.sumField) >= 0 && !sums.some(x => x.dim === d && x.field === c.sumField)) {
      sums.push({dim: d, field: c.sumField, name: d + ':' + c.sumField});
    }
  });
  sums.forEach(x => { marg[x.name] = new Map(); });
  // V4.21.6: gráfico de um campo só nas linhas com a base de OUTRO campo dentro/fora da lista (Criação de Lotes: turnos que
  // enviaram sacas ecológicas para destinos fora do comunicado): total por valor só dessas linhas ("shift@ecoWrongShift").
  const crosses = [];
  (cfg.charts || []).forEach(c => {
    const d = c.dim || c.key, sf = c.siteField;
    if (c.siteList && sf && sf !== d && dims.indexOf(d) >= 0 && (cfg.groupFields || []).indexOf(sf) >= 0) {
      crosses.push({dim: d, field: sf, list: c.siteList, keep: c.siteMode !== 'out', name: d + '@' + c.key});
    }
  });
  crosses.forEach(x => { marg[x.name] = new Map(); });
  // Maiores combinações POR LISTA (tabelas do painel: uma por lista; as listas pequenas têm quantidade 1).
  const tops = {}, floors = {};
  let cubeRows = 0, totalQty = 0, outCount = 0;
  const bump = (m, key, q) => { const v = m.get(key); if (v === undefined) { m.set(key, q); outCount++; } else m.set(key, v + q); };
  function addEncoded(ds) {
    const n = ds.n;
    if (!n) return;
    const idxOf = f => ds.cols[f] || null;
    const vals = {}, ok = {}, cols = {};
    dims.forEach(f => { vals[f] = ds.dict[f] ? ds.dict[f].map(v => norm(f, v)) : [norm(f, '')]; cols[f] = idxOf(f); });
    active.forEach(f => { ok[f] = vals[f].map(v => !!sets[f][v]); });
    // Filtro com escopo: só vale nas linhas da(s) lista(s) dele (por índice da coluna principal).
    const inSc = {};
    active.forEach(f => { if (scopes[f]) inSc[f] = vals.column.map(v => scopes[f].indexOf(v) >= 0); });
    const dDate = ds.dict.date || [''], cDate = idxOf('date'), cCol = cols.column, nCol = vals.column.length;
    const qd = (ds.dict.qty || []).map(v => v === '' || v === null || v === undefined ? 1 : (Number(v) || 0)), cQty = idxOf('qty');
    // Soma do dia por índices (data × coluna × valor) e só no fim vira texto.
    const acc = {}, tot = new Float64Array(dDate.length * nCol);
    dims.forEach(k => { acc[k] = new Float64Array(dDate.length * nCol * vals[k].length); });
    const fv = {};
    sums.forEach(x => {
      acc[x.name] = new Float64Array(dDate.length * nCol * vals[x.dim].length);
      fv[x.name] = {vals: (ds.dict[x.field] || ['']).map(v => Number(v) || 0), col: idxOf(x.field)};
    });
    // Linha conta no gráfico cruzado se a base dela (sem "N/A") está dentro/fora da lista, como no JTCore_.chartRows.
    const cx = {};
    crosses.forEach(x => {
      acc[x.name] = new Float64Array(dDate.length * nCol * vals[x.dim].length);
      cx[x.name] = {ok: (ds.dict[x.field] || ['']).map(v => { const s = norm(x.field, v); return !JTCore_.noValue(s) && JTCore_.inSiteList(s, x.list) === x.keep; }),
        col: idxOf(x.field)};
    });
    const crossAdd = (x, base, i, q) => {
      const c = cols[x.dim], k = cx[x.name];
      if (k.ok[k.col ? k.col[i] : 0]) acc[x.name][base * vals[x.dim].length + (c ? c[i] : 0)] += q;
    };
    for (let i = 0; i < n; i++) {
      const q = cQty ? qd[cQty[i]] : 1;
      cubeRows++; totalQty += q;
      let fails = 0, failK = null;
      const ci = cCol ? cCol[i] : 0;
      for (let a = 0; a < active.length; a++) {
        const k = active[a], c = cols[k];
        if (inSc[k] && !inSc[k][ci]) continue;
        if (!ok[k][c ? c[i] : 0]) { fails++; failK = k; if (fails > 1) break; }
      }
      if (fails > 1) continue;
      const base = (cDate ? cDate[i] : 0) * nCol + (cCol ? cCol[i] : 0);
      if (fails === 1) {
        const c = cols[failK];
        acc[failK][base * vals[failK].length + (c ? c[i] : 0)] += q;
        sums.forEach(x => { if (x.dim !== failK) return; const f = fv[x.name]; acc[x.name][base * vals[failK].length + (c ? c[i] : 0)] += q * (f.col ? f.vals[f.col[i]] : 0); });
        crosses.forEach(x => { if (x.dim === failK) crossAdd(x, base, i, q); });
        continue;
      }
      tot[base] += q;
      for (let a = 0; a < dims.length; a++) { const k = dims[a], c = cols[k]; acc[k][base * vals[k].length + (c ? c[i] : 0)] += q; }
      for (let a = 0; a < sums.length; a++) {
        const x = sums[a], c = cols[x.dim], f = fv[x.name];
        acc[x.name][base * vals[x.dim].length + (c ? c[i] : 0)] += q * (f.col ? f.vals[f.col[i]] : 0);
      }
      for (let a = 0; a < crosses.length; a++) crossAdd(crosses[a], base, i, q);
      const colV = vals.column[ci], tl = tops[colV] || (tops[colV] = []), fl = floors[colV] || 0;
      if (topLimit && (q > fl || tl.length < topLimit)) {
        const r = {};
        fields.forEach(f => { const c = ds.cols[f]; r[f] = c ? alias(f, ds.dict[f][c[i]]) : ''; });
        r.qty = q;
        tl.push(r);
        if (tl.length >= topLimit * 2) { tl.sort((x, y) => y.qty - x.qty); tops[colV] = tl.slice(0, topLimit); floors[colV] = tops[colV][topLimit - 1].qty; }
      }
    }
    for (let d = 0; d < dDate.length; d++) {
      for (let c = 0; c < nCol; c++) {
        const b = d * nCol + c, key = dDate[d] + '\u0001' + vals.column[c];
        if (tot[b]) bump(totals, key, tot[b]);
        dims.forEach(k => {
          const a = acc[k], m = vals[k].length;
          for (let v = 0; v < m; v++) if (a[b * m + v]) bump(marg[k], key + '\u0001' + vals[k][v], a[b * m + v]);
        });
        sums.concat(crosses).forEach(x => {
          const a = acc[x.name], m = vals[x.dim].length;
          for (let v = 0; v < m; v++) if (a[b * m + v]) bump(marg[x.name], key + '\u0001' + vals[x.dim][v], a[b * m + v]);
        });
      }
    }
  }
  return {
    count: function () { return outCount; },
    addEncoded: addEncoded,
    addRows: function (rows) { const b = DatasetBuilder_(fields, null); b.addRows(rows); addEncoded(b.build()); },
    stats: function () { return {cubeRows: cubeRows, totalQty: totalQty}; },
    build: function () {
      let seq = 0;
      const tb = DatasetBuilder_(['date', 'column', 'shipment', 'qty'], null);
      totals.forEach((q, key) => { const p = key.split('\u0001'); tb.addRows([{date: p[0], column: p[1], shipment: 'T' + (++seq), qty: String(q)}]); });
      const mb = DatasetBuilder_(['date', 'column', 'shipment', '_m', 'value', 'qty'], null);
      dims.concat(sums.map(x => x.name), crosses.map(x => x.name)).forEach(k => marg[k].forEach((q, key) => {
        const p = key.split('\u0001');
        mb.addRows([{date: p[0], column: p[1], shipment: 'M' + (++seq), _m: k, value: p[2], qty: String(q)}]);
      }));
      let best = [];
      Object.keys(tops).forEach(k => { tops[k].sort((x, y) => y.qty - x.qty); best = best.concat(tops[k].slice(0, topLimit || 0)); });
      best.sort((x, y) => y.qty - x.qty);
      const gb = DatasetBuilder_(fields, fill);
      best.forEach(r => { r.shipment = 'G' + (++seq); r.qty = String(r.qty); });
      gb.addRows(best);
      return {totals: tb.build(), marginals: mb.build(), top: gb.build(), cubeRows: cubeRows, totalQty: totalQty, topLimit: topLimit || 0};
    }
  };
}
/** Combinações estimadas do período (arquivos diários + dias ainda em pedaços) acima do limite do navegador? */
function groupedNeedsSummary_(indicatorKey, from, to, params) {
  if (params && params.summary !== undefined && params.summary !== null) return !!params.summary;
  const v = Number(getProp_('GROUPED_CLIENT_ROWS', '')), ic = indicatorCfg_(indicatorKey) || {};
  // Expedição (uma linha por remessa): um dia inteiro (~120 mil) vai ao navegador — as tabelas mostram todas as remessas.
  // V4.25.3: no Node, as combinações vão ao navegador até o mesmo limite do painel (a tabela mostra todas, não só as 2.000 maiores).
  const limit = v >= 1 ? v : Math.max(ic.clientRows || APP_CONFIG.MAX_GROUPED_CLIENT_ROWS, onNode_() ? maxClientRows_() : 0);
  const files = dayFilesMap_(indicatorKey, from, to), st = statusMap_(indicatorKey, from, to);
  let est = 0;
  dateRangeIso_(from, to).forEach(d => {
    if (files[d]) est += files[d].rows;
    else { const s = st[indicatorKey + '|' + d]; if (s && DETAIL_USABLE_.concat(['PARTIAL']).indexOf(s.details) >= 0) est += Math.round((s.expectedRecords || 0) * (ic.byRoute ? 1 : 0.3)); }
  });
  return est > limit;
}
/** Visão "totais por campo": linhas por campo (gráficos), totais filtrados (cartões) e maiores combinações (tabela). */
function groupSummaryView_(cfg, built, filters) {
  const byDim = JTCore_.marginalsByDim(built.marginals);
  const totals = JTCore_.decodeDataset(built.totals);
  return {byDim: byDim, totals: totals, top: JTCore_.decodeDataset(built.top),
    charts: (cfg.charts || []).filter(def => !def.metric).map(def => JTCore_.chartDefFor(def, filters))
      .map(def => JTCore_.buildChart(def, JTCore_.summaryChartRows(def, byDim, filters), {}))};
}

function normalizeFilters_(filters) {
  const out = {};
  Object.keys(filters || {}).forEach(k => {
    if (['from', 'to', 'indicator', 'periodicity', 'language'].indexOf(k) >= 0) return;
    const v = filters[k];
    const list = Array.isArray(v) ? v : (v === null || v === undefined || String(v).trim() === '' ? [] : [v]);
    if (list.length) out[k] = list.map(String);
  });
  return out;
}
function applyFilters_(rows, filters) { return JTCore_.applyFilters(rows, normalizeFilters_(filters)); }
function hasDetailFilters_(filters) { return JTCore_.hasFilters(normalizeFilters_(filters)); }
function groupDistinct_(rows, key) { return JTCore_.countBy(rows, key); }
function topGroup_(rows, key, top) { return JTCore_.countBy(rows, key).slice(0, top || 10); }
function distinctCount_(rows) { return JTCore_.distinctCount(rows); }

/** Data em que o painel abre: último dia FECHADO com taxa (o dia corrente ainda está incompleto no JMS). */
function anchorDate_(indicatorKey, allRates) {
  const closed = lastClosedDate_(indicatorKey);
  const valid = (allRates || []).filter(r => r.date <= closed);
  if (valid.length) return valid[valid.length - 1].date;
  return allRates && allRates.length ? allRates[allRates.length - 1].date : closed;
}

function resolvePeriod_(params, allRates, indicatorKey) {
  params = params || {};
  const today = isoToday_();
  const latest = allRates.length ? allRates[allRates.length - 1].date : null;
  // V3.32: Histórico da Sem Movimentação — o período escolhido (Data de início e final) fica em rangeFrom/rangeTo (gráfico
  // e tabela do período); cartões, gráficos da lista e filtros mostram o dia mais recente do período com linha no JMS.
  const hc = indicatorCfg_(indicatorKey);
  if (hc && hc.historyOf) {
    const rTo = isIso_(params.to) ? (params.to > today ? today : params.to) : today;
    const rFrom = isIso_(params.from) && params.from <= rTo ? params.from : rTo;
    if (JTCore_.daysBetween(rFrom, rTo) > 366) throw new Error('Selecione um período de no máximo 366 dias.');
    const inRange = allRates.filter(r => r.date >= rFrom && r.date <= rTo);
    const day = inRange.length ? inRange[inRange.length - 1].date : rTo;
    return {from: day, to: day, today: today, latest: latest, rangeFrom: rFrom, rangeTo: rTo};
  }
  const to = isIso_(params.to) ? params.to : anchorDate_(indicatorKey, allRates);
  // Foto do momento (Sem Movimentação): um dia por vez — somar fotos de dias diferentes contaria o mesmo pedido várias vezes.
  // V3.37: Tempo real é SEMPRE hoje (antes o painel herdava a data do painel anterior — ontem — e mostrava a foto de ontem).
  const snap = !!(INDICATORS[indicatorKey] && INDICATORS[indicatorKey].snapshot);
  if (snap && !params.allowPast) return {from: today, to: today, today: today, latest: latest};
  const from = snap ? to : isIso_(params.from) ? params.from : to;
  if (from > to) throw new Error('A data inicial não pode ser maior que a final.');
  if (JTCore_.daysBetween(from, to) > 366) throw new Error('Selecione um período de no máximo 366 dias.');
  return {from: from, to: to, today: today, latest: latest};
}

/**
 * V3.32: Histórico (Sem Movimentação) — a lista do dia só entra no painel e nos relatórios quando é a da linha atual do
 * Histórico e veio inteira com o total exato (lista antiga de outra linha, pela metade ou recusada fica de fora).
 */
function historyListBlocked_(cfg, indicatorKey, day) {
  if (!cfg || !cfg.historyOf) return false;
  const st = getDayStatus_(indicatorKey, day);
  return !(st && DETAIL_USABLE_.indexOf(st.details) >= 0);
}
/**
 * V3.34 (Sem Movimentação): só a lista da linha usada nos cartões (o tipo de bipe da linha do horário mais recente do dia).
 * Linhas de outro tipo saem; lista inteira de outra linha (a linha mudou e a nova lista ainda não chegou): other = true.
 */
function rowListType_(cfg, indicatorKey, day) {
  if (!cfg || !cfg.detail || !cfg.detail.typeFromSummary) return null;
  const r = getRateDay_(indicatorKey, day), idx = r && r.metrics ? Number(r.metrics.refType) : 0;
  const td = idx > 0 ? (cfg.detail.types || [])[idx - 1] : null;
  // V3.37: linha sem tipo reconhecido → nenhuma lista ('' = nenhum tipo), nunca a de todos os tipos.
  return td ? td.column : r ? '' : null;
}
function onlyRowDataset_(ds, col) {
  if (col === null || col === undefined || !ds || !ds.n || !ds.dict || !ds.dict.column || !ds.cols || !ds.cols.column) return {ds: ds};
  const keep = ds.dict.column.indexOf(col);
  const empty = {v: ds.v, n: 0, fields: ds.fields, dict: ds.fields.reduce((o, f) => { o[f] = []; return o; }, {}), cols: ds.fields.reduce((o, f) => { o[f] = []; return o; }, {})};
  if (keep < 0) return {ds: empty, other: true};
  let all = true;
  for (let i = 0; i < ds.n && all; i++) if (ds.cols.column[i] !== keep) all = false;
  if (all) return {ds: ds};
  const cols = {};
  ds.fields.forEach(f => { cols[f] = []; });
  let n = 0;
  for (let i = 0; i < ds.n; i++) {
    if (ds.cols.column[i] !== keep) continue;
    ds.fields.forEach(f => cols[f].push(ds.cols[f][i]));
    n++;
  }
  return {ds: {v: ds.v, n: n, fields: ds.fields, dict: ds.dict, cols: cols}, filtered: true};
}
function blockedArchive_(day) {
  return {rows: [], loadedDates: [], partialDates: [], staleDates: [], notDownloaded: [day], notLoaded: [], emptyDates: [], readFiles: 0, fullyLoaded: false};
}

/** V4.25.3: rodando no Node.js (notebook ou nuvem), não no Google Apps Script. */
function onNode_() { return getProp_('PLATAFORMA', '') === 'node'; }
function maxClientRows_() {
  const v = Number(getProp_('DASHBOARD_MAX_ROWS', ''));
  if (v >= 1000) return Math.min(onNode_() ? 1000000 : 400000, Math.floor(v));
  return onNode_() ? APP_CONFIG.NODE_MAX_CLIENT_ROWS : APP_CONFIG.MAX_CLIENT_ROWS;
}
/** Arquivos de detalhe e tempo de leitura por consulta do painel (no Node os arquivos estão no disco). */
function maxDetailFiles_() { return onNode_() ? APP_CONFIG.NODE_MAX_DETAIL_FILES : APP_CONFIG.MAX_DETAIL_FILES_PER_DASHBOARD; }
function loadBudgetMs_() { return onNode_() ? APP_CONFIG.NODE_LOAD_BUDGET_MS : APP_CONFIG.DASHBOARD_LOAD_BUDGET_MS; }

/**
 * V4.23.3 (Produção do Sorter, pedido "quando trocar os filtros, a Evolução diária deve mostrar o resultado do filtro"): a
 * quantidade da lista `column` em cada dia de from..to, com os filtros — dias com a lista baixada (sem ela, o dia fica sem número).
 * Só para gráficos de número do resumo que dizem a lista (charts[].detail, ou byFilter[].detail): até 93 dias.
 */
function getDailySeries(indicatorKey, params) {
  const cfg = getIndicatorConfig_(indicatorKey);
  params = params || {};
  const to = isIso_(params.to) ? params.to : isoToday_();
  let from = isIso_(params.from) ? params.from : addDaysIso_(to, -14);
  if (from < addDaysIso_(to, -92)) from = addDaysIso_(to, -92);
  const column = String(params.column || '');
  const ok = (cfg.charts || []).some(c => c.metric && (c.detail === column || Object.keys(c.byFilter || {}).some(k => c.byFilter[k].detail === column)));
  if (!column || !ok) throw new Error('Lista sem série diária: ' + column);
  JTCore_.setFilterScopes(cfg.filterScopes || {});
  JTCore_.setColumnSets(cfg.columnSets || {});
  const archive = getArchivedRange_(indicatorKey, from, to), values = {};
  (archive.loadedDates || []).concat(archive.partialDates || []).forEach(d => { values[d] = 0; });
  JTCore_.applyFilters(archive.rows || [], normalizeFilters_(params.filters)).forEach(r => {
    if (values[r.date] !== undefined && JTCore_.colMatch(column, r.column)) values[r.date] += Number(r.qty) || 0;
  });
  return safeReturn_({from: from, to: to, column: column, values: values});
}

/**
 * Dados do dashboard: taxas oficiais (histórico completo do indicador) + detalhes
 * compactados do período. Filtros, cartões e gráficos são calculados no navegador
 * com o mesmo núcleo (Core.gs) — trocar filtros é instantâneo.
 */
/**
 * V4.27 (pedido "abrir 2 meses demora; quero que puxe os dados e armazena eles"): o navegador guarda a lista de cada dia e manda
 * em params.dayCache a assinatura de cada dia que tem ({AAAA-MM-DD: assinatura}). Dia inteiro (arquivo do dia, completo) com a
 * mesma assinatura não é lido nem mandado de novo (dayData.cached); os outros dias inteiros vão separados (dayData.days), para o
 * navegador guardar. Assinatura = arquivo do dia (muda a cada regravação: IDs de viagem, lote/login, novo download) + versão do
 * painel + campos e preenchimentos do painel. Só painéis de remessas (não agrupados, sem foto do momento e sem Histórico).
 */
function dayCacheFor_(cfg, params) {
  const have = params && params.dayCache;
  if (!have || typeof have !== 'object' || Array.isArray(have) || cfg.grouped || cfg.snapshot || cfg.historyOf) return null;
  const fields = clientFields_(cfg), fill = fillEmpty_(cfg);
  const base = hashText_([APP_CONFIG.VERSION, DERIVE_VERSION_, fields.join(','), JSON.stringify(fill)].join('|'));
  const ok = {};
  Object.keys(have).slice(0, 400).forEach(d => { if (isIso_(d) && typeof have[d] === 'string' && have[d].length < 200) ok[d] = have[d]; });
  let extra = 0;
  const out = {have: ok, cached: [], days: {},
    sig: df => String(df.fileId) + ':' + df.rows + ':' + base,
    count: n => { extra += Number(n) || 0; },
    fresh: (date, sig, enc) => {
      const b = DatasetBuilder_(fields, fill);
      b.addEncoded(enc);
      out.days[date] = {sig: sig, ds: b.build()};
      extra += enc.n || 0;
    },
    sink: builder => ({count: () => builder.count() + extra, addRows: rows => builder.addRows(rows), addEncoded: ds => builder.addEncoded(ds)})};
  return out;
}

function getDashboardData(indicatorKey, params) {
  const cfg = getIndicatorConfig_(indicatorKey);
  // V4.36.4: Eficiência — uma vez, sem esperar a conferência de hora em hora: tira as categorias da base do formulário antiga.
  if (cfg.efficiency && typeof efLimparCategoriasFormulario_ === 'function') safeCall_(() => efLimparCategoriasFormulario_());
  JTCore_.setFilterScopes(cfg.filterScopes || {});
  JTCore_.setColumnSets(cfg.columnSets || {});
  const allRates = getRates_(indicatorKey, null, null);
  const p = resolvePeriod_(params, allRates, indicatorKey);
  const coverage = getCoverage_(indicatorKey, p.from, p.to);
  // Recebimento com período grande: totais prontos por campo, filtros aplicados aqui (groupSummaryView_).
  const summaryMode = !!cfg.grouped && groupedNeedsSummary_(indicatorKey, p.from, p.to, params);
  const filters = summaryMode ? normalizeFilters_(params && params.filters) : null;
  const builder = summaryMode ? GroupSummarySink_(cfg, filters, APP_CONFIG.GROUPED_TOP_ROWS) : DatasetBuilder_(clientFields_(cfg), fillEmpty_(cfg));
  const maxRows = summaryMode ? Infinity : maxClientRows_();
  // V4.27: dias que o navegador já guardou (iguais) não são lidos nem mandados de novo; os outros vão um por dia.
  const dayCache = summaryMode ? null : dayCacheFor_(cfg, params);
  const sink = dayCache ? dayCache.sink(builder) : builder;
  const archive = historyListBlocked_(cfg, indicatorKey, p.to) ? blockedArchive_(p.to)
    : scanArchive_(indicatorKey, p.from, p.to, summaryMode ? {maxRows: maxRows, deadline: Date.now() + APP_CONFIG.GROUPED_SUMMARY_BUDGET_MS}
      : {maxRows: maxRows, dayCache: dayCache}, sink);
  const built = summaryMode ? builder.build() : null;
  const out = safeReturn_({
    meta: {
      indicator: indicatorKey, from: p.from, to: p.to, today: p.today, generatedAt: new Date().toISOString(),
      firstRecorded: allRates.length ? allRates[0].date : null, lastRecorded: p.latest,
      historyStart: getProp_('DATA_START_DATE', ''), lastRateSyncedAt: getLatestSyncedAt_(indicatorKey),
      sync: getSyncStatus(), lastError: lastErrorFor_(indicatorKey, p.from, p.to),
      pauses: publicPauses_(),
      coverage: coverage,
      archive: {loadedDates: archive.loadedDates, partialDates: archive.partialDates, staleDates: archive.staleDates,
        notDownloaded: archive.notDownloaded, notLoaded: archive.notLoaded, emptyDates: archive.emptyDates,
        readFiles: archive.readFiles, fullyLoaded: archive.fullyLoaded, maxRows: summaryMode ? null : maxRows},
      rowsLoaded: summaryMode ? built.cubeRows : sink.count(),
      // Por que falta detalhe (fila, partes baixadas de cada lista, erro): o painel mostra no lugar de "sem dados".
      detailProgress: archive.fullyLoaded ? null : safeCall_(() => detailProgress_(indicatorKey, p.from, p.to)),
      // Recebimento: números que o JMS não separa por horário no resumo (turnos só pelo detalhe).
      summaryShiftsOff: cfg.byRoute ? (getProp_('JMS_NO_SLICE_' + cfg.routeKey, '') ? {sendcount: 'a lista do JMS não separa por horário'} : {})
        : ((cfg.detail || {}).shiftProbe || []).length ? summaryShiftsOff_(cfg) : null,
      // V4.24.3: dias em que o JMS entregou menos remessas que o resumo (lista travada no limite do JMS; o painel avisa).
      shortDays: cfg.grouped || summaryMode ? [] : safeCall_(() => shortDetailDays_(indicatorKey, p.from, p.to)) || [],
      // V4.25.7: dias do período sem a lista → fila na hora (o painel se completa sozinho e avisa enquanto baixa).
      detailFetch: summaryMode || archive.fullyLoaded ? null : safeCall_(() => queueMissingDetails_(indicatorKey, p.from, p.to, archive)) || null,
      // V4.25.5: dias fechados com a lista menor que os erros do JMS e se já estão sendo baixados de novo (o cartão avisa).
      detailGap: cfg.grouped || summaryMode ? null : safeCall_(() => detailGapView_(indicatorKey, p.from, p.to)) || null,
      // Expedição: remessas já consultadas no Rastreamento do pacote (IDs de viagem) por dia.
      tripCoverage: cfg.trips ? safeCall_(() => tripCoverage_(indicatorKey, p.from, p.to)) : null,
      // V4.12.1 (Triagem Errada): lote/login pela Consulta das bipagens — completadas, sem o bipe, na fila, erro.
      scanStatus: cfg.scans ? safeCall_(() => scanStatus_(indicatorKey, p.from, p.to)) : null,
      // V4.12.2: dias do período com a lista gravada antes da busca do 2º segmento (o painel pede para baixar de novo).
      segStale: cfg.fields && cfg.fields.segment2 ? safeCall_(() => segmentStaleDays_(indicatorKey, p.from, p.to).length) : null,
      // V3.24: carimbo dos dados deste painel na hora da leitura (o navegador confere a cada 2 min se mudou).
      stamp: dataStamps_()[indicatorKey] || null,
      // Avaria: situação dos códigos de "Pedidos principais/filhos" no JMS (o painel explica quando falta a taxa da opção).
      orderKind: cfg.orderKinds ? safeCall_(() => orderKindStatus_(indicatorKey)) : null,
      // V3.32: Histórico (Sem Movimentação): o período escolhido; from/to = o dia mostrado (o mais recente com linha).
      source: cfg.historyOf ? 'hist' : null, rangeFrom: p.rangeFrom || null, rangeTo: p.rangeTo || null
    },
    // Expedição: cada rota do dia (tabela principal do JMS) no período e no período anterior — gráficos de rotas sem filtro.
    routes: cfg.byRoute ? sendRoutesByDate_(allRates, p.from, p.to) : null,
    // metrics: números do resumo do dia (Recebimento: as subcolunas de "Deve chegar" e "Chegou").
    // syncedAt (V3.26): hora em que o número do dia foi consultado no JMS — aparece nos cartões por quantidade.
    // types (V3.32, Sem Movimentação): as linhas da tabela do JMS de cada dia do período (a usada nos cartões em destaque).
    rates: allRates.map(r => r.metrics ? Object.assign({date: r.date, rate: r.rate, errorCount: r.errorCount, totalCount: r.totalCount, metrics: r.metrics, syncedAt: r.syncedAt},
      r.types && r.date >= (p.rangeFrom || p.from) && r.date <= (p.rangeTo || p.to) ? {types: r.types} : {})
      : {date: r.date, rate: r.rate, errorCount: r.errorCount, totalCount: r.totalCount}),
    // Ocorrências por turno de cada dia (filtro de turno: parte do turno na taxa, também no dia anterior).
    agg: (cfg.filters || []).indexOf('shift') >= 0 && !cfg.grouped ? getAgg_(indicatorKey, null, null).map(a => ({date: a.date, T1: a.T1, T2: a.T2, T3: a.T3, NA: a.NA, total: a.total})) : [],
    // Recebimento: turnos de cada lista por dia (cartões dos turnos e dia anterior com o filtro de turno).
    colAgg: (cfg.shiftAggColumns || []).reduce((o, e) => {
      const col = typeof e === 'string' ? e : e.name;
      o[col] = getAgg_(indicatorKey + ':' + col, null, null).map(a => ({date: a.date, T1: a.T1, T2: a.T2, T3: a.T3, NA: a.NA, total: a.total}));
      return o;
    }, {}),
    // Recebimento: quantidade de cada turno pela lista do JMS consultada em cada horário (sem esperar o download).
    shiftSum: ((cfg.detail || {}).shiftProbe || []).concat(cfg.byRoute ? ['sendcount'] : []).reduce((o, m) => {
      o[m] = getAgg_(summaryShiftKey_(indicatorKey, m), null, null).map(a => ({date: a.date, T1: a.T1, T2: a.T2, T3: a.T3, total: a.total}));
      return o;
    }, {}),
    // Avaria: remessas de cada opção pela lista do JMS (o filtro separa como a tela).
    // V4.25.6: protegido — erro aqui não derruba o painel (sem as listas, o filtro usa o sufixo "-001").
    orderKindTags: cfg.orderKinds ? safeCall_(() => orderKindTags_(indicatorKey, p.from, p.to)) : null,
    // Avaria: taxa oficial de cada opção de "Pedidos principais/filhos" (o painel troca a taxa pelo filtro).
    rateVariants: cfg.orderKinds ? safeCall_(() => ['main', 'sub'].reduce((o, k) => {
      // V4.37.2: com os números da linha do JMS da opção (metrics), para os cartões e gráficos que usam o resumo.
      o[k] = getRates_(indicatorKey + ':' + k, null, null).map(r => ({date: r.date, rate: r.rate, errorCount: r.errorCount, totalCount: r.totalCount,
        estimated: r.estimated, metrics: r.metrics}));
      return o;
    }, {})) : null
  });
  // O conjunto de remessas só tem textos e números (sem Date): vai direto, sem cópia extra.
  if (summaryMode) {
    out.dataset = built.totals;
    out.summary = {marginals: built.marginals, top: built.top, topLimit: built.topLimit, totalQty: built.totalQty,
      cubeRows: built.cubeRows, filters: filters};
  } else out.dataset = builder.build();
  if (dayCache) out.dayData = {days: dayCache.days, cached: dayCache.cached};
  // V3.34: Sem Movimentação — só a lista da linha dos cartões (nada de outras linhas juntas).
  const rowCol = summaryMode ? null : rowListType_(cfg, indicatorKey, p.to);
  if (rowCol !== null) {
    const only = onlyRowDataset_(out.dataset, rowCol);
    out.dataset = only.ds;
    if (only.other || only.filtered) {
      // Turnos do dia (aba AGG) eram da lista inteira: os cartões de turno passam a contar a lista filtrada.
      Object.keys(out.colAgg || {}).forEach(k => { out.colAgg[k] = out.colAgg[k].filter(a => a.date !== p.to); });
      if (only.other) {
        out.meta.archive = Object.assign({}, out.meta.archive, {fullyLoaded: false, loadedDates: [], notDownloaded: [p.to]});
        out.meta.rowsLoaded = 0;
        out.meta.listOtherRow = true;
      }
    }
  }
  return out;
}

/**
 * Resultados: taxas diárias (e agregados por turno) de um ou de todos os indicadores. Painéis por quantidade
 * (Recebimento, Expedição, Fluxo de Lotes — heroMetric): `value` = número principal do dia (Recebido, Total que saiu,
 * Sacas criadas) e `agg` = turnos desse número em cada dia.
 */
function getResultsData(params) {
  params = params || {};
  const today = isoToday_();
  const to = isIso_(params.to) ? params.to : addDaysIso_(today, -1);
  const from = isIso_(params.from) ? params.from : addDaysIso_(to, -29);
  if (from > to) throw new Error('A data inicial não pode ser maior que a final.');
  // Sem Movimentação (foto do momento) fica fora: somar fotos por semana/mês não é uma quantidade real.
  const keys = params.indicator && INDICATORS[params.indicator] && !INDICATORS[params.indicator].snapshot ? [params.indicator]
    : Object.keys(INDICATORS).filter(k => !INDICATORS[k].snapshot).sort((a, b) => INDICATORS[a].order - INDICATORS[b].order);
  const stamps = dataStamps_();
  return safeReturn_({
    from: from, to: to,
    // V3.24: maior carimbo de dados (o navegador recarrega os Resultados quando algum painel grava dado novo).
    stampT: Object.keys(stamps).reduce((m, k) => Math.max(m, Number(stamps[k].t) || 0), 0),
    series: keys.map(k => {
      const qm = resultsQtyMetric_(INDICATORS[k]);
      return {
        key: k,
        rates: getRates_(k, from, to).map(r => {
          const o = {date: r.date, rate: r.rate, errorCount: r.errorCount, totalCount: r.totalCount};
          if (qm) o.value = r.metrics && isFinite(Number(r.metrics[qm])) && r.metrics[qm] !== null && r.metrics[qm] !== '' ? Number(r.metrics[qm]) : null;
          return o;
        }),
        agg: qm ? resultsQtyShifts_(k, INDICATORS[k], from, to)
          : getAgg_(k, from, to).map(a => ({date: a.date, T1: a.T1, T2: a.T2, T3: a.T3, NA: a.NA, total: a.total}))
      };
    })
  });
}
/** Número principal dos painéis por quantidade (cartão vermelho); null nos painéis por taxa. */
function resultsQtyMetric_(cfg) { return cfg && cfg.heroMetric && cfg.metricCards ? cfg.heroMetric.key : null; }
/**
 * Turnos do número principal de cada dia (Resultados por turno dos painéis por quantidade): o agregado do detalhe
 * completo da lista principal (aba AGG) ou, sem ele, a lista do JMS consultada em cada horário de turno — como os
 * cartões T1/T2/T3 do painel.
 */
function resultsQtyShifts_(k, cfg, from, to) {
  const sc = cfg.shiftCardsByColumn || {}, m = sc.summaryMetric, byDate = {};
  const off = !m ? {} : cfg.byRoute ? (getProp_('JMS_NO_SLICE_' + cfg.routeKey, '') ? {[m]: 1} : {}) : summaryShiftsOff_(cfg);
  if (m && !off[m]) getAgg_(summaryShiftKey_(k, m), from, to).forEach(a => { byDate[a.date] = a; });
  if (sc.main) getAgg_(k + ':' + sc.main, from, to).forEach(a => { byDate[a.date] = a; });
  return Object.keys(byDate).sort().map(d => {
    const a = byDate[d];
    return {date: d, T1: Number(a.T1) || 0, T2: Number(a.T2) || 0, T3: Number(a.T3) || 0, NA: Number(a.NA) || 0, total: Number(a.total) || 0};
  });
}
/** Compatibilidade com a V2. */
function buildResultsData(params) { return getResultsData(params); }

/**
 * Avaria com UMA opção de "Pedidos principais/filhos" no filtro: taxas oficiais dessa opção e os filtros
 * sem ela (a taxa já é a da opção; o cartão não fica "com filtro" só por isso). Mesma regra do navegador.
 */
function rateVariantFor_(cfg, indicatorKey, filters) {
  const ok = cfg.orderKinds, sel = ok && filters && filters[ok.field];
  if (!sel || sel.length !== 1) return null;
  const kind = Object.keys(ok.values).filter(k => ok.values[k] === sel[0])[0];
  if (!kind) return null;
  // Só a taxa do JMS para a opção. Sem ela: nenhuma taxa (antes caía na taxa de Todos com a opção no filtro).
  const rates = getRates_(indicatorKey + ':' + kind, null, null);
  const rest = Object.assign({}, filters);
  delete rest[ok.field];
  return {kind: kind, rates: rates, filters: rest, missing: !rates.length};
}

/**
 * Rotas de cada dia (Expedição) entre o período anterior e o fim do período: {data: [{n, c, m}]}. Só o necessário
 * para os gráficos de rotas e o cartão "rota que mais enviou" (o histórico inteiro ficaria grande).
 */
function sendRoutesByDate_(allRates, from, to) {
  const len = Math.max(1, JTCore_.daysBetween(from, to) + 1), start = addDaysIso_(from, -len), out = {};
  (allRates || []).forEach(r => { if (r.date >= start && r.date <= to && r.routes) out[r.date] = r.routes; });
  return out;
}

/** Visão consolidada do servidor (relatórios) — mesma regra do navegador. */
function computeDashboard_(indicatorKey, params, archiveOpts) {
  const cfg = getIndicatorConfig_(indicatorKey);
  JTCore_.setFilterScopes(cfg.filterScopes || {});
  JTCore_.setColumnSets(cfg.columnSets || {});
  const allRates = getRates_(indicatorKey, null, null);
  const p = resolvePeriod_(params, allRates, indicatorKey);
  const filters = normalizeFilters_(params && params.filters);
  if (cfg.grouped && groupedNeedsSummary_(indicatorKey, p.from, p.to, params)) {
    // Recebimento com período grande: mesma visão do painel (totais por campo), sem carregar as combinações.
    const sink = GroupSummarySink_(cfg, filters, APP_CONFIG.GROUPED_TOP_ROWS);
    const meta = scanArchive_(indicatorKey, p.from, p.to, Object.assign({maxRows: Infinity, deadline: Date.now() + APP_CONFIG.GROUPED_SUMMARY_BUDGET_MS}, archiveOpts || {}), sink);
    const view = groupSummaryView_(cfg, sink.build(), filters);
    meta.rows = view.top;
    return {
      cfg: cfg, from: p.from, to: p.to, filters: filters, archive: meta, rows: view.top, allRates: allRates, summaryMode: true,
      coverage: getCoverage_(indicatorKey, p.from, p.to),
      cards: JTCore_.computeCards(cfg, allRates, view.totals, filters, p.from, p.to),
      charts: view.charts, summary: JTCore_.summaryTable(cfg, view.totals), pivots: []
    };
  }
  const archive = historyListBlocked_(cfg, indicatorKey, p.to) ? blockedArchive_(p.to) : getArchivedRange_(indicatorKey, p.from, p.to, archiveOpts);
  // V3.34: Sem Movimentação — só a lista da linha dos cartões.
  const rowCol = rowListType_(cfg, indicatorKey, p.to);
  if (rowCol !== null) archive.rows = archive.rows.filter(r => r.column === rowCol);
  if (cfg.valueAliases) JTCore_.applyAliases(archive.rows, cfg.valueAliases);
  if (cfg.docks) JTCore_.applyDocks(archive.rows, cfg.docks);
  if (cfg.segmentBase) JTCore_.applySegmentBase(archive.rows, true);
  JTCore_.applyV425(archive.rows, cfg);
  if (cfg.dayOf) JTCore_.applyDayOf(archive.rows, cfg.dayOf);
  if (cfg.orderKinds) JTCore_.applyOrderKinds(archive.rows, cfg.orderKinds, orderKindTags_(indicatorKey, p.from, p.to));
  const rows = JTCore_.applyFilters(archive.rows, filters);
  const rv = rateVariantFor_(cfg, indicatorKey, filters);
  // Filtro de turno: parte do turno na taxa (mesma regra do painel).
  const sel = JTCore_.shiftSelection(rv ? rv.filters : filters);
  const only = rv && cfg.orderKinds ? {[cfg.orderKinds.field]: [cfg.orderKinds.values[rv.kind]]} : null;
  const shares = sel ? JTCore_.shiftShares(archive.rows, getAgg_(indicatorKey, null, null), sel, only) : null;
  return {
    cfg: cfg, from: p.from, to: p.to, filters: filters, archive: archive, rows: rows, allRates: rv ? rv.rates : allRates,
    coverage: getCoverage_(indicatorKey, p.from, p.to),
    cards: JTCore_.computeCards(cfg, rv ? rv.rates : allRates, rows, rv ? rv.filters : filters, p.from, p.to,
      {shares: shares, shiftRows: sel ? JTCore_.applyFilters(archive.rows, filters, 'shift') : null,
        partRows: (cfg.filters || []).indexOf('shift') >= 0 && !cfg.grouped ? archive.rows : null, agg: getAgg_(indicatorKey, null, null), only: only}),
    charts: cfg.charts.filter(def => !def.metric).map(def => JTCore_.buildChart(JTCore_.chartDefFor(def, filters), rows, {})),
    summary: JTCore_.summaryTable(cfg, rows),
    pivots: (cfg.pivotTables || []).map(def => JTCore_.pivot(rows, def))
  };
}
