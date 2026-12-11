'use strict';
/**
 * Google de mentira para os testes: login da conta de serviço (confere a assinatura do JWT com a chave pública) e a parte
 * da API do Google Sheets que o servidor usa (spreadsheets.get, :batchUpdate e values.get), guardando a planilha na
 * memória. O batchUpdate é tudo ou nada, como no Google: um pedido inválido → HTTP 400 "Invalid requests[i]…" e nada muda.
 */
const http = require('http');
const crypto = require('crypto');
const {serialParaMs, formatarData} = require('../lib/planilha');

const b64dec = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function getPath(o, p) { return p.split('.').reduce((x, k) => (x === undefined || x === null ? undefined : x[k]), o); }
function setPath(o, p, v) {
  const ks = p.split('.');
  let x = o;
  ks.slice(0, -1).forEach(k => { if (!x[k] || typeof x[k] !== 'object') x[k] = {}; x = x[k]; });
  if (v === undefined) delete x[ks[ks.length - 1]]; else x[ks[ks.length - 1]] = JSON.parse(JSON.stringify(v));
}
const padraoData = p => /(d{1,2}|y{2,4})/i.test(String(p || ''));

function criarGoogleFalso(opcoes) {
  const est = {tokens: new Set(), n: {token: 0, get: 0, batch: 0, values: 0, pedidos: 0}, rejeitarFormulaId: false, protegida: '', planilhas: {}, porTipo: {}, autoResize: []};

  function novaPlanilha(id, titulo) {
    est.planilhas[id] = {properties: {title: titulo, timeZone: 'America/Sao_Paulo', locale: 'pt_BR', autoRecalc: 'ON_CHANGE'}, sheets: []};
    novaAba(est.planilhas[id], {sheetId: 0, title: 'Página1'});
  }
  function novaAba(p, props) {
    const s = {properties: Object.assign({index: p.sheets.length, hidden: false}, props), cells: new Map(), merges: [], cf: [], larguras: {}, alturas: {},
      filtro: null, validacoes: new Map(), bordas: 0};
    s.properties.gridProperties = Object.assign({rowCount: 1000, columnCount: 26, frozenRowCount: 0, frozenColumnCount: 0}, props.gridProperties || {});
    p.sheets.push(s);
    return s;
  }
  const k = (r, c) => r + ',' + c;
  function formatado(cell, tz) {
    const uv = cell && cell.userEnteredValue;
    if (!uv) return '';
    const p = getPath(cell, 'userEnteredFormat.numberFormat.pattern') || '';
    if (uv.stringValue !== undefined) return uv.stringValue;
    if (uv.boolValue !== undefined) return uv.boolValue ? 'TRUE' : 'FALSE';
    if (uv.numberValue !== undefined) {
      if (padraoData(p)) return formatarData(serialParaMs(uv.numberValue, tz), p, tz);
      if (/#,##0/.test(p)) return Math.round(uv.numberValue).toLocaleString('pt-BR');
      return Number.isInteger(uv.numberValue) ? String(uv.numberValue) : String(uv.numberValue).replace('.', ',');
    }
    return '';
  }

  // ---------------- leitura
  function abaPorTitulo(p, faixa) {
    const m = /^'((?:[^']|'')*)'(?:!(.*))?$/.exec(faixa || '') || /^([^!']+)(?:!(.*))?$/.exec(faixa || '');
    if (!m) return null;
    const titulo = m[1].replace(/''/g, "'");
    return {s: p.sheets.find(x => x.properties.title === titulo), a1: m[2] || ''};
  }
  function dadosDaAba(s, p, soLargura) {
    const tz = p.properties.timeZone;
    const g = s.properties.gridProperties;
    const columnMetadata = Array.from({length: g.columnCount}, (_, i) => ({pixelSize: s.larguras[i] || 100}));
    if (soLargura) return [{columnMetadata}];
    let maxR = -1, maxC = -1;
    s.cells.forEach((v, key) => { const [r, c] = key.split(',').map(Number); if (r > maxR) maxR = r; if (c > maxC) maxC = c; });
    const rowData = [];
    for (let r = 0; r <= maxR; r++) {
      const values = [];
      for (let c = 0; c <= maxC; c++) {
        const cell = s.cells.get(k(r, c));
        if (!cell) { values.push({}); continue; }
        const v = {};
        if (cell.userEnteredValue) { v.effectiveValue = cell.userEnteredValue; v.formattedValue = formatado(cell, tz); }
        if (cell.note) v.note = cell.note;
        const nf = getPath(cell, 'userEnteredFormat.numberFormat');
        if (nf) { v.effectiveFormat = {numberFormat: nf}; v.userEnteredFormat = {numberFormat: nf}; }
        values.push(v);
      }
      rowData.push({values});
    }
    return [{startRow: 0, startColumn: 0, rowData, columnMetadata}];
  }
  function lerPlanilha(id, q) {
    const p = est.planilhas[id];
    if (!p) return [404, {error: {code: 404, message: 'Requested entity was not found.', status: 'NOT_FOUND'}}];
    const faixa = q.get('ranges');
    if (!faixa) return [200, {spreadsheetId: id, properties: p.properties, sheets: p.sheets.map(s => ({properties: s.properties}))}];
    const a = abaPorTitulo(p, faixa);
    if (!a || !a.s) return [400, {error: {code: 400, message: 'Unable to parse range: ' + faixa, status: 'INVALID_ARGUMENT'}}];
    const s = a.s;
    const out = {properties: s.properties, data: dadosDaAba(s, p, !!a.a1)};
    if (!a.a1) {
      out.merges = s.merges.map(m => Object.assign({sheetId: s.properties.sheetId}, m));
      out.conditionalFormats = s.cf;
      if (s.filtro) out.basicFilter = s.filtro;
    }
    return [200, {spreadsheetId: id, sheets: [out]}];
  }

  // ---------------- gravação (batchUpdate)
  function aba(p, sheetId) {
    const s = p.sheets.find(x => x.properties.sheetId === sheetId);
    if (!s) throw new Error('No grid with id: ' + sheetId);
    return s;
  }
  function conferirFaixa(p, gr) {
    const s = aba(p, gr.sheetId), g = s.properties.gridProperties;
    const r1 = gr.startRowIndex || 0, r2 = gr.endRowIndex === undefined ? g.rowCount : gr.endRowIndex;
    const c1 = gr.startColumnIndex || 0, c2 = gr.endColumnIndex === undefined ? g.columnCount : gr.endColumnIndex;
    if (r2 > g.rowCount || c2 > g.columnCount || r1 < 0 || c1 < 0 || r1 >= r2 || c1 >= c2) {
      throw new Error('Range (' + s.properties.title + '!' + r1 + ':' + r2 + ',' + c1 + ':' + c2 + ') exceeds grid limits. Max rows: ' + g.rowCount + ', max columns: ' + g.columnCount);
    }
    return {s, r1, r2, c1, c2};
  }
  function aplicarCampos(s, r, c, origem, campos) {
    const key = k(r, c);
    const cell = s.cells.get(key) || {};
    campos.forEach(f => setPath(cell, f, origem ? getPath(origem, f) : undefined));
    const vazio = !cell.userEnteredValue && !cell.note && (!cell.userEnteredFormat || !Object.keys(cell.userEnteredFormat).length);
    if (vazio) s.cells.delete(key); else s.cells.set(key, cell);
  }
  const tratar = {
    addSheet(p, x) {
      if (p.sheets.some(s => s.properties.title === x.properties.title)) throw new Error('A sheet with the name "' + x.properties.title + '" already exists.');
      novaAba(p, Object.assign({}, x.properties, {sheetId: x.properties.sheetId !== undefined ? x.properties.sheetId : Math.floor(Math.random() * 1e9)}));
    },
    updateSheetProperties(p, x) {
      const s = aba(p, x.properties.sheetId);
      x.fields.split(',').forEach(f => setPath(s.properties, f, getPath(x.properties, f)));
      if (p.sheets.every(z => z.properties.hidden)) throw new Error("You can't hide all the sheets in a document.");
    },
    updateSpreadsheetProperties(p, x) { x.fields.split(',').forEach(f => setPath(p.properties, f, getPath(x.properties, f))); },
    updateCells(p, x) {
      const campos = x.fields.split(',');
      const sid = (x.start || x.range).sheetId, abaP = p.sheets.find(z => z.properties.sheetId === sid);
      if (est.protegida && abaP && abaP.properties.title === est.protegida && campos.indexOf('userEnteredValue') >= 0) {
        throw new Error('You are trying to edit a protected cell or object. Please contact the spreadsheet owner to remove protection if you need to edit.');
      }
      if (x.rows && x.rows.length) {
        const st = x.start || {sheetId: x.range.sheetId, rowIndex: x.range.startRowIndex, columnIndex: x.range.startColumnIndex};
        const nc = Math.max(...x.rows.map(r => (r.values || []).length));
        conferirFaixa(p, {sheetId: st.sheetId, startRowIndex: st.rowIndex, endRowIndex: st.rowIndex + x.rows.length, startColumnIndex: st.columnIndex, endColumnIndex: st.columnIndex + nc});
        const s = aba(p, st.sheetId);
        x.rows.forEach((row, i) => (row.values || []).forEach((v, j) => aplicarCampos(s, st.rowIndex + i, st.columnIndex + j, v, campos)));
      } else {
        const f = conferirFaixa(p, x.range);
        for (let r = f.r1; r < f.r2; r++) for (let c = f.c1; c < f.c2; c++) if (f.s.cells.has(k(r, c))) aplicarCampos(f.s, r, c, null, campos);
      }
    },
    repeatCell(p, x) {
      const f = conferirFaixa(p, x.range), campos = x.fields.split(',');
      for (let r = f.r1; r < f.r2; r++) for (let c = f.c1; c < f.c2; c++) aplicarCampos(f.s, r, c, x.cell, campos);
    },
    updateBorders(p, x) { conferirFaixa(p, x.range).s.bordas++; },
    setDataValidation(p, x) {
      const f = conferirFaixa(p, x.range);
      const cond = x.rule && x.rule.condition;
      if (est.rejeitarFormulaId && cond && cond.type === 'CUSTOM_FORMULA' && /SUMPRODUCT/.test(cond.values[0].userEnteredValue)) throw new Error('Invalid formula in data validation.');
      if (cond && cond.type === 'ONE_OF_LIST' && (!cond.values || !cond.values.length)) throw new Error('ONE_OF_LIST requires at least one value.');
      for (let r = f.r1; r < f.r2; r++) for (let c = f.c1; c < f.c2; c++) { if (x.rule) f.s.validacoes.set(k(r, c), x.rule); else f.s.validacoes.delete(k(r, c)); }
    },
    unmergeCells(p, x) {
      const f = conferirFaixa(p, x.range);
      f.s.merges = f.s.merges.filter(m => !(m.startRowIndex < f.r2 && m.endRowIndex > f.r1 && m.startColumnIndex < f.c2 && m.endColumnIndex > f.c1));
    },
    appendDimension(p, x) {
      const g = aba(p, x.sheetId).properties.gridProperties;
      if (x.dimension === 'ROWS') g.rowCount += x.length; else g.columnCount += x.length;
    },
    insertDimension(p, x) {
      const s = aba(p, x.range.sheetId), n = x.range.endIndex - x.range.startIndex, novo = new Map();
      s.cells.forEach((v, key) => {
        let [r, c] = key.split(',').map(Number);
        if (x.range.dimension === 'ROWS' && r >= x.range.startIndex) r += n;
        if (x.range.dimension === 'COLUMNS' && c >= x.range.startIndex) c += n;
        novo.set(k(r, c), v);
      });
      s.cells = novo;
      if (x.range.dimension === 'ROWS') s.properties.gridProperties.rowCount += n; else s.properties.gridProperties.columnCount += n;
    },
    updateDimensionProperties(p, x) {
      const s = aba(p, x.range.sheetId), g = s.properties.gridProperties;
      const max = x.range.dimension === 'ROWS' ? g.rowCount : g.columnCount;
      if (x.range.endIndex > max) throw new Error('Dimension range exceeds grid limits.');
      for (let i = x.range.startIndex; i < x.range.endIndex; i++) (x.range.dimension === 'ROWS' ? s.alturas : s.larguras)[i] = x.properties.pixelSize;
    },
    autoResizeDimensions(p, x) {
      const d = x.dimensions, s = aba(p, d.sheetId), tz = p.properties.timeZone;
      est.autoResize.push({aba: s.properties.title, dimensao: d.dimension});
      if (d.dimension !== 'COLUMNS') return;
      for (let c = d.startIndex; c < d.endIndex; c++) {
        let maior = 0;
        s.cells.forEach((cell, key) => { if (Number(key.split(',')[1]) === c) maior = Math.max(maior, formatado(cell, tz).length); });
        s.larguras[c] = Math.max(40, Math.min(1000, maior * 7 + 12));
      }
    },
    addConditionalFormatRule(p, x) {
      (x.rule.ranges || []).forEach(gr => conferirFaixa(p, gr));
      if (!x.rule.ranges || !x.rule.ranges.length) throw new Error('Conditional format rule needs at least one range.');
      const s = aba(p, x.rule.ranges[0].sheetId);
      const c = x.rule.booleanRule && x.rule.booleanRule.condition;
      if (!c || !['CUSTOM_FORMULA', 'TEXT_EQ', 'TEXT_CONTAINS'].includes(c.type)) throw new Error('Invalid condition.');
      s.cf.splice(x.index === undefined ? s.cf.length : x.index, 0, x.rule);
    },
    deleteConditionalFormatRule(p, x) {
      const s = aba(p, x.sheetId);
      if (x.index >= s.cf.length) throw new Error('No conditional format at index ' + x.index);
      s.cf.splice(x.index, 1);
    },
    clearBasicFilter(p, x) { aba(p, x.sheetId).filtro = null; }
  };
  function batch(id, corpo) {
    const p0 = est.planilhas[id];
    if (!p0) return [404, {error: {code: 404, message: 'Requested entity was not found.'}}];
    const p = structuredClone(p0);
    const reqs = corpo.requests || [];
    for (let i = 0; i < reqs.length; i++) {
      const tipo = Object.keys(reqs[i])[0];
      try {
        if (!tratar[tipo]) throw new Error('Unknown request type.');
        tratar[tipo](p, reqs[i][tipo]);
      } catch (e) {
        return [400, {error: {code: 400, message: 'Invalid requests[' + i + '].' + tipo + ': ' + e.message, status: 'INVALID_ARGUMENT'}}];
      }
      est.porTipo[tipo] = (est.porTipo[tipo] || 0) + 1;
    }
    est.planilhas[id] = p;
    est.n.pedidos += reqs.length;
    return [200, {spreadsheetId: id, replies: reqs.map(() => ({}))}];
  }

  // ---------------- HTTP
  const servidor = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let corpo = '';
    req.on('data', d => { corpo += d; }).on('end', () => {
      const responder = (code, obj) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)); };
      if (u.pathname === '/token' && req.method === 'POST') {
        est.n.token++;
        const f = new URLSearchParams(corpo), jwt = String(f.get('assertion') || '').split('.');
        try {
          if (f.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer' || jwt.length !== 3) throw new Error('grant');
          const ok = crypto.createVerify('RSA-SHA256').update(jwt[0] + '.' + jwt[1]).verify(opcoes.chavePublica, b64dec(jwt[2]));
          const c = JSON.parse(b64dec(jwt[1]).toString('utf8'));
          if (!ok || c.iss !== opcoes.email || !/spreadsheets/.test(c.scope) || c.aud !== opcoes.url() + '/token' || c.exp < Date.now() / 1000) throw new Error('jwt');
        } catch (e) { responder(400, {error: 'invalid_grant', error_description: 'Invalid JWT Signature.'}); return; }
        const t = 'ya29.teste-' + est.n.token;
        est.tokens.add(t);
        responder(200, {access_token: t, expires_in: 3600, token_type: 'Bearer'});
        return;
      }
      const auth = String(req.headers.authorization || '').replace(/^Bearer /, '');
      if (!est.tokens.has(auth)) { responder(401, {error: {code: 401, message: 'Request had invalid authentication credentials.', status: 'UNAUTHENTICATED'}}); return; }
      const lerValor = (p, faixa) => {
        const a = p && abaPorTitulo(p, faixa);
        if (!a || !a.s) return null;
        const cm = /^([A-Z]+)(\d+)$/.exec(a.a1);
        const cell = a.s.cells.get(k(Number(cm[2]) - 1, cm[1].charCodeAt(0) - 65));
        const uv = cell && cell.userEnteredValue;
        const v = uv ? (uv.numberValue !== undefined ? uv.numberValue : uv.stringValue !== undefined ? uv.stringValue : uv.boolValue) : undefined;
        return v === undefined ? {range: a.a1} : {range: a.a1, values: [[v]]};
      };
      const mb = /^\/v4\/spreadsheets\/([^/:]+)\/values:batchGet$/.exec(u.pathname);
      if (mb && req.method === 'GET') {
        est.n.values++;
        const p = est.planilhas[decodeURIComponent(mb[1])];
        const vr = u.searchParams.getAll('ranges').map(f => lerValor(p, f));
        if (vr.some(x => !x)) { responder(400, {error: {code: 400, message: 'Unable to parse range'}}); return; }
        responder(200, {valueRanges: vr});
        return;
      }
      let m = /^\/v4\/spreadsheets\/([^/:]+)\/values\/(.+)$/.exec(u.pathname);
      if (m && req.method === 'GET') {
        est.n.values++;
        const p = est.planilhas[decodeURIComponent(m[1])];
        const a = p && abaPorTitulo(p, decodeURIComponent(m[2]));
        if (!a || !a.s) { responder(400, {error: {code: 400, message: 'Unable to parse range'}}); return; }
        const cm = /^([A-Z]+)(\d+)$/.exec(a.a1);
        const cell = a.s.cells.get(k(Number(cm[2]) - 1, cm[1].charCodeAt(0) - 65));
        const uv = cell && cell.userEnteredValue;
        const v = uv ? (uv.numberValue !== undefined ? uv.numberValue : uv.stringValue !== undefined ? uv.stringValue : uv.boolValue) : undefined;
        responder(200, v === undefined ? {range: a.a1} : {range: a.a1, values: [[v]]});
        return;
      }
      m = /^\/v4\/spreadsheets\/([^/:]+)(:batchUpdate)?$/.exec(u.pathname);
      if (m && m[2] && req.method === 'POST') { est.n.batch++; const [c, j] = batch(decodeURIComponent(m[1]), JSON.parse(corpo || '{}')); responder(c, j); return; }
      if (m && !m[2] && req.method === 'GET') { est.n.get++; const [c, j] = lerPlanilha(decodeURIComponent(m[1]), u.searchParams); responder(c, j); return; }
      responder(404, {error: {code: 404, message: 'not found'}});
    });
  });

  // ---------------- para os testes lerem/editarem a planilha "como a equipe"
  function abaDe(id, titulo) { return est.planilhas[id].sheets.find(s => s.properties.title === titulo); }
  function celula(id, titulo, r, c) {
    const s = abaDe(id, titulo);
    const cell = s && s.cells.get(k(r - 1, c - 1));
    const uv = cell && cell.userEnteredValue;
    return {v: uv ? (uv.numberValue !== undefined ? uv.numberValue : uv.stringValue !== undefined ? uv.stringValue : uv.boolValue) : '',
      f: cell ? formatado(cell, est.planilhas[id].properties.timeZone) : '', note: (cell && cell.note) || '', fmt: (cell && cell.userEnteredFormat) || {}};
  }
  function linhas(id, titulo) {
    const s = abaDe(id, titulo);
    if (!s) return [];
    let maxR = -1;
    s.cells.forEach((v, key) => { const r = Number(key.split(',')[0]); if (v.userEnteredValue && r > maxR) maxR = r; });
    return Array.from({length: maxR + 1}, (_, r) => Array.from({length: 22}, (_, c) => celula(id, titulo, r + 1, c + 1).f));
  }
  function editar(id, titulo, r, c, valor) {
    const s = abaDe(id, titulo), key = k(r - 1, c - 1), cell = s.cells.get(key) || {};
    cell.userEnteredValue = typeof valor === 'number' ? {numberValue: valor} : typeof valor === 'boolean' ? {boolValue: valor} : {stringValue: String(valor)};
    s.cells.set(key, cell);
  }
  return {servidor, est, novaPlanilha, abaDe, celula, linhas, editar};
}

module.exports = {criarGoogleFalso};
