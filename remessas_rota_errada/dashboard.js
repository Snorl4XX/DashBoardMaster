/* =====================================================================================================================
   J&T · Remessas na rota errada · SP GRU — painel no navegador (dashboard.js)
   Lê /api/painel (o servidor já confere e soma tudo), desenha cartões, gráficos (Chart.js) e a tabela.
   - Atualiza sozinho a cada 30 s (a cada 4 s enquanto o app busca no JMS); para quando a aba fica escondida.
   - Um pedido por vez (o anterior é cancelado); resposta atrasada é descartada.
   - Gráficos criados uma vez e só atualizados (sem vazar memória). Sem internet para o Chart.js: listas no lugar.
   - Todo texto vindo do JMS entra com textContent (nada de HTML montado com dados).
   ===================================================================================================================== */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const NF = new Intl.NumberFormat('pt-BR');
  const PF = new Intl.NumberFormat('pt-BR', {style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1});
  const COR = {vermelho: '#ED1C24', vermelhoEscuro: '#B5121A', tinta: '#1C1F26', apagado: '#646B78', grade: '#EEF0F3', t1: '#ED1C24', t2: '#2A78D6', t3: '#4A3AA7'};
  const FONTE = '"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const CHART_URLS = ['https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.js', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js'];
  const FILTROS = ['ini', 'fim', 'linha', 'rota', 'correto', 'seg1', 'seg2', 'viagem', 'turno'];
  const CAMPOS = {ini: 'fIni', fim: 'fFim', linha: 'fLinha', rota: 'fRota', correto: 'fCorreto', seg1: 'fSeg1', seg2: 'fSeg2', viagem: 'fViagem', turno: 'fTurno'};
  const SITUACOES = [['incorreta', 'Rota errada'], ['correta', 'Rota certa'], ['fora_tabela', 'Código fora da tabela'], ['sem_segmento', 'Sem 3 Segmentos'],
    ['aguardando', 'Aguardando consulta'], ['sem_rota', 'Caminhão fora da tabela'], ['todas', 'Todas']];
  const COLUNAS = [
    {k: 'remessa', t: 'Remessa', ord: 'remessa', cls: 'forte'},
    {k: 'situacao', t: 'Situação', ord: 'situacao', selo: true},
    {k: 'viagem', t: 'ID de viagem', ord: 'viagem'},
    {k: 'linha', t: 'Linha'},
    {k: 'rota', t: 'Rota do caminhão', ord: 'rota'},
    {k: 'doca', t: 'Doca'},
    {k: 'destinoCorreto', t: 'Destino correto', ord: 'destinoCorreto', erro: true},
    {k: 'docaCorreta', t: 'Doca correta', erro: true},
    {k: 'codigo', t: '3 Segmentos', ord: 'codigo'},
    {k: 'segmento', t: 'Segmento conferido', ord: 'segmento'},
    {k: 'turno', t: 'Turno', ord: 'turno'},
    {k: 'horario', t: 'Tempo de digitalização', ord: 'horario'},
    {k: 'login', t: 'Digitalizado por', ord: 'login'},
    {k: 'lote', t: 'Número do lote', ord: 'lote'},
    {k: 'proxima', t: 'Próxima parada', ord: 'proxima'},
    {k: 'destinoRemessa', t: 'Unidade de destino da remessa', ord: 'destinoRemessa'},
    {k: 'municipio', t: 'Município'},
    {k: 'baseEntrega', t: 'Base de entrega'},
    {k: 'status', t: 'Status da viagem'},
    {k: 'dia', t: 'Dia', ord: 'dia'}
  ];
  const GRAFICOS = {
    turnos: {tipo: 'rosca', filtro: 'turno', vazio: 'Nenhuma remessa na rota errada com esses filtros.'},
    destinos: {tipo: 'barras', filtro: 'rota', vazio: 'Nenhum destino com erro.'},
    segmentos: {tipo: 'barras', filtro: 'segmento', vazio: 'Nenhum segmento com erro.'},
    viagens: {tipo: 'barras', filtro: 'viagem', vazio: 'Nenhuma viagem com erro.'},
    corretos: {tipo: 'barras', filtro: 'correto', vazio: 'Nenhuma remessa na rota errada.'},
    horas: {tipo: 'colunas', filtro: '', vazio: 'Nenhuma remessa na rota errada com esses filtros.'}
  };

  const st = {
    filtros: {ini: '', fim: '', linha: '', rota: '', correto: '', seg1: '', seg2: '', viagem: '', turno: ''},
    situacao: 'incorreta', busca: '', ordem: '', dir: 'desc', pagina: 1, tamanho: 50,
    ultimo: null, seq: 0, controle: null, timer: null, carregadoEm: 0, falhaRede: '',
    chartOk: null, graficos: {}, verTabela: {}, assinaturaAlertas: '', assinaturaOpcoes: {}, aviso: ''
  };

  // ------------------------------------------------------------------------------------------------- utilidades
  const fmt = n => NF.format(Number(n) || 0);
  const pct = n => PF.format(Number(n) || 0);
  function hora(ms) {
    if (!ms) return '';
    try { return new Date(ms).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'}); }
    catch (e) { return new Date(ms).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}); }
  }
  function diaBr(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) : String(d || ''); }
  function somaDias(dia, n) {
    const [a, m, d] = dia.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
  }
  function el(tag, props, filhos) {
    const e = document.createElement(tag);
    if (props) Object.keys(props).forEach(k => {
      if (k === 'texto') e.textContent = props[k];
      else if (k === 'classe') e.className = props[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== undefined && props[k] !== null && props[k] !== false) e.setAttribute(k, props[k] === true ? '' : props[k]);
    });
    (filhos || []).forEach(f => { if (f !== null && f !== undefined) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  function trocar(alvo, filhos) {
    const frag = document.createDocumentFragment();
    filhos.forEach(f => { if (f) frag.appendChild(f); });
    alvo.replaceChildren(frag);
  }
  function corta(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  async function pedirJson(url, opcoes) {
    const o = Object.assign({cache: 'no-store', headers: {Accept: 'application/json'}}, opcoes || {});
    if (o.json !== undefined) { o.method = o.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.json); delete o.json; }
    const r = await fetch(url, o);
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (r.status === 401 && j && j.senha) { pedirSenha(); throw new Error('Digite a senha do painel.'); }
    if (!j) throw new Error('Resposta inválida do servidor (HTTP ' + r.status + ').');
    if (!r.ok && !j.erro) j.erro = 'HTTP ' + r.status;
    return j;
  }

  // ------------------------------------------------------------------------------------------------- endereço (filtros no link)
  function lerHash() {
    const p = new URLSearchParams(location.hash.replace(/^#/, ''));
    FILTROS.forEach(k => { st.filtros[k] = p.get(k) || ''; });
    const s = p.get('situacao');
    if (s && SITUACOES.some(x => x[0] === s)) st.situacao = s;
    st.busca = p.get('busca') || '';
    st.ordem = p.get('ordem') || '';
    st.dir = p.get('dir') === 'asc' ? 'asc' : 'desc';
    const t = Number(p.get('tamanho'));
    if ([25, 50, 100, 200].indexOf(t) >= 0) st.tamanho = t;
    st.pagina = Math.max(1, Number(p.get('pagina')) || 1);
  }
  function parametros(semPagina) {
    const p = new URLSearchParams();
    FILTROS.forEach(k => { if (st.filtros[k]) p.set(k, st.filtros[k]); });
    if (st.situacao !== 'incorreta') p.set('situacao', st.situacao);
    if (st.busca) p.set('busca', st.busca);
    if (st.ordem) { p.set('ordem', st.ordem); p.set('dir', st.dir); }
    if (!semPagina) {
      if (st.tamanho !== 50) p.set('tamanho', String(st.tamanho));
      if (st.pagina > 1) p.set('pagina', String(st.pagina));
    }
    return p;
  }
  function salvarHash() {
    const h = parametros().toString();
    try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch (e) { /* navegador antigo */ }
  }

  // ------------------------------------------------------------------------------------------------- carregar do servidor
  async function carregar() {
    const seq = ++st.seq;
    if (st.controle) st.controle.abort();
    const ctl = new AbortController();
    st.controle = ctl;
    clearTimeout(st.timer);
    const limite = setTimeout(() => ctl.abort(), 45000);
    try {
      const r = await fetch('api/painel?' + parametros().toString(), {signal: ctl.signal, cache: 'no-store', headers: {Accept: 'application/json'}});
      let j = null;
      try { j = await r.json(); } catch (e) { j = null; }
      if (seq !== st.seq) return;
      if (r.status === 401 && j && j.senha) { st.falhaRede = ''; pedirSenha(); return; }
      if (!r.ok || !j) throw new Error(j && j.erro ? j.erro : 'HTTP ' + r.status);
      st.falhaRede = '';
      st.carregadoEm = Date.now();
      desenhar(j);
    } catch (e) {
      if (seq !== st.seq) return; // trocado por um pedido mais novo
      st.falhaRede = e && e.name === 'AbortError' ? 'O servidor do painel demorou para responder. Tentando de novo…'
        : 'Sem conexão com o servidor do painel (' + (e && e.message || e) + '). Confira se a janela preta do app está aberta.';
      marcarSync('erro', st.falhaRede);
      desenharAlertas(st.ultimo);
    } finally {
      clearTimeout(limite);
      if (seq === st.seq) { st.controle = null; agendar(); }
    }
  }
  function agendar() {
    clearTimeout(st.timer);
    if (document.hidden) return;
    const e = st.ultimo && st.ultimo.estado;
    const ms = st.falhaRede ? 15000 : e && (e.rodando || (e.fila && e.fila.length)) ? 4000 : 30000;
    st.timer = setTimeout(carregar, ms);
  }
  let atrasoBusca = null;
  function mudou(volta) {
    st.pagina = volta === false ? st.pagina : 1;
    salvarHash();
    sincronizarCampos();
    carregar();
  }

  // ------------------------------------------------------------------------------------------------- desenho geral
  function desenhar(j) {
    st.ultimo = j;
    desenharSync(j.estado);
    if (j.semTabela) {
      desenharAlertas(j);
      return;
    }
    if (j.f) {
      st.pagina = j.f.pagina || 1;
      if (j.f.aviso && st.filtros.ini && st.filtros.ini !== j.f.ini) { st.filtros.ini = j.f.ini; $('fIni').value = j.f.ini; salvarHash(); }
      if (!st.filtros.ini) $('fIni').value = j.f.ini;
      if (!st.filtros.fim) $('fFim').value = j.f.fim;
      $('fIni').max = j.estado.hoje;
      $('fFim').max = j.estado.hoje;
    }
    desenharOpcoes(j.opcoes || {});
    desenharKpis(j.kpis, j.graficos);
    desenharGraficos(j.graficos);
    desenharTabela(j.tabela, j.kpis && j.kpis.situacoes);
    desenharAlertas(j);
    const periodo = j.f ? (j.f.ini === j.f.fim ? diaBr(j.f.ini) : diaBr(j.f.ini) + ' a ' + diaBr(j.f.fim)) : '';
    $('subtitulo').textContent = (j.estado.base || 'SP GRU') + ' · ' + periodo + ' · expedição troncal e secundária · conferência pela tabela de rotas do SC';
    $('rodape').textContent = 'Remessas na rota errada · versão ' + j.estado.versao + ' · busca automática a cada ' + j.estado.minutos + ' min';
  }
  function marcarSync(tipo, textoSync) {
    $('syncPonto').className = 'ponto ' + (tipo || '');
    $('syncTexto').textContent = textoSync;
    $('syncTexto').title = textoSync;
  }
  function desenharSync(e) {
    if (!e) return;
    const barra = $('progresso');
    if (e.rodando) {
      marcarSync('rodando', e.etapa || 'Buscando no JMS…');
      const p = e.progresso;
      barra.hidden = false;
      $('progressoBarra').style.width = p && p.total ? Math.max(3, Math.round(100 * p.feito / p.total)) + '%' : '8%';
    } else {
      barra.hidden = true;
      if (e.auth) marcarSync('erro', 'Sem acesso ao JMS: AuthToken vencido ou ausente');
      else if (e.pausaAte) marcarSync('erro', 'JMS bloqueou as consultas: pausado até ' + hora(e.pausaAte));
      else if (e.ultimo && e.ultimo.ok) marcarSync('ok', 'Atualizado às ' + hora(e.ultimo.quando) + (e.proxima ? ' · próxima às ' + hora(e.proxima) : ''));
      else if (e.ultimo) marcarSync('erro', 'A última busca parou às ' + hora(e.ultimo.quando) + (e.proxima ? ' · nova tentativa às ' + hora(e.proxima) : ''));
      else marcarSync('', e.proxima ? 'Primeira busca às ' + hora(e.proxima) : 'Aguardando a primeira busca…');
    }
    $('btnAtualizar').disabled = !!e.rodando;
    $('btnAtualizar').textContent = e.rodando ? 'Buscando…' : 'Atualizar agora';
  }

  // ------------------------------------------------------------------------------------------------- alertas
  function desenharAlertas(j) {
    const lista = [];
    const e = j && j.estado;
    if (st.falhaRede) lista.push({tipo: 'erro', texto: st.falhaRede});
    if (st.aviso) lista.push({tipo: 'info', texto: st.aviso});
    if (j && j.semTabela) lista.push({tipo: 'erro', texto: 'Sem tabela de rotas: ' + (e && e.rotas && e.rotas.erro || 'confira o arquivo rotas.json na pasta do app.')});
    if (e) {
      if (e.auth) lista.push({tipo: 'erro', texto: e.authMsg || 'AuthToken do JMS vencido ou ausente.', acoes: [{rotulo: 'Abrir Configurações', acao: abrirConfig}],
        extra: 'Os números da última busca continuam na tela.'});
      if (e.pausaAte) lista.push({tipo: 'aviso', texto: 'O JMS bloqueou as consultas (muitas seguidas). O app espera até ' + hora(e.pausaAte) + ' e continua sozinho.'});
      if (e.rotas && e.rotas.erro && !(j && j.semTabela)) lista.push({tipo: 'erro', texto: e.rotas.erro});
      if (e.rotas && e.rotas.avisos && e.rotas.avisos.length) lista.push({tipo: 'aviso', texto: 'Tabela de rotas: ' + e.rotas.avisos.length + ' aviso(s).', detalhes: e.rotas.avisos});
      (e.avisosConfig || []).forEach(a => lista.push({tipo: 'aviso', texto: a}));
      if (!e.rodando && e.ultimo && !e.ultimo.ok && !e.auth && !e.pausaAte) lista.push({tipo: 'aviso', texto: 'A última busca (' + diaBr(e.ultimo.dia) + ') parou: ' + e.ultimo.msg});
      if (e.erros && e.erros.length) lista.push({tipo: 'aviso', texto: e.erros.length + ' viagem(ns) com erro na última busca (as outras foram conferidas; o app tenta de novo na próxima).', detalhes: e.erros});
    }
    if (j && j.f && j.f.aviso) lista.push({tipo: 'info', texto: j.f.aviso});
    if (j && j.periodo && e) {
      const passados = j.periodo.faltando.filter(d => d !== e.hoje);
      if (passados.length) {
        lista.push({tipo: 'info', texto: (passados.length === 1 ? 'O dia ' + diaBr(passados[0]) + ' ainda não foi buscado' : passados.length + ' dias do período ainda não foram buscados (' +
          passados.map(diaBr).join(', ') + ')') + ' no JMS.', acoes: [{rotulo: 'Buscar no JMS', acao: () => buscarDias(passados)}]});
      }
      if (j.periodo.faltando.indexOf(e.hoje) >= 0 && !e.auth) lista.push({tipo: 'info', texto: e.rodando ? 'Buscando o dia de hoje no JMS: os números aparecem conforme chegam.' : 'O dia de hoje ainda não foi buscado: a busca automática começa em instantes.'});
      if (j.periodo.semRota && j.periodo.semRota.length) {
        const n = j.periodo.semRota.reduce((a, x) => a + x.n, 0);
        lista.push({tipo: 'info', texto: n + ' viagem(ns) do período com Unidade de destino fora da tabela de rotas (não conferidas, ex.: coletas).',
          detalhes: j.periodo.semRota.map(x => x.k + ' · ' + x.n + ' viagem(ns)')});
      }
    }
    if (j && j.tabela && j.tabela.aviso) lista.push({tipo: 'info', texto: j.tabela.aviso});
    if (st.chartOk === false) lista.push({tipo: 'aviso', texto: 'A biblioteca de gráficos (Chart.js) não carregou (sem acesso à internet?): os gráficos aparecem como listas.'});
    const assinatura = JSON.stringify(lista.map(a => [a.tipo, a.texto, a.detalhes || [], (a.acoes || []).map(x => x.rotulo)]));
    if (assinatura === st.assinaturaAlertas) return;
    st.assinaturaAlertas = assinatura;
    trocar($('alertas'), lista.map(a => el('div', {classe: 'alerta ' + a.tipo, role: a.tipo === 'erro' ? 'alert' : null}, [
      el('span', {classe: 'icone', 'aria-hidden': 'true', texto: a.tipo === 'info' ? 'i' : '!'}),
      el('div', {classe: 'alerta-texto'}, [
        el('strong', {texto: a.texto}),
        a.extra ? el('div', {texto: a.extra}) : null,
        a.detalhes && a.detalhes.length ? el('details', null, [el('summary', {texto: 'Ver detalhes'}), el('ul', null, a.detalhes.slice(0, 40).map(d => el('li', {texto: d})))]) : null
      ]),
      a.acoes ? el('div', {classe: 'alerta-acoes'}, a.acoes.map(x => el('button', {type: 'button', classe: 'btn btn-p', texto: x.rotulo, onclick: x.acao}))) : null
    ])));
  }

  // ------------------------------------------------------------------------------------------------- filtros
  function sincronizarCampos() {
    FILTROS.forEach(k => {
      const c = $(CAMPOS[k]);
      if ((k === 'ini' || k === 'fim') && !st.filtros[k]) { /* mostra o período do servidor */ }
      else if (c.value !== st.filtros[k]) {
        if (c.tagName === 'SELECT' && st.filtros[k] && !Array.from(c.options).some(o => o.value === st.filtros[k])) c.appendChild(el('option', {value: st.filtros[k], texto: st.filtros[k]}));
        c.value = st.filtros[k];
      }
      const campo = c.closest('.campo');
      if (campo) campo.classList.toggle('ativo', !!st.filtros[k] && k !== 'ini' && k !== 'fim');
    });
    $('fSeg2').disabled = !st.filtros.seg1;
    if ($('busca').value !== st.busca) $('busca').value = st.busca;
    $('tamanho').value = String(st.tamanho);
    document.querySelectorAll('[data-atalho]').forEach(b => b.classList.toggle('ativo', atalhoAtivo(b.dataset.atalho)));
  }
  function atalhoAtivo(a) {
    const hoje = st.ultimo && st.ultimo.estado ? st.ultimo.estado.hoje : '';
    if (!hoje) return false;
    const ini = st.filtros.ini || hoje, fim = st.filtros.fim || ini;
    if (a === 'hoje') return ini === hoje && fim === hoje;
    if (a === 'ontem') return ini === somaDias(hoje, -1) && fim === somaDias(hoje, -1);
    if (a === '7') return ini === somaDias(hoje, -6) && fim === hoje;
    return false;
  }
  function desenharOpcoes(op) {
    const textoOpcao = o => o.k + (o.erros ? ' · ' + fmt(o.erros) + ' erro' + (o.erros === 1 ? '' : 's') : '');
    [['rota', 'fRota', 'Todas'], ['correto', 'fCorreto', 'Todos'], ['seg1', 'fSeg1', 'Todos'], ['seg2', 'fSeg2', st.filtros.seg1 ? 'Todos' : 'Escolha o 1º']].forEach(([k, id, todos]) => {
      const sel = $(id), lista = op[k] || [];
      if (document.activeElement === sel) return; // não mexe na lista aberta
      const assinatura = todos + '|' + JSON.stringify(lista) + '|' + st.filtros[k];
      if (st.assinaturaOpcoes[k] === assinatura) return;
      st.assinaturaOpcoes[k] = assinatura;
      const opcoes = [el('option', {value: '', texto: todos})].concat(lista.map(o => el('option', {value: o.k, texto: textoOpcao(o)})));
      if (st.filtros[k] && !lista.some(o => o.k === st.filtros[k])) opcoes.push(el('option', {value: st.filtros[k], texto: st.filtros[k] + ' · sem remessas'}));
      trocar(sel, opcoes);
      sel.value = st.filtros[k];
    });
    const assinaturaV = JSON.stringify(op.viagem || []);
    if (st.assinaturaOpcoes.viagem !== assinaturaV) {
      st.assinaturaOpcoes.viagem = assinaturaV;
      trocar($('listaViagens'), (op.viagem || []).map(o => el('option', {value: o.k, label: o.erros ? fmt(o.erros) + ' erro(s) · ' + fmt(o.n) + ' remessas' : fmt(o.n) + ' remessas'})));
    }
    $('fSeg2').disabled = !st.filtros.seg1;
  }
  function setFiltro(k, v) {
    const valor = String(v || '');
    st.filtros[k] = st.filtros[k] === valor ? '' : valor; // clicar de novo no mesmo tira o filtro
    if (k === 'seg1') st.filtros.seg2 = '';
    mudou();
  }
  function filtrarSegmento(chave) {
    const [s1, s2] = String(chave || '').split(',');
    if (st.filtros.seg1 === s1 && (st.filtros.seg2 || '') === (s2 || '')) { st.filtros.seg1 = ''; st.filtros.seg2 = ''; }
    else { st.filtros.seg1 = s1 || ''; st.filtros.seg2 = s2 || ''; }
    mudou();
  }

  // ------------------------------------------------------------------------------------------------- cartões
  function desenharKpis(k, g) {
    if (!k || !g) return;
    $('kErros').textContent = fmt(k.incorretas);
    $('kErrosSub').textContent = k.conferidas ? pct(k.taxa) + ' das remessas conferidas' : 'Nenhuma remessa conferida no período';
    const d = $('kDelta');
    if (k.anterior) {
      const dif = k.incorretas - k.anterior.incorretas;
      d.hidden = false;
      d.className = 'delta ' + (dif > 0 ? 'pior' : dif < 0 ? 'melhor' : 'igual');
      d.textContent = (dif > 0 ? '▲ +' : dif < 0 ? '▼ ' : '= ') + (dif !== 0 ? fmt(dif) + ' ' : '') + 'vs. ' + diaBr(k.anterior.dia) + ' (' + fmt(k.anterior.incorretas) + ' · ' + pct(k.anterior.taxa) + ')';
    } else d.hidden = true;
    $('kConferidas').textContent = fmt(k.conferidas);
    $('kConferidasSub').textContent = 'de ' + fmt(k.bipadas) + ' remessas bipadas no carregamento';
    $('kViagens').textContent = fmt(k.viagensComErro);
    $('kViagensSub').textContent = 'de ' + fmt(k.viagensConferidas) + ' viagens conferidas';
    const turnos = (g.turnos || []).slice().sort((a, b) => b.n - a.n), t = turnos[0];
    $('kTurno').textContent = t && t.n ? t.k : '–';
    $('kTurnoSub').textContent = t && t.n ? fmt(t.n) + ' erros · ' + pct(k.incorretas ? t.n / k.incorretas : 0) + ' do total' : 'Sem erros no período';
    $('cTurno').dataset.valor = t && t.n ? t.k : '';
    const dst = (g.destinos || [])[0];
    $('kDestino').textContent = dst ? dst.k : '–';
    $('kDestinoSub').textContent = dst ? fmt(dst.n) + ' remessas de outras rotas no caminhão' : 'Sem erros no período';
    $('cDestino').dataset.valor = dst ? dst.k : '';
    const seg = (g.segmentos || [])[0];
    $('kSegmento').textContent = seg ? seg.k : '–';
    $('kSegmentoSub').textContent = seg ? fmt(seg.n) + ' erros · deveria ir para ' + (seg.extra || '?') : 'Sem erros no período';
    $('cSegmento').dataset.valor = seg ? seg.k : '';
    const vg = (g.viagens || [])[0];
    $('kViagem').textContent = vg ? vg.k : '–';
    $('kViagemSub').textContent = vg ? (vg.extra ? vg.extra + ' · ' : '') + fmt(vg.n) + ' remessas na rota errada' : 'Sem erros no período';
    $('cViagem').dataset.valor = vg ? vg.k : '';
    const s = k.situacoes || {};
    $('kSemSeg').textContent = fmt(s.sem_segmento);
    $('kFora').textContent = fmt(s.fora_tabela);
    $('kAguardando').textContent = fmt(s.aguardando);
  }

  // ------------------------------------------------------------------------------------------------- gráficos
  function carregarChart() {
    if (window.Chart) return Promise.resolve(true);
    return CHART_URLS.reduce((anterior, url) => anterior.then(ok => ok || new Promise(fim => {
      const s = document.createElement('script');
      let feito = false;
      const acabar = v => { if (!feito) { feito = true; fim(v); } };
      s.src = url;
      s.async = true;
      s.onload = () => acabar(!!window.Chart);
      s.onerror = () => { s.remove(); acabar(false); };
      setTimeout(() => acabar(!!window.Chart), 10000);
      document.head.appendChild(s);
    })), Promise.resolve(false));
  }
  // Valor no fim de cada barra (rankings curtos: até 12 barras).
  const pluginValores = {
    id: 'valores',
    afterDatasetsDraw(chart) {
      if (chart.options.indexAxis !== 'y') return;
      const ctx = chart.ctx, meta = chart.getDatasetMeta(0), dados = chart.data.datasets[0].data;
      ctx.save();
      ctx.font = '600 11.5px ' + FONTE;
      ctx.fillStyle = COR.tinta;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      meta.data.forEach((barra, i) => { if (dados[i]) ctx.fillText(fmt(dados[i]), barra.x + 6, barra.y); });
      ctx.restore();
    }
  };
  // Total no meio da rosca.
  const pluginCentro = {
    id: 'centro',
    afterDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      if (!meta.data.length) return;
      const total = chart.data.datasets[0].data.reduce((a, b) => a + b, 0), x = meta.data[0].x, y = meta.data[0].y;
      const ctx = chart.ctx;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COR.tinta;
      ctx.font = '800 26px ' + FONTE;
      ctx.fillText(fmt(total), x, y - 8);
      ctx.fillStyle = COR.apagado;
      ctx.font = '600 11.5px ' + FONTE;
      ctx.fillText('na rota errada', x, y + 14);
      ctx.restore();
    }
  };
  function dadosGrafico(nome, g) {
    const lista = (g && g[nome]) || [];
    if (nome === 'viagens') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Rota: ' + o.extra : '', chave: o.k}));
    if (nome === 'segmentos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Deveria ir para: ' + o.extra : '', chave: o.k}));
    if (nome === 'turnos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total ? fmt(o.total) + ' remessas no turno · ' + pct(o.n / o.total) + ' com erro' : '', chave: o.k}));
    return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total && nome === 'destinos' ? 'de ' + fmt(o.total) + ' remessas no caminhão' : '', chave: o.k}));
  }
  function aoClicar(nome, chave) {
    if (!chave) return;
    const cfg = GRAFICOS[nome];
    if (cfg.filtro === 'segmento') filtrarSegmento(chave);
    else if (cfg.filtro) setFiltro(cfg.filtro, chave);
  }
  function opcoesChart(nome, itens) {
    const cfg = GRAFICOS[nome], total = itens.reduce((a, b) => a + b.valor, 0);
    const dica = {
      backgroundColor: '#1C1F26', titleFont: {family: FONTE, weight: '700'}, bodyFont: {family: FONTE}, padding: 10, cornerRadius: 8, displayColors: cfg.tipo === 'rosca',
      callbacks: {
        title: ctx => (ctx[0] && itens[ctx[0].dataIndex] ? itens[ctx[0].dataIndex].rotulo : ''),
        label: ctx => { const it = itens[ctx.dataIndex]; return it ? ' ' + fmt(it.valor) + ' remessa' + (it.valor === 1 ? '' : 's') + ' na rota errada' + (total ? ' (' + pct(it.valor / total) + ')' : '') : ''; },
        afterLabel: ctx => { const it = itens[ctx.dataIndex]; return it && it.extra ? ' ' + it.extra : ''; }
      }
    };
    const base = {
      responsive: true, maintainAspectRatio: false, animation: {duration: 250},
      onClick: (ev, elementos) => { if (elementos.length && itens[elementos[0].index]) aoClicar(nome, itens[elementos[0].index].chave); },
      onHover: (ev, elementos) => { if (ev.native && ev.native.target) ev.native.target.style.cursor = elementos.length && cfg.filtro ? 'pointer' : 'default'; },
      plugins: {legend: {display: false}, tooltip: dica}
    };
    if (cfg.tipo === 'rosca') return Object.assign(base, {cutout: '68%', layout: {padding: 6}});
    const eixoValor = {beginAtZero: true, grid: {color: COR.grade}, border: {display: false}, ticks: {color: COR.apagado, font: {family: FONTE, size: 11}, precision: 0}};
    const eixoNome = {grid: {display: false}, border: {color: COR.grade}, ticks: {color: COR.tinta, font: {family: FONTE, size: 11.5}, autoSkip: false,
      callback(v) { return corta(this.getLabelForValue(v), 24); }}};
    if (cfg.tipo === 'colunas') {
      return Object.assign(base, {scales: {x: Object.assign({}, eixoNome, {ticks: {color: COR.apagado, font: {family: FONTE, size: 10.5}, autoSkip: true, maxRotation: 0}}), y: eixoValor}});
    }
    return Object.assign(base, {indexAxis: 'y', layout: {padding: {right: 44}}, scales: {x: eixoValor, y: eixoNome}});
  }
  function desenharGraficos(g) {
    Object.keys(GRAFICOS).forEach(nome => {
      try { desenharGrafico(nome, dadosGrafico(nome, g)); }
      catch (e) { console.error('Gráfico ' + nome, e); }
    });
  }
  function desenharGrafico(nome, itens) {
    const cfg = GRAFICOS[nome], cartao = document.querySelector('[data-grafico="' + nome + '"]');
    if (!cartao) return;
    const area = cartao.querySelector('.grafico-area'), canvas = area.querySelector('canvas'), vazio = area.querySelector('.grafico-vazio');
    const total = itens.reduce((a, b) => a + b.valor, 0);
    vazio.hidden = total > 0;
    vazio.textContent = total > 0 ? '' : cfg.vazio;
    let lista = area.querySelector('.lista-barras');
    if (st.chartOk === true) {
      if (lista) lista.remove();
      canvas.hidden = total === 0;
      const cores = cfg.tipo === 'rosca' ? itens.map(i => COR[i.rotulo.toLowerCase()] || COR.vermelho) : COR.vermelho;
      const dataset = {data: itens.map(i => i.valor), backgroundColor: cores, hoverBackgroundColor: cfg.tipo === 'rosca' ? cores : COR.vermelhoEscuro,
        borderWidth: cfg.tipo === 'rosca' ? 2 : 0, borderColor: '#FFFFFF', borderRadius: cfg.tipo === 'rosca' ? 0 : 4, maxBarThickness: cfg.tipo === 'colunas' ? 22 : 18};
      let ch = st.graficos[nome];
      if (!ch) {
        ch = new window.Chart(canvas.getContext('2d'), {type: cfg.tipo === 'rosca' ? 'doughnut' : 'bar', data: {labels: itens.map(i => i.rotulo), datasets: [dataset]},
          options: opcoesChart(nome, itens), plugins: cfg.tipo === 'rosca' ? [pluginCentro] : [pluginValores]});
        st.graficos[nome] = ch;
      } else {
        ch.data.labels = itens.map(i => i.rotulo);
        ch.data.datasets[0] = dataset;
        ch.options = opcoesChart(nome, itens);
        ch.update('none');
      }
    } else {
      // Sem Chart.js (ainda carregando ou sem internet): lista de barras em HTML.
      canvas.hidden = true;
      if (!lista) { lista = el('div', {classe: 'lista-barras'}); area.appendChild(lista); }
      const max = Math.max(1, ...itens.map(i => i.valor));
      trocar(lista, total ? itens.filter(i => i.valor > 0).map(i => el('button', {type: 'button', title: i.rotulo + ': ' + fmt(i.valor) + (i.extra ? ' · ' + i.extra : ''),
        onclick: () => aoClicar(nome, i.chave)}, [
        el('span', {texto: i.rotulo}),
        el('span', {classe: 'barra', style: 'width:' + Math.round(100 * i.valor / max) + '%;' + (cfg.tipo === 'rosca' ? 'background:' + (COR[i.rotulo.toLowerCase()] || COR.vermelho) : '')}),
        el('b', {classe: 'num', texto: fmt(i.valor)})
      ])) : []);
    }
    if (cfg.tipo === 'rosca') {
      const leg = cartao.querySelector('.legenda');
      trocar(leg, itens.map(i => el('button', {type: 'button', onclick: () => aoClicar(nome, i.chave), title: 'Filtrar ' + i.rotulo}, [
        el('i', {style: 'background:' + (COR[i.rotulo.toLowerCase()] || COR.vermelho)}),
        el('span', {texto: i.rotulo}), el('b', {texto: fmt(i.valor)}), el('span', {classe: 'apagado', texto: total ? '(' + pct(i.valor / total) + ')' : ''})
      ])));
    }
    desenharMiniTabela(cartao, nome, itens);
  }
  function desenharMiniTabela(cartao, nome, itens) {
    let caixa = cartao.querySelector('.mini');
    if (!st.verTabela[nome]) { if (caixa) caixa.remove(); return; }
    if (!caixa) { caixa = el('div', {classe: 'mini'}); cartao.appendChild(caixa); }
    const total = itens.reduce((a, b) => a + b.valor, 0);
    trocar(caixa, [el('table', {classe: 'tabela-mini'}, [
      el('thead', null, [el('tr', null, [el('th', {texto: 'Item'}), el('th', {classe: 'num', texto: 'Remessas'}), el('th', {classe: 'num', texto: '%'}), el('th', {texto: 'Detalhe'})])]),
      el('tbody', null, itens.filter(i => i.valor > 0).map(i => el('tr', null, [el('td', {texto: i.rotulo}), el('td', {classe: 'num', texto: fmt(i.valor)}),
        el('td', {classe: 'num', texto: total ? pct(i.valor / total) : ''}), el('td', {texto: i.extra || ''})])))
    ])]);
  }

  // ------------------------------------------------------------------------------------------------- tabela
  function montarCabecalho() {
    trocar($('tabelaCabecalho'), COLUNAS.map(c => el('th', {scope: 'col', 'data-col': c.k}, [
      c.ord ? el('button', {type: 'button', texto: c.t, title: 'Ordenar por ' + c.t, onclick: () => {
        if (st.ordem === c.ord) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
        else { st.ordem = c.ord; st.dir = c.ord === 'horario' || c.ord === 'dia' ? 'desc' : 'asc'; }
        mudou();
      }}) : el('button', {type: 'button', texto: c.t, tabindex: '-1', disabled: true})
    ])));
  }
  function desenharTabela(t, situacoes) {
    if (!t) return;
    const s = situacoes || {};
    const totalTodas = Object.keys(s).reduce((a, k) => a + (s[k] || 0), 0);
    trocar($('situacoes'), SITUACOES.filter(([k]) => k !== 'sem_rota' || s.sem_rota || st.situacao === 'sem_rota').map(([k, nome]) => el('button', {
      type: 'button', classe: 'chip' + (st.situacao === k ? ' ativo' : ''), 'aria-pressed': st.situacao === k ? 'true' : 'false',
      onclick: () => { st.situacao = k; mudou(); }}, [nome, el('b', {texto: fmt(k === 'todas' ? totalTodas : s[k])})])));
    document.querySelectorAll('#tabelaCabecalho th').forEach(th => {
      const c = COLUNAS.find(x => x.k === th.dataset.col);
      th.setAttribute('aria-sort', c && c.ord && c.ord === st.ordem ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    const corpo = $('tabelaCorpo');
    trocar(corpo, t.linhas.map(l => el('tr', null, COLUNAS.map(c => {
      if (c.selo) return el('td', {title: l.detalhe || l.situacaoNome}, [el('span', {classe: 'selo ' + l.situacao, texto: l.situacaoNome})]);
      const v = c.k === 'dia' ? diaBr(l.dia) : l[c.k];
      const classe = c.cls || (c.erro && l.situacao === 'incorreta' ? 'vermelho' : '');
      return el('td', {classe: classe || null, title: v === '' || v === undefined || v === null ? null : String(v), texto: v === undefined || v === null || v === '' ? '–' : String(v)});
    }))));
    const vazia = $('tabelaVazia');
    vazia.hidden = t.linhas.length > 0;
    const nomeSit = (SITUACOES.find(x => x[0] === st.situacao) || ['', ''])[1];
    vazia.textContent = t.linhas.length ? '' : st.situacao === 'incorreta' && !st.busca ? 'Nenhuma remessa na rota errada no período com esses filtros.'
      : 'Nenhuma remessa' + (st.situacao !== 'todas' ? ' com a situação "' + nomeSit + '"' : '') + (st.busca ? ' para "' + st.busca + '"' : '') + '.';
    const ini = t.total ? (t.pagina - 1) * (st.tamanho) + 1 : 0, fim = Math.min(t.total, t.pagina * st.tamanho);
    $('paginaTexto').textContent = t.total ? 'Mostrando ' + fmt(ini) + '–' + fmt(fim) + ' de ' + fmt(t.total) + ' remessas · página ' + fmt(t.pagina) + ' de ' + fmt(t.paginas) : 'Nenhuma remessa';
    $('tabelaInfo').textContent = nomeSit + (st.busca ? ' · busca "' + st.busca + '"' : '') + ' · clique no cabeçalho para ordenar';
    $('pgPrimeira').disabled = $('pgAnterior').disabled = t.pagina <= 1;
    $('pgProxima').disabled = $('pgUltima').disabled = t.pagina >= t.paginas;
    $('pgUltima').dataset.ultima = String(t.paginas);
  }

  // ------------------------------------------------------------------------------------------------- ações
  async function atualizarAgora() {
    $('btnAtualizar').disabled = true;
    try {
      const j = await pedirJson('api/atualizar', {method: 'POST', json: {}});
      st.aviso = j.ok ? '' : (j.erro || 'Não consegui pedir a busca.');
      marcarSync('rodando', j.msg || 'Buscando no JMS…');
    } catch (e) { st.aviso = 'Não consegui pedir a busca: ' + e.message; }
    setTimeout(carregar, 800);
  }
  async function buscarDias(dias) {
    const ordenados = dias.slice().sort();
    try {
      const j = await pedirJson('api/buscar', {method: 'POST', json: {ini: ordenados[0], fim: ordenados[ordenados.length - 1]}});
      st.aviso = j.ok ? j.msg : (j.erro || 'Não consegui pedir a busca.');
    } catch (e) { st.aviso = 'Não consegui pedir a busca: ' + e.message; }
    st.assinaturaAlertas = '';
    setTimeout(carregar, 800);
    setTimeout(() => { st.aviso = ''; st.assinaturaAlertas = ''; }, 20000);
  }
  function exportar() {
    const p = parametros(true);
    if (!st.filtros.ini && st.ultimo && st.ultimo.f) { p.set('ini', st.ultimo.f.ini); p.set('fim', st.ultimo.f.fim); }
    const a = el('a', {href: 'api/exportar?' + p.toString(), download: ''});
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function atalho(tipo) {
    const hoje = st.ultimo && st.ultimo.estado ? st.ultimo.estado.hoje : '';
    if (!hoje) return;
    if (tipo === 'hoje') { st.filtros.ini = ''; st.filtros.fim = ''; }
    else if (tipo === 'ontem') { st.filtros.ini = st.filtros.fim = somaDias(hoje, -1); }
    else if (tipo === '7') { st.filtros.ini = somaDias(hoje, -6); st.filtros.fim = hoje; }
    mudou();
  }
  function limpar() {
    FILTROS.forEach(k => { st.filtros[k] = ''; });
    st.busca = '';
    st.situacao = 'incorreta';
    st.ordem = '';
    mudou();
  }

  // ------------------------------------------------------------------------------------------------- diálogos
  function abrir(dlg) {
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute('open', '');
  }
  function fechar(dlg) { if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open'); }
  async function abrirConfig() {
    abrir($('dlgConfig'));
    $('cfgResultado').textContent = '';
    $('cfgFonte').textContent = 'carregando…';
    try {
      const j = await pedirJson('api/config');
      const fonte = {app: 'usando o AuthToken salvo neste app', dashmaster: 'usando o AuthToken do DashMaster deste computador', variavel: 'usando o AuthToken da variável RRE_TOKEN'};
      $('cfgFonte').textContent = fonte[j.token.fonte] || 'nenhum AuthToken: cole abaixo';
      $('cfgSoLocal').hidden = !!j.local;
      $('cfgForm').hidden = !j.local;
      $('cfgApagar').hidden = !j.token.proprio;
      $('cfgDias').textContent = j.diasGravados && j.diasGravados.length ? j.diasGravados.map(diaBr).join(', ') : 'nenhum ainda';
      $('cfgRegistroBloco').hidden = !j.local;
      $('cfgRegistro').textContent = (j.registro || []).join('\n');
      const pre = $('cfgRegistro');
      pre.scrollTop = pre.scrollHeight;
    } catch (e) { $('cfgFonte').textContent = 'não consegui ler (' + e.message + ')'; }
  }
  async function salvarToken() {
    const token = $('cfgToken').value.trim(), res = $('cfgResultado');
    if (!token) { res.className = 'resultado erro'; res.textContent = 'Cole o AuthToken primeiro.'; return; }
    $('cfgSalvar').disabled = true;
    res.className = 'resultado';
    res.textContent = 'Salvando e testando no JMS…';
    try {
      const j = await pedirJson('api/token', {method: 'POST', json: {token}});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? j.msg : j.erro;
      if (j.ok || j.salvo) $('cfgToken').value = '';
      if (j.ok) setTimeout(carregar, 600);
      abrirConfigSilencioso();
    } catch (e) { res.className = 'resultado erro'; res.textContent = e.message; }
    finally { $('cfgSalvar').disabled = false; }
  }
  async function abrirConfigSilencioso() {
    try {
      const j = await pedirJson('api/config');
      const fonte = {app: 'usando o AuthToken salvo neste app', dashmaster: 'usando o AuthToken do DashMaster deste computador', variavel: 'usando o AuthToken da variável RRE_TOKEN'};
      $('cfgFonte').textContent = fonte[j.token.fonte] || 'nenhum AuthToken: cole abaixo';
      $('cfgApagar').hidden = !j.token.proprio;
      $('cfgRegistro').textContent = (j.registro || []).join('\n');
    } catch (e) { /* fica como está */ }
  }
  async function apagarToken() {
    if (!window.confirm('Apagar o AuthToken salvo neste app? (Se o DashMaster deste computador tiver um, o app passa a usar o dele.)')) return;
    const res = $('cfgResultado');
    try {
      const j = await pedirJson('api/token', {method: 'DELETE'});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? 'AuthToken apagado.' : j.erro;
      abrirConfigSilencioso();
    } catch (e) { res.className = 'resultado erro'; res.textContent = e.message; }
  }
  async function abrirRotas() {
    abrir($('dlgRotas'));
    $('rotasInfo').textContent = 'Carregando…';
    try {
      const j = await pedirJson('api/rotas');
      const at = j.atualizacao || {};
      $('rotasInfo').textContent = (j.erro ? 'Atenção: ' + j.erro + ' · ' : '') + 'Troncal: ' + (at.troncal || '?') + ' · Secundária: ' + (at.secundaria || '?') +
        ' · Conferidos com o 2º segmento: ' + (j.duplos || []).join(', ') + '. Para mudar, edite o arquivo rotas.json na pasta do app (o painel lê de novo sozinho).';
      const codigos = lista => lista.map(c => el('code', {texto: c}));
      trocar($('rotasCorpo'), (j.rotas || []).map(r => el('tr', null, [
        el('td', {texto: r.linha}), el('td', {texto: r.docas || '–'}), el('td', {texto: r.esteira || '–'}), el('td', {classe: 'forte', texto: r.nome}),
        el('td', null, r.primeiro.length ? codigos(r.primeiro) : ['–']),
        el('td', null, r.segundo.length ? r.segundo.map(s => el('div', null, [el('b', {texto: s.c1 + ': '})].concat(codigos(s.c2)))) : ['–']),
        el('td', {texto: r.obs || ''})
      ])));
    } catch (e) { $('rotasInfo').textContent = 'Não consegui ler a tabela: ' + e.message; }
  }
  let senhaAberta = false;
  function pedirSenha() {
    if (senhaAberta) return;
    senhaAberta = true;
    $('senhaErro').textContent = '';
    abrir($('dlgSenha'));
    setTimeout(() => $('senha').focus(), 50);
  }
  async function entrar(ev) {
    ev.preventDefault();
    try {
      const r = await fetch('api/entrar', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({senha: $('senha').value})});
      if (r.ok) { senhaAberta = false; fechar($('dlgSenha')); $('senha').value = ''; carregar(); }
      else $('senhaErro').textContent = 'Senha errada.';
    } catch (e) { $('senhaErro').textContent = 'Sem conexão com o painel.'; }
  }

  // ------------------------------------------------------------------------------------------------- eventos
  function ligar() {
    FILTROS.forEach(k => {
      const c = $(CAMPOS[k]);
      c.addEventListener('change', () => {
        let v = c.value.trim();
        if (k === 'viagem') v = v.toUpperCase();
        if ((k === 'ini' || k === 'fim') && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        st.filtros[k] = v;
        if (k === 'seg1') st.filtros.seg2 = '';
        // Período sempre válido: a outra data acompanha (a que está na tela, se ainda não foi escolhida).
        if (k === 'ini' && v) { const f = st.filtros.fim || $('fFim').value; st.filtros.fim = f && f >= v ? f : v; }
        if (k === 'fim' && v) { const i = st.filtros.ini || $('fIni').value; st.filtros.ini = i && i <= v ? i : v; }
        mudou();
      });
    });
    $('fViagem').addEventListener('keydown', ev => { if (ev.key === 'Enter') $('fViagem').dispatchEvent(new Event('change')); });
    document.querySelectorAll('[data-atalho]').forEach(b => b.addEventListener('click', () => atalho(b.dataset.atalho)));
    $('btnLimpar').addEventListener('click', limpar);
    $('btnAtualizar').addEventListener('click', atualizarAgora);
    $('btnConfig').addEventListener('click', abrirConfig);
    $('btnRotas').addEventListener('click', abrirRotas);
    $('btnExportar').addEventListener('click', exportar);
    $('busca').addEventListener('input', () => {
      clearTimeout(atrasoBusca);
      atrasoBusca = setTimeout(() => { st.busca = $('busca').value.trim(); mudou(); }, 400);
    });
    $('tamanho').addEventListener('change', () => { st.tamanho = Number($('tamanho').value) || 50; mudou(); });
    $('pgPrimeira').addEventListener('click', () => { st.pagina = 1; mudou(false); });
    $('pgAnterior').addEventListener('click', () => { st.pagina = Math.max(1, st.pagina - 1); mudou(false); });
    $('pgProxima').addEventListener('click', () => { st.pagina += 1; mudou(false); });
    $('pgUltima').addEventListener('click', () => { st.pagina = Number($('pgUltima').dataset.ultima) || st.pagina; mudou(false); });
    $('cTurno').addEventListener('click', () => { if ($('cTurno').dataset.valor) setFiltro('turno', $('cTurno').dataset.valor); });
    $('cDestino').addEventListener('click', () => { if ($('cDestino').dataset.valor) setFiltro('rota', $('cDestino').dataset.valor); });
    $('cSegmento').addEventListener('click', () => { if ($('cSegmento').dataset.valor) filtrarSegmento($('cSegmento').dataset.valor); });
    $('cViagem').addEventListener('click', () => { if ($('cViagem').dataset.valor) setFiltro('viagem', $('cViagem').dataset.valor); });
    document.querySelectorAll('[data-ver-tabela]').forEach(b => b.addEventListener('click', () => {
      const nome = b.closest('[data-grafico]').dataset.grafico;
      st.verTabela[nome] = !st.verTabela[nome];
      b.textContent = st.verTabela[nome] ? 'Esconder tabela' : 'Tabela';
      if (st.ultimo && st.ultimo.graficos) desenharGrafico(nome, dadosGrafico(nome, st.ultimo.graficos));
    }));
    document.querySelectorAll('dialog [data-fechar]').forEach(b => b.addEventListener('click', () => fechar(b.closest('dialog'))));
    $('dlgSenha').addEventListener('cancel', ev => ev.preventDefault());
    $('formSenha').addEventListener('submit', entrar);
    $('cfgSalvar').addEventListener('click', salvarToken);
    $('cfgApagar').addEventListener('click', apagarToken);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(st.timer);
      else if (Date.now() - st.carregadoEm > 10000) carregar();
      else agendar();
    });
    window.addEventListener('hashchange', () => {
      const antes = parametros().toString();
      lerHash();
      if (parametros().toString() !== antes) { sincronizarCampos(); carregar(); }
    });
  }

  function iniciar() {
    lerHash();
    montarCabecalho();
    ligar();
    sincronizarCampos();
    carregarChart().then(ok => {
      st.chartOk = ok;
      if (st.ultimo && st.ultimo.graficos) desenharGraficos(st.ultimo.graficos);
      desenharAlertas(st.ultimo);
    });
    carregar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
