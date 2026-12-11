'use strict';
/**
 * Configuração da Expedição GRU no servidor (config.json na pasta do app; criado pelo bash configurar.sh).
 *   planilhaId          ID da planilha do Google (o pedaço do link entre /d/ e /edit)
 *   troncalMinutos      minutos de cada hora em que a Troncal atualiza (padrão :05 e :35 — a cada 30 min)
 *   secundariaMinutos   idem para a Secundária (padrão :20 e :50)
 *   monitorPasta        pasta do Monitor de Recebimento (para usar o mesmo token do JMS); vazio = procura sozinho
 *   ativo               false = o agendamento não roda nada (o comando rodar continua funcionando)
 * Arquivos em dados/ (só o usuário do servidor lê): google.json (chave da conta de serviço), jms.json (token próprio,
 * opcional), propriedades.json, cache.json, estado.json, expedicao.log.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const PASTA_APP = path.join(__dirname, '..');
const PADRAO = {planilhaId: '', troncalMinutos: [5, 35], secundariaMinutos: [20, 50], monitorPasta: '', ativo: true, intervaloGoogleMs: 1100};

function arquivoConfig() { return process.env.EXP_CONFIG || path.join(PASTA_APP, 'config.json'); }

function minutos(lista, padrao) {
  const l = (Array.isArray(lista) ? lista : String(lista || '').split(/[,; ]+/)).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n < 60);
  return l.length ? Array.from(new Set(l)).sort((a, b) => a - b) : padrao;
}

/** ID da planilha a partir do link inteiro ou do próprio ID. */
function idDaPlanilha(texto) {
  const s = String(texto || '').trim();
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(s);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : '';
}

function carregarConfig() {
  let user = {};
  try { user = JSON.parse(fs.readFileSync(arquivoConfig(), 'utf8')) || {}; } catch (e) { user = {}; }
  const cfg = Object.assign({}, PADRAO, user);
  cfg.troncalMinutos = minutos(cfg.troncalMinutos, PADRAO.troncalMinutos);
  cfg.secundariaMinutos = minutos(cfg.secundariaMinutos, PADRAO.secundariaMinutos);
  cfg.pastaApp = PASTA_APP;
  cfg.pastaGs = path.join(PASTA_APP, 'gs');
  cfg.pastaDados = path.resolve(process.env.EXP_DADOS || path.join(PASTA_APP, 'dados'));
  fs.mkdirSync(cfg.pastaDados, {recursive: true, mode: 0o700});
  const d = n => path.join(cfg.pastaDados, n);
  cfg.arq = {chave: d('google.json'), tokenGoogle: d('google-token.json'), jms: d('jms.json'), propriedades: d('propriedades.json'),
    cache: d('cache.json'), estado: d('estado.json'), registro: d('expedicao.log'), trava: d('rodando.lock'),
    chaveToken: d('chave-token.pem')};
  const candidatos = [cfg.monitorPasta, path.join(PASTA_APP, '..', 'monitor-recebimento'), path.join(os.homedir(), 'monitor-recebimento')].filter(Boolean);
  cfg.monitorPasta = candidatos.find(p => fs.existsSync(path.join(p, 'dados', 'recebimento.db'))) || candidatos[0];
  cfg.sheetsUrl = process.env.EXP_SHEETS_URL || '';
  cfg.jmsUrl = process.env.EXP_JMS_URL || '';
  if (process.env.EXP_INTERVALO_GOOGLE_MS !== undefined) cfg.intervaloGoogleMs = Number(process.env.EXP_INTERVALO_GOOGLE_MS);
  return cfg;
}

function salvarConfig(novos) {
  let atual = {};
  try { atual = JSON.parse(fs.readFileSync(arquivoConfig(), 'utf8')) || {}; } catch (e) { atual = {}; }
  const cfg = Object.assign({}, PADRAO, atual, novos);
  ['pastaApp', 'pastaGs', 'pastaDados', 'arq', 'sheetsUrl', 'jmsUrl'].forEach(k => delete cfg[k]);
  fs.writeFileSync(arquivoConfig(), JSON.stringify(cfg, null, 2) + '\n');
}

module.exports = {carregarConfig, salvarConfig, idDaPlanilha, PADRAO, PASTA_APP};
