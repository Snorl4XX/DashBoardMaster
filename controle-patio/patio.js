#!/usr/bin/env node
'use strict';
/**
 * Comandos do Controle de Pátio no terminal (pasta controle-patio):
 *   node patio.js configurar    pede os 6 dados do Feishu (o App Secret não aparece na tela) e testa (configurar.sh / .bat)
 *   node patio.js status        dados do Feishu cadastrados (o App Secret nunca aparece) e o link
 *   node patio.js testar        testa a conexão com o Feishu e a 1ª página de cada tabela (pátio, docas e expedição)
 *   node patio.js diagnosticar  campos e status da tabela do pátio, todas as páginas (somente leitura)
 *   node patio.js testar-avisos V2.5: manda uma mensagem de teste no Feishu pessoal de cada responsável pelos avisos de saída
 *   node patio.js pronto        sai com 0 se os 6 dados do Feishu estão gravados (usado pelo iniciar.bat)
 *   node patio.js tem CHAVE     escreve "sim" se a chave já tem valor
 *   node patio.js gravar        grava as variáveis PATIO_SET_<CHAVE> (vazias = mantém o valor atual)
 */
const fs = require('fs');
const {loadConfig} = require('./lib/config');
const credenciais = require('./lib/credenciais');

/**
 * Pergunta no terminal (Windows, Linux e pelo SSH do Cloud Shell). oculto = não mostra o que é digitado/colado.
 * Sem terminal (entrada por arquivo ou pipe), lê uma linha por pergunta.
 */
let linhasSemTerminal = null;
function perguntar(texto, oculto) {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    if (!linhasSemTerminal) { try { linhasSemTerminal = fs.readFileSync(0, 'utf8').split(/\r?\n/); } catch (e) { linhasSemTerminal = []; } }
    process.stdout.write(texto + '\n');
    return Promise.resolve(String(linhasSemTerminal.shift() || '').trim());
  }
  return new Promise(resolve => {
    process.stdout.write(texto);
    let valor = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const tecla = pedaco => {
      for (const c of pedaco) {
        if (c === '\r' || c === '\n') {
          stdin.removeListener('data', tecla);
          stdin.setRawMode(false);
          stdin.pause();
          process.stdout.write('\n');
          // Colagem "entre colchetes" de alguns terminais: tira as marcas que sobram.
          resolve(valor.replace(/\[20[01]~/g, '').trim());
          return;
        }
        if (c === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') {
          if (valor) { valor = valor.slice(0, -1); if (!oculto) process.stdout.write('\b \b'); }
          continue;
        }
        if (c >= ' ') { valor += c; if (!oculto) process.stdout.write(c); }
      }
    };
    stdin.on('data', tecla);
  });
}

/** Roda testar ou diagnosticar do lib/feishu.js, escrevendo no terminal. Devolve true se deu certo. */
async function rodar(cfg, acao) {
  const {criarFeishu} = require('./lib/feishu');
  const feishu = criarFeishu({pastaDados: cfg.pastaDados, baseUrl: cfg.feishuUrl});
  try {
    const r = await feishu[acao](t => console.log('  ' + t));
    return r !== false;
  } catch (e) { console.log('  [erro] ' + ((e && e.message) || e)); return false; }
}

async function configurar(cfg) {
  console.log('');
  console.log('Dados do Feishu (o LEIA-ME.txt mostra onde achar cada um):');
  console.log('  FEISHU_APP_ID e FEISHU_APP_SECRET: open.feishu.cn/app > o seu app > Credenciais e informações básicas.');
  console.log('  FEISHU_APP_TOKEN e as 3 tabelas: no endereço da base aberta no navegador (.../base/APP_TOKEN?table=ID_DA_TABELA).');
  console.log('Cole cada valor e tecle Enter. Enter vazio = mantém o que já está gravado.');
  console.log('');
  const atual = credenciais.ler(cfg.pastaDados), novos = {};
  for (const k of credenciais.TODAS) {
    const oculto = credenciais.SECRETAS.indexOf(k) >= 0, opcional = credenciais.OPCIONAIS.indexOf(k) >= 0;
    const tem = String(atual[k] || '').trim() ? ' [Enter = manter]' : '';
    if (opcional) console.log('  (opcional) Tabela dos responsáveis pelos avisos de saída no Feishu pessoal — Enter vazio se não usar.');
    novos[k] = await perguntar(k + (oculto ? ' (não aparece na tela)' : '') + tem + ': ', oculto);
  }
  const mudou = credenciais.atualizar(cfg.pastaDados, novos);
  console.log('');
  console.log(mudou.length ? 'Gravado: ' + mudou.join(', ') + '.' : 'Nada mudou.');
  const falta = credenciais.faltando(cfg.pastaDados);
  if (falta.length) { console.log('Ainda falta: ' + falta.join(', ') + '. Rode de novo para completar.'); return 1; }
  console.log('');
  console.log('Testando o Feishu com esses dados...');
  const ok = await rodar(cfg, 'testar');
  console.log(ok ? '\nTudo certo com o Feishu. O painel já usa os dados novos (não precisa reiniciar).'
    : '\nAlgum teste deu erro: confira os valores e rode a configuração de novo.');
  return ok ? 0 : 1;
}

async function main(argv) {
  const cmd = argv[0] || 'status';
  const cfg = loadConfig();
  const comoConfigurar = process.platform === 'win32' ? 'configurar.bat' : 'bash configurar.sh';
  if (cmd === 'configurar') return configurar(cfg);
  if (cmd === 'pronto') return credenciais.faltando(cfg.pastaDados).length ? 1 : 0;
  if (cmd === 'tem') {
    console.log(String(credenciais.ler(cfg.pastaDados)[argv[1]] || '').trim() ? 'sim' : 'nao');
    return 0;
  }
  if (cmd === 'gravar') {
    const novos = {};
    credenciais.TODAS.forEach(k => { if (process.env['PATIO_SET_' + k]) novos[k] = process.env['PATIO_SET_' + k]; });
    const mudou = credenciais.atualizar(cfg.pastaDados, novos);
    console.log(mudou.length ? 'Gravado: ' + mudou.join(', ') + '.' : 'Nada mudou.');
    const falta = credenciais.faltando(cfg.pastaDados);
    if (falta.length) console.log('Ainda falta: ' + falta.join(', ') + '.');
    return 0;
  }
  if (cmd === 'status') {
    const p = credenciais.ler(cfg.pastaDados);
    console.log('Dados do Feishu (' + credenciais.arquivo(cfg.pastaDados) + '):');
    credenciais.TODAS.forEach(k => {
      const v = String(p[k] || '').trim();
      console.log('  ' + k.padEnd(26) + (!v ? (credenciais.OPCIONAIS.indexOf(k) >= 0 ? '(opcional, não usado)' : 'FALTA') :
        credenciais.SECRETAS.indexOf(k) >= 0 ? 'cadastrado (não aparece)' : v));
    });
    console.log('Painel: http://localhost:' + cfg.porta + '  ·  Link: ' + (cfg.linkPublico || '(ainda sem link)') +
      '  ·  Senha: ' + (cfg.senha ? 'sim' : 'não'));
    return 0;
  }
  if (cmd === 'testar') {
    const falta = credenciais.faltando(cfg.pastaDados);
    if (falta.length) { console.log('Faltam os dados do Feishu: ' + falta.join(', ') + '. Rode: ' + comoConfigurar); return 1; }
    const ok = await rodar(cfg, 'testar');
    console.log(ok ? '\nTudo certo com o Feishu.' : '\nAlgum teste deu erro: confira os dados com ' + comoConfigurar + '.');
    return ok ? 0 : 1;
  }
  if (cmd === 'diagnosticar') return (await rodar(cfg, 'diagnosticar')) ? 0 : 1;
  if (cmd === 'testar-avisos') {
    const falta = credenciais.faltando(cfg.pastaDados);
    if (falta.length) { console.log('Faltam os dados do Feishu: ' + falta.join(', ') + '. Rode: ' + comoConfigurar); return 1; }
    const {criarFeishu} = require('./lib/feishu');
    const {criarAvisos} = require('./lib/avisos');
    const av = criarAvisos({cfg, feishu: criarFeishu({pastaDados: cfg.pastaDados, baseUrl: cfg.feishuUrl})});
    let ok = false;
    try { ok = await av.testar(t => console.log('  ' + t)); } catch (e) { console.log('  [erro] ' + ((e && e.message) || e)); }
    console.log(ok ? '\nMensagem de teste enviada. Confira o Feishu pessoal de cada responsável.' :
      '\nNenhuma mensagem foi enviada: cadastre os responsáveis (tabela do Feishu ou config.json) e confira as permissões do app (LEIA-ME).');
    return ok ? 0 : 1;
  }
  console.log('Comandos: configurar | status | testar | diagnosticar | testar-avisos');
  return 1;
}

if (require.main === module) main(process.argv.slice(2)).then(c => { process.exitCode = c; }, e => { console.error(e); process.exitCode = 1; });
module.exports = {main};
