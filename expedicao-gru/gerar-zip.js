#!/usr/bin/env node
'use strict';
/**
 * Gera o pacote: EXPEDICAO_GRU_V<versão>.zip, com a pasta "expedicao-gru/" (sem os testes, a pasta dados e o config.json
 * de quem gerou — a chave do Google e o token nunca vão no ZIP).
 * Uso: node gerar-zip.js [pasta de saída]   (padrão: dist/ dentro desta pasta)
 */
const fs = require('fs');
const path = require('path');
const {zip} = require('../node/lib/report');
const {version} = require('./package.json');

const ARQUIVOS = ['expedicao.js', 'package.json', 'LEIA-ME.txt', 'instalar-nuvem.sh', 'configurar.sh', 'token.sh',
  'gs/Central.gs', 'gs/Secundaria.gs', 'apps-script/Servidor.gs',
  'lib/cofre.js', 'lib/config.js', 'lib/fetch-worker.js', 'lib/google.js', 'lib/planilha.js', 'lib/script.js', 'lib/syncfetch.js', 'lib/token.js'];

function gerar(saida) {
  const faltando = fs.readdirSync(path.join(__dirname, 'lib')).map(f => 'lib/' + f).filter(f => ARQUIVOS.indexOf(f) < 0);
  if (faltando.length) throw new Error('Arquivo fora da lista do pacote: ' + faltando.join(', ') + ' (inclua em ARQUIVOS).');
  const pasta = path.resolve(saida || path.join(__dirname, 'dist'));
  fs.mkdirSync(pasta, {recursive: true});
  const destino = path.join(pasta, 'EXPEDICAO_GRU_V' + version.split('.').slice(0, version.endsWith('.0') ? 2 : 3).join('_') + '.zip');
  fs.writeFileSync(destino, zip(ARQUIVOS.map(f => ({name: 'expedicao-gru/' + f, data: fs.readFileSync(path.join(__dirname, f))}))));
  return destino;
}

if (require.main === module) console.log(gerar(process.argv[2]));
module.exports = {gerar, ARQUIVOS};
