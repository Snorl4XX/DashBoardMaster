#!/usr/bin/env node
'use strict';
/**
 * Gera o pacote do app: REMESSAS_ROTA_ERRADA_V<versão>.zip com a pasta "remessas_rota_errada/" (sem testes, dados e
 * config.json de quem gerou). Uso: node gerar-zip.js [pasta de saída]   (padrão: dist/ dentro desta pasta)
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {version} = require('./package.json');

const ARQUIVOS = ['scraper.js', 'dashboard.js', 'index.html', 'style.css', 'rotas.json', 'rotas_anteriores/rotas-2026-11-23.json', 'package.json', 'iniciar.bat', 'LEIA-ME.txt'];

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = TABELA_CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/** ZIP simples (deflate), nomes em UTF-8. [{name, data: Buffer}] → Buffer */
function zip(entradas) {
  const locais = [], centrais = [];
  let deslocamento = 0;
  const agora = new Date();
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
  const data = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  entradas.forEach(e => {
    const nome = Buffer.from(e.name, 'utf8'), comprimido = zlib.deflateRawSync(e.data, {level: 9}), crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(hora, 10); local.writeUInt16LE(data, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(nome.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(hora, 12); central.writeUInt16LE(data, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20); central.writeUInt32LE(e.data.length, 24); central.writeUInt16LE(nome.length, 28);
    central.writeUInt32LE(deslocamento, 42);
    locais.push(local, nome, comprimido);
    centrais.push(central, nome);
    deslocamento += local.length + nome.length + comprimido.length;
  });
  const tamCentral = centrais.reduce((a, b) => a + b.length, 0);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(entradas.length, 8); fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(deslocamento, 16);
  return Buffer.concat(locais.concat(centrais, [fim]));
}

function gerar(saida) {
  const pasta = path.resolve(saida || path.join(__dirname, 'dist'));
  fs.mkdirSync(pasta, {recursive: true});
  const destino = path.join(pasta, 'REMESSAS_ROTA_ERRADA_V' + version.replace(/\./g, '_') + '.zip');
  fs.writeFileSync(destino, zip(ARQUIVOS.map(f => ({name: 'remessas_rota_errada/' + f, data: fs.readFileSync(path.join(__dirname, f))}))));
  return destino;
}

if (require.main === module) console.log(gerar(process.argv[2]));
module.exports = {gerar, zip, ARQUIVOS};
