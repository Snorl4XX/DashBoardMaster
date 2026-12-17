/**
 * NÚCLEO COMPARTILHADO (servidor + navegador)
 * ------------------------------------------------------------
 * Toda a regra de negócio de filtros, turnos, cartões, gráficos, taxa do período
 * e resultados fica AQUI, uma única vez. O servidor usa JTCore_ (relatórios e
 * resultados) e o navegador recebe exatamente o mesmo código por meio de
 * coreSource_() (ver Index.html). Assim o dashboard e o relatório nunca divergem.
 *
 * Regras: JavaScript puro, sem APIs do Apps Script e sem DOM.
 */
function JTCoreFactory_() {
  'use strict';

  var SHIFTS = ['T1', 'T2', 'T3'];
  var SHIFT_KEYS = {shift: 1, receiptShift: 1, expeditionShift: 1, shiftExp: 1};
  var CHRONO_KEYS = {interval: 1, idealTime: 1, date: 1};
  /**
   * V4.15: remessa consultada no Rastreamento do pacote que realmente não tem o ID de viagem (sem o bipe "Encomenda carregada"
   * na base, ou o bipe sem o número do pedido). Aparece na tabela e no filtro; fica fora do ranking (gráficos e cartão de
   * ofensor), como "Sem informação".
   */
  var NO_TRIP_ID = 'NÃO TEM ID';
  function noValue(label) { return label === 'N/A' || label === NO_TRIP_ID; }
  var COLLATOR = (function () { try { return new Intl.Collator('pt-BR', {numeric: true, sensitivity: 'base'}); } catch (e) { return null; } })();

  function pad2(n) { n = Number(n); return (n < 10 ? '0' : '') + n; }
  function isNum(v) { return v !== null && v !== undefined && v !== '' && isFinite(Number(v)); }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function norm(v) { return blank(v) ? 'N/A' : String(v); }

  // ---------- tempo, turnos e intervalos ----------
  function timePart(v) {
    if (blank(v)) return '';
    var m = String(v).match(/(\d{1,2}):(\d{2})(?::\d{2})?/);
    if (!m) return '';
    var h = Number(m[1]);
    return h >= 0 && h < 24 ? pad2(h) + ':' + m[2] : '';
  }
  function hourOf(v) { var t = timePart(v); return t ? Number(t.slice(0, 2)) : null; }
  /** T1 06:00–13:59 · T2 14:00–21:59 · T3 22:00–05:59 */
  function shiftOf(v) {
    var h = hourOf(v);
    if (h === null) return 'N/A';
    if (h >= 6 && h < 14) return 'T1';
    if (h >= 14 && h < 22) return 'T2';
    return 'T3';
  }
  function intervalLabel(h) { return pad2(h) + 'h - ' + pad2((h + 1) % 24) + 'h'; }
  function intervalOf(v) { var h = hourOf(v); return h === null ? 'N/A' : intervalLabel(h); }
  /** "GO,795-00,002" → GO · "BAU 484-00,200" → BAU · "主:MG CGE" → MG */
  function firstSegment(v) {
    if (blank(v)) return '';
    var s = String(v).trim().replace(/^主\s*[:：]\s*/, '');
    var tok = s.split(/[,，;\s]+/).filter(function (x) { return x; })[0];
    return tok || '';
  }
  /** 1º segmento completo, como na planilha: texto antes da 1ª vírgula ("BRE - SP,352-19,810" → "BRE - SP"). */
  function segmentHead(v) {
    if (blank(v)) return '';
    return String(v).trim().replace(/^主\s*[:：]\s*/, '').split(/[,，;]/)[0].trim();
  }

  // ---------- docas da expedição (Config.gs → DOCKS_EXPEDICAO) ----------
  /** Só o código do 1º segmento, em maiúsculas: "SP,381-01,020" · "BAU 484-00,200" · "SP-381-01" · "主:MG CGE" → SP · BAU · SP · MG */
  function segmentCode(v) {
    var tok = firstSegment(v);
    var m = tok.match(/^([A-Za-z]+\d?)-[A-Za-z]?\d/);
    return (m ? m[1] : tok).toUpperCase();
  }
  function flatDash(s) { return String(s).toUpperCase().replace(/\s*[-\u2013\u2014]\s*/g, '-').trim(); }
  /**
   * V4.8: 1º segmento + 2º segmento ("SP,381-06,134" → "SP,381-06" · "BRE - SP,395-07,300" → "BRE - SP,395-07" ·
   * "BAU 484-00,200" → "BAU 484-00"): o que as docas precisam guardar (os DCs novos saem pelo 2º segmento).
   */
  function segmentHead2(v) {
    if (blank(v)) return '';
    var parts = String(v).trim().replace(/^主\s*[:：]\s*/, '').split(/[,，;]/);
    var head = parts[0].trim();
    if (/\d{3}-\d{2}/.test(head) || parts.length < 2) return head;
    var second = parts[1].trim();
    return second ? head + ',' + second : head;
  }
  /** 2º segmento ("381-06") de um código de três segmentos, em qualquer formato; '' se não houver. */
  function secondSegment(v) {
    var m = String(v || '').match(/(\d{3})\s*-\s*(\d{2})/);
    return m ? m[1] + '-' + m[2] : '';
  }
  /**
   * V4.12 (Triagem Errada): 1º segmento + 2º segmento com vírgula, como a planilha do JMS ("primeiro segmento de pedido JMS"
   * + "Código de 2º Segmento do Pedido"): ("GRU", "391-05") → "GRU,391-05" · ("GRU", "GRU,402-03,020") → "GRU,402-03".
   * V4.12.2 (pedido): é SEMPRE a junção das duas colunas; faltando uma delas, fica vazio (sem informação) — nunca só "GRU".
   */
  function segmentPair(first, second) {
    var a = firstSegment(first), b = secondSegment(second);
    return a && b ? a + ',' + b : '';
  }
  function normStop(s) { return String(s || '').toUpperCase().replace(/[\s\-–—_,;\/]+/g, ' ').trim(); }
  /** "2026-11-18 11:32:05" / "18/11/2026 11:32" → "2026-11-18 11:32" (sem horário → ''). */
  function stampOf(v) {
    if (blank(v)) return '';
    var s = String(v), m = s.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3] + ' ' + pad2(m[4]) + ':' + m[5];
    m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
    return m ? m[3] + '-' + pad2(m[2]) + '-' + pad2(m[1]) + ' ' + pad2(m[4]) + ':' + m[5] : '';
  }
  /**
   * A tabela que começa em `from` já vale para a remessa do dia `d`? `from` só com dia ("2026-11-16") = pelo dia da remessa.
   * V4.29.2: `from` com horário ("2026-11-18 11:30") = no próprio dia, pelo horário do bipe (time); sem horário, já vale.
   */
  function fromReached(from, d, time) {
    if (!from || !d) return true;
    if (from.length <= 10) return from <= d;
    var fd = from.slice(0, 10);
    if (fd !== d) return fd < d;
    var t = stampOf(time);
    return !t || t >= from;
  }
  /** Tabela de docas que vale no dia (V4.8: docks.versions, a mais nova com from <= dia; sem dia, a mais nova). */
  function dockVersionIndex(docks, date, time) {
    var vs = docks.versions;
    if (!vs) return -1;
    var d = String(date || '').slice(0, 10), pick = 0;
    for (var i = 0; i < vs.length; i++) if (fromReached(vs[i].from, d, time)) pick = i;
    return pick;
  }
  function dockVersion(docks, date, time) { var i = dockVersionIndex(docks, date, time); return i < 0 ? docks : docks.versions[i]; }
  /** Índices de uma tabela de docas (formato antigo: map/destinationGroups; formato novo: entries). */
  function dockIndex(docks) {
    if (docks.entries) return entryIndex(docks);
    var ix = {byDest: {}, bySegment: {}, rules: []};
    Object.keys(docks.map || {}).forEach(function (d) { docks.map[d].forEach(function (x) { ix.byDest[String(x).toUpperCase()] = d; }); });
    Object.keys(docks.destinationGroups || {}).forEach(function (dest) {
      docks.destinationGroups[dest].forEach(function (x) { ix.bySegment[String(x).toUpperCase()] = dest; });
    });
    (docks.destinationRules || []).forEach(function (r) { if (r.prefix) ix.rules.push({prefix: flatDash(r.prefix), value: r.value}); });
    return ix;
  }
  function entryIndex(docks) {
    var ix = {entries: true, byCode: {}, bySub: {}, byRoute: {}, byToken: {}, prefixes: []};
    docks.entries.forEach(function (e) {
      (e.codes || []).forEach(function (c) {
        var k = String(c).toUpperCase().trim(), sub = secondSegment(k);
        if (sub) { var first = segmentCode(k.replace(sub, '').replace(/[\s,]+$/, '')); if (!ix.bySub[first + ' ' + sub]) ix.bySub[first + ' ' + sub] = e; }
        else if (!ix.byCode[k]) ix.byCode[k] = e;
      });
      var r = normStop(e.route);
      if (!ix.byRoute[r]) ix.byRoute[r] = e;
      // Código da base no nome da rota (GYN, FEC, SSZ, JND, MOO…): 3 letras ou mais, menos "DC".
      baseTokens(r).forEach(function (t) { if (!ix.byToken[t]) ix.byToken[t] = e; });
      (e.prefixes || []).forEach(function (p) { ix.prefixes.push({prefix: flatDash(p), code: segmentCode(p), entry: e}); });
    });
    // V4.10: nomes de parada da linha (print das rotas: "DC MCZ-AL", "MGF-PR"…) e o código da base de cada um (MCZ, MGF…),
    // depois dos nomes de rota (não tomam o lugar deles).
    docks.entries.forEach(function (e) {
      (e.stops || []).forEach(function (st) {
        var n = normStop(st);
        if (!ix.byRoute[n]) ix.byRoute[n] = e;
        baseTokens(n).forEach(function (t) { if (!ix.byToken[t]) ix.byToken[t] = e; });
      });
    });
    return ix;
  }
  function baseTokens(n) { return n.split(' ').filter(function (t) { return t.length >= 3 && t !== 'DC' && !/^\d+$/.test(t); }); }
  function destinationOf(seg, ix) {
    if (ix.entries) { var m = entryForCode(seg, ix); return m ? m.route : ''; }
    var s = String(seg || '').trim().replace(/^主\s*[:：]\s*/, '');
    if (!s) return '';
    var flat = flatDash(s);
    for (var i = 0; i < ix.rules.length; i++) {
      var p = ix.rules[i].prefix;
      if (flat.indexOf(p) === 0 && /^[A-Z]/.test(flat.slice(p.length))) return ix.rules[i].value;
    }
    var code = segmentCode(s);
    return ix.bySegment[code] || code;
  }
  /**
   * Tabela nova (entries): rota e doca pelo código de destino. 1º + 2º segmento antes do 1º segmento ("GRU 378-01" →
   * DC SSZ-SP; "GRU 421-00" → GRU → DC GRU). "BRE - SP,381-06" → código SP 381-06; "BRE - X" sem X na tabela → rota do
   * prefixo (SP BRE). Fora da tabela: {route: código, dock: null}.
   */
  function entryForCode(seg, ix) {
    var s = String(seg || '').trim().replace(/^主\s*[:：]\s*/, '');
    if (!s) return null;
    var viaPrefix = null, pcode = '', flat = flatDash(s);
    for (var i = 0; i < ix.prefixes.length; i++) {
      var p = ix.prefixes[i].prefix;
      if (flat.indexOf(p) === 0 && /^[A-Z]/.test(flat.slice(p.length))) { viaPrefix = ix.prefixes[i].entry; pcode = ix.prefixes[i].code; s = flat.slice(p.length); break; }
    }
    var code = segmentCode(s), sub = secondSegment(s);
    // V4.10: "BRE - SP,381-06" → BRE 381-06 (DC JND 02-SP) antes de SP 381-06.
    var e = (sub && pcode && ix.bySub[pcode + ' ' + sub]) || (sub && ix.bySub[code + ' ' + sub]) || ix.byCode[code] || viaPrefix;
    return e ? {route: e.route, dock: e.dock, line: e.line} : {route: code, dock: null};
  }
  /** Tabela nova: rota e doca pela próxima parada ("DC SSZ-SP", "BA FEC", "MG BHZ"). */
  function entryForStop(v, ix) {
    var n = normStop(v);
    if (!n) return null;
    var e = ix.byRoute[n];
    var tok = n.split(' '), order = tok.slice(1).concat(tok.slice(0, 1)), i;
    for (i = 0; !e && i < order.length; i++) e = ix.byToken[order[i]];
    // "DC" sozinho não é código de destino (V4.10: "DC MOOCA2" ia para o PE JGS pelo código "DC").
    for (i = 0; !e && i < order.length; i++) if (order[i] !== 'DC') e = ix.byCode[order[i]];
    return e ? {route: e.route, dock: e.dock, line: e.line} : {route: tok[0] === 'DC' ? n : tok[0] || '', dock: null};
  }
  /**
   * DESTINO do 1º segmento, igual à coluna DESTINOS da planilha (tabela antiga) ou ROTA de carregamento (tabela nova, V4.8).
   * `date` escolhe a tabela do dia (sem data: a mais nova).
   */
  function dockDestination(seg, docks, date) { return docks ? destinationOf(seg, dockIndex(dockVersion(docks, date))) : ''; }
  /**
   * DESTINO a partir da PRÓXIMA PARADA (formato "UF CÓDIGO"). Tabela antiga: vale primeiro o código da base (FEC → doca 19 ·
   * BRE → doca 22 · BAU → BRE 2) e, se ele não estiver na lista de docas, a UF (MG CGE → MG · SP CPQ → SP → BRE 2).
   */
  function stopDestination(v, ix) {
    if (ix.entries) { var m = entryForStop(v, ix); return m ? m.route : ''; }
    var s = String(v || '').trim().toUpperCase();
    if (!s) return '';
    var tok = s.split(/[\s,;\/_\-–—]+/).filter(Boolean);
    var order = tok.slice(1).concat(tok.slice(0, 1));
    for (var i = 0; i < order.length; i++) {
      var t = order[i];
      if (ix.bySegment[t]) return ix.bySegment[t];
      if (ix.byDest[t]) return t;
    }
    return tok[0] || '';
  }
  /**
   * Acrescenta dockDest (destino / rota de carregamento) e dock (doca) em cada remessa, pela tabela de docas do dia dela.
   * Comparação sem diferenciar maiúsculas; destino sem doca = SEM DOCA; código em branco = SEM DOCA. Remessa gravada antes da
   * V3.8 (só com o código do 1º segmento) usa esse código; "BRE" sozinho é ambíguo nesse caso (pode ter sido "BRE - SP") e
   * fica "Sem informação" até o dia ser baixado de novo.
   */
  /**
   * V4.18: valores antigos com o nome novo, na leitura (Config.gs → valueAliases; ex.: Criação de Lotes, "Partida" gravado
   * antes → "Saída de porto", como a tela do JMS). Os dias já baixados não precisam ser baixados de novo.
   */
  function applyAliases(rows, aliases) {
    if (!aliases || !rows) return rows;
    var keys = Object.keys(aliases);
    for (var i = 0; i < rows.length; i++) {
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j], m = aliases[k], v = rows[i][k];
        if (v !== undefined && v !== null && Object.prototype.hasOwnProperty.call(m, v)) rows[i][k] = m[v];
      }
    }
    return rows;
  }
  function applyDocks(rows, docks) {
    if (!docks || !rows) return rows;
    // V4.16: docks.show 'line' = mostra a linha de desvio do DWS ("Esteira 6") no lugar da doca (SC → DC).
    var valor = function (e) { return docks.show === 'line' ? (e.line ? (docks.linePrefix || '') + e.line : docks.fallback) : e.dock || docks.fallback; };
    var ixs = {}, memo = {};
    var indexFor = function (vi) { return ixs[vi] || (ixs[vi] = dockIndex(vi < 0 ? docks : docks.versions[vi])); };
    var bySource = docks.source && docks.source !== 'segment';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], vi = dockVersionIndex(docks, r.date, r.eventTime), ix = indexFor(vi), key, m;
      if (bySource) {
        var v = blank(r[docks.source]) ? '' : String(r[docks.source]);
        key = vi + '\u0001' + v;
        m = memo[key];
        if (!m) {
          if (ix.entries) { var es = entryForStop(v, ix); m = es ? [es.route, es.dock ? valor(es) : docks.fallback] : ['', docks.fallback]; }
          else { var d = stopDestination(v, ix); m = [d, d ? (ix.byDest[d.toUpperCase()] || docks.fallback) : docks.fallback]; }
          memo[key] = m;
        }
      } else {
        var raw = r.segmentRaw === undefined || r.segmentRaw === null ? '' : String(r.segmentRaw);
        key = vi + '\u0001' + raw + '\u0001' + (r.segment || '');
        m = memo[key];
        if (!m) {
          var legacy = !raw && !blank(r.segment), src = legacy ? r.segment : raw;
          if (legacy && String(r.segment).trim().toUpperCase() === 'BRE') m = ['', ''];
          else if (ix.entries) { var ec = entryForCode(src, ix); m = ec ? [ec.route, ec.dock ? valor(ec) : docks.fallback] : ['', docks.fallback]; }
          else { var dest = destinationOf(src, ix); m = [dest, dest ? (ix.byDest[dest.toUpperCase()] || docks.fallback) : docks.fallback]; }
          memo[key] = m;
        }
      }
      r.dockDest = m[0];
      r.dock = m[1];
    }
    return rows;
  }

  /**
   * Avaria: "Pedidos principais/filhos" (Config.gs → orderKinds). Pedido filho = remessa com sufixo "-001",
   * "-002"… Calculado na leitura, como as docas: vale para todo o histórico sem baixar nada.
   */
  /** Data (AAAA-MM-DD) de um horário: "2026-10-12 08:15:00" · "2026-10-12T08:15" · "12/10/2026 08:15" → 2026-10-12. */
  function dayPart(v) {
    if (blank(v)) return '';
    var s = String(v), m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[0];
    m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    return m ? m[3] + '-' + pad2(m[2]) + '-' + pad2(m[1]) : '';
  }
  /**
   * V4.12.6 (pedido): "segmento" pela fórmula do WPS do usuário (Envio Errado: "Primeiro segmento afetado"; Falta de Bipagem
   * na Expedição: "Segmentos ofensores (1º segmento)"), aplicada ao código de três segmentos ("GRU,378-00,020"), à risca:
   *  - vazio → vazio;
   *  - começa com "GRU," → pelo 2º segmento: DC SSZ-SP, DC TBT-SP, MOOCA, DC GRU ou SP BRE; nenhum → "REVISAR GRU";
   *  - "SP," → SP BRE · "SBN," → SBN (com "375-") ou "REVISAR SBN" · "MOO," → MOOCA (430-00 a 430-08) ou "REVISAR MOO";
   *  - senão, pelo texto antes da 1ª vírgula (GO → GO GYN, SC/SC1 → SC BNU …); nenhum → "REVISAR SEGMENTO".
   * Como no WPS: a comparação de texto (ESQUERDA(…)="GRU,") não diferencia maiúsculas; PROCURAR procura o trecho no código.
   */
  var SEG_GRU_ = [
    [['378-00', '378-01', '378-02', '378-03', '378-05', '378-06'], 'DC SSZ-SP'],
    // V4.19: F SJC-SP (402-08), F UBT-SP (402-09) e F CRZ-SP (402-10), unidades novas do DC TBT-SP desde 30/10/2026.
    [['402-00', '402-01', '402-03', '402-05', '402-06', '402-07', '402-08', '402-09', '402-10'], 'DC TBT-SP'],
    [['404-00', '404-03', '404-09', '404-10', '404-11', '404-12'], 'MOOCA'],
    [['381-00', '381-01', '381-02', '381-03', '381-04', '381-05', '381-11', '381-13', '381-14', '381-15', '404-01', '404-02', '404-04',
      '404-05', '404-06', '404-07', '404-08', '378-04', '402-02', '402-04'], 'DC GRU'],
    [['381-06', '381-07', '381-12'], 'SP BRE']
  ];
  var SEG_MOO_ = ['430-00', '430-01', '430-02', '430-03', '430-04', '430-05', '430-06', '430-07', '430-08'];
  var SEG_FIRST_ = [
    [['GO'], 'GO GYN'], [['SC', 'SC1'], 'SC BNU'], [['RS', 'RS1'], 'RS NSR'], [['CE'], 'CE FOR'], [['RJ', 'RJ1_', 'VDC'], 'RJ SJM'],
    [['SE', 'AL'], 'SE AJU'], [['PR', 'PR1', 'CAC'], 'PR SJS'], [['PE', 'BYE', 'DC-BYE'], 'PE JGS'], [['BA', 'SBA', 'SNS'], 'BA FEC'],
    [['MG', 'MG1', 'CHV'], 'MG CGE'], [['PA'], 'PA ANA'],
    [['AC', 'AM', 'BAU', 'BVB', 'CDG', 'JDF', 'LDB', 'MIA', 'MRB', 'RO', 'SJP', 'SOD', 'SP1', 'STM', 'TO', 'VCP', 'XAP', 'BJE', 'MA', 'PPB', 'NAT'], 'SP BRE'],
    [['MS'], 'MS CGR'], [['MT', 'JPN'], 'MT CGB'], [['PI', 'IMP'], 'THE'], [['ES'], 'ES SRR'], [['NE', 'NE1'], 'SP RBP'], [['DF'], 'DF BSB']
  ];
  /**
   * V4.19 (comunicado): a partir de 01/11/2026 as cargas de TO, MRB, RO e AC vão pela rota DF BSB; a tabela de alocação da
   * mesma data tem CDG no SP GRU-SJM. Vale pelo dia da remessa (o histórico continua como era).
   */
  // AC = RBR (Rio Branco): o código RBR vale como AC (V4.21.1).
  var SEG_FIRST_FROM_2026_11_01_ = {TO: 'DF BSB', MRB: 'DF BSB', RO: 'DF BSB', AC: 'DF BSB', RBR: 'DF BSB', CDG: 'RJ SJM'};
  /**
   * V4.24.2 (aviso urgente de 10/11/2026 e a tabela atualizada): TO, MRB, RO e AC (RBR) VOLTAM do DF BSB para o SP BRE; CDG continua
   * no RJ SJM. De 01/11 a 09/11 continua DF BSB (o histórico fica como era). Mesma data de Config.gs → BRE_BACK_FROM_2026_11_10_.
   */
  var SEG_FIRST_FROM_2026_11_10_ = {RBR: 'SP BRE', CDG: 'RJ SJM'};
  /**
   * V4.28 (tabelas de 16/11): o SP BRE perde BAU, JDF, AM, BVB, MRB, RO, TO e AC — MRB, RO, TO e AC (RBR) vão para o DF BSB, AM e
   * BVB para a rota nova AM MAO, JDF para o DC JDF-MG e BAU para o DC BAU-SP; CDG continua no RJ SJM. Mesma data de Config.gs →
   * ROUTES_FROM_2026_11_16_.
   */
  var SEG_FIRST_FROM_2026_11_16_ = {AM: 'AM MAO', BVB: 'AM MAO', BAU: 'DC BAU-SP', JDF: 'DC JDF-MG', TO: 'DF BSB', MRB: 'DF BSB', RO: 'DF BSB',
    AC: 'DF BSB', RBR: 'DF BSB', CDG: 'RJ SJM'};
  /**
   * V4.29.2 (comunicado de 18/11): a partir das 11h30 de 18/11 o XAP vai pela rota SC BNU (sai do SP BRE). Mesmo horário de Config.gs
   * → ROUTES_FROM_2026_11_18_.
   */
  var SEG_FIRST_FROM_2026_11_18_ = {AM: 'AM MAO', BVB: 'AM MAO', BAU: 'DC BAU-SP', JDF: 'DC JDF-MG', TO: 'DF BSB', MRB: 'DF BSB', RO: 'DF BSB',
    AC: 'DF BSB', RBR: 'DF BSB', CDG: 'RJ SJM', XAP: 'SC BNU'};
  /**
   * V4.29.3 (tabelas de 22/11 e comunicado de PPB e MA): o SP BRE perde NAT (→ CE FOR), BJE e MA (→ THE, o PI THE), SJP (→ SP RBP) e
   * PPB (→ DC BAU-SP). Mesma data de Config.gs → ROUTES_FROM_2026_11_22_.
   */
  var SEG_FIRST_FROM_2026_11_22_ = {AM: 'AM MAO', BVB: 'AM MAO', BAU: 'DC BAU-SP', JDF: 'DC JDF-MG', TO: 'DF BSB', MRB: 'DF BSB', RO: 'DF BSB',
    AC: 'DF BSB', RBR: 'DF BSB', CDG: 'RJ SJM', XAP: 'SC BNU', NAT: 'CE FOR', BJE: 'THE', MA: 'THE', SJP: 'SP RBP', PPB: 'DC BAU-SP'};
  /**
   * V4.36.6 (tabela de 23/11): LDB e MIA saem do SP BRE para o PR SJS; RJ2 (código novo) no RJ SJM. Mesma data de Config.gs →
   * ROUTES_FROM_2026_11_23_. De 30/11 (ROUTES_FROM_2026_11_30_), o GRU 378-04 sai do DC GRU e vai para o DC SSZ-SP (abaixo, em
   * segmentBase).
   */
  var SEG_FIRST_FROM_2026_11_23_ = {AM: 'AM MAO', BVB: 'AM MAO', BAU: 'DC BAU-SP', JDF: 'DC JDF-MG', TO: 'DF BSB', MRB: 'DF BSB', RO: 'DF BSB',
    AC: 'DF BSB', RBR: 'DF BSB', CDG: 'RJ SJM', XAP: 'SC BNU', NAT: 'CE FOR', BJE: 'THE', MA: 'THE', SJP: 'SP RBP', PPB: 'DC BAU-SP',
    LDB: 'PR SJS', MIA: 'PR SJS', RJ2: 'RJ SJM'};
  var SEG_SSZ_FROM_2026_11_30_ = ['378-04'];
  /**
   * Período das rotas pelo dia da remessa: 0 = até 31/10 · 1 = 01/11 a 09/11 (TO/MRB/RO/AC no DF BSB) · 2 = 10/11 a 15/11 ·
   * 3 = desde 16/11 (tabelas de 16/11) · 4 = desde 18/11, 11h30 (XAP no SC BNU; no dia 18, pelo horário do bipe) ·
   * 5 = desde 22/11 (NAT, BJE, MA, SJP e PPB fora do SP BRE) · 6 = desde 23/11 (LDB e MIA no PR SJS, RJ2 no RJ SJM) ·
   * 7 = desde 30/11 (GRU 378-04 no DC SSZ-SP).
   */
  function segPeriod_(date, time) {
    var d = date ? String(date).slice(0, 10) : '';
    if (d >= '2026-11-30') return 7;
    if (d >= '2026-11-23') return 6;
    if (d >= '2026-11-22') return 5;
    if (d && fromReached('2026-11-18 11:30', d, time)) return 4;
    return d >= '2026-11-16' ? 3 : d >= '2026-11-10' ? 2 : d >= '2026-11-01' ? 1 : 0;
  }
  function segmentBase(v, date, time) {
    if (blank(v)) return '';
    var c = String(v).trim(), up = c.toUpperCase();
    var has = function (list) { for (var i = 0; i < list.length; i++) if (c.indexOf(list[i]) >= 0) return true; return false; };
    var per = segPeriod_(date, time);
    if (up.slice(0, 4) === 'GRU,') {
      if (per >= 7 && has(SEG_SSZ_FROM_2026_11_30_)) return 'DC SSZ-SP';
      for (var g = 0; g < SEG_GRU_.length; g++) if (has(SEG_GRU_[g][0])) return SEG_GRU_[g][1];
      return 'REVISAR GRU';
    }
    if (up.slice(0, 3) === 'SP,') return 'SP BRE';
    if (up.slice(0, 4) === 'SBN,') return c.indexOf('375-') >= 0 ? 'SBN' : 'REVISAR SBN';
    if (up.slice(0, 4) === 'MOO,') return has(SEG_MOO_) ? 'MOOCA' : 'REVISAR MOO';
    var first = up.split(',')[0];
    if (per >= 6 && SEG_FIRST_FROM_2026_11_23_[first]) return SEG_FIRST_FROM_2026_11_23_[first];
    if (per === 5 && SEG_FIRST_FROM_2026_11_22_[first]) return SEG_FIRST_FROM_2026_11_22_[first];
    if (per === 4 && SEG_FIRST_FROM_2026_11_18_[first]) return SEG_FIRST_FROM_2026_11_18_[first];
    if (per === 3 && SEG_FIRST_FROM_2026_11_16_[first]) return SEG_FIRST_FROM_2026_11_16_[first];
    if (per === 2 && SEG_FIRST_FROM_2026_11_10_[first]) return SEG_FIRST_FROM_2026_11_10_[first];
    if (per === 1 && SEG_FIRST_FROM_2026_11_01_[first]) return SEG_FIRST_FROM_2026_11_01_[first];
    for (var f = 0; f < SEG_FIRST_.length; f++) if (SEG_FIRST_[f][0].indexOf(first) >= 0) return SEG_FIRST_[f][1];
    return 'REVISAR SEGMENTO';
  }
  /**
   * Coluna "segmentBase" calculada na leitura (Config.gs → segmentBase), como as docas: do código de três segmentos guardado
   * (segmentFull); dias baixados antes da V4.12.6 usam o 1º + 2º segmento (segmentRaw) ou o 1º segmento.
   */
  function applySegmentBase(rows, on) {
    if (!on || !rows) return rows;
    var memo = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], src = !blank(r.segmentFull) ? r.segmentFull : !blank(r.segmentRaw) ? r.segmentRaw : r.segment;
      var k = blank(src) ? '' : String(src), per = segPeriod_(r.date, r.eventTime), mk = per + '|' + k;
      r.segmentBase = memo.hasOwnProperty(mk) ? memo[mk] : (memo[mk] = segmentBase(k, per ? r.date : '', r.eventTime));
    }
    return rows;
  }
  /**
   * V4.25 (pedido): Expedição A/B/C pela doca (Config.gs → EXPEDICOES_): o número da doca ("DOCA 21/22" → 21) cai num grupo
   * (A = 05–14, B = 15–23, C = 38–44); esteira (Last Mile) = "Esteiras"; sem doca ou fora dos grupos = sem informação.
   */
  function expeditionOf(dock, exps) {
    if (blank(dock)) return '';
    var s = String(dock).trim();
    if (/^esteira/i.test(s)) return exps.esteiras || '';
    var m = s.match(/\d+/);
    if (!m) return '';
    var n = Number(m[0]), gs = exps.groups || [];
    for (var i = 0; i < gs.length; i++) if (n >= gs[i].from && n <= gs[i].to) return gs[i].name;
    return '';
  }
  function applyExpeditions(rows, exps) {
    if (!exps || !rows) return rows;
    var memo = {};
    for (var i = 0; i < rows.length; i++) {
      var d = rows[i].dock === undefined || rows[i].dock === null ? '' : String(rows[i].dock);
      rows[i].expedition = memo.hasOwnProperty(d) ? memo[d] : (memo[d] = expeditionOf(d, exps));
    }
    return rows;
  }
  /**
   * V4.25 (pedido, Falta de Bipagem no Recebimento): linha TRONCAL ou SECUNDÁRIA de cada remessa.
   * V4.25.1 (pedido: "os valores do segmento secundário devem seguir essas tabelas"): SECUNDÁRIA = só os pares de 1º + 2º
   * segmento das tabelas de 24/10 — a das esteiras (Last Mile: GRU 404-xx, DC SSZ-SP, DC S-MOO 02-SP, NOD, VLANA) e a dos DCs
   * (SBN 375-xx, DC TBT-SP, DC GRU-SP) —, mostrados juntos ("GRU,404-04"); VLANA e NOD só com o 1º (a tabela não tem o 2º).
   * Todo o resto é da linha TRONCAL (principal), com o 1º segmento (GO, PA, RJ, SP…). segMain só nas remessas da troncal e
   * segSub só nas da secundária: cada filtro lista só os valores da sua linha.
   */
  var SEG_SEC_FIRST_ONLY_ = {VLANA: 1, NOD: 1};
  var SEG_SEC_PAIRS_ = (function () {
    var o = {}, add = function (first, list) { list.forEach(function (x) { o[first + ',' + x] = 1; }); };
    var range = function (pre, a, b) { var out = []; for (var n = a; n <= b; n++) out.push(pre + '-' + (n < 10 ? '0' : '') + n); return out; };
    // Esteiras (Last Mile) e DC SSZ-SP
    add('GRU', ['404-00', '404-01', '404-02', '404-03', '404-04', '404-05', '404-06', '404-07', '404-08', '404-09', '404-10', '404-11', '404-12', '404-13',
      '378-00', '378-01', '378-02', '378-03', '378-05', '378-06']);
    // DC S-MOO 02-SP: SP (antigo) e MOO (novo)
    add('SP', ['364-00', '435-00', '350-00', '365-00', '381-12', '430-01', '430-05', '430-07', '430-08', '430-09']);
    add('MOO', range('430', 0, 9));
    // SBN (doca 08; V4.29.1: 375-11 na tabela de 16/11, DC SBN-SP)
    add('SBN', range('375', 0, 11));
    // DC TBT-SP (doca 23): SP (antigo) e GRU (novo); 402-09 e 402-10 = unidades novas do comunicado de 30/10 (F UBT-SP, F CRZ-SP)
    add('SP', ['402-01', '402-03', '402-05', '421-00']);
    add('GRU', range('402', 0, 10));
    // DC GRU-SP (doca 44): SP (antigo) e GRU (novo); o GRU 378-04 vai para o DC SSZ-SP desde 30/11 (continua na linha secundária)
    add('SP', ['395-05', '395-06', '395-07', '381-04']);
    add('GRU', ['381-00', '381-01', '381-02', '381-03', '381-04', '381-05', '381-11', '381-13', '381-14', '381-15', '381-18', '381-19', '381-20', '381-21', '378-04']);
    return o;
  })();
  function segLineOf(code) {
    var first = segmentCode(code), second = secondSegment(code);
    if (!first) return {line: '', main: '', sub: ''};
    if (SEG_SEC_FIRST_ONLY_[first]) return {line: 'Secundária', main: '', sub: first};
    if (second && SEG_SEC_PAIRS_[first + ',' + second]) return {line: 'Secundária', main: '', sub: first + ',' + second};
    return {line: 'Troncal', main: first, sub: ''};
  }
  function applySegLines(rows, on) {
    if (!on || !rows) return rows;
    var memo = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], src = !blank(r.segmentFull) ? r.segmentFull : !blank(r.segmentRaw) ? r.segmentRaw : r.segment;
      var k = blank(src) ? '' : String(src), x = memo.hasOwnProperty(k) ? memo[k] : (memo[k] = segLineOf(k));
      r.segLine = x.line; r.segMain = x.main; r.segSub = x.sub;
    }
    return rows;
  }
  /** V4.25: os campos calculados na leitura depois das docas (Expedição A/B/C e linhas do segmento). */
  function applyV425(rows, c) {
    if (!c || !rows) return rows;
    if (c.expeditions) applyExpeditions(rows, c.expeditions);
    if (c.segLines) applySegLines(rows, true);
    return rows;
  }
  /**
   * V4.9: campos de data calculados na leitura (Config.gs → dayOf, ex.: {expDay: 'eventTime'} na Triagem Errada = data do
   * "Horário do bipe de expedição"). Assim vale também para os dias já baixados, sem baixar de novo.
   */
  function applyDayOf(rows, dayOf) {
    if (!dayOf || !rows) return rows;
    var keys = Object.keys(dayOf);
    // A data de cada remessa muda: a mesma remessa pode cair no mesmo dia duas vezes (a contagem volta a conferir).
    if (keys.indexOf('date') >= 0 && rows.__unique) markUnique(rows, false);
    for (var i = 0; i < rows.length; i++) {
      for (var k = 0; k < keys.length; k++) rows[i][keys[k]] = dayPart(rows[i][dayOf[keys[k]]]);
    }
    return rows;
  }
  /**
   * V4.38 (pedido "quando clicar nas colunas, nos cartões ou balões, abrir as remessas que fazem parte desses dados"): as linhas
   * de `rows` com os valores de `where` ({campo: valor ou [valores]}), comparados como os gráficos contam (vazio = "N/A");
   * column = a lista (colMatch, com os conjuntos de listas); $num = campo que precisa ter número (gráficos de tempo);
   * $money = campo com valor em reais maior que zero (V4.38.5: remessas mais caras).
   */
  function drillRows(rows, where) {
    var w = where || {}, num = w.$num || null, money = w.$money || null, sets = {};
    var keys = Object.keys(w).filter(function (k) { return k.charAt(0) !== '$' && w[k] !== undefined && w[k] !== null; });
    keys.forEach(function (k) { sets[k] = (Array.isArray(w[k]) ? w[k] : [w[k]]).map(function (v) { return k === 'column' ? v : norm(v); }); });
    var out = (rows || []).filter(function (r) {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === 'column' ? !colMatch(sets[k], r.column) : sets[k].indexOf(norm(r[k])) < 0) return false;
      }
      if (money) { var mv = moneyOrNull(r[money]); if (!(mv > 0)) return false; }
      return !num || numOrNull(r[num]) !== null || moneyOrNull(r[num]) !== null;
    });
    return rows && rows.__unique ? markUnique(out, true) : out;
  }
  /** V4.38: quantidade em cada valor de `key` nas linhas (peso = qty das linhas agrupadas), na ordem da maior. */
  function drillBreakdown(rows, key) { return countBy(rows, key); }
  /** V4.37.3 (Sem Movimentação · Histórico): colunas da linha Total da tabela do JMS, somadas linha a linha. */
  var HIST_SUM_KEYS = ['total', 'halfwayCount', 'day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day7', 'day10', 'day14', 'day30'];
  /**
   * Linhas do JMS de um dia que entram na linha Total: as de cada tipo de bipe e as de um tipo que o painel não conhece; fica
   * de fora só uma linha de total que o JMS mande junto (sem tipo, com o nome Total/合计 ou o número igual à soma das outras).
   */
  function histDayRows(types) {
    var list = types || [], typed = list.filter(function (x) { return Number(x.typeIdx) > 0; });
    var tsum = typed.reduce(function (a, x) { return a + (Number(x.total) || 0); }, 0);
    return list.filter(function (x) {
      if (Number(x.typeIdx) > 0) return true;
      if (/total|合计|总计/i.test(String(x.op || ''))) return false;
      return !(typed.length && (Number(x.total) || 0) === tsum);
    });
  }
  /**
   * V4.37.3 (pedido "não está mostrando o total de um intervalo de dias, por exemplo do mês e semanal"): a linha "Total" da
   * tabela do JMS no Histórico de um período — a soma de TODAS as linhas (cada dia e tipo de bipe), coluna a coluna; byDate =
   * a soma das linhas de cada dia. Taxas como as do JMS: day14 ÷ total. `rates` = [{date, types}]; null sem linha no período.
   */
  function histPeriodTotal(rates, from, to) {
    var sums = {rows: 0}, has = {}, byDate = {}, days = 0;
    HIST_SUM_KEYS.forEach(function (k) { sums[k] = 0; });
    (rates || []).forEach(function (r) {
      if (!r || !r.types || r.date < from || r.date > to) return;
      var list = histDayRows(r.types);
      if (!list.length) return;
      var d = {rows: list.length};
      HIST_SUM_KEYS.forEach(function (k) { d[k] = 0; });
      list.forEach(function (x) {
        HIST_SUM_KEYS.forEach(function (k) {
          var v = x[k];
          if (v !== null && v !== undefined && v !== '' && isFinite(Number(v))) { d[k] += Number(v); has[k] = true; }
        });
      });
      HIST_SUM_KEYS.forEach(function (k) { sums[k] += d[k]; });
      sums.rows += list.length; byDate[r.date] = d; days++;
    });
    if (!days) return null;
    var all = [sums].concat(Object.keys(byDate).map(function (d) { return byDate[d]; }));
    // Coluna que nenhuma linha trouxe (ex.: Qtd pedidos em trânsito gravada antes da V4.37.3): null ("—"), não zero.
    HIST_SUM_KEYS.forEach(function (k) { if (!has[k]) all.forEach(function (o) { o[k] = null; }); });
    all.forEach(function (o) {
      o.rate14 = o.day14 !== null && o.total ? o.day14 / o.total * 100 : null;
      o.rate30 = o.day30 !== null && o.total ? o.day30 / o.total * 100 : null;
    });
    return {from: from, to: to, sums: sums, byDate: byDate, rows: sums.rows, days: days};
  }
  /**
   * Avaria: "Pedido principal" / "Pedido secundário" de cada remessa. Com `tags` ({data: {kind, w: [remessas]}},
   * listas do JMS de uma opção), igual à tela; dia sem lista: remessa com sufixo "-001" = pedido filho.
   */
  function applyOrderKinds(rows, ok, tags) {
    if (!ok || !rows) return rows;
    var sets = {};
    Object.keys(tags || {}).forEach(function (d) {
      var s = {}; (tags[d].w || []).forEach(function (w) { s[String(w).trim()] = 1; }); sets[d] = {kind: tags[d].kind, s: s};
    });
    for (var i = 0; i < rows.length; i++) {
      var w = rows[i].shipment === null || rows[i].shipment === undefined ? '' : String(rows[i].shipment).trim();
      var t = sets[rows[i].date];
      if (t) rows[i][ok.field] = t.s[w] ? (t.kind === 'sub' ? ok.values.sub : ok.values.main) : (t.kind === 'sub' ? ok.values.main : ok.values.sub);
      else rows[i][ok.field] = /-\d{1,4}$/.test(w) ? ok.values.sub : ok.values.main;
    }
    return rows;
  }

  // ---------- tabelas dinâmicas (2 níveis, subtotal por grupo) ----------
  /**
   * Mesmo resultado de uma tabela dinâmica do Excel com linhas [nível 1, nível 2] e contagem:
   * grupos e itens em ordem decrescente; topPerGroup = "10 primeiros" do Excel (inclui empates);
   * skipNA = esconde o grupo "(em branco)" do nível 1. O total é o total EXIBIDO na tabela.
   */
  function pivot(rows, def) {
    var k1 = def.groupBy[0], k2 = def.groupBy[1], map = {};
    (rows || []).forEach(function (r) {
      var a = norm(r[k1]), b = norm(r[k2]);
      if (def.skipNA && a === 'N/A') return;
      var g = map[a] || (map[a] = {});
      g[b] = (g[b] || 0) + weight(r);
    });
    var groups = Object.keys(map).map(function (a) {
      var items = Object.keys(map[a]).map(function (b) { return {value: b, count: map[a][b]}; })
        .sort(function (x, y) { return y.count - x.count || compareText(x.value, y.value); });
      if (def.topPerGroup && items.length > def.topPerGroup) {
        var cut = items[def.topPerGroup - 1].count;
        items = items.filter(function (x, i) { return i < def.topPerGroup || x.count === cut; });
      }
      return {value: a, items: items, count: items.reduce(function (s, x) { return s + x.count; }, 0)};
    }).sort(function (x, y) { return y.count - x.count || compareText(x.value, y.value); });
    return {key: def.key, groupBy: [k1, k2], groups: groups, total: groups.reduce(function (s, g) { return s + g.count; }, 0)};
  }

  // ---------- painéis de ranking (docas da expedição, no padrão dos gráficos da planilha) ----------
  /**
   * kind 'overview': todas as categorias de def.dim, da maior para a menor, % sobre o total.
   * kind 'byShift' : top def.top de cada turno (T1, T2, T3; exatamente N barras, empate desempata
   *                  pelo nome), % sobre o total exibido no gráfico.
   * Remessas sem valor ("Sem informação") ficam de fora. def.extra acrescenta um 2º rótulo
   * por item (ex.: a doca do destino). max/min = maior e menor barra do gráfico.
   */
  function rankPanel(rows, def) {
    var dim = def.dim, extra = def.extra, extraOf = {};
    function sorted(map) {
      return Object.keys(map).map(function (v) { return {value: v, count: map[v]}; })
        .sort(function (a, b) { return b.count - a.count || compareText(a.value, b.value); });
    }
    function note(r) { if (extra && !blank(r[extra]) && extraOf[r[dim]] === undefined) extraOf[r[dim]] = String(r[extra]); }
    var groups;
    if (def.kind === 'byGroup') {
      // Agrupado por outro campo (ex.: local principal da avaria → colunas do local secundário).
      var byG = {}, gTot = {};
      (rows || []).forEach(function (r) {
        if (blank(r[def.groupBy]) && blank(r[dim])) return;
        var g = blank(r[def.groupBy]) ? 'N/A' : String(r[def.groupBy]), v = blank(r[dim]) ? 'N/A' : String(r[dim]);
        var m = byG[g] || (byG[g] = {});
        m[v] = (m[v] || 0) + weight(r);
        gTot[g] = (gTot[g] || 0) + weight(r);
        note(r);
      });
      groups = Object.keys(byG).sort(function (a, b) {
        if (a === 'N/A' || b === 'N/A') return a === 'N/A' ? 1 : b === 'N/A' ? -1 : 0;
        return gTot[b] - gTot[a] || compareText(a, b);
      }).map(function (g) {
        var items = sorted(byG[g]);
        return {shift: null, group: g, items: def.top ? items.slice(0, def.top) : items};
      });
    } else if (def.kind === 'byShift') {
      var by = {};
      (rows || []).forEach(function (r) {
        if (blank(r[dim]) || SHIFTS.indexOf(r.shift) < 0) return;
        var m = by[r.shift] || (by[r.shift] = {});
        m[r[dim]] = (m[r[dim]] || 0) + weight(r);
        note(r);
      });
      groups = SHIFTS.filter(function (s) { return by[s]; }).map(function (s) {
        var items = sorted(by[s]);
        return {shift: s, items: def.top ? items.slice(0, def.top) : items};
      });
    } else {
      var all = {}, rest = 0;
      (rows || []).forEach(function (r) {
        if (blank(r[dim])) { if (def.top) rest += weight(r); return; }
        all[r[dim]] = (all[r[dim]] || 0) + weight(r);
        note(r);
      });
      var items = sorted(all);
      // V4.12: top N (segmentos da Triagem Errada); o total e o percentual continuam sobre TODAS as remessas.
      if (def.top && items.length > def.top) { items.slice(def.top).forEach(function (it) { rest += it.count; }); items = items.slice(0, def.top); }
      groups = [{shift: null, items: items}];
    }
    var total = rest || 0, flat = [];
    groups.forEach(function (g) {
      g.count = 0;
      g.items.forEach(function (it) { it.shift = g.shift; if (g.group !== undefined) it.group = g.group; if (extra) it.extra = extraOf[it.value] || ''; g.count += it.count; flat.push(it); });
      total += g.count;
    });
    var pct = function (n) { return total ? n / total * 100 : 0; };
    groups.forEach(function (g) { g.pct = pct(g.count); g.items.forEach(function (it) { it.pct = pct(it.count); }); });
    var max = null, min = null;
    flat.forEach(function (it) { if (!max || it.count > max.count) max = it; if (!min || it.count <= min.count) min = it; });
    return {key: def.key, kind: def.kind === 'byShift' || def.kind === 'byGroup' ? def.kind : 'overview', dim: dim, extra: extra || null,
      groupBy: def.kind === 'byGroup' ? def.groupBy : null,
      groups: groups, items: flat, total: total, max: max, min: min};
  }

  // ---------- datas ISO (AAAA-MM-DD) ----------
  function isIso(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function addDays(iso, n) {
    var p = String(iso).split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + Number(n || 0), 12)).toISOString().slice(0, 10);
  }
  function dateRange(from, to) {
    var out = [];
    if (!isIso(from) || !isIso(to) || from > to) return out;
    for (var d = from; d <= to && out.length < 4000; d = addDays(d, 1)) out.push(d);
    return out;
  }
  function daysBetween(from, to) {
    var a = String(from).split('-').map(Number), b = String(to).split('-').map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }
  function isoWeek(iso) {
    var p = String(iso).split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    var day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    var y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    var week = Math.ceil((((d - y0) / 86400000) + 1) / 7);
    return {year: d.getUTCFullYear(), week: week};
  }
  function bucketKey(iso, periodicity) {
    if (periodicity === 'week') { var w = isoWeek(iso); return w.year + '-W' + pad2(w.week); }
    if (periodicity === 'month') return String(iso).slice(0, 7);
    if (periodicity === 'quarter') { var p = String(iso).split('-'); return p[0] + '-Q' + (Math.floor((Number(p[1]) - 1) / 3) + 1); }
    return String(iso).slice(0, 10);
  }

  // ---------- metas e taxas ----------
  /** Escala da taxa: '%' (padrão) = por cem · 'ppm' = por milhão (ex.: taxa de avaria do JMS). */
  function rateScale(goal) { return goal && goal.scale ? Number(goal.scale) : goal && goal.unit === 'ppm' ? 1000000 : 100; }
  /** Meta sem valor (value null) = indicador sem meta definida: nada fica "na meta" nem "fora". */
  function goalMet(rate, goal) {
    if (!isNum(rate) || !goal || !isNum(goal.value)) return null;
    rate = Number(rate);
    // V4.24: goal.roundTo = casas da tela (ex.: 2 → 0,503% conta como 0,50%, a mesma que aparece).
    if (isNum(goal.roundTo)) { var f = Math.pow(10, Number(goal.roundTo)); rate = Math.round(rate * f) / f; }
    var v = Number(goal.value);
    if (goal.direction === 'min') return goal.strict ? rate > v : rate >= v;
    return goal.strict ? rate < v : rate <= v;
  }
  /**
   * Taxa consolidada de vários dias. Reconstrói o denominador oficial de cada dia
   * (erros ÷ taxa) — exato mesmo quando o JMS exclui itens do denominador — e
   * calcula Σerros ÷ Σdenominador. Sem contagem de erros, usa a média simples.
   */
  function periodRate(rates, goal) {
    var valid = (rates || []).filter(function (r) { return r && isNum(r.rate); });
    if (!valid.length) return {rate: null, method: null, days: 0};
    if (valid.length === 1) return {rate: Number(valid[0].rate), method: 'single', days: 1};
    var S = rateScale(goal);
    var sumE = 0, sumD = 0, ok = true;
    for (var i = 0; i < valid.length && ok; i++) {
      var r = valid[i], d = dayBase(r, goal, S);
      if (d === null) { ok = false; break; }
      sumE += Number(r.errorCount); sumD += d;
    }
    if (ok && sumD > 0) {
      var badPct = sumE / sumD * S;
      return {rate: goal && goal.direction === 'min' ? S - badPct : badPct, method: 'weighted', days: valid.length};
    }
    var mean = valid.reduce(function (a, r) { return a + Number(r.rate); }, 0) / valid.length;
    return {rate: mean, method: 'mean', days: valid.length};
  }
  /** Parte "ruim" da taxa (erros; no prazo = 100 − taxa) e base do dia (volume oficial, ou deduzida da taxa). */
  function badOf(rate, goal, S) { return goal && goal.direction === 'min' ? S - Number(rate) : Number(rate); }
  function dayBase(r, goal, S) {
    if (!r || !isNum(r.rate) || !isNum(r.errorCount)) return null;
    var bad = badOf(r.rate, goal, S), e = Number(r.errorCount), t = isNum(r.totalCount) ? Number(r.totalCount) : 0, d = null;
    if (t > 0 && Math.abs(e / t * S - bad) <= 0.006 + bad * 0.002) d = t;
    else if (bad > 0) d = e / (bad / S);
    else if (e === 0 && t > 0) d = t;
    return d !== null && d > 0 ? d : null;
  }

  // ---------- filtro de turno: parte do turno na taxa oficial ----------
  var SHIFT_FILTER_KEYS = ['shift', 'expeditionShift', 'receiptShift'];
  /**
   * Turnos escolhidos nos filtros de turno ("Turno"; no SC → DC, turno da expedição e do recebimento):
   * {by: {campo: [T1..]}, keys, shifts}. null = sem filtro de turno (ou com os três marcados).
   */
  function shiftSelection(filters) {
    var by = null, all = [];
    SHIFT_FILTER_KEYS.forEach(function (k) {
      var f = filters && filters[k];
      if (!f || !f.length) return;
      var sel = SHIFTS.filter(function (s) { return f.indexOf(s) >= 0; });
      if (!sel.length || sel.length === SHIFTS.length) return;
      (by || (by = {}))[k] = sel;
      sel.forEach(function (s) { if (all.indexOf(s) < 0) all.push(s); });
    });
    return by ? {by: by, keys: Object.keys(by), shifts: all.sort()} : null;
  }
  /**
   * Participação do(s) turno(s) nas ocorrências de cada dia: {data: {part, total}}. Agregados por turno
   * (aba AGG, todos os dias) e, por cima, as remessas carregadas (mesmo recorte dos gráficos; na Avaria,
   * só a opção de "Pedidos principais/filhos" escolhida — `only`).
   */
  function shiftShares(rows, agg, sel, only) {
    if (Array.isArray(sel)) sel = {by: {shift: sel}, keys: ['shift'], shifts: sel};
    var out = {}, keys = sel ? sel.keys : [], sets = {};
    keys.forEach(function (k) { sets[k] = {}; sel.by[k].forEach(function (s) { sets[k][s] = 1; }); });
    // Os agregados (aba AGG) contam só o turno principal e não separam pedidos principais/filhos.
    if (keys.length === 1 && keys[0] === 'shift' && !(only && Object.keys(only).length)) (agg || []).forEach(function (a) {
      var total = Number(a.total) || 0;
      if (!(total > 0)) return;
      out[a.date] = {part: sel.by.shift.reduce(function (n, s) { return n + (Number(a[s]) || 0); }, 0), total: total};
    });
    if (rows && rows.length && keys.length) {
      var fromRows = {};
      if (keys.length === 1 && keys[0] === 'shift') {
        // V4.27.1: só turno (cartões T1/T2/T3 e filtro de turno): uma passada guardada por lista, com todos os turnos por dia.
        var byDay = shiftDayCounts(rows, only);
        Object.keys(byDay).forEach(function (d) {
          var c = byDay[d];
          fromRows[d] = {part: sel.by.shift.reduce(function (n, s) { return n + (c[s] || 0); }, 0), total: c.total};
        });
      } else {
        applyFilters(rows, only || {}).forEach(function (r) {
          var x = fromRows[r.date] || (fromRows[r.date] = {part: 0, total: 0}), w = weight(r);
          x.total += w;
          if (keys.every(function (k) { return sets[k][norm(r[k])]; })) x.part += w;
        });
      }
      Object.keys(fromRows).forEach(function (d) { if (fromRows[d].total > 0) out[d] = fromRows[d]; });
    }
    return out;
  }
  var SHIFT_DAY_MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  /** {data: {T1, T2, T3, 'N/A'…, total}} das linhas (com o recorte `only`), guardado por lista. */
  function shiftDayCounts(rows, only) {
    var key = JSON.stringify(only || {}), memo = SHIFT_DAY_MEMO ? SHIFT_DAY_MEMO.get(rows) : null;
    if (memo && memo.len === rows.length && memo.by[key]) return memo.by[key];
    var out = {}, list = applyFilters(rows, only || {});
    for (var i = 0; i < list.length; i++) {
      var r = list[i], x = out[r.date] || (out[r.date] = {total: 0}), w = weight(r), s = norm(r.shift);
      x.total += w;
      x[s] = (x[s] || 0) + w;
    }
    if (SHIFT_DAY_MEMO) {
      if (!memo || memo.len !== rows.length) { memo = {len: rows.length, by: {}}; SHIFT_DAY_MEMO.set(rows, memo); }
      memo.by[key] = out;
    }
    return out;
  }
  /**
   * Taxa do(s) turno(s) no período = ocorrências do turno ÷ base oficial (mesma regra dos Resultados):
   * no dia, taxa do dia × participação do turno; T1 + T2 + T3 = taxa do dia. "No prazo" (direção min):
   * a parte é a do fora do prazo. Período: soma das partes ÷ soma das bases (dias com participação).
   */
  function shiftPart(rates, goal, shares) {
    var S = rateScale(goal), sumP = 0, sumD = 0, part = 0, total = 0, days = 0, weighted = true, plain = [];
    (rates || []).forEach(function (r) {
      var sh = r && isNum(r.rate) ? shares[r.date] : null;
      if (!sh || !(sh.total > 0)) return;
      var share = sh.part / sh.total, piece = badOf(r.rate, goal, S) * share, d = dayBase(r, goal, S);
      days++; part += sh.part; total += sh.total; plain.push(piece);
      if (d === null) weighted = false; else { sumP += piece / S * d; sumD += d; }
    });
    if (!days) return {rate: null, share: null, part: 0, total: 0, days: 0};
    var rate = weighted && sumD > 0 ? sumP / sumD * S : plain.reduce(function (a, b) { return a + b; }, 0) / plain.length;
    return {rate: rate, share: total ? part / total * 100 : null, part: part, total: total, days: days};
  }
  /** Série diária da parte do turno (evolução). */
  function shiftSeries(rates, goal, shares) {
    var S = rateScale(goal), out = {};
    (rates || []).forEach(function (r) {
      var sh = r && isNum(r.rate) ? shares[r.date] : null;
      if (sh && sh.total > 0) out[r.date] = badOf(r.rate, goal, S) * sh.part / sh.total;
    });
    return out;
  }
  function sumErrors(rates) {
    var list = (rates || []).filter(function (r) { return r && isNum(r.rate); });
    if (!list.length || list.some(function (r) { return !isNum(r.errorCount); })) return null;
    return list.reduce(function (a, r) { return a + Number(r.errorCount); }, 0);
  }
  function ratesBetween(rates, from, to) {
    return (rates || []).filter(function (r) { return r.date >= from && r.date <= to; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  // ---------- linhas de detalhe ----------
  function hasFilters(filters) {
    return Object.keys(filters || {}).some(function (k) { return Array.isArray(filters[k]) && filters[k].length > 0; });
  }
  /**
   * Filtros que valem só para algumas listas (Recebimento: "IDs de viagem que devem chegar" só na lista Deve
   * chegar): {chave: [valores de "column"]}. As linhas das outras listas passam direto por esse filtro.
   * Definido por indicador (servidor: getDashboardData/computeDashboard_; navegador: ao carregar o painel).
   */
  var FILTER_SCOPES = {};
  function setFilterScopes(scopes) { FILTER_SCOPES = scopes || {}; }
  /**
   * V4.22.11: contagem da lista de cada filtro só nestas colunas (ex.: Produção do Sorter: "Sort total"). Sem isso, a lista somava
   * todos os números da tela juntos (Sort total + Valid total + andares + balanças…) e o mesmo volume aparecia umas 4 vezes. Só a
   * contagem: o filtro continua valendo para todas as linhas. Filtro com escopo (filterScopes) conta as linhas do escopo dele.
   */
  var FACET_COLUMNS = null;
  /**
   * V4.22.12: gráfico com outra lista quando um filtro está escolhido (def.byFilter = {campo: {where, title, sub}}). Ex.: Produção
   * do Sorter — com o filtro de balança, "por hora" mostra a quantidade alimentada (o site não dá o Sort total por balança).
   */
  function chartDefFor(def, filters) {
    var bf = def && def.byFilter;
    if (!bf) return def;
    var k = Object.keys(bf).filter(function (x) { return filters && filters[x] && filters[x].length; })[0];
    return k ? Object.assign({}, def, bf[k], {byFilter: null}) : def;
  }
  function setFacetColumns(cols) { FACET_COLUMNS = cols && cols.length ? cols : null; }
  function inScope(k, r) { var sc = FILTER_SCOPES[k]; return !sc || sc.some(function (c) { return colMatch(c, r.column); }); }
  /**
   * Listas formadas por várias situações (Expedição: "Enviados" = todas as remessas; "Em trânsito" e "Não entregues"
   * = as situações de cada lista do JMS): {lista: [valores de "column"]}. Cada remessa é gravada UMA vez, com a
   * situação dela em "column"; a lista junta as situações. Sem conjunto, a lista é o próprio valor de "column".
   */
  var COLUMN_SETS = {};
  function setColumnSets(sets) { COLUMN_SETS = sets || {}; }
  function colMatch(list, value) {
    if (list === null || list === undefined) return true;
    if (Array.isArray(list)) return list.some(function (x) { return colMatch(x, value); });
    var set = COLUMN_SETS[list];
    return set ? set.indexOf(value) >= 0 : value === list;
  }
  function applyFilters(rows, filters, exceptKey) {
    var active = Object.keys(filters || {}).filter(function (k) {
      return k !== exceptKey && Array.isArray(filters[k]) && filters[k].length > 0;
    });
    if (!active.length) return rows || [];
    var sets = active.map(function (k) {
      var s = {}; filters[k].forEach(function (v) { s[String(v)] = 1; }); return [k, s, FILTER_SCOPES[k] || null];
    });
    var out = (rows || []).filter(function (r) {
      for (var i = 0; i < sets.length; i++) {
        if (sets[i][2] && !colMatch(sets[i][2], r.column)) continue;
        if (!sets[i][1][norm(r[sets[i][0]])]) return false;
      }
      return true;
    });
    return rows && rows.__unique ? markUnique(out, true) : out;
  }
  /**
   * Contagem de remessas por valor da dimensão. As linhas já chegam únicas por
   * (data, remessa): dedupeDetailRows_ no servidor e decodeDataset no navegador.
   */
  /**
   * Peso da linha: 1 remessa, ou a quantidade de uma linha AGRUPADA (Recebimento: fluxo operacional guarda
   * as remessas somadas por combinação de DC/base/viagem/estação/digitalizador/turno, campo qty).
   */
  function weight(r) { var q = r && r.qty; return q === undefined || q === null || q === '' ? 1 : (Number(q) || 0); }
  // V4.27.1: a mesma lista é contada pelo mesmo campo várias vezes ao montar a tela (opções dos filtros, gráficos, cartões).
  // Com 700 mil remessas cada contagem custa caro: a conta fica guardada por lista (mesmo array e tamanho) e campo, só com o
  // peso padrão. Quem recebe ganha cópias (pode ordenar ou mudar à vontade).
  var COUNT_MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  function countBy(rows, key, wf) {
    var list = rows || [], memo = null;
    if (!wf && COUNT_MEMO && rows) {
      memo = COUNT_MEMO.get(rows);
      if (!memo || memo.len !== list.length) { memo = {len: list.length, by: {}}; COUNT_MEMO.set(rows, memo); }
      var hit = memo.by['~' + key];
      if (hit) return hit.map(function (x) { return {label: x.label, value: x.value}; });
    }
    var map = {};
    var w = wf || weight;
    for (var i = 0; i < list.length; i++) {
      var label = norm(list[i][key]);
      map[label] = (map[label] || 0) + w(list[i]);
    }
    var out = Object.keys(map).map(function (l) { return {label: l, value: map[l]}; })
      .sort(function (a, b) { return b.value - a.value || compareText(a.label, b.label); });
    if (memo) memo.by['~' + key] = out.map(function (x) { return {label: x.label, value: x.value}; });
    return out;
  }
  // V4.27: 2 meses = ~700 mil remessas — a mesma lista é contada várias vezes ao montar a tela (cartões, selos, tabela). A conta
  // fica guardada por lista (mesmo array e mesmo tamanho) e usa Set (o objeto comum ficava lento com centenas de milhares de chaves).
  var DISTINCT_MEMO = typeof WeakMap === 'function' ? new WeakMap() : null;
  /** Identidade da linha: data + remessa (V4.40: + regNo, o 2º, 3º… registro da mesma remessa no dia no Envio Errado). */
  function rowId(r) { return r.date + '|' + r.shipment + (r.regNo ? '|' + r.regNo : ''); }
  function distinctCount(rows) {
    var list = rows || [], memo = DISTINCT_MEMO && rows ? DISTINCT_MEMO.get(rows) : null;
    if (memo && memo.len === list.length) return memo.n;
    var n = 0, i, r, id;
    if (list.__unique) {
      // V4.27.1: lista já sem repetição (decodeDataset / filtros dela): soma das linhas, sem montar "data|remessa".
      for (i = 0; i < list.length; i++) n += weight(list[i]);
    } else if (typeof Set === 'function') {
      var seen = new Set();
      for (i = 0; i < list.length; i++) { r = list[i]; id = rowId(r); if (!seen.has(id)) { seen.add(id); n += weight(r); } }
    } else {
      var obj = {};
      for (i = 0; i < list.length; i++) { r = list[i]; id = rowId(r); if (!obj[id]) { obj[id] = 1; n += weight(r); } }
    }
    if (DISTINCT_MEMO && rows) DISTINCT_MEMO.set(rows, {len: list.length, n: n});
    return n;
  }
  function compareText(a, b) {
    a = String(a); b = String(b);
    if (a === 'N/A' && b !== 'N/A') return 1;
    if (b === 'N/A' && a !== 'N/A') return -1;
    return COLLATOR ? COLLATOR.compare(a, b) : (a < b ? -1 : a > b ? 1 : 0);
  }
  function orderOptions(key, list) {
    if (SHIFT_KEYS[key]) {
      var order = {T1: 0, T2: 1, T3: 2, 'N/A': 3};
      return list.sort(function (a, b) { return (order[a.value] === undefined ? 9 : order[a.value]) - (order[b.value] === undefined ? 9 : order[b.value]); });
    }
    if (CHRONO_KEYS[key]) return list.sort(function (a, b) { return compareText(a.value, b.value); });
    return list.sort(function (a, b) { return b.total - a.total || compareText(a.value, b.value); });
  }
  /**
   * Opções das listas suspensas: todos os valores do período (para uma seleção
   * nunca "sumir") + contagem considerando os DEMAIS filtros (facetas).
   */
  function facets(rows, filters, keys) {
    var out = {};
    (keys || []).forEach(function (k) {
      var all = {}, cnt = {};
      // Filtro com escopo: as opções e as contagens saem só das linhas da(s) lista(s) dele.
      var own = FILTER_SCOPES[k] ? (rows || []).filter(function (r) { return inScope(k, r); }) : rows;
      var counted = !FILTER_SCOPES[k] && FACET_COLUMNS ?
        (own || []).filter(function (r) { return FACET_COLUMNS.some(function (c) { return colMatch(c, r.column); }); }) : own;
      if (counted !== own) countBy(own, k).forEach(function (x) { all[x.label] = 0; });
      countBy(counted, k).forEach(function (x) { all[x.label] = x.value; });
      countBy(applyFilters(counted, filters, k), k).forEach(function (x) { cnt[x.label] = x.value; });
      if (SHIFT_KEYS[k]) SHIFTS.forEach(function (s) { if (all[s] === undefined) all[s] = 0; });
      (filters && filters[k] || []).forEach(function (v) { if (all[v] === undefined) all[v] = 0; });
      out[k] = orderOptions(k, Object.keys(all).map(function (v) {
        return {value: v, count: cnt[v] || 0, total: all[v] || 0};
      }));
    });
    return out;
  }

  // ---------- gráficos ----------
  /** Linhas do recorte do gráfico (def.where, ex.: {column: 'Chegou'}): um painel com duas colunas principais. */
  /**
   * V4.20: nome de base comparável — maiúsculas, hífens e espaços iguais e sem o "-UF" do fim ("DC VCP-SP" = "DC VCP",
   * "DC ITJ 001-PR" = "DC ITJ 001"). "SP GRU" continua "SP GRU" (a base tem 3 letras).
   */
  function siteKey(s) { return String(s === null || s === undefined ? '' : s).toUpperCase().replace(/[\s\-\u2013\u2014_]+/g, ' ').trim().replace(/ [A-Z]{2}$/, ''); }
  var SITE_SETS = [];
  function inSiteList(name, list) {
    var e = null;
    for (var i = 0; i < SITE_SETS.length && !e; i++) if (SITE_SETS[i].list === list) e = SITE_SETS[i];
    if (!e) { e = {list: list, set: {}}; (list || []).forEach(function (n) { e.set[siteKey(n)] = 1; }); SITE_SETS.push(e); }
    return !!e.set[siteKey(name)];
  }
  function chartRows(def, rows) {
    var out = rows || [];
    if (def.where) {
      var keys = Object.keys(def.where);
      out = out.filter(function (r) {
        return keys.every(function (k) { return k === 'column' ? colMatch(def.where[k], r[k]) : r[k] === def.where[k]; });
      });
    }
    // V4.20 (Criação de Lotes): só os destinos da lista (siteMode 'in') ou só os de fora ('out'); sem destino não conta.
    // V4.21.6: _siteOk = linha de total já filtrada pela lista no servidor (período grande; ex.: turnos × destino).
    if (def.siteList) {
      var f = def.siteField || def.dim, keep = def.siteMode !== 'out';
      out = out.filter(function (r) { var v = r[f]; return r._siteOk || (!blank(v) && !noValue(v) && inSiteList(v, def.siteList) === keep); });
    }
    return out;
  }
  /**
   * Recebimento com período grande (servidor manda totais por campo): {campo: [{date, column, campo: valor, qty}]}.
   * Os totais de cada campo já vêm com os OUTROS filtros aplicados; o filtro do próprio campo é aplicado aqui.
   */
  function marginalsByDim(ds) {
    var out = {};
    decodeDataset(ds).forEach(function (r) {
      var o = {date: r.date, column: r.column, shipment: r.shipment, qty: r.qty};
      // "lot:items" = soma de itens por saca: o valor vai no campo da dimensão (lot). V4.21.6: "shift@ecoWrongShift" = turnos
      // só das linhas com o destino fora/dentro da lista do gráfico (já filtradas no servidor).
      var m = String(r._m).split(':')[0];
      if (m.indexOf('@') > 0) { m = m.split('@')[0]; o._siteOk = 1; }
      o[m] = r.value;
      (out[r._m] || (out[r._m] = [])).push(o);
    });
    return out;
  }
  function summaryChartRows(def, byDim, filters) {
    var k = def.dim || def.key, f = {}, sk = def.sumField ? k + ':' + def.sumField : null;
    // V4.21.6: gráfico de um campo com a lista de bases em OUTRO campo (turnos × destino): os totais só dessas linhas.
    if (def.siteList && def.siteField && def.siteField !== k) sk = k + '@' + def.key;
    if (filters && filters[k]) f[k] = filters[k];
    return applyFilters((byDim && ((sk && byDim[sk]) || byDim[k])) || [], f);
  }
  function buildChart(def, rows, opts) {
    opts = opts || {};
    rows = chartRows(def, rows);
    if (def.dim) def = Object.assign({}, def, {key: def.dim, chartKey: def.key});
    var base = {key: def.chartKey || def.key, dim: def.chartKey ? def.key : undefined, type: def.type || 'bar', title: def.title,
      horizontal: !!def.horizontal, ranking: !!def.ranking, where: def.where || null};
    // sumField (Fluxo de Lotes): soma o campo (itens na embalagem) em vez de contar linhas. Linha já somada no servidor
    // (totais por campo) não tem o campo: vale a quantidade dela.
    var sf = def.sumField, wf = sf ? function (r) { var v = r[sf]; return v === undefined ? weight(r) : (Number(v) || 0) * weight(r); } : null;
    var total = sf ? rows.reduce(function (a, r) { return a + wf(r); }, 0) : distinctCount(rows);
    base.total = total;
    if (sf) base.sumField = sf;
    // Gráfico de tempo: valor por grupo em vez de contagem — agg 'median' | 'max' | 'avg' do campo numérico valueField
    // (ex.: tempo mediano de cada ID por turno; os 10 IDs que mais demoraram). Linha sem valor fica de fora.
    if (def.agg && def.valueField) return aggChart(def, rows, base);
    var shiftDim = def.key === 'segmentByShift' ? 'segment' : def.byShift;
    if (shiftDim) {
      var cats = [], per = {};
      SHIFTS.forEach(function (s) {
        per[s] = countBy(rows.filter(function (r) { return r.shift === s; }), shiftDim)
          .filter(function (x) { return !(def.hideNA && noValue(x.label)); }).slice(0, def.top || 4);
        per[s].forEach(function (x) { if (cats.indexOf(x.label) < 0) cats.push(x.label); });
      });
      base.type = 'bar'; base.grouped = true; base.labels = cats; base.dim = shiftDim;
      base.datasets = SHIFTS.map(function (s) {
        return {label: s, shift: s, data: cats.map(function (c) {
          var f = per[s].filter(function (v) { return v.label === c; })[0]; return f ? f.value : 0;
        })};
      });
      return base;
    }
    var groups = countBy(rows, def.key, wf);
    if (base.type === 'doughnut' || base.type === 'pie') {
      var map = {}; groups.forEach(function (g) { map[g.label] = g.value; });
      var labels = SHIFT_KEYS[def.key] ? SHIFTS.concat(map['N/A'] ? ['N/A'] : []) : groups.map(function (g) { return g.label; });
      base.labels = labels;
      base.datasets = [{label: 'qty', data: labels.map(function (l) { return map[l] || 0; })}];
      return base;
    }
    // V4.22: timeline no gráfico = sempre as 24 horas em ordem (Produção do Sorter: evolução por hora).
    if (def.key === 'interval' && (opts.intervalMode === 'timeline' || def.timeline)) {
      var byLabel = {}; groups.forEach(function (g) { byLabel[g.label] = g.value; });
      var hours = []; for (var h = 0; h < 24; h++) hours.push(intervalLabel(h));
      base.ranking = false; base.timeline = true;
      base.labels = hours;
      base.datasets = [{label: 'qty', data: hours.map(function (l) { return byLabel[l] || 0; })}];
      return base;
    }
    // allShifts: colunas T1, T2 e T3 sempre, na ordem (turno sem ocorrência aparece com 0).
    if (def.allShifts && SHIFT_KEYS[def.key]) {
      var byL = {}; groups.forEach(function (g) { byL[g.label] = g.value; });
      base.labels = SHIFTS.concat(byL['N/A'] ? ['N/A'] : []);
      base.datasets = [{label: 'qty', data: base.labels.map(function (l) { return byL[l] || 0; })}];
      base.others = 0;
      return base;
    }
    var shown = groups.filter(function (g) { return !((def.key === 'interval' && g.label === 'N/A') || (def.hideNA && noValue(g.label))); });
    var top = shown.slice(0, def.top || 10);
    // order 'num' (Sem Movimentação: Aging 1, 2, 3… 30 dias): na ordem do número, não da quantidade.
    if (def.order === 'num') top.sort(function (a, b) { return (Number(a.label) || 0) - (Number(b.label) || 0); });
    base.labels = top.map(function (g) { return g.label; });
    base.datasets = [{label: 'qty', data: top.map(function (g) { return g.value; })}];
    // "Top N de M": M sem os valores que ficam fora do gráfico ("Sem informação", "NÃO TEM ID").
    base.others = shown.length - top.length;
    return base;
  }
  function numOrNull(v) { if (v === null || v === undefined || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }
  function median(list) {
    var a = list.filter(function (v) { return typeof v === 'number' && isFinite(v); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function aggOf(kind, vals) {
    if (!vals.length) return null;
    if (kind === 'max') return Math.max.apply(null, vals);
    if (kind === 'min') return Math.min.apply(null, vals);
    if (kind === 'avg') return vals.reduce(function (a, v) { return a + v; }, 0) / vals.length;
    return median(vals);
  }
  /** Valor em reais vindo do JMS: número ("181.8") ou texto com vírgula ("1.234,56"); null sem valor. */
  function moneyOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).replace(/[^\d,.\-]/g, '');
    if (s.indexOf(',') >= 0) s = s.indexOf('.') >= 0 && s.lastIndexOf('.') > s.lastIndexOf(',') ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    return s !== '' && isFinite(Number(s)) ? Number(s) : null;
  }
  function aggChart(def, rows, base) {
    // V4.38.2: fmt 'money' (Extravio: remessas mais caras) — valor em reais por item; valueSum = soma de todos os itens com valor.
    var groups = {}, withValue = 0, money = def.fmt === 'money', sum = 0;
    rows.forEach(function (r) {
      var v = money ? moneyOrNull(r[def.valueField]) : numOrNull(r[def.valueField]);
      // Remessas mais caras: valor zero (ou negativo) não entra.
      if (v === null || (money && !(v > 0))) return;
      withValue++; sum += v;
      var l = norm(r[def.key]);
      (groups[l] || (groups[l] = [])).push(v);
    });
    var list = Object.keys(groups).map(function (l) { return {label: l, value: aggOf(def.agg, groups[l]), n: groups[l].length}; })
      .filter(function (g) { return g.value !== null && !(def.hideNA && noValue(g.label)); });
    // Turnos sem tempo também aparecem (coluna vazia), na ordem T1, T2, T3.
    if (def.allShifts && SHIFT_KEYS[def.key]) SHIFTS.forEach(function (sh) { if (!groups[sh]) list.push({label: sh, value: 0, n: 0}); });
    if (SHIFT_KEYS[def.key]) list.sort(function (a, b) { return compareText(a.label, b.label); });
    else list.sort(function (a, b) { return b.value - a.value || compareText(a.label, b.label); });
    var top = list.slice(0, def.top || 10);
    base.type = 'bar'; base.valueAgg = def.agg; base.unit = def.unit || ''; base.total = withValue;
    base.labels = top.map(function (g) { return g.label; });
    var f = Math.pow(10, isNum(def.digits) ? Number(def.digits) : 1);
    base.datasets = [{label: 'value', data: top.map(function (g) { return Math.round(g.value * f) / f; }), n: top.map(function (g) { return g.n; })}];
    base.others = list.length - top.length;
    if (money) { base.fmt = 'money'; base.valueSum = Math.round(sum * 100) / 100; }
    return base;
  }
  function buildEvolution(rates, goal, from, to) {
    var byDate = {};
    (rates || []).forEach(function (r) { if (isNum(r.rate)) byDate[r.date] = r; });
    var days = dateRange(from, to);
    return {
      key: 'evolution', type: 'line', labels: days,
      points: days.map(function (d) {
        var r = byDate[d];
        return r ? {date: d, rate: Number(r.rate), errors: isNum(r.errorCount) ? Number(r.errorCount) : null,
          total: isNum(r.totalCount) ? Number(r.totalCount) : null, met: goalMet(r.rate, goal)} : {date: d, rate: null, errors: null, total: null, met: null};
      }),
      goal: goal
    };
  }
  function summaryTable(cfg, rows) {
    var st = cfg && cfg.summaryTable;
    if (!st) return null;
    var total = distinctCount(rows), map = {};
    (rows || []).forEach(function (r) {
      var parts = st.groupBy.map(function (k) { return norm(r[k]); });
      var key = parts.join('\u0001');
      if (!map[key]) map[key] = {parts: parts, count: 0};
      map[key].count += weight(r);
    });
    var list = Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.count - a.count || compareText(a.parts.join(' '), b.parts.join(' ')); });
    return {
      groupBy: st.groupBy, total: total, groups: list.length,
      rows: list.slice(0, st.top || 30).map(function (x) { return x.parts.concat([x.count, total ? x.count / total * 100 : 0]); })
    };
  }

  /**
   * V4.39 (Triagem Errada, pedido "tabelas idênticas às tabelas dinâmicas"): agrupa as remessas por níveis (ex.: rota de
   * carregamento → segmento → número do lote), como a tabela dinâmica do Excel. Cada nível vem do maior para o menor (empate:
   * ordem alfabética, "N/A" por último). Contagem = soma do peso das linhas (Contagem de Remessa).
   * Volta {total, nodes: [{value, count, leaves, children}], counts: [quantos valores distintos em cada nível]}.
   */
  function groupTree(rows, levels) {
    var root = {children: {}}, total = 0, distinct = levels.map(function () { return {}; });
    (rows || []).forEach(function (r) {
      var w = weight(r), node = root;
      total += w;
      levels.forEach(function (k, i) {
        var v = norm(r[k]);
        distinct[i][levels.slice(0, i + 1).map(function (kk) { return norm(r[kk]); }).join('\u0001')] = 1;
        if (!node.children[v]) node.children[v] = {value: v, count: 0, children: {}};
        node = node.children[v];
        node.count += w;
      });
    });
    function finish(map, depth) {
      return Object.keys(map).map(function (k) { return map[k]; })
        .sort(function (a, b) { return b.count - a.count || compareText(a.value, b.value); })
        .map(function (n) {
          var kids = depth < levels.length - 1 ? finish(n.children, depth + 1) : [];
          var leaves = kids.length ? kids.reduce(function (s, x) { return s + x.leaves; }, 0) : 1;
          return {value: n.value, count: n.count, leaves: leaves, children: kids};
        });
    }
    return {total: total, nodes: finish(root.children, 0), counts: distinct.map(function (m) { return Object.keys(m).length; })};
  }

  // ---------- cartões ----------
  function computeCards(cfg, allRates, rows, filters, from, to, opts) {
    var goal = cfg.goal;
    opts = opts || {};
    var len = Math.max(1, daysBetween(from, to) + 1);
    var inRange = ratesBetween(allRates, from, to);
    var prevTo = addDays(from, -1), prevFrom = addDays(from, -len);
    var prevRange = ratesBetween(allRates, prevFrom, prevTo);
    var single = from === to;
    var cur = periodRate(inRange, goal), prev = periodRate(prevRange, goal);
    var latest = inRange.filter(function (r) { return isNum(r.rate); }).slice(-1)[0] || null;
    var filtered = hasFilters(filters);
    var detailTotal = distinctCount(rows);
    var officialErrors = sumErrors(inRange);
    var currentErrors = filtered ? detailTotal : officialErrors;
    var previousErrors = sumErrors(prevRange);
    var rate = cur.rate, prevRate = prev.rate;
    var variation = isNum(rate) && isNum(prevRate) && Number(prevRate) !== 0 ? (rate - prevRate) / Math.abs(prevRate) * 100 : null;
    var errVariation = isNum(currentErrors) && isNum(previousErrors) && previousErrors !== 0 && !filtered ? (currentErrors - previousErrors) / previousErrors * 100 : null;
    // Cartões por turno: com filtro de turno, a participação de cada turno sai das remessas sem esse filtro
    // (opts.shiftRows) e o(s) turno(s) escolhido(s) ficam marcados — antes o turno filtrado aparecia com 100%.
    var selAll = shiftSelection(filters), selShifts = selAll && selAll.by.shift ? selAll.by.shift : null;
    var sRows = selShifts && opts.shiftRows ? opts.shiftRows : rows;
    var sTotal = sRows === rows ? detailTotal : distinctCount(sRows);
    var shiftGroups = countBy(sRows, 'shift'), sm = {};
    shiftGroups.forEach(function (g) { sm[g.label] = g.value; });
    var shifts = SHIFTS.map(function (s) {
      var q = sTotal ? (sm[s] || 0) : null;
      return {shift: s, qty: q, pct: sTotal ? q / sTotal * 100 : null, selected: !!(selShifts && selShifts.indexOf(s) >= 0)};
    });
    // Parte de cada turno na taxa do período (T1 + T2 + T3 = taxa do dia; no prazo: parte do fora do prazo).
    if (opts.partRows) shifts.forEach(function (x) {
      x.part = shiftPart(inRange, goal, shiftShares(opts.partRows, opts.agg, [x.shift], opts.only)).rate;
    });
    var tops = (cfg.topCards || []).map(function (k) {
      var g = countBy(rows, k).filter(function (x) { return !noValue(x.label); })[0];
      return {key: k, label: g ? g.label : null, qty: g ? g.value : null, pct: g && detailTotal ? g.value / detailTotal * 100 : null};
    });
    // Filtro de turno: a taxa vira a parte do(s) turno(s) na taxa oficial; a meta continua avaliada no dia.
    var sel = selAll, shiftView = null;
    if (sel && opts.shares) {
      var sp = shiftPart(inRange, goal, opts.shares), pp = shiftPart(prevRange, goal, opts.shares);
      shiftView = {shifts: sel.shifts, by: sel.by, keys: sel.keys, rate: sp.rate, share: sp.share, part: sp.part, total: sp.total, days: sp.days,
        dayRate: isNum(rate) ? Number(rate) : null, prevRate: pp.rate, prevShare: pp.share, prevDayRate: isNum(prevRate) ? Number(prevRate) : null,
        late: !!(goal && goal.direction === 'min')};
      variation = isNum(sp.rate) && isNum(pp.rate) && pp.rate !== 0 ? (sp.rate - pp.rate) / Math.abs(pp.rate) * 100 : null;
    }
    return {
      mode: single ? 'day' : 'period', from: from, to: to, days: len,
      daysWithRate: inRange.filter(function (r) { return isNum(r.rate); }).length,
      rate: shiftView ? shiftView.rate : isNum(rate) ? Number(rate) : null, rateMethod: cur.method,
      prevRate: shiftView ? shiftView.prevRate : isNum(prevRate) ? Number(prevRate) : null, prevFrom: prevFrom, prevTo: prevTo,
      prevDaysWithRate: prev.days,
      latestDay: latest ? {date: latest.date, rate: Number(latest.rate), met: goalMet(latest.rate, goal)} : null,
      variation: variation,
      variationPp: shiftView ? (isNum(shiftView.rate) && isNum(shiftView.prevRate) ? shiftView.rate - shiftView.prevRate : null)
        : isNum(rate) && isNum(prevRate) ? rate - prevRate : null,
      errVariation: errVariation,
      currentErrors: isNum(currentErrors) ? Number(currentErrors) : null,
      officialErrors: officialErrors, previousErrors: previousErrors,
      filtered: filtered, detailTotal: detailTotal,
      targetMet: goalMet(rate, goal), prevTargetMet: goalMet(prevRate, goal), goal: goal,
      shifts: shifts, shiftNA: sTotal ? (sm['N/A'] || 0) : 0, tops: tops, shiftView: shiftView
    };
  }

  // ---------- resultados (diário / semanal / mensal / trimestral) ----------
  function aggregateResults(rates, goal, periodicity, from, to) {
    var list = ratesBetween(rates, from, to), buckets = {}, order = [];
    var keys = periodicity === 'day' ? dateRange(from, to) : null;
    list.forEach(function (r) {
      var k = bucketKey(r.date, periodicity);
      if (!buckets[k]) { buckets[k] = []; order.push(k); }
      buckets[k].push(r);
    });
    if (!keys) {
      keys = [];
      dateRange(from, to).forEach(function (d) { var k = bucketKey(d, periodicity); if (keys.indexOf(k) < 0) keys.push(k); });
    }
    return keys.map(function (k) {
      var pr = periodRate(buckets[k] || [], goal);
      return {key: k, rate: pr.rate, method: pr.method, days: pr.days, errors: sumErrors(buckets[k] || []), met: goalMet(pr.rate, goal)};
    });
  }
  /**
   * Painéis por quantidade (Recebimento, Expedição, Fluxo de Lotes): soma do número principal (`value` de cada dia) por
   * período, com os dias que têm o número e a média por dia.
   */
  function aggregateQtyResults(rows, periodicity, from, to) {
    var buckets = {};
    (rows || []).forEach(function (r) {
      if (!r || r.date < from || r.date > to || !isNum(r.value)) return;
      var k = bucketKey(r.date, periodicity), b = buckets[k] || (buckets[k] = {value: 0, days: 0});
      b.value += Number(r.value); b.days++;
    });
    var keys = [];
    dateRange(from, to).forEach(function (d) { var k = bucketKey(d, periodicity); if (keys.indexOf(k) < 0) keys.push(k); });
    return keys.map(function (k) {
      var b = buckets[k];
      return b ? {key: k, value: b.value, days: b.days, avg: b.value / b.days} : {key: k, value: null, days: 0, avg: null};
    });
  }
  /**
   * Resultado de UM turno por período. rate = taxa do turno (em % ou ppm, conforme `scale`): erros do turno ÷ volume total
   * (base oficial do JMS) dos dias que têm os dois. O JMS não publica volume por turno; assim as
   * taxas de T1+T2+T3 somam a taxa de erros do período. pct = participação do turno nos erros.
   */
  function aggregateShiftResults(aggRows, periodicity, shift, from, to, rates, scale) {
    var S = scale || 100;
    var base = {};
    (rates || []).forEach(function (r) { if (isNum(r.totalCount) && Number(r.totalCount) > 0) base[r.date] = Number(r.totalCount); });
    var buckets = {};
    (aggRows || []).forEach(function (a) {
      if (a.date < from || a.date > to) return;
      var k = bucketKey(a.date, periodicity);
      if (!buckets[k]) buckets[k] = {count: 0, total: 0, days: 0, rateCount: 0, base: 0};
      var b = buckets[k], n = Number(a[shift] || 0);
      b.count += n;
      b.total += Number(a.total || 0);
      b.days += 1;
      if (base[a.date]) { b.rateCount += n; b.base += base[a.date]; }
    });
    var keys = [];
    dateRange(from, to).forEach(function (d) { var k = bucketKey(d, periodicity); if (keys.indexOf(k) < 0) keys.push(k); });
    return keys.map(function (k) {
      var b = buckets[k];
      return b ? {key: k, count: b.count, total: b.total, pct: b.total ? b.count / b.total * 100 : null, days: b.days,
        base: b.base || null, rate: b.base ? b.rateCount / b.base * S : null, rateCount: b.rateCount}
        : {key: k, count: null, total: null, pct: null, days: 0, base: null, rate: null, rateCount: 0};
    });
  }

  // ---------- transporte compacto (servidor → navegador) ----------
  function encodeDataset(rows, fields) {
    var dict = {}, idx = {}, cols = {};
    fields.forEach(function (f) { dict[f] = []; idx[f] = {}; cols[f] = new Array(rows.length); });
    rows.forEach(function (r, i) {
      fields.forEach(function (f) {
        var v = r[f] === null || r[f] === undefined ? '' : String(r[f]);
        var j = idx[f]['~' + v];
        if (j === undefined) { j = dict[f].length; dict[f].push(v); idx[f]['~' + v] = j; }
        cols[f][i] = j;
      });
    });
    return {v: 1, n: rows.length, fields: fields, dict: dict, cols: cols};
  }
  /** V4.27.1: lista já sem remessa repetida (data + remessa): a contagem de remessas vira a soma das linhas. */
  function markUnique(list, on) {
    if (list && typeof list === 'object') {
      try { Object.defineProperty(list, '__unique', {value: !!on, writable: true, configurable: true, enumerable: false}); } catch (e) { /* lista congelada */ }
    }
    return list;
  }
  function decodeDataset(ds) {
    if (!ds || !ds.n) return markUnique([], true);
    // V4.27.1: remessa repetida (mesma data e remessa) conferida pelos números do dicionário (cada valor tem um número só),
    // sem montar o texto "data|remessa" de cada linha — com centenas de milhares de linhas era a parte mais lenta da tela.
    var out = [], fields = ds.fields, nf = fields.length, dicts = [], cols = [], f;
    for (f = 0; f < nf; f++) { dicts.push(ds.dict[fields[f]]); cols.push(ds.cols[fields[f]]); }
    var cD = ds.cols.date, cS = ds.cols.shipment, nS = ds.dict.shipment ? ds.dict.shipment.length : 0;
    // V4.40 (Envio Errado, eventRows): um registro do JMS por linha — o 2º, 3º… da mesma remessa no dia têm regNo (a chave inclui regNo).
    var hasEv = !!(ds.cols.regNo && ds.dict.regNo && ds.dict.regNo.length > 1);
    var byIndex = !!(cD && cS && nS && ds.dict.date) && !hasEv;
    var oneDay = byIndex && ds.dict.date.length === 1 && typeof Uint8Array === 'function';
    var seenDay = oneDay ? new Uint8Array(nS) : null, seen = !oneDay && typeof Set === 'function' ? new Set() : null, seenObj = {};
    for (var i = 0; i < ds.n; i++) {
      if (oneDay) { var si = cS[i]; if (seenDay[si]) continue; seenDay[si] = 1; }
      else if (byIndex && seen) { var key = cD[i] * nS + cS[i]; if (seen.has(key)) continue; seen.add(key); }
      var r = {};
      for (f = 0; f < nf; f++) r[fields[f]] = dicts[f][cols[f][i]];
      if (!byIndex) {
        var id = rowId(r);
        if (seen) { if (seen.has(id)) continue; seen.add(id); } else { if (seenObj[id]) continue; seenObj[id] = 1; }
      } else if (!seen && !oneDay) {
        var id2 = cD[i] + '|' + cS[i];
        if (seenObj[id2]) continue; seenObj[id2] = 1;
      }
      out.push(r);
    }
    return markUnique(out, true);
  }

  // ---------- tradução de valores vindos do JMS ----------
  var VALUE_ZH_PT = {
    '上环节建包异常': 'Erro de ensacamento na etapa anterior', '一段码异常': 'Erro no 1º segmento', '人为因素': 'Fator humano',
    '错发': 'Envio errado', '移动端': 'Coletor móvel', '自动分拣设备': 'Sorter automático', '中心': 'Centro', '集散': 'Distribuição',
    '出港': 'Saída de porto', '进港': 'Entrada', '普通包': 'Saco normal'
  };
  var VALUE_PT_ZH = {'Fora do prazo': '超时', 'No prazo': '及时', 'Volumosos': '大件', 'VOLUMOSOS': '大件', 'N/A': '无', 'SEM DOCA': '无月台',
    'Expedição A': '发件区 A', 'Expedição B': '发件区 B', 'Expedição C': '发件区 C', 'Esteiras': '分拣线', 'Troncal': '干线', 'Secundária': '支线',
    'Pedido principal': '主单', 'Pedido secundário': '子单', 'Deve chegar': '应到', 'Sem bipe na etapa anterior': '上一环节未发件扫描', 'Sem bipe de expedição nesta base': '本网点未发件扫描', 'Chegou': '已到',
    'Enviados': '已发件', 'Em trânsito': '在途（未到下一站）', 'Não entregues': '未签收', 'Não chegou ao destino': '未到下一站',
    'Chegou ao destino · não entregue': '已到下一站·未签收', 'Entregue': '已签收', 'Entregue · sem bipe de chegada': '已签收·无到件扫描',
    'Chegada': '进港', 'Partida': '出港', 'Saída de porto': '出港', 'Entrada': '进港', 'Ecológica': '环保袋', 'Não ecológica': '非环保袋', 'Saco normal': '普通包',
    'Sacas criadas': '建包', 'Sacas ecológicas': '环保袋', 'Sacas não ecológicas': '非环保袋',
    'Sem movimentação': '断更件', 'Bipe de expedição': '发件扫描', 'Bipe de pacote problemático': '问题件扫描', 'Chegadas ao centro': '中心到件',
    'Encomenda inserida em lote': '建包扫描', 'Entrada no galpão de pacote não expedido': '留仓件入仓', 'Encomenda retirada do lote': '拆包扫描'};
  function hasCjk(s) { return /[㐀-鿿]/.test(s); }
  function localizeValue(value, lang) {
    var s = String(value === null || value === undefined ? '' : value);
    if (!s) return s;
    var bar = s.indexOf('|');
    if (bar > 0) {
      var a = s.slice(0, bar).trim(), b = s.slice(bar + 1).trim();
      var zh = hasCjk(a) ? a : b, pt = hasCjk(a) ? b : a;
      return lang === 'zh' ? zh : pt;
    }
    // "Prod. interno extraviado embal.avariada 内件遗失外包装破损" / "Avaria.破损问题件" (Avaria):
    // português primeiro e chinês no fim, separados por espaço ou ponto.
    var m = s.match(/^([^㐀-鿿]*[A-Za-zÀ-ÿ][^㐀-鿿]*?)[\s.]+([㐀-鿿][^A-Za-zÀ-ÿ]*)$/);
    if (m) return lang === 'zh' ? m[2].trim() : m[1].trim();
    if (lang === 'zh') return VALUE_PT_ZH[s] || s;
    return VALUE_ZH_PT[s] || s;
  }

  return {
    SHIFTS: SHIFTS, NO_TRIP_ID: NO_TRIP_ID, noValue: noValue, timePart: timePart, hourOf: hourOf, shiftOf: shiftOf, intervalOf: intervalOf,
    intervalLabel: intervalLabel, firstSegment: firstSegment, segmentHead: segmentHead, segmentHead2: segmentHead2, secondSegment: secondSegment, segmentPair: segmentPair, segmentCode: segmentCode, isIso: isIso, addDays: addDays,
    dockDestination: dockDestination, stopDestination: function (v, docks, date) { return docks ? stopDestination(v, dockIndex(dockVersion(docks, date))) : ''; },
    dockVersion: dockVersion, applyAliases: applyAliases, applyDocks: applyDocks, segmentBase: segmentBase, applySegmentBase: applySegmentBase, applyExpeditions: applyExpeditions, expeditionOf: expeditionOf, applySegLines: applySegLines, segLineOf: segLineOf, applyV425: applyV425, applyOrderKinds: applyOrderKinds, histDayRows: histDayRows, histPeriodTotal: histPeriodTotal, drillRows: drillRows, drillBreakdown: drillBreakdown, moneyOrNull: moneyOrNull, HIST_SUM_KEYS: HIST_SUM_KEYS, dayPart: dayPart, applyDayOf: applyDayOf, pivot: pivot, rankPanel: rankPanel,
    dateRange: dateRange, daysBetween: daysBetween, isoWeek: isoWeek, bucketKey: bucketKey,
    goalMet: goalMet, periodRate: periodRate, rateScale: rateScale, sumErrors: sumErrors, ratesBetween: ratesBetween,
    hasFilters: hasFilters, applyFilters: applyFilters, siteKey: siteKey, inSiteList: inSiteList, countBy: countBy, distinctCount: distinctCount,
    facets: facets, buildChart: buildChart, buildEvolution: buildEvolution, summaryTable: summaryTable, groupTree: groupTree,
    computeCards: computeCards, weight: weight, setFilterScopes: setFilterScopes, setFacetColumns: setFacetColumns, chartDefFor: chartDefFor, inScope: inScope, setColumnSets: setColumnSets, colMatch: colMatch, shiftSelection: shiftSelection, shiftShares: shiftShares, shiftPart: shiftPart, shiftSeries: shiftSeries, chartRows: chartRows, marginalsByDim: marginalsByDim, summaryChartRows: summaryChartRows, aggregateResults: aggregateResults, aggregateShiftResults: aggregateShiftResults, aggregateQtyResults: aggregateQtyResults,
    encodeDataset: encodeDataset, decodeDataset: decodeDataset, markUnique: markUnique, localizeValue: localizeValue, compareText: compareText, median: median, norm: norm
  };
}

/** Instância usada no servidor. */
var JTCore_ = JTCoreFactory_();

/** Código-fonte do núcleo injetado no navegador (Index.html). */
function coreSource_() {
  return 'window.JTCore=(' + JTCoreFactory_.toString() + ')();';
}
