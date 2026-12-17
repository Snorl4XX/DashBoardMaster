'use strict';
/**
 * V4.40 — painel separado que saiu do principal (Sem Movimentação): traz do banco do painel principal, no mesmo computador,
 *  - UMA VEZ, os dias já salvos dele (resumo, situação do dia, listas baixadas e totais por turno) — os dias anteriores não
 *    se perdem na troca;
 *  - o AuthToken do JMS (e o modo de login), na primeira vez e sempre que ele for trocado no principal. Um token colado só
 *    aqui continua valendo até o principal trocar o dele.
 * O banco do principal é só lido (nada é gravado nele). Nunca escreve o token em tela ou registro.
 *
 * config.json / padrao.json:
 *   "importarDoPrincipal": "no_move"   painéis a trazer (vírgula); vazio = desligado
 *   "bancoPrincipal": ""               caminho do dashmaster.db do principal; vazio = ..\..\dashmaster\node\dados\dashmaster.db
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {DatabaseSync} = require('node:sqlite');
const {tx} = require('./db');
const {DB_ID, ensureDbSpreadsheet} = require('./sheets');

// Abas do banco com uma linha por (painel, dia) e onde fica o arquivo da lista (coluna, a contar de 0).
const TABS = {RATES: null, DAY_STATUS: null, DAILY_AGG: null, ARCHIVE_INDEX: 3, DAY_FILES: 2};
const TOKEN_PROPS = ['JMS_AUTHTOKEN', 'JMS_AUTH_MODE', 'JMS_COOKIE', 'JMS_AUTHORIZATION'];
const MARCA = 'IMPORTADO_DO_PRINCIPAL';
const MARCA_TOKEN = 'PRINCIPAL_TOKEN_ASSINATURA';

function mainDbPath(cfg) {
  if (cfg.bancoPrincipal) return path.resolve(cfg.bancoPrincipal);
  // <pasta do pacote>\node\dados → <pasta do pacote>\.. \dashmaster\node\dados\dashmaster.db
  return path.resolve(path.dirname(cfg.dataDir), '..', '..', 'dashmaster', 'node', 'dados', 'dashmaster.db');
}
function keysOf(cfg) { return String(cfg.importarDoPrincipal || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean); }
/** no_move → no_move, no_move:Sem movimentação, no_move_hist… (e nada de outro painel). */
function matcher(keys) {
  return v => { const s = String(v || ''); return keys.some(k => s === k || s.indexOf(k + ':') === 0 || s.indexOf(k + '_hist') === 0); };
}
function openMain(file) {
  try { return new DatabaseSync(file, {readOnly: true}); }
  catch (e) { return new DatabaseSync(file); } // Node sem a opção readOnly: só SELECT é usado.
}
function sheetId(db, name) {
  const r = db.prepare('SELECT id FROM sheets WHERE ss = ? AND name = ?').get(DB_ID, name);
  return r ? r.id : null;
}
function firstCell(text) { try { const a = JSON.parse(text); return Array.isArray(a) ? a[0] : null; } catch (e) { return null; } }
function cell(text, i) { try { const a = JSON.parse(text); return Array.isArray(a) ? a[i] : null; } catch (e) { return null; } }
/** Dia da linha: "AAAA-MM-DD" ou data gravada ({$d: ms}, meia-noite em São Paulo). */
function dayOf(v) {
  if (v && typeof v === 'object' && '$d' in v) return new Date(Number(v.$d) - 3 * 3600000).toISOString().slice(0, 10);
  return String(v || '').slice(0, 10);
}
function assinatura(props) { return crypto.createHash('sha256').update(TOKEN_PROPS.map(k => props[k] || '').join('\u0001')).digest('hex').slice(0, 32); }
function readProps(db) {
  const out = {};
  for (const r of db.prepare('SELECT k, v FROM props WHERE k IN (' + TOKEN_PROPS.map(() => '?').join(',') + ')').iterate(...TOKEN_PROPS)) out[r.k] = r.v;
  return out;
}

/**
 * Token do JMS: copia do principal quando ele mudou lá (ou quando este painel ainda não tem). → 'copiado' | 'igual' | motivo.
 */
function syncToken(cfg, db, log) {
  const file = mainDbPath(cfg);
  if (!keysOf(cfg).length || !fs.existsSync(file)) return 'sem principal';
  let main;
  try {
    main = openMain(file);
    const theirs = readProps(main);
    if (!theirs.JMS_AUTHTOKEN && !theirs.JMS_COOKIE && !theirs.JMS_AUTHORIZATION) return 'principal sem token';
    const sig = assinatura(theirs);
    const mine = readProps(db), meu = db.prepare('SELECT v FROM props WHERE k = ?').get(MARCA_TOKEN);
    const semToken = !mine.JMS_AUTHTOKEN && !mine.JMS_COOKIE && !mine.JMS_AUTHORIZATION;
    if (!semToken && meu && meu.v === sig) return 'igual';
    if (!semToken && assinatura(mine) === sig) { db.prepare('INSERT OR REPLACE INTO props (k, v) VALUES (?, ?)').run(MARCA_TOKEN, sig); return 'igual'; }
    tx(db, () => {
      const put = db.prepare('INSERT OR REPLACE INTO props (k, v) VALUES (?, ?)'), del = db.prepare('DELETE FROM props WHERE k = ?');
      TOKEN_PROPS.forEach(k => { if (theirs[k]) put.run(k, theirs[k]); else del.run(k); });
      put.run(MARCA_TOKEN, sig);
    });
    if (log) log('info', 'AuthToken do JMS copiado do painel principal (' + (semToken ? 'este painel ainda não tinha' : 'foi trocado lá') + ').');
    return 'copiado';
  } catch (e) {
    if (log) log('aviso', 'Não consegui ler o token do painel principal: ' + String(e.message).slice(0, 160));
    return 'erro';
  } finally { try { if (main) main.close(); } catch (e) { /* já fechado */ } }
}

/**
 * Dias salvos do principal → este banco, uma vez (marca IMPORTADO_DO_PRINCIPAL). Só se este painel ainda não tiver nenhum dia
 * desses painéis. → {dias, linhas, arquivos} ou {pulado: motivo}.
 */
function importDays(cfg, db, log) {
  const keys = keysOf(cfg), file = mainDbPath(cfg);
  if (!keys.length) return {pulado: 'desligado'};
  if (db.prepare('SELECT v FROM props WHERE k = ?').get(MARCA)) return {pulado: 'já importado'};
  if (!fs.existsSync(file)) return {pulado: 'principal não encontrado em ' + file};
  if (path.resolve(file) === path.resolve(path.join(cfg.dataDir, 'dashmaster.db'))) return {pulado: 'é o próprio banco'};
  const match = matcher(keys);
  const meuRates = sheetId(db, 'RATES');
  if (meuRates) {
    for (const r of db.prepare('SELECT v FROM rows WHERE sheet = ? AND r > 1').iterate(meuRates)) {
      if (match(firstCell(r.v))) {
        db.prepare('INSERT OR REPLACE INTO props (k, v) VALUES (?, ?)').run(MARCA, new Date().toISOString() + ' (já tinha dias)');
        return {pulado: 'este painel já tem dias salvos'};
      }
    }
  }
  const main = openMain(file);
  const mainFiles = path.join(path.dirname(file), 'arquivos');
  const res = {dias: 0, linhas: 0, arquivos: 0};
  try {
    const dias = new Set(), pegar = {};
    Object.keys(TABS).forEach(name => {
      const id = sheetId(main, name);
      if (!id) return;
      const head = main.prepare('SELECT v FROM rows WHERE sheet = ? AND r = 1').get(id);
      const rows = [];
      for (const r of main.prepare('SELECT r, v FROM rows WHERE sheet = ? AND r > 1 ORDER BY r').iterate(id)) {
        if (!match(firstCell(r.v))) continue;
        rows.push(r.v);
        if (name === 'RATES') dias.add(dayOf(cell(r.v, 1)));
      }
      pegar[name] = {head: head ? head.v : null, rows};
    });
    // Arquivos das listas (só os que existem no principal).
    const ids = new Set();
    Object.keys(TABS).filter(n => TABS[n] !== null && pegar[n]).forEach(n => pegar[n].rows.forEach(v => {
      const fid = cell(v, TABS[n]);
      if (fid && /^[A-Za-z0-9_-]{1,80}$/.test(String(fid))) ids.add(String(fid));
    }));
    const fileRows = [], folderRows = new Map();
    ids.forEach(fid => {
      const f = main.prepare('SELECT id, name, folder, type, size, created FROM files WHERE id = ?').get(fid);
      if (!f || !fs.existsSync(path.join(mainFiles, fid))) return;
      fileRows.push(f);
      if (f.folder && !folderRows.has(f.folder)) {
        const fo = main.prepare('SELECT id, name, created FROM folders WHERE id = ?').get(f.folder);
        if (fo) folderRows.set(f.folder, fo);
      }
    });
    fs.mkdirSync(cfg.filesDir, {recursive: true});
    fileRows.forEach(f => { fs.copyFileSync(path.join(mainFiles, f.id), path.join(cfg.filesDir, f.id)); });
    ensureDbSpreadsheet(db);
    tx(db, () => {
      Object.keys(pegar).forEach(name => {
        const p = pegar[name];
        if (!p.rows.length) return;
        let id = sheetId(db, name);
        if (!id) {
          const pos = (db.prepare('SELECT MAX(pos) AS m FROM sheets WHERE ss = ?').get(DB_ID).m || 0) + 1;
          id = db.prepare('INSERT INTO sheets (ss, name, pos) VALUES (?, ?, ?)').run(DB_ID, name, pos).lastInsertRowid;
        }
        let last = db.prepare('SELECT MAX(r) AS m FROM rows WHERE sheet = ?').get(id).m || 0;
        if (!last && p.head) { db.prepare('INSERT INTO rows (sheet, r, v) VALUES (?, 1, ?)').run(id, p.head); last = 1; }
        const ins = db.prepare('INSERT INTO rows (sheet, r, v) VALUES (?, ?, ?)');
        p.rows.forEach(v => { ins.run(id, ++last, v); res.linhas++; });
      });
      const insFolder = db.prepare('INSERT OR IGNORE INTO folders (id, name, created) VALUES (?, ?, ?)');
      folderRows.forEach(fo => insFolder.run(fo.id, fo.name, fo.created));
      const insFile = db.prepare('INSERT OR IGNORE INTO files (id, name, folder, type, size, created) VALUES (?, ?, ?, ?, ?, ?)');
      fileRows.forEach(f => { insFile.run(f.id, f.name, f.folder, f.type, f.size, f.created); res.arquivos++; });
      // Contas guardadas do banco (índices dos dias) são refeitas na próxima leitura.
      db.exec('DELETE FROM cache');
      db.prepare('INSERT OR REPLACE INTO props (k, v) VALUES (?, ?)').run(MARCA, new Date().toISOString());
    });
    dias.delete('');
    res.dias = dias.size;
  } finally { try { main.close(); } catch (e) { /* já fechado */ } }
  if (log) log('info', 'Dias trazidos do painel principal: ' + res.dias + ' (' + res.arquivos + ' listas).');
  return res;
}

module.exports = {importDays, syncToken, mainDbPath};
