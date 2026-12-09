'use strict';
/**
 * V2.5 — Saídas próximas: a etapa de cada viagem da PROGRAMACAO_EXPEDICAO pela SAIDA_PROGRAMADA.
 * A mesma regra vale na tela (Index.html → etapaSaida / jaSaiu) e nos avisos do Feishu (lib/avisos.js).
 *   etapa(saida, agora, [60, 30, 15]) → 'depois' (mais de 60 min) | '60' | '30' | '15' | 'atrasado' (passou do horário)
 *   jaSaiu(status) → true quando o STATUS da programação diz que a viagem saiu, terminou ou foi cancelada (não avisa mais)
 */
const semAcento = v => String(v === null || v === undefined ? '' : v).trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/^[^A-Za-z0-9]+/, '').replace(/\s+/g, ' ').toUpperCase();

// SAIU, SAÍDA REALIZADA, EXPEDIDO, CONCLUÍDO, FINALIZADO, ENCERRADO, DESPACHADO, EM TRÂNSITO, EM VIAGEM, CANCELADO.
const SAIU = /^(SAIU|SAIDA REALIZADA|SAIDA CONFIRMADA|EXPEDID|CONCLUID|FINALIZAD|ENCERRAD|DESPACHAD|EM TRANSITO|EM VIAGEM|CANCELAD)/;
function jaSaiu(status) { return SAIU.test(semAcento(status)); }

/** Minutos de antecedência dos avisos, do maior para o menor (padrão 60, 30 e 15). */
function minutosAviso(lista) {
  const l = (Array.isArray(lista) ? lista : [60, 30, 15]).map(Number).filter(n => Number.isFinite(n) && n > 0 && n <= 24 * 60);
  return Array.from(new Set(l.length ? l : [60, 30, 15])).sort((a, b) => b - a);
}

function etapa(saida, agora, lista) {
  if (saida === null || saida === undefined || !Number.isFinite(Number(saida))) return null;
  const m = (Number(saida) - agora) / 60000;
  if (m <= 0) return 'atrasado';
  const limites = minutosAviso(lista).slice().reverse(); // 15, 30, 60
  for (const l of limites) if (m <= l) return String(l);
  return 'depois';
}

/** SC (principal) ou DC (secundária), pelo TIPO_EXPEDICAO do Feishu (PRINCIPAL / SC → SC; SECUNDÁRIA / DC → DC). */
function tipoSigla(tipo) {
  const t = semAcento(tipo);
  if (/SECUNDARIA|(^|[^A-Z])DC([^A-Z]|$)/.test(t)) return 'DC';
  if (/PRINCIPAL|(^|[^A-Z])SC([^A-Z]|$)/.test(t)) return 'SC';
  return t;
}

const placaChave = v => semAcento(v).replace(/[^A-Z0-9]/g, '');
const FIM_PATIO = ['LIBERADO', 'LIBERADA', 'SAIU', 'FINALIZADO', 'FINALIZADA'];
const STATUS_ACABOU = FIM_PATIO.concat(['CANCELADO', 'CANCELADA']);
/**
 * A viagem já saiu pelo pátio? (mesma regra da tela: Index.html → patioForTrip + sxSaiuPeloPatio)
 * Registro do pátio da placa do cavalo ou da carreta (o ainda ativo primeiro; depois o check-in mais recente) LIBERADO/SAIU
 * com CHECK_OUT até 8 h antes da SAIDA_PROGRAMADA ou depois. Serve para não avisar caminhão que já foi embora quando o
 * STATUS da programação não foi atualizado.
 */
function saiuPeloPatio(v, veiculos) {
  const placas = [placaChave(v.placaCavalo), placaChave(v.placaCarreta)].filter(x => x.length >= 6);
  if (!placas.length || !Array.isArray(veiculos) || !veiculos.length) return false;
  const achados = veiculos.filter(x => placas.indexOf(placaChave(x.placa)) >= 0);
  if (!achados.length) return false;
  const acabou = x => STATUS_ACABOU.indexOf(semAcento(x.status)) >= 0;
  const p = achados.slice().sort((a, b) => Number(acabou(a)) - Number(acabou(b)) || (Number(b.checkin) || 0) - (Number(a.checkin) || 0))[0];
  return !!p.checkout && FIM_PATIO.indexOf(semAcento(p.status)) >= 0 && Number(p.checkout) >= Number(v.saida) - 8 * 3600000;
}

module.exports = {semAcento, jaSaiu, minutosAviso, etapa, tipoSigla, saiuPeloPatio};
