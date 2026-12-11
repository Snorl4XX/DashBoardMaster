'use strict';
/**
 * O SpreadsheetApp do Apps Script sobre a API do Google Sheets, para os arquivos .gs da expedição rodarem no servidor
 * SEM MUDAR NADA no código deles.
 *  - Cada aba é lida do Google uma vez (valores, textos como aparecem e notas) e fica na memória. As leituras do script
 *    (getValues, getDisplayValues, getNotes, getLastRow…) saem da memória, já com o que o próprio script gravou.
 *    Aba lida há mais de 20 s e ainda não alterada nesta execução é lida de novo (pega o que a equipe digitou enquanto o
 *    servidor consultava o JMS — como a "releitura dos campos manuais" do script).
 *  - Gravações (valores, cores, bordas, validações, regras de cor, larguras, abas…) viram pedidos numa fila que vai para
 *    o Google junta no SpreadsheetApp.flush() — poucas chamadas em vez de milhares. É isso que tira o limite de tempo.
 *  - Se o Google recusar um pedido do pacote, só esse pedido é descartado (aviso no registro, sem dados) e o resto é gravado
 *    — como no Apps Script, onde o erro de uma chamada não desfaz as outras.
 * Datas: o Sheets guarda número de série (dias desde 30/12/1899) no fuso da planilha; aqui viram Date de novo.
 */
const FUSO_PADRAO = 'America/Sao_Paulo';
const DIA_MS = 86400000;
const EPOCA = 25569; // 01/01/1970 em número de série do Sheets
const RELER_MS = 20000;

// ------------------------------------------------------------------ datas e formatos
function partes(t, fuso) {
  const p = {};
  new Intl.DateTimeFormat('en-US', {timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(t)).forEach(x => { p[x.type] = x.value; });
  return {y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second};
}
/** Quanto o horário local está à frente do UTC (ms) no instante t. */
function deslocamento(t, fuso) {
  const seg = t - (((t % 1000) + 1000) % 1000), p = partes(seg, fuso);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - seg;
}
function serialParaMs(serial, fuso) {
  const local = Math.round((serial - EPOCA) * DIA_MS);
  let t = local - deslocamento(local, fuso);
  t = local - deslocamento(t, fuso);
  return t;
}
function msParaSerial(t, fuso) { return (t + deslocamento(t, fuso)) / DIA_MS + EPOCA; }
const ehData = v => Object.prototype.toString.call(v) === '[object Date]';
const doisDig = n => String(n).padStart(2, '0');

function formatarData(t, padrao, fuso) {
  const p = partes(t, fuso);
  const v = {yyyy: String(p.y), yy: String(p.y).slice(-2), MM: doisDig(p.mo), dd: doisDig(p.d), HH: doisDig(p.h), hh: doisDig(p.h), mm: doisDig(p.mi), ss: doisDig(p.s)};
  return String(padrao || 'dd/MM/yyyy HH:mm:ss').replace(/yyyy|yy|MM|dd|HH|hh|mm|ss/g, x => v[x]);
}
const padraoData = p => /(d{1,2}|y{2,4})/i.test(String(p || '')) || /h{1,2}:m{1,2}/i.test(String(p || ''));
/** Como a célula aparece na tela (getDisplayValue) depois que o próprio script grava. */
function exibir(v, padrao, fuso) {
  if (v === '' || v === null || v === undefined) return '';
  if (ehData(v)) return isNaN(v.getTime()) ? '' : formatarData(v.getTime(), padraoData(padrao) ? padrao : 'dd/MM/yyyy HH:mm:ss', fuso);
  if (typeof v === 'number') {
    if (padraoData(padrao)) return formatarData(serialParaMs(v, fuso), padrao, fuso);
    if (/#,##0/.test(padrao || '')) return Math.round(v).toLocaleString('pt-BR');
    return Number.isInteger(v) ? String(v) : String(v).replace('.', ',');
  }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}
function formatoNumero(p) {
  p = String(p);
  if (p === '@') return {type: 'TEXT', pattern: '@'};
  if (padraoData(p)) {
    const data = /(d{1,2}|y{2,4})/i.test(p), hora = /h{1,2}/i.test(p);
    return {type: data && hora ? 'DATE_TIME' : data ? 'DATE' : 'TIME', pattern: p};
  }
  return {type: 'NUMBER', pattern: p};
}
function cor(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
  if (!m) return undefined;
  return {red: parseInt(m[1], 16) / 255, green: parseInt(m[2], 16) / 255, blue: parseInt(m[3], 16) / 255};
}
const aspas = titulo => "'" + String(titulo).replace(/'/g, "''") + "'";
function letra(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
function numeroColuna(l) { let n = 0; for (const ch of String(l).toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
function profundo(alvo, origem) {
  Object.keys(origem).forEach(k => {
    const v = origem[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && alvo[k] && typeof alvo[k] === 'object') profundo(alvo[k], v);
    else alvo[k] = v;
  });
  return alvo;
}
const mesmaFaixa = (a, b) => ['sheetId', 'startRowIndex', 'endRowIndex', 'startColumnIndex', 'endColumnIndex'].every(k => a[k] === b[k]);

// ------------------------------------------------------------------ regras (formatação condicional e validação)
function regraDe(api) {
  return {
    api,
    getBooleanCondition() {
      const c = api.booleanRule && api.booleanRule.condition;
      return c ? {getCriteriaType: () => c.type, getCriteriaValues: () => (c.values || []).map(x => x.userEnteredValue)} : null;
    },
    getRanges: () => api.ranges || []
  };
}
function novaRegraCondicional() {
  const st = {cond: null, fmt: {}, faixas: []};
  const b = {
    whenFormulaSatisfied(f) { st.cond = {type: 'CUSTOM_FORMULA', values: [{userEnteredValue: String(f)}]}; return b; },
    whenTextEqualTo(t) { st.cond = {type: 'TEXT_EQ', values: [{userEnteredValue: String(t)}]}; return b; },
    whenTextContains(t) { st.cond = {type: 'TEXT_CONTAINS', values: [{userEnteredValue: String(t)}]}; return b; },
    setBackground(c) { st.fmt.backgroundColor = cor(c); return b; },
    setFontColor(c) { st.fmt.textFormat = Object.assign(st.fmt.textFormat || {}, {foregroundColor: cor(c)}); return b; },
    setBold(v) { st.fmt.textFormat = Object.assign(st.fmt.textFormat || {}, {bold: !!v}); return b; },
    setItalic(v) { st.fmt.textFormat = Object.assign(st.fmt.textFormat || {}, {italic: !!v}); return b; },
    setRanges(rs) { st.faixas = Array.from(rs || []); return b; },
    build() {
      if (!st.cond) throw new Error('Regra de formatação condicional sem condição.');
      return regraDe({ranges: st.faixas.map(r => r._faixa()), booleanRule: {condition: st.cond, format: st.fmt}});
    }
  };
  return b;
}
function novaValidacao() {
  const st = {cond: null, strict: true, ui: true, ajuda: ''};
  const b = {
    requireValueInList(lista, mostrar) { st.cond = {type: 'ONE_OF_LIST', values: Array.from(lista).map(v => ({userEnteredValue: String(v)}))}; st.ui = mostrar !== false; return b; },
    requireFormulaSatisfied(f) { st.cond = {type: 'CUSTOM_FORMULA', values: [{userEnteredValue: String(f)}]}; return b; },
    requireCheckbox() { st.cond = {type: 'BOOLEAN'}; return b; },
    setAllowInvalid(v) { st.strict = !v; return b; },
    setHelpText(t) { st.ajuda = String(t || ''); return b; },
    build() {
      if (!st.cond) throw new Error('Validação de dados sem critério.');
      const rule = {condition: st.cond, strict: st.strict, showCustomUi: st.ui};
      if (st.ajuda) rule.inputMessage = st.ajuda;
      return {api: rule};
    }
  };
  return b;
}

// ------------------------------------------------------------------ SpreadsheetApp
/**
 * opcoes: {google (lib/google.js), log(nivel, texto), novaData(ms) → Date do contexto do script, planilhaPadrao (id)}
 */
function criarSpreadsheetApp(opcoes) {
  const google = opcoes.google, log = opcoes.log || (() => {});
  const novaData = opcoes.novaData || (ms => new Date(ms));
  const abertas = new Map();
  const estat = {chamadasGravacao: 0, descartados: 0};

  // ---------------- leitura de uma aba inteira
  function celulaDaApi(c, fuso) {
    const ev = c.effectiveValue, ef = (c.effectiveFormat && c.effectiveFormat.numberFormat) || null;
    const uf = (c.userEnteredFormat && c.userEnteredFormat.numberFormat) || null;
    const padrao = (uf && uf.pattern) || (ef && ef.pattern) || '';
    let v = '';
    if (ev) {
      if (ev.numberValue !== undefined) {
        const tipo = (ef && ef.type) || (uf && uf.type) || '';
        v = ['DATE', 'TIME', 'DATE_TIME'].indexOf(tipo) >= 0 || (tipo !== 'TEXT' && padraoData(padrao)) ? novaData(serialParaMs(ev.numberValue, fuso)) : ev.numberValue;
      } else if (ev.stringValue !== undefined) v = ev.stringValue;
      else if (ev.boolValue !== undefined) v = ev.boolValue;
      else if (ev.errorValue) v = c.formattedValue || '#ERROR!';
    }
    const n = c.note || '';
    if (v === '' && !n && !padrao) return null;
    return {v, d: c.formattedValue !== undefined ? c.formattedValue : exibir(v, padrao, fuso), n, p: padrao};
  }
  function carregar(f, forcar) {
    if (f.dados && !forcar && (f.alterada || Date.now() - f.lidaEm < RELER_MS)) return;
    if (f.nova) { if (!f.dados) f.dados = []; return; }
    if (f.ss.fila.length) flushPlanilha(f.ss); // a leitura precisa ver o que já foi pedido
    const campos = 'sheets(properties(sheetId,title,index,hidden,gridProperties),data(startRow,startColumn,rowData(values(effectiveValue,formattedValue,note,' +
      'effectiveFormat/numberFormat,userEnteredFormat/numberFormat)),columnMetadata/pixelSize),merges,conditionalFormats,basicFilter/range)';
    const j = google.chamar('GET', '/v4/spreadsheets/' + encodeURIComponent(f.ss.id) + '?includeGridData=true&ranges=' + encodeURIComponent(aspas(f.titulo)) +
      '&fields=' + encodeURIComponent(campos));
    const s = (j.sheets || [])[0] || {};
    atualizarPropriedades(f, s.properties || {});
    const d = (s.data && s.data[0]) || {};
    const r0 = d.startRow || 0, c0 = d.startColumn || 0;
    f.dados = [];
    (d.rowData || []).forEach((linha, i) => (linha.values || []).forEach((c, k) => {
      const cel = celulaDaApi(c, f.ss.fuso);
      if (cel) (f.dados[r0 + i] = f.dados[r0 + i] || [])[c0 + k] = cel;
    }));
    f.larguras = Array.from({length: f.colunas}, (_, i) => ((d.columnMetadata || [])[i] && d.columnMetadata[i].pixelSize) || 100);
    f.largurasSujas = false;
    f.mesclas = (s.merges || []).map(m => ({r1: m.startRowIndex || 0, r2: m.endRowIndex, c1: m.startColumnIndex || 0, c2: m.endColumnIndex}));
    f.regras = (s.conditionalFormats || []).map(regraDe);
    f.filtro = !!s.basicFilter;
    f.lidaEm = Date.now();
    f.alterada = false;
  }
  function atualizarPropriedades(f, p) {
    if (p.title !== undefined) f.titulo = p.title;
    if (p.index !== undefined) f.indice = p.index;
    f.oculta = !!p.hidden;
    const g = p.gridProperties || {};
    if (g.rowCount) f.linhas = g.rowCount;
    if (g.columnCount) f.colunas = g.columnCount;
    f.congL = g.frozenRowCount || 0;
    f.congC = g.frozenColumnCount || 0;
  }
  const cel = (f, r, c) => { const l = f.dados[r]; return (l && l[c]) || null; };
  const porCel = (f, r, c) => { const l = f.dados[r] || (f.dados[r] = []); return l[c] || (l[c] = {v: '', d: '', n: '', p: ''}); };
  function ultimaLinha(f) {
    carregar(f);
    for (let i = f.dados.length - 1; i >= 0; i--) {
      const l = f.dados[i];
      if (l && l.some(c => c && c.v !== '' && c.v !== null && c.v !== undefined)) return i + 1;
    }
    return 0;
  }
  function ultimaColuna(f) {
    carregar(f);
    let m = 0;
    f.dados.forEach(l => { if (l) for (let k = l.length - 1; k >= m; k--) if (l[k] && l[k].v !== '') { m = k + 1; break; } });
    return m;
  }

  // ---------------- fila de pedidos de gravação
  function enfileirar(f, pedido) { f.alterada = true; f.ss.fila.push(pedido); }
  function formatar(rg, formato, campos) {
    const f = rg.f, fila = f.ss.fila, ult = fila[fila.length - 1], range = rg._faixa();
    f.alterada = true;
    if (ult && ult.repeatCell && mesmaFaixa(ult.repeatCell.range, range)) {
      profundo(ult.repeatCell.cell.userEnteredFormat, formato);
      const set = new Set(ult.repeatCell.fields.split(','));
      campos.forEach(c => set.add(c));
      ult.repeatCell.fields = Array.from(set).join(',');
      return rg;
    }
    fila.push({repeatCell: {range, cell: {userEnteredFormat: formato}, fields: campos.join(',')}});
    return rg;
  }
  function descartar(ss, pedido, e) {
    estat.descartados++;
    ss.descartados++;
    log('aviso', 'O Google recusou um pedido (' + Object.keys(pedido)[0] + '): ' + String(e.googleMsg || e.message).slice(0, 240) + ' — o restante foi gravado.');
  }
  /** Pedidos sem os quais a planilha ficaria errada (valores, abas, linhas): recusou → para tudo e avisa, nunca descarta. */
  function essencial(pedido) {
    const t = Object.keys(pedido)[0], x = pedido[t] || {};
    return (t === 'updateCells' && /userEnteredValue/.test(x.fields || '')) || ['addSheet', 'appendDimension', 'insertDimension'].indexOf(t) >= 0;
  }
  function erroEssencial(pedido, e) {
    const msg = String(e.googleMsg || e.message || '');
    if (/protected|protegid/i.test(msg)) {
      return new Error('A planilha tem abas ou intervalos PROTEGIDOS e o robô do servidor não pode editar. Na planilha: Dados > Proteger páginas e intervalos > ' +
        'em cada proteção, "Definir permissões" > adicione o e-mail do robô (node expedicao.js status mostra) — ou remova a proteção.');
    }
    return new Error('O Google recusou a gravação dos dados (' + Object.keys(pedido)[0] + '): ' + msg.slice(0, 300));
  }
  function enviar(ss, lista) {
    if (!lista.length) return;
    try {
      estat.chamadasGravacao++;
      google.chamar('POST', '/v4/spreadsheets/' + encodeURIComponent(ss.id) + ':batchUpdate', {requests: lista});
    } catch (e) {
      if (e.status !== 400) throw e;
      if (ss.descartados > 60) throw new Error('O Google recusou pedidos demais nesta gravação: ' + (e.googleMsg || e.message));
      const m = /requests\[(\d+)\]/.exec(e.googleMsg || e.message || '');
      if (m && Number(m[1]) < lista.length) {
        const i = Number(m[1]);
        if (essencial(lista[i])) throw erroEssencial(lista[i], e);
        descartar(ss, lista[i], e);
        enviar(ss, lista.slice(0, i).concat(lista.slice(i + 1)));
        return;
      }
      if (lista.length === 1) { if (essencial(lista[0])) throw erroEssencial(lista[0], e); descartar(ss, lista[0], e); return; }
      const meio = Math.ceil(lista.length / 2);
      enviar(ss, lista.slice(0, meio));
      enviar(ss, lista.slice(meio));
    }
  }
  function flushPlanilha(ss) {
    while (ss.fila.length) {
      const lote = [];
      let tamanho = 0;
      while (ss.fila.length && lote.length < 400 && tamanho < 4e6) {
        const p = ss.fila.shift();
        tamanho += JSON.stringify(p).length;
        lote.push(p);
      }
      enviar(ss, lote);
    }
  }

  // ---------------- Range
  function faixa(f, r, c, nr, nc) {
    [r, c, nr, nc].forEach(x => { if (!Number.isInteger(x)) throw new Error('Coordenadas do intervalo inválidas.'); });
    if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('O intervalo precisa ter pelo menos 1 linha e 1 coluna (linha ' + r + ', coluna ' + c + ').');
    if (r + nr - 1 > f.linhas || c + nc - 1 > f.colunas) throw new Error('As coordenadas do intervalo estão fora das dimensões da página ' + f.titulo + '.');
    const rg = {
      f, r, c, nr, nc,
      _faixa: () => ({sheetId: f.id, startRowIndex: r - 1, endRowIndex: r - 1 + nr, startColumnIndex: c - 1, endColumnIndex: c - 1 + nc}),
      cadaCelula(fn) { for (let i = 0; i < nr; i++) for (let k = 0; k < nc; k++) fn(r - 1 + i, c - 1 + k, i, k); },
      getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getLastRow: () => r + nr - 1, getLastColumn: () => c + nc - 1,
      getSheet: () => f.obj, getA1Notation: () => letra(c) + r + (nr > 1 || nc > 1 ? ':' + letra(c + nc - 1) + (r + nr - 1) : ''),
      getValues() { carregar(f); return Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, k) => { const x = cel(f, r - 1 + i, c - 1 + k); return x ? x.v : ''; })); },
      getDisplayValues() { carregar(f); return Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, k) => { const x = cel(f, r - 1 + i, c - 1 + k); return x ? x.d : ''; })); },
      getNotes() { carregar(f); return Array.from({length: nr}, (_, i) => Array.from({length: nc}, (_, k) => { const x = cel(f, r - 1 + i, c - 1 + k); return x ? x.n : ''; })); },
      getValue() { return rg.getValues()[0][0]; },
      getDisplayValue() { return rg.getDisplayValues()[0][0]; },
      getNote() { return rg.getNotes()[0][0]; },
      getMergedRanges() {
        carregar(f);
        return f.mesclas.filter(m => m.r1 < r - 1 + nr && m.r2 > r - 1 && m.c1 < c - 1 + nc && m.c2 > c - 1)
          .map(m => faixa(f, m.r1 + 1, m.c1 + 1, m.r2 - m.r1, m.c2 - m.c1));
      },
      setValues(valores) {
        if (!Array.isArray(valores) || valores.length !== nr || valores.some(l => !Array.isArray(l) || l.length !== nc)) {
          throw new Error('Os dados não correspondem ao tamanho do intervalo (' + nr + ' x ' + nc + ') em ' + f.titulo + '.');
        }
        carregar(f);
        const rows = valores.map((linha, i) => ({values: linha.map((x, k) => {
          const celula = porCel(f, r - 1 + i, c - 1 + k);
          let uv;
          if (x === null || x === undefined || x === '') { celula.v = ''; }
          else if (ehData(x)) {
            const t = x.getTime();
            if (isNaN(t)) celula.v = '';
            else { celula.v = novaData(t); uv = {numberValue: msParaSerial(t, f.ss.fuso)}; }
          } else if (typeof x === 'number') { if (Number.isFinite(x)) { celula.v = x; uv = {numberValue: x}; } else celula.v = ''; }
          else if (typeof x === 'boolean') { celula.v = x; uv = {boolValue: x}; }
          else {
            let s = String(x);
            if (s.charAt(0) === "'") s = s.slice(1); // como no Sheets: o apóstrofo do começo só marca "texto"
            celula.v = s;
            uv = {stringValue: s};
          }
          celula.d = exibir(celula.v, celula.p, f.ss.fuso);
          return uv ? {userEnteredValue: uv} : {};
        })}));
        enfileirar(f, {updateCells: {start: {sheetId: f.id, rowIndex: r - 1, columnIndex: c - 1}, rows, fields: 'userEnteredValue'}});
        return rg;
      },
      setValue(x) { return rg.setValues(Array.from({length: nr}, () => Array.from({length: nc}, () => x))); },
      setNumberFormat(p) {
        carregar(f);
        rg.cadaCelula((i, k) => { const x = cel(f, i, k); if (x) { x.p = String(p); x.d = exibir(x.v, x.p, f.ss.fuso); } });
        return formatar(rg, {numberFormat: formatoNumero(p)}, ['userEnteredFormat.numberFormat']);
      },
      setBackground(c0) { return formatar(rg, {backgroundColor: cor(c0) || {red: 1, green: 1, blue: 1}}, ['userEnteredFormat.backgroundColor']); },
      setFontColor(c0) { return formatar(rg, {textFormat: {foregroundColor: cor(c0) || {red: 0, green: 0, blue: 0}}}, ['userEnteredFormat.textFormat.foregroundColor']); },
      setFontWeight(w) { return formatar(rg, {textFormat: {bold: String(w).toLowerCase() === 'bold'}}, ['userEnteredFormat.textFormat.bold']); },
      setFontSize(n) { return formatar(rg, {textFormat: {fontSize: Number(n)}}, ['userEnteredFormat.textFormat.fontSize']); },
      setFontFamily(n) { return formatar(rg, {textFormat: {fontFamily: String(n)}}, ['userEnteredFormat.textFormat.fontFamily']); },
      setHorizontalAlignment(a) {
        const v = {left: 'LEFT', center: 'CENTER', right: 'RIGHT'}[String(a || '').toLowerCase()] || 'LEFT';
        return formatar(rg, {horizontalAlignment: v}, ['userEnteredFormat.horizontalAlignment']);
      },
      setVerticalAlignment(a) {
        const v = {top: 'TOP', middle: 'MIDDLE', bottom: 'BOTTOM'}[String(a || '').toLowerCase()] || 'BOTTOM';
        return formatar(rg, {verticalAlignment: v}, ['userEnteredFormat.verticalAlignment']);
      },
      setWrap(b) { return formatar(rg, {wrapStrategy: b ? 'WRAP' : 'OVERFLOW_CELL'}, ['userEnteredFormat.wrapStrategy']); },
      setWrapStrategy(w) {
        const v = ['WRAP', 'OVERFLOW_CELL', 'CLIP'].includes(String(w)) ? String(w) : 'OVERFLOW_CELL';
        return formatar(rg, {wrapStrategy: v}, ['userEnteredFormat.wrapStrategy']);
      },
      setBackgrounds(m) {
        if (!Array.isArray(m) || m.length !== nr) throw new Error('Cores não correspondem ao tamanho do intervalo em ' + f.titulo + '.');
        enfileirar(f, {updateCells: {range: rg._faixa(), rows: m.map(l => ({values: l.map(h => ({userEnteredFormat: {backgroundColor: cor(h) || {red: 1, green: 1, blue: 1}}}))})),
          fields: 'userEnteredFormat.backgroundColor'}});
        return rg;
      },
      setBorder(top, left, bottom, right, vertical, horizontal, corBorda, estilo) {
        const b = v => (v === true ? {style: estilo || 'SOLID', color: cor(corBorda) || {red: 0, green: 0, blue: 0}} : v === false ? {style: 'NONE'} : undefined);
        const u = {range: rg._faixa()};
        [['top', top], ['left', left], ['bottom', bottom], ['right', right], ['innerVertical', vertical], ['innerHorizontal', horizontal]]
          .forEach(([k, v]) => { const x = b(v); if (x) u[k] = x; });
        enfileirar(f, {updateBorders: u});
        return rg;
      },
      setNotes(m) {
        if (!Array.isArray(m) || m.length !== nr) throw new Error('Notas não correspondem ao tamanho do intervalo em ' + f.titulo + '.');
        carregar(f);
        const rows = m.map((l, i) => ({values: l.map((t, k) => {
          const s = t === null || t === undefined ? '' : String(t);
          if (s || cel(f, r - 1 + i, c - 1 + k)) porCel(f, r - 1 + i, c - 1 + k).n = s;
          return s ? {note: s} : {};
        })}));
        enfileirar(f, {updateCells: {start: {sheetId: f.id, rowIndex: r - 1, columnIndex: c - 1}, rows, fields: 'note'}});
        return rg;
      },
      setNote(t) { return rg.setNotes(Array.from({length: nr}, () => Array.from({length: nc}, () => t))); },
      clearNote() {
        carregar(f);
        rg.cadaCelula((i, k) => { const x = cel(f, i, k); if (x) x.n = ''; });
        enfileirar(f, {updateCells: {range: rg._faixa(), fields: 'note'}});
        return rg;
      },
      clear() {
        carregar(f);
        rg.cadaCelula((i, k) => { const x = cel(f, i, k); if (x) { x.v = ''; x.d = ''; x.p = ''; } });
        enfileirar(f, {updateCells: {range: rg._faixa(), fields: 'userEnteredValue,userEnteredFormat'}});
        return rg;
      },
      clearContent() {
        carregar(f);
        rg.cadaCelula((i, k) => { const x = cel(f, i, k); if (x) { x.v = ''; x.d = ''; } });
        enfileirar(f, {updateCells: {range: rg._faixa(), fields: 'userEnteredValue'}});
        return rg;
      },
      clearFormat() { enfileirar(f, {updateCells: {range: rg._faixa(), fields: 'userEnteredFormat'}}); return rg; },
      clearDataValidations() { enfileirar(f, {setDataValidation: {range: rg._faixa()}}); return rg; },
      setDataValidation(regra) {
        enfileirar(f, {setDataValidation: regra ? {range: rg._faixa(), rule: regra.api} : {range: rg._faixa()}});
        return rg;
      },
      breakApart() {
        carregar(f);
        const a = rg._faixa();
        f.mesclas = f.mesclas.filter(m => !(m.r1 < a.endRowIndex && m.r2 > a.startRowIndex && m.c1 < a.endColumnIndex && m.c2 > a.startColumnIndex));
        enfileirar(f, {unmergeCells: {range: a}});
        return rg;
      },
      activate() { f.ss.ativa = f; return rg; },
      setRichTextValues() { throw new Error('Links em texto rico não são gravados pelo servidor (use o menu da planilha).'); },
      getRichTextValues() { return rg.getDisplayValues().map(l => l.map(t => ({getText: () => t, getLinkUrl: () => null}))); }
    };
    return rg;
  }

  // ---------------- Sheet
  function novaFolha(ss, props, nova) {
    const f = {ss, id: props.sheetId, titulo: props.title, indice: props.index || 0, oculta: !!props.hidden, linhas: 1000, colunas: 26, congL: 0, congC: 0,
      dados: nova ? [] : null, mesclas: [], regras: nova ? [] : null, filtro: false, larguras: nova ? Array(26).fill(100) : null, largurasSujas: false,
      lidaEm: Date.now(), alterada: !!nova, nova: !!nova};
    atualizarPropriedades(f, props);
    const prop = (campo, valor) => enfileirar(f, {updateSheetProperties: {properties: Object.assign({sheetId: f.id}, valor), fields: campo}});
    function dimensao(tipo, inicio, fim, pixels) {
      enfileirar(f, {updateDimensionProperties: {range: {sheetId: f.id, dimension: tipo, startIndex: inicio, endIndex: fim}, properties: {pixelSize: Math.max(1, Math.round(pixels))}, fields: 'pixelSize'}});
    }
    const sh = {
      getName: () => f.titulo, getSheetName: () => f.titulo, getSheetId: () => f.id, getIndex: () => f.indice + 1, getParent: () => ss.obj,
      getLastRow: () => ultimaLinha(f), getLastColumn: () => ultimaColuna(f), getMaxRows: () => f.linhas, getMaxColumns: () => f.colunas,
      getFrozenRows: () => f.congL, getFrozenColumns: () => f.congC,
      isSheetHidden: () => f.oculta,
      getRange(a, b, c, d) {
        if (typeof a === 'string') {
          const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i.exec(a.replace(/^.*!/, '').replace(/\$/g, ''));
          if (!m) throw new Error('Intervalo não reconhecido: ' + a);
          const c1 = numeroColuna(m[1]), r1 = Number(m[2]), c2 = m[3] ? numeroColuna(m[3]) : c1, r2 = m[4] ? Number(m[4]) : r1;
          return faixa(f, Math.min(r1, r2), Math.min(c1, c2), Math.abs(r2 - r1) + 1, Math.abs(c2 - c1) + 1);
        }
        return faixa(f, a, b, c === undefined ? 1 : c, d === undefined ? 1 : d);
      },
      getDataRange() { const n = ultimaLinha(f), m = ultimaColuna(f); return faixa(f, 1, 1, Math.max(1, n), Math.max(1, m)); },
      insertRowsAfter(apos, n) {
        if (!(n > 0)) return sh;
        if (apos >= f.linhas) enfileirar(f, {appendDimension: {sheetId: f.id, dimension: 'ROWS', length: n}});
        else {
          enfileirar(f, {insertDimension: {range: {sheetId: f.id, dimension: 'ROWS', startIndex: apos, endIndex: apos + n}, inheritFromBefore: true}});
          if (f.dados) f.dados.splice(apos, 0, ...Array(n));
        }
        f.linhas += n;
        return sh;
      },
      insertColumnsAfter(apos, n) {
        if (!(n > 0)) return sh;
        if (apos >= f.colunas) enfileirar(f, {appendDimension: {sheetId: f.id, dimension: 'COLUMNS', length: n}});
        else {
          enfileirar(f, {insertDimension: {range: {sheetId: f.id, dimension: 'COLUMNS', startIndex: apos, endIndex: apos + n}, inheritFromBefore: true}});
          if (f.dados) f.dados.forEach(l => { if (l && l.length > apos) l.splice(apos, 0, ...Array(n)); });
        }
        f.colunas += n;
        if (f.larguras) f.larguras.splice(apos, 0, ...Array(n).fill(100));
        return sh;
      },
      setRowHeight(r, h) { dimensao('ROWS', r - 1, r, h); return sh; },
      setRowHeights(r, n, h) { if (n > 0) dimensao('ROWS', r - 1, r - 1 + n, h); return sh; },
      setColumnWidth(c, w) { dimensao('COLUMNS', c - 1, c, w); if (f.larguras) f.larguras[c - 1] = Math.round(w); return sh; },
      setColumnWidths(c, n, w) { for (let i = 0; i < n; i++) sh.setColumnWidth(c + i, w); return sh; },
      getColumnWidth(c) {
        if (!f.larguras || f.largurasSujas) {
          flushPlanilha(ss);
          const j = google.chamar('GET', '/v4/spreadsheets/' + encodeURIComponent(ss.id) + '?ranges=' + encodeURIComponent(aspas(f.titulo) + '!A1:' + letra(f.colunas) + '1') +
            '&fields=' + encodeURIComponent('sheets(data(columnMetadata/pixelSize))'));
          const md = (((j.sheets || [])[0] || {}).data || [{}])[0].columnMetadata || [];
          f.larguras = Array.from({length: f.colunas}, (_, i) => (md[i] && md[i].pixelSize) || 100);
          f.largurasSujas = false;
        }
        return f.larguras[c - 1] || 100;
      },
      autoResizeColumns(c, n) {
        enfileirar(f, {autoResizeDimensions: {dimensions: {sheetId: f.id, dimension: 'COLUMNS', startIndex: c - 1, endIndex: c - 1 + n}}});
        f.largurasSujas = true;
        return sh;
      },
      autoResizeColumn(c) { return sh.autoResizeColumns(c, 1); },
      autoResizeRows(r, n) { if (n > 0) enfileirar(f, {autoResizeDimensions: {dimensions: {sheetId: f.id, dimension: 'ROWS', startIndex: r - 1, endIndex: r - 1 + n}}}); return sh; },
      setFrozenRows(n) { f.congL = n; prop('gridProperties.frozenRowCount', {gridProperties: {frozenRowCount: n}}); return sh; },
      setFrozenColumns(n) { f.congC = n; prop('gridProperties.frozenColumnCount', {gridProperties: {frozenColumnCount: n}}); return sh; },
      getFilter() {
        carregar(f);
        return f.filtro ? {remove() { enfileirar(f, {clearBasicFilter: {sheetId: f.id}}); f.filtro = false; }} : null;
      },
      getConditionalFormatRules() { carregar(f); return f.regras.slice(); },
      setConditionalFormatRules(regras) {
        carregar(f);
        for (let i = 0; i < f.regras.length; i++) enfileirar(f, {deleteConditionalFormatRule: {sheetId: f.id, index: 0}});
        const novas = Array.from(regras || []);
        novas.forEach((r, i) => enfileirar(f, {addConditionalFormatRule: {rule: r.api, index: i}}));
        f.regras = novas;
        return sh;
      },
      clearConditionalFormatRules() { return sh.setConditionalFormatRules([]); },
      showSheet() { if (f.oculta) { f.oculta = false; prop('hidden', {hidden: false}); } return sh; },
      hideSheet() { if (!f.oculta) { f.oculta = true; prop('hidden', {hidden: true}); } return sh; },
      activate() { ss.ativa = f; return sh; },
      appendRow(valores) {
        const lista = Array.from(valores || []);
        const r = ultimaLinha(f) + 1;
        if (r > f.linhas) sh.insertRowsAfter(f.linhas, r - f.linhas);
        if (lista.length > f.colunas) sh.insertColumnsAfter(f.colunas, lista.length - f.colunas);
        if (lista.length) faixa(f, r, 1, 1, lista.length).setValues([lista]);
        return sh;
      }
    };
    f.obj = sh;
    return f;
  }

  // ---------------- Spreadsheet
  function abrir(id) {
    id = String(id || '').trim();
    if (!id) throw new Error('Falta o ID da planilha (bash configurar.sh).');
    if (abertas.has(id)) return abertas.get(id).obj;
    const meta = google.chamar('GET', '/v4/spreadsheets/' + encodeURIComponent(id) + '?fields=' +
      encodeURIComponent('spreadsheetId,properties(title,timeZone,locale),sheets(properties(sheetId,title,index,hidden,gridProperties))'));
    const ss = {id, titulo: (meta.properties && meta.properties.title) || '', fuso: (meta.properties && meta.properties.timeZone) || FUSO_PADRAO,
      fila: [], folhas: [], ativa: null, descartados: 0};
    (meta.sheets || []).forEach(s => ss.folhas.push(novaFolha(ss, s.properties || {})));
    const ordenadas = () => ss.folhas.slice().sort((a, b) => a.indice - b.indice);
    const pedidoPlanilha = (campo, valor) => ss.fila.push({updateSpreadsheetProperties: {properties: valor, fields: campo}});
    ss.obj = {
      getId: () => id, getName: () => ss.titulo, getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSheets: () => ordenadas().map(f => f.obj),
      getSheetByName(nome) { const f = ss.folhas.find(x => x.titulo === nome); return f ? f.obj : null; },
      getSheetById(sid) { const f = ss.folhas.find(x => x.id === sid); return f ? f.obj : null; },
      insertSheet(nome) {
        nome = String(nome || 'Página ' + (ss.folhas.length + 1));
        if (ss.folhas.some(x => x.titulo === nome)) throw new Error('Já existe uma página com o nome "' + nome + '".');
        let sid;
        do { sid = 1 + Math.floor(Math.random() * 2000000000); } while (ss.folhas.some(x => x.id === sid));
        const props = {sheetId: sid, title: nome, index: ss.folhas.length, gridProperties: {rowCount: 1000, columnCount: 26}};
        ss.fila.push({addSheet: {properties: props}});
        const f = novaFolha(ss, props, true);
        ss.folhas.push(f);
        ss.ativa = f;
        return f.obj;
      },
      getActiveSheet() { return (ss.ativa || ordenadas()[0] || {}).obj || null; },
      setActiveSheet(sh) { const f = ss.folhas.find(x => x.obj === sh); if (f) ss.ativa = f; return sh; },
      getSpreadsheetTimeZone: () => ss.fuso,
      setSpreadsheetTimeZone(tz) { ss.fuso = String(tz); pedidoPlanilha('timeZone', {timeZone: ss.fuso}); },
      setSpreadsheetLocale(l) { pedidoPlanilha('locale', {locale: String(l)}); },
      setRecalculationInterval(x) { pedidoPlanilha('autoRecalc', {autoRecalc: String(x)}); },
      toast(msg, titulo) { log('info', (titulo ? titulo + ': ' : '') + msg); }
    };
    abertas.set(id, ss);
    return ss.obj;
  }

  const app = {
    openById: abrir,
    getActiveSpreadsheet: () => (opcoes.planilhaPadrao ? abrir(opcoes.planilhaPadrao) : null),
    flush() { abertas.forEach(ss => flushPlanilha(ss)); },
    newConditionalFormatRule: novaRegraCondicional,
    newDataValidation: novaValidacao,
    newRichTextValue() { throw new Error('Texto rico (links) não é gravado pelo servidor.'); },
    getUi() { throw new Error('Menus e janelas só existem na planilha (o servidor não tem tela).'); },
    BorderStyle: {SOLID: 'SOLID', SOLID_MEDIUM: 'SOLID_MEDIUM', SOLID_THICK: 'SOLID_THICK', DOTTED: 'DOTTED', DASHED: 'DASHED', DOUBLE: 'DOUBLE'},
    RecalculationInterval: {ON_CHANGE: 'ON_CHANGE', MINUTE: 'MINUTE', HOUR: 'HOUR'},
    WrapStrategy: {WRAP: 'WRAP', OVERFLOW: 'OVERFLOW_CELL', CLIP: 'CLIP'},
    _estatisticas: () => Object.assign({}, estat)
  };
  return app;
}

module.exports = {criarSpreadsheetApp, serialParaMs, msParaSerial, formatarData, exibir, cor};
