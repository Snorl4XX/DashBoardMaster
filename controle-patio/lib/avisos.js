'use strict';
/**
 * V2.5 — Avisos de saída no Feishu pessoal dos responsáveis (pedido: "notifica quando o caminhão está perto de sair" e
 * "alertar o Feishu dos responsáveis no Feishu pessoal deles").
 *
 * A cada minuto (avisos.intervaloSegundos) o servidor lê a PROGRAMACAO_EXPEDICAO e, para cada viagem que ainda não saiu,
 * vê a etapa pela SAIDA_PROGRAMADA (60, 30, 15 min antes; atrasada). Quando a viagem entra numa etapa nova, o bot do app do
 * Feishu manda um cartão no chat pessoal de cada responsável — uma vez por viagem, horário e etapa (dados/avisos-enviados.json).
 * Sem retroativo: servidor ligado com a viagem a 10 min da saída manda só o de 15 min. Saída reprogramada = avisos de novo.
 *
 * Quem recebe:
 *   - a tabela de responsáveis do Feishu (FEISHU_TABLE_RESPONSAVEIS, opcional; filtros por SC/DC, destino e quais avisos);
 *   - o campo Pessoa RESPONSAVEL da própria viagem, se a PROGRAMACAO_EXPEDICAO tiver;
 *   - avisos.responsaveis do config.json (opcional; mesmo formato: {nome, email | telefone | openId, expedicao, destinos, avisos}).
 * Nenhum dado das pessoas vai para a tela: /api/statusAvisos só diz quantos, quando e o último erro.
 */
const fs = require('fs');
const path = require('path');
const {jaSaiu, etapa, minutosAviso, tipoSigla, semAcento, saiuPeloPatio} = require('./saidas');
const {pessoas} = require('./feishu');

const ATRASO_MAX_MIN = 30;   // atrasada há mais que isso quando o servidor viu pela 1ª vez: não avisa (evita enxurrada ao ligar)
const MAX_POR_RODADA = 200;  // trava contra erro de dados (ex.: centenas de viagens com o mesmo horário)

function criarAvisos(o) {
  const cfg = o.cfg, feishu = o.feishu, log = o.log || (() => {}), agora = o.agora || (() => Date.now());
  const av = Object.assign({ativo: true, minutos: [60, 30, 15], atrasado: true, intervaloSegundos: 60, responsaveis: []}, cfg.avisos || {});
  const minutos = minutosAviso(av.minutos);
  const arq = path.join(cfg.pastaDados, 'avisos-enviados.json');
  let enviados = {};
  try { enviados = JSON.parse(fs.readFileSync(arq, 'utf8')) || {}; } catch (e) { enviados = {}; }
  const telefones = {}; // +55… → open_id (consulta ao Feishu uma vez por telefone enquanto o servidor estiver ligado)
  const st = {ativo: !!av.ativo, minutos, atrasado: !!av.atrasado, responsaveis: 0, fontes: [], ultimaConferencia: null, ultimoEnvio: null,
    ultimoErro: null, enviadosHoje: 0, diaHoje: '', rodando: false};

  function gravar() {
    const limite = agora() - 3 * 86400000;
    Object.keys(enviados).forEach(k => { if (enviados[k] < limite) delete enviados[k]; });
    try { fs.writeFileSync(arq + '.tmp', JSON.stringify(enviados)); fs.renameSync(arq + '.tmp', arq); } catch (e) { log('erro', 'avisos: não gravou ' + arq + ': ' + e.message); }
  }
  const diaSp = t => new Date(t).toLocaleDateString('pt-BR', {timeZone: 'America/Sao_Paulo'});
  const horaSp = t => new Date(t).toLocaleTimeString('pt-BR', {timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit'});

  /** Responsáveis do config.json no mesmo formato da tabela do Feishu. */
  function doConfig() {
    return (Array.isArray(av.responsaveis) ? av.responsaveis : []).map(r => ({
      nome: String(r.nome || ''), alvos: pessoas([r.openId, r.email, r.telefone].filter(Boolean).join(', ')),
      expedicao: String(r.expedicao || ''), destinos: Array.isArray(r.destinos) ? r.destinos : String(r.destinos || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean),
      avisos: Array.isArray(r.avisos) ? r.avisos.map(String) : [], ativo: r.ativo !== false})).filter(r => r.ativo && r.alvos.length);
  }
  /** O responsável recebe o aviso desta viagem e etapa? (SC/DC, destino e quais avisos). */
  function recebe(r, v, et) {
    const exp = tipoSigla(r.expedicao);
    if (exp && exp !== 'TODAS' && exp !== 'TODOS' && exp !== tipoSigla(v.tipo)) return false;
    if (r.destinos.length && !r.destinos.some(d => semAcento(v.destino).indexOf(semAcento(d)) >= 0)) return false;
    if (r.avisos.length && !r.avisos.some(a => (et === 'atrasado' ? /ATRASAD/i.test(a) : String(a) === et))) return false;
    return true;
  }
  async function resolver(alvo) {
    if (alvo.tipo !== 'mobile') return alvo;
    if (telefones[alvo.id] === undefined) {
      const ids = await feishu.idsPorTelefone([alvo.id]);
      telefones[alvo.id] = ids[alvo.id] || null;
    }
    if (!telefones[alvo.id]) {
      const e = new Error('telefone ' + alvo.id.slice(0, 5) + '… não encontrado no Feishu (confira o número ou cadastre o e-mail da pessoa)');
      e.codigo = 'TELEFONE';
      throw e;
    }
    return {tipo: 'open_id', id: telefones[alvo.id], nome: alvo.nome};
  }

  const COR = {'60': 'yellow', '30': 'orange', '15': 'red', atrasado: 'carmine'};
  function cartao(v, et) {
    const m = Math.round((v.saida - agora()) / 60000);
    const titulo = et === 'atrasado' ? '⚠️ Saída ATRASADA · ' + Math.abs(m) + ' min · ' + (v.viagem || 'viagem')
      : '🚚 Saída em ' + Math.max(0, m) + ' min · ' + (v.viagem || 'viagem');
    const campos = [['Destino', v.destino], ['Saída programada', horaSp(v.saida) + ' (' + diaSp(v.saida).slice(0, 5) + ')'],
      ['Expedição', tipoSigla(v.tipo)], ['Status', v.status], ['Placa cavalo', v.placaCavalo], ['Placa carreta', v.placaCarreta],
      ['Motorista', v.motorista], ['Transportadora', v.transportadora]].filter(x => String(x[1] || '').trim());
    const els = [{tag: 'div', fields: campos.map(([k, val]) => ({is_short: true, text: {tag: 'lark_md', content: '**' + k + '**\n' + String(val).replace(/[*_~`]/g, '')}}))}];
    if (cfg.linkPublico) els.push({tag: 'action', actions: [{tag: 'button', type: 'primary', text: {tag: 'plain_text', content: 'Abrir Saídas próximas'}, url: cfg.linkPublico + '/#saidas'}]});
    els.push({tag: 'note', elements: [{tag: 'plain_text', content: 'Controle de Pátio · SP GRU · aviso automático (' + minutos.join(', ') + ' min antes' + (av.atrasado ? ' e atraso' : '') + ')'}]});
    return {config: {wide_screen_mode: true}, header: {template: COR[et] || 'red', title: {tag: 'plain_text', content: titulo}}, elements: els};
  }

  /** Uma rodada: lê a programação e os responsáveis, manda o que for novo. Devolve {enviados, falhas, viagens}. */
  async function conferir() {
    if (!av.ativo || st.rodando || (o.pronto && !o.pronto())) return {enviados: 0, falhas: 0, viagens: 0};
    st.rodando = true;
    let n = 0, falhas = 0, viagens = 0;
    try {
      // Pátio: só para não avisar caminhão que já saiu (o servidor passa a leitura guardada do painel); sem ele, avisa igual.
      const lerPatio = o.veiculos || (() => feishu.buscarVeiculosPatio());
      const [prog, daTabela, patio] = await Promise.all([feishu.buscarProgramacaoExpedicao(), feishu.buscarResponsaveis(),
        Promise.resolve().then(lerPatio).catch(() => [])]);
      const fixos = daTabela.concat(doConfig());
      st.responsaveis = fixos.length; st.fontes = [daTabela.length ? 'tabela' : '', doConfig().length ? 'config' : '', prog.some(v => v.alvos) ? 'viagem' : ''].filter(Boolean);
      const t = agora();
      st.ultimaConferencia = t;
      if (st.diaHoje !== diaSp(t)) { st.diaHoje = diaSp(t); st.enviadosHoje = 0; }
      for (const v of prog) {
        if (n >= MAX_POR_RODADA) break;
        if (!v.saida || jaSaiu(v.status) || saiuPeloPatio(v, patio)) continue;
        const et = etapa(v.saida, t, minutos);
        if (!et || et === 'depois' || (et === 'atrasado' && (!av.atrasado || (t - v.saida) / 60000 > ATRASO_MAX_MIN))) continue;
        viagens++;
        const chave = (v.id || v.viagem) + '|' + v.saida + '|' + et;
        const lista = fixos.filter(r => recebe(r, v, et)).flatMap(r => r.alvos).concat(v.alvos || []);
        const vistos = {};
        for (const alvo0 of lista) {
          const k1 = alvo0.tipo + ':' + alvo0.id;
          if (vistos[k1]) continue;
          vistos[k1] = 1;
          const kEnv = chave + '|' + k1;
          if (enviados[kEnv]) continue;
          try {
            const alvo = await resolver(alvo0);
            await feishu.enviarMensagem(alvo.tipo, alvo.id, cartao(v, et));
            enviados[kEnv] = t; n++; st.enviadosHoje++;
            st.ultimoEnvio = {quando: t, viagem: v.viagem || '', etapa: et};
          } catch (e) {
            falhas++;
            // Erro de cadastro/permissão: não tenta de novo a cada minuto (marca como feito) — o aviso fica no painel e no registro.
            if (e && e.codigo) enviados[kEnv] = t;
            st.ultimoErro = {quando: t, msg: String((e && e.message) || e).slice(0, 400)};
            log('erro', 'Aviso de saída (' + (v.viagem || v.id) + ', ' + et + '): ' + st.ultimoErro.msg);
          }
        }
      }
      if (n || falhas) gravar();
      if (n) log('info', 'Avisos de saída enviados no Feishu: ' + n + (falhas ? ' (' + falhas + ' com erro)' : '') + '.');
    } catch (e) {
      st.ultimoErro = {quando: agora(), msg: String((e && e.message) || e).slice(0, 400)};
      log('erro', 'Avisos de saída: ' + st.ultimoErro.msg);
    } finally { st.rodando = false; }
    return {enviados: n, falhas, viagens};
  }

  let timer = null;
  function iniciar() {
    if (!av.ativo || timer) return;
    const seg = Math.min(600, Math.max(5, Number(av.intervaloSegundos) || 60));
    setTimeout(() => { conferir(); timer = setInterval(conferir, seg * 1000); }, Math.min(10000, seg * 1000));
  }
  function status() {
    return {ativo: st.ativo, minutos: st.minutos, atrasado: st.atrasado, responsaveis: st.responsaveis, fontes: st.fontes, enviadosHoje: st.enviadosHoje,
      ultimaConferencia: st.ultimaConferencia, ultimoEnvio: st.ultimoEnvio, ultimoErro: st.ultimoErro};
  }
  /** Mensagem de teste para todos os responsáveis cadastrados (node patio.js testar-avisos). */
  async function testar(logT) {
    const fixos = (await feishu.buscarResponsaveis()).concat(doConfig());
    logT('Responsáveis cadastrados: ' + fixos.length + ' (tabela do Feishu + config.json).');
    let ok = 0;
    for (const r of fixos) for (const a0 of r.alvos) {
      try {
        const a = await resolver(a0);
        await feishu.enviarMensagem(a.tipo, a.id, {config: {wide_screen_mode: true}, header: {template: 'blue', title: {tag: 'plain_text', content: '✅ Teste dos avisos de saída'}},
          elements: [{tag: 'div', text: {tag: 'lark_md', content: 'Você vai receber aqui os avisos de saída dos caminhões (' + minutos.join(', ') + ' min antes' + (av.atrasado ? ' e quando atrasar' : '') + ').'}},
            {tag: 'note', elements: [{tag: 'plain_text', content: 'Controle de Pátio · SP GRU'}]}]});
        ok++;
        logT('  ok   ' + (r.nome || 'responsável') + ' (' + a0.tipo + ')');
      } catch (e) { logT('  ERRO ' + (r.nome || 'responsável') + ' (' + a0.tipo + '): ' + ((e && e.message) || e)); }
    }
    return ok > 0;
  }
  return {conferir, iniciar, status, testar, cartao};
}

module.exports = {criarAvisos};
