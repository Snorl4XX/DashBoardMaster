/* =====================================================================================================================
   J&T · Conferência de remessas na rota errada · SP GRU — tela (dashboard.js)
   - Envio: ID de viagem + rota + remessas (texto ou planilha) → /api/conferir. O resultado aparece na hora e vai se
     completando enquanto o servidor consulta o JMS (a cada 2,5 s).
   - Histórico: /api/painel (o servidor já confere e soma tudo): filtros, cartões, gráficos (Chart.js), envios e remessas.
   - Um pedido por vez (o anterior é cancelado); resposta atrasada é descartada; para quando a aba fica escondida.
   - Gráficos criados uma vez e só atualizados (sem vazar memória). Sem internet para o Chart.js: listas no lugar.
   - Todo texto vindo do JMS ou da lista entra com textContent (nada de HTML montado com dados).
   - V2.3 (pedidos "Deixa no padrão do designer do dash principal", "uma aba separada de dashboard que mostre os dados, quero
     gráficos e filtros" e "salve cada análise feita"): menu lateral com as abas Conferir remessas e Dashboard, tema claro/escuro,
     cartões e gráficos no padrão do DashMaster e a lista de Análises salvas (/api/analises).
   ===================================================================================================================== */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const NF = new Intl.NumberFormat('pt-BR');
  const PF = new Intl.NumberFormat('pt-BR', {style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1});
  const FONTE = '"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const CHART_URLS = ['https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.js', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js'];
  const NAO_INFORMADO = 'Não informado';
  const REMESSA_RE = /(?:^|[^A-Z0-9])([A-Z]{0,4}\d{8,20})(?:-\d{1,4})?(?=$|[^A-Z0-9])/gi;
  const FILTROS = ['ini', 'fim', 'linha', 'rota', 'correto', 'seg1', 'seg2', 'viagem', 'login', 'turno', 'envio'];
  const CAMPOS = {ini: 'fIni', fim: 'fFim', linha: 'fLinha', rota: 'fRota', correto: 'fCorreto', seg1: 'fSeg1', seg2: 'fSeg2', viagem: 'fViagem', login: 'fLogin', turno: 'fTurno'};
  const SITUACOES = [['incorreta', 'Rota errada'], ['correta', 'Rota certa'], ['fora_tabela', 'Código fora da tabela'], ['sem_segmento', 'Sem 3 Segmentos'],
    ['aguardando', 'Aguardando consulta'], ['sem_rota', 'Rota fora da tabela'], ['todas', 'Todas']];
  const ESTADOS = {aguardando: 'Na fila', consultando: 'Consultando o JMS…', importacao: 'Esperando o resultado do JMS', pronto: 'Conferido', erro: 'Parou'};
  const COLUNAS = [
    {k: 'remessa', t: 'Remessa', ord: 'remessa', cls: 'forte'},
    {k: 'situacao', t: 'Situação', ord: 'situacao', selo: true},
    {k: 'envio', t: 'Análise nº', ord: 'envio'},
    {k: 'viagem', t: 'ID de viagem', ord: 'viagem'},
    {k: 'rota', t: 'Rota do ID', ord: 'rota'},
    {k: 'destinoCorreto', t: 'Destino correto', ord: 'destinoCorreto', erro: true},
    {k: 'docaCorreta', t: 'Doca correta', erro: true},
    {k: 'codigo', t: '3 Segmentos', ord: 'codigo'},
    {k: 'segmento', t: 'Segmento conferido', ord: 'segmento'},
    {k: 'login', t: 'Quem bipou', ord: 'login', dica: 'loginFonte'},
    {k: 'turno', t: 'Turno', ord: 'turno', dica: 'turnoFonte'},
    {k: 'horario', t: 'Tempo de digitalização', ord: 'horario'},
    {k: 'saca', t: 'Saca (nº do lote)', ord: 'saca'},
    {k: 'proxima', t: 'Próxima parada', ord: 'proxima'},
    {k: 'destinoRemessa', t: 'Unidade de destino da remessa'},
    {k: 'linha', t: 'Linha'},
    {k: 'doca', t: 'Doca do ID'},
    {k: 'enviadoEm', t: 'Enviado em', ord: 'dia'}
  ];
  // V2.3: a ordem é a da tela (o por dia ocupa a linha inteira; os outros, dois por linha em telas largas).
  const GRAFICOS = {
    dias: {tipo: 'colunas', filtro: 'dia', full: true, ico: 'i-calendar', titulo: 'Rota errada por dia',
      sub: 'Remessas na rota errada em cada dia do período · clique na coluna para ver só o dia', vazio: 'Nenhuma remessa conferida no período.'},
    turnos: {tipo: 'rosca', filtro: 'turno', ico: 'i-clock', titulo: 'Erros por turno',
      sub: 'T1 06h–14h · T2 14h–22h · T3 22h–06h · pelo tempo do bipe (sem ele, pelo horário da análise)', vazio: 'Nenhuma remessa na rota errada com esses filtros.'},
    logins: {tipo: 'barras', filtro: 'login', ico: 'i-user', titulo: 'Quem fez mais erros',
      sub: 'Remessas na rota errada por quem bipou (Digitalizado por)', vazio: 'Nenhuma remessa na rota errada com esses filtros.'},
    destinos: {tipo: 'barras', filtro: 'rota', ico: 'i-route', titulo: 'Rotas com mais erros', sub: 'Rota do ID que levou remessas de outra rota', vazio: 'Nenhuma rota com erro.'},
    segmentos: {tipo: 'barras', filtro: 'segmento', ico: 'i-layers', titulo: 'Segmentos com mais erros',
      sub: 'Segmento conferido (GRU, SP, SBN, MOO com o 2º segmento)', vazio: 'Nenhum segmento com erro.'},
    viagens: {tipo: 'barras', filtro: 'viagem', ico: 'i-truck', titulo: 'IDs de viagem mais afetados', sub: 'Remessas na rota errada por ID de viagem', vazio: 'Nenhum ID com erro.'},
    corretos: {tipo: 'barras', filtro: 'correto', ico: 'i-pin', titulo: 'Para onde deveriam ir', sub: 'Destino correto das remessas na rota errada', vazio: 'Nenhuma remessa na rota errada.'}
  };
  const ABAS = {
    conferir: {eyebrow: 'Conferir remessas', titulo: 'Conferir remessas',
      sub: 'ID de viagem + rota + remessas → 3 Segmentos do JMS → tabela de rotas do SC. Cada análise fica salva em Análises salvas.'},
    dashboard: {eyebrow: 'Dashboard', titulo: 'Dashboard da rota errada', sub: 'As análises salvas em números: filtros, cartões, gráficos e tabelas.'}
  };

  const st = {
    filtros: {ini: '', fim: '', linha: '', rota: '', correto: '', seg1: '', seg2: '', viagem: '', login: '', turno: '', envio: ''},
    situacao: 'incorreta', busca: '', ordem: '', dir: 'desc', pagina: 1, tamanho: 50,
    ultimo: null, seq: 0, controle: null, timer: null, carregadoEm: 0, falhaRede: '', aviso: '',
    envioAtual: null, envio: null, seqEnvio: 0, controleEnvio: null, enviando: false,
    chartOk: null, graficos: {}, verTabela: {}, assinaturaAlertas: '', assinaturaOpcoes: {}, rotasCarregadas: false,
    aba: 'conferir', analises: {dias: '7', busca: '', seq: 0, dados: null, carregadoEm: 0}
  };

  // ------------------------------------------------------------------------------------------------- utilidades
  const fmt = n => NF.format(Number(n) || 0);
  const pct = n => PF.format(Number(n) || 0);
  function hora(ms) {
    if (!ms) return '';
    try { return new Date(ms).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo'}); }
    catch (e) { return new Date(ms).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}); }
  }
  function diaBr(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) : String(d || ''); }
  function dataHoraBr(t) { return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(t || '') ? diaBr(t) + ' ' + t.slice(11, 16) : String(t || ''); }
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
  function guardar(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } }
  function lembrar(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  async function pedirJson(url, opcoes) {
    const o = Object.assign({cache: 'no-store', headers: {Accept: 'application/json'}}, opcoes || {});
    if (o.json !== undefined) { o.method = o.method || 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.json); delete o.json; }
    const r = await fetch(url, o);
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (r.status === 401 && j && j.senha) { pedirSenha(); throw new Error('Digite a senha do painel.'); }
    if (!j) throw new Error('Resposta inválida do servidor (HTTP ' + r.status + ').');
    j.status = r.status;
    if (!r.ok && !j.erro) j.erro = 'HTTP ' + r.status;
    return j;
  }
  function alerta(tipo, textoAlerta, filhos) {
    return el('div', {classe: 'alerta ' + tipo, role: tipo === 'erro' ? 'alert' : null}, [
      el('span', {classe: 'icone', 'aria-hidden': 'true', texto: tipo === 'info' ? 'i' : '!'}),
      el('div', {classe: 'alerta-texto'}, [el('strong', {texto: textoAlerta})].concat(filhos || []))
    ]);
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
    const aba = p.get('aba');
    if (aba && ABAS[aba]) st.aba = aba;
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
    const pp = parametros();
    if (st.aba !== 'conferir') pp.set('aba', st.aba);
    const h = pp.toString();
    try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch (e) { /* navegador antigo */ }
  }

  // ------------------------------------------------------------------------------------------------- ciclo de atualização
  let emCiclo = null;
  function ciclo() {
    clearTimeout(st.timer);
    const analises = st.aba === 'conferir' || !st.analises.dados ? carregarAnalises() : null;
    const atual = Promise.all([carregar(), st.envioAtual ? carregarEnvio() : null, analises]).catch(() => {}).finally(() => {
      if (emCiclo === atual) { emCiclo = null; agendar(); }
    });
    emCiclo = atual;
    return atual;
  }
  function ocupado() {
    const e = st.ultimo && st.ultimo.estado, env = st.envio && st.envio.envio;
    return !!(e && (e.rodando || (e.fila && e.fila.length))) || !!(env && (env.estado === 'aguardando' || env.estado === 'consultando'));
  }
  function agendar() {
    clearTimeout(st.timer);
    if (document.hidden) return;
    const env = st.envio && st.envio.envio, esperandoCentral = env && env.estado === 'importacao';
    st.timer = setTimeout(ciclo, st.falhaRede ? 15000 : ocupado() ? 2500 : esperandoCentral ? 5000 : 30000);
  }
  async function carregar() {
    const seq = ++st.seq;
    if (st.controle) st.controle.abort();
    const ctl = new AbortController();
    st.controle = ctl;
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
      if (seq !== st.seq) return;
      st.falhaRede = e && e.name === 'AbortError' ? 'O servidor do painel demorou para responder. Tentando de novo…'
        : 'Sem conexão com o servidor do painel (' + (e && e.message || e) + '). Confira se a janela preta do app está aberta.';
      marcarSync('erro', st.falhaRede);
      desenharAlertas(st.ultimo);
    } finally {
      clearTimeout(limite);
      if (seq === st.seq) st.controle = null;
    }
  }
  function mudou(volta) {
    st.pagina = volta === false ? st.pagina : 1;
    salvarHash();
    sincronizarCampos();
    ciclo();
  }

  // ------------------------------------------------------------------------------------------------- desenho geral
  function desenhar(j) {
    st.ultimo = j;
    desenharSync(j.estado);
    if (j.semTabela) { desenharAlertas(j); return; }
    if (j.f) {
      st.pagina = j.f.pagina || 1;
      if (j.f.aviso && st.filtros.ini && st.filtros.ini !== j.f.ini) { st.filtros.ini = j.f.ini; salvarHash(); }
      if (!st.filtros.ini || j.f.aviso) $('fIni').value = j.f.ini;
      if (!st.filtros.fim) $('fFim').value = j.f.fim;
      $('fIni').max = j.estado.hoje;
      $('fFim').max = j.estado.hoje;
    }
    desenharOpcoes(j.opcoes || {});
    desenharKpis(j.kpis, j.graficos);
    desenharGraficos(j.graficos);
    desenharEnvios(j.envios || []);
    desenharTabela(j.tabela, j.kpis && j.kpis.situacoes);
    desenharAlertas(j);
    sincronizarCampos();
    const periodo = j.f ? (j.f.ini === j.f.fim ? diaBr(j.f.ini) : diaBr(j.f.ini) + ' a ' + diaBr(j.f.fim)) : '';
    $('historicoInfo').textContent = periodo + ' · ' + fmt(j.kpis.envios) + ' análise(s) · ' + fmt(j.kpis.remessas) + ' remessas';
    $('rodape').textContent = 'Conferência de remessas na rota errada · versão ' + j.estado.versao;
    $('navErros').textContent = j.kpis.incorretas ? fmt(j.kpis.incorretas) : '';
    $('navErros').title = fmt(j.kpis.incorretas) + ' remessa(s) na rota errada · ' + periodo;
  }
  function marcarSync(tipo, textoSync) {
    $('syncPonto').className = 'sync-dot ' + (tipo || '');
    $('syncTexto').textContent = textoSync;
    $('syncTexto').title = textoSync;
  }
  function desenharSync(e) {
    if (!e) return;
    const barra = $('progresso');
    if (e.rodando) {
      marcarSync('rodando', e.etapa || 'Consultando o JMS…');
      const p = e.progresso;
      barra.hidden = false;
      $('progressoBarra').style.width = p && p.total ? Math.max(3, Math.round(100 * p.feito / p.total)) + '%' : '8%';
    } else {
      barra.hidden = true;
      if (e.auth) marcarSync('erro', 'Sem acesso ao JMS: AuthToken vencido ou ausente');
      else if (e.pausaAte) marcarSync('erro', 'JMS bloqueou as consultas: pausado até ' + hora(e.pausaAte));
      else if (e.ultimo) marcarSync(e.ultimo.ok ? 'ok' : 'erro', (e.ultimo.ok ? 'Pronto para conferir' : 'O último envio parou') + ' · envio nº ' + e.ultimo.n + ' às ' + hora(e.ultimo.quando));
      else marcarSync(e.token ? 'ok' : '', e.token ? 'Pronto para conferir' : 'Falta o AuthToken do JMS (Configurações)');
    }
  }

  // ------------------------------------------------------------------------------------------------- alertas
  function desenharAlertas(j) {
    const lista = [], e = j && j.estado;
    if (st.falhaRede) lista.push({tipo: 'erro', texto: st.falhaRede});
    if (st.aviso) lista.push({tipo: 'info', texto: st.aviso});
    if (j && j.semTabela) lista.push({tipo: 'erro', texto: 'Sem tabela de rotas: ' + (e && e.rotas && e.rotas.erro || 'confira o arquivo rotas.json na pasta do app.')});
    if (e) {
      if (e.auth) lista.push({tipo: 'erro', texto: e.authMsg || 'AuthToken do JMS vencido ou ausente.', acoes: [{rotulo: 'Abrir Configurações', acao: abrirConfig}],
        extra: 'Os envios ficam guardados e são conferidos assim que o AuthToken entrar.'});
      if (e.pausaAte) lista.push({tipo: 'aviso', texto: 'O JMS bloqueou as consultas (muitas seguidas). Tente de novo depois das ' + hora(e.pausaAte) + '.'});
      if (e.rotas && e.rotas.erro && !(j && j.semTabela)) lista.push({tipo: 'erro', texto: e.rotas.erro});
      if (e.rotas && e.rotas.avisos && e.rotas.avisos.length) lista.push({tipo: 'aviso', texto: 'Tabela de rotas: ' + e.rotas.avisos.length + ' aviso(s).', detalhes: e.rotas.avisos});
      (e.avisosConfig || []).forEach(a => lista.push({tipo: 'aviso', texto: a}));
    }
    if (j && j.f && j.f.aviso) lista.push({tipo: 'info', texto: j.f.aviso});
    if (j && j.tabela && j.tabela.aviso) lista.push({tipo: 'info', texto: j.tabela.aviso});
    if (st.chartOk === false) lista.push({tipo: 'aviso', texto: 'A biblioteca de gráficos (Chart.js) não carregou (sem acesso à internet?): os gráficos aparecem como listas.'});
    const assinatura = JSON.stringify(lista.map(a => [a.tipo, a.texto, a.detalhes || [], (a.acoes || []).map(x => x.rotulo)]));
    if (assinatura === st.assinaturaAlertas) return;
    st.assinaturaAlertas = assinatura;
    trocar($('alertas'), lista.map(a => {
      const caixa = alerta(a.tipo, a.texto, [
        a.extra ? el('div', {texto: a.extra}) : null,
        a.detalhes && a.detalhes.length ? el('details', null, [el('summary', {texto: 'Ver detalhes'}), el('ul', null, a.detalhes.slice(0, 40).map(d => el('li', {texto: d})))]) : null
      ]);
      if (a.acoes) caixa.appendChild(el('div', {classe: 'alerta-acoes'}, a.acoes.map(x => el('button', {type: 'button', classe: 'btn btn-light btn-sm', texto: x.rotulo, onclick: x.acao}))));
      return caixa;
    }));
  }

  // ------------------------------------------------------------------------------------------------- envio (conferir remessas)
  async function carregarRotas() {
    try {
      const j = await pedirJson('api/rotas');
      const sel = $('eRota'), antes = sel.value || (lembrar('rre_ultimo') || {}).rota || '';
      const grupos = {};
      (j.rotas || []).forEach(r => { (grupos[r.linha || 'Outras'] = grupos[r.linha || 'Outras'] || []).push(r); });
      const opcoesRota = [el('option', {value: '', texto: 'Escolha a rota do ID…'})];
      Object.keys(grupos).forEach(g => opcoesRota.push(el('optgroup', {label: g}, grupos[g].map(r => el('option', {value: r.nome,
        texto: r.nome + (r.docas ? ' · doca ' + r.docas : '')})))));
      trocar(sel, opcoesRota);
      if (antes && (j.rotas || []).some(r => r.nome === antes)) sel.value = antes;
      st.rotasCarregadas = true;
    } catch (e) {
      trocar($('eRota'), [el('option', {value: '', texto: 'Não consegui ler a tabela de rotas'})]);
      setTimeout(carregarRotas, 10000);
    }
  }
  let atrasoContagem = null;
  function contarColadas() {
    const arq = $('eArquivo').files && $('eArquivo').files[0];
    if (arq) { $('eContagem').textContent = 'Planilha: ' + arq.name + ' (' + fmt(Math.ceil(arq.size / 1024)) + ' KB)'; return; }
    const t = $('eRemessas').value, vistas = new Set();
    let m;
    REMESSA_RE.lastIndex = 0;
    while ((m = REMESSA_RE.exec(t)) && vistas.size < 300000) vistas.add(m[1].toUpperCase());
    $('eContagem').textContent = vistas.size ? 'Cerca de ' + fmt(vistas.size) + ' remessa(s) colada(s).' : 'Nenhuma remessa colada.';
  }
  function base64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function enviar(ev) {
    ev.preventDefault();
    if (st.enviando) return;
    const res = $('eResultado'), viagem = $('eViagem').value.trim().toUpperCase().replace(/\s+/g, ''), rota = $('eRota').value;
    const arq = $('eArquivo').files && $('eArquivo').files[0], textoColado = $('eRemessas').value;
    const erro = m => { res.className = 'resultado erro'; res.textContent = m; };
    if (!viagem) { erro('Digite o ID de viagem.'); $('eViagem').focus(); return; }
    if (!rota) { erro('Escolha a rota do ID.'); $('eRota').focus(); return; }
    if (!arq && !textoColado.trim()) { erro('Cole as remessas ou escolha a planilha.'); $('eRemessas').focus(); return; }
    if (arq && arq.size > 12 * 1024 * 1024) { erro('Planilha grande demais (máximo 12 MB). Envie só a coluna das remessas.'); return; }
    st.enviando = true;
    $('eEnviar').disabled = true;
    $('eEnviar').textContent = 'Enviando…';
    res.className = 'resultado';
    res.textContent = 'Enviando as remessas…';
    try {
      const modoEl = document.querySelector('input[name="eModo"]:checked'), modo = modoEl ? modoEl.value : 'automatico';
      guardar('rre_modo', modo);
      const corpo = {viagem, rota, modo};
      if (arq) { corpo.arquivo = base64(await arq.arrayBuffer()); corpo.nomeArquivo = arq.name; }
      else corpo.texto = textoColado;
      const j = await pedirJson('api/conferir', {method: 'POST', json: corpo});
      if (!j.ok) { erro(j.erro || 'Não consegui enviar.'); return; }
      guardar('rre_ultimo', {viagem: j.viagem, rota: j.rota});
      res.className = 'resultado ok';
      res.textContent = 'Análise nº ' + j.n + ' salva: ' + fmt(j.lidas) + ' remessa(s)' + (j.jaConferidas ? ' (' + fmt(j.jaConferidas) + ' já enviadas antes neste ID)' : '') +
        (j.ignoradas ? ' · ' + fmt(j.ignoradas) + ' texto(s) ignorado(s)' : '') + (j.modo === 'importacao'
          ? '. Agora baixe a planilha para a importação do JMS (no resultado, abaixo).' : '. Consultando o 3 Segmentos no JMS…');
      res.dataset.envio = String(j.n);
      $('eRemessas').value = '';
      $('eArquivo').value = '';
      contarColadas();
      abrirEnvio(j.dia, j.n, true);
    } catch (e) { erro('Não consegui enviar: ' + e.message); }
    finally {
      st.enviando = false;
      $('eEnviar').disabled = false;
      $('eEnviar').textContent = 'Conferir remessas';
    }
  }
  function abrirEnvio(dia, n, rolar) {
    if (st.aba !== 'conferir') mostrarAba('conferir');
    st.envioAtual = {dia, n};
    st.envio = null;
    guardar('rre_envio', st.envioAtual);
    $('resultadoEnvio').hidden = false;
    $('resTitulo').textContent = 'Análise nº ' + n;
    $('resSub').textContent = 'Carregando…';
    if (rolar) $('resultadoEnvio').scrollIntoView({behavior: 'smooth', block: 'start'});
    ciclo();
  }
  async function carregarEnvio() {
    const alvo = st.envioAtual;
    if (!alvo) return;
    const seq = ++st.seqEnvio;
    if (st.controleEnvio) st.controleEnvio.abort();
    const ctl = new AbortController();
    st.controleEnvio = ctl;
    try {
      const r = await fetch('api/envio?dia=' + encodeURIComponent(alvo.dia) + '&n=' + encodeURIComponent(alvo.n), {signal: ctl.signal, cache: 'no-store'});
      let j = null;
      try { j = await r.json(); } catch (e) { j = null; }
      if (seq !== st.seqEnvio || st.envioAtual !== alvo) return;
      if (r.status === 404) { fecharEnvio(); return; }
      if (r.status === 401) return;
      if (!r.ok || !j) throw new Error(j && j.erro ? j.erro : 'HTTP ' + r.status);
      st.envio = j;
      desenharEnvio(j);
    } catch (e) {
      if (seq !== st.seqEnvio || (e && e.name === 'AbortError')) return;
      $('resSub').textContent = 'Não consegui atualizar o resultado: ' + (e && e.message || e);
    } finally { if (seq === st.seqEnvio) st.controleEnvio = null; }
  }
  function fecharEnvio() {
    st.envioAtual = null;
    st.envio = null;
    guardar('rre_envio', null);
    $('resultadoEnvio').hidden = true;
    if (st.analises.dados) desenharAnalises(st.analises.dados);
  }
  function desenharEnvio(j) {
    const e = j.envio, v = j.viagem || {}, es = j.estado || {}, s = e.situacoes || {};
    $('resTitulo').textContent = 'Análise nº ' + e.n + ' · ID ' + e.viagem;
    $('resSub').textContent = 'Rota do ID: ' + (v.rota || e.rota) + (v.doca ? ' (doca ' + v.doca + ')' : '') + ' · enviado ' + dataHoraBr(e.quandoTexto) +
      ' · ' + fmt(e.lidas) + ' remessa(s)' + (e.jaConferidas ? ', ' + fmt(e.jaConferidas) + ' já enviadas antes' : '') + (e.arquivo ? ' · planilha ' + e.arquivo : '') +
      (e.colunas && e.colunas.indexOf('login') >= 0 ? ' · com "Digitalizado por"' : '');
    const msgEnvio = $('eResultado');
    if (msgEnvio.dataset.envio === String(e.n) && (e.estado === 'pronto' || e.estado === 'erro')) {
      // A mensagem "Consultando…" do formulário vira o resumo do envio (o detalhe está no resultado abaixo).
      msgEnvio.dataset.envio = '';
      msgEnvio.className = 'resultado ' + (e.estado === 'pronto' ? 'ok' : 'erro');
      msgEnvio.textContent = e.estado === 'pronto' ? 'Análise nº ' + e.n + ' conferida: ' + fmt(e.incorretas) + ' remessa(s) na rota errada. Pode colar o próximo lote.'
        : 'A análise nº ' + e.n + ' parou: veja o aviso no resultado abaixo.';
    }
    const pill = $('resEstado');
    pill.className = 'estado-envio ' + e.estado;
    pill.textContent = ESTADOS[e.estado] || e.estado;
    desenharImportacao(j);
    const prog = $('resProgresso'), agora = es.envio && es.envio.dia === e.dia && es.envio.n === e.n;
    prog.hidden = !(e.estado === 'consultando' || e.estado === 'aguardando');
    if (e.estado === 'importacao') prog.hidden = true;
    prog.firstElementChild.style.width = agora && es.progresso && es.progresso.total ? Math.max(4, Math.round(100 * es.progresso.feito / es.progresso.total)) + '%' : e.estado === 'aguardando' ? '3%' : '12%';
    const pronto = e.estado === 'pronto';
    const caixa = $('resErros').parentElement;
    caixa.classList.toggle('zero', pronto && !e.incorretas);
    $('resultadoEnvio').classList.toggle('com-erro', e.incorretas > 0);
    $('resErros').textContent = !pronto && !e.conferidas ? '–' : fmt(e.incorretas); // "0" só quando já conferiu
    $('resErrosSub').textContent = e.conferidas ? pct(e.taxa) + ' das conferidas' + (pronto && !e.incorretas ? ' · tudo certo' : '') : (pronto ? 'Nenhuma remessa conferida' : 'Esperando o JMS…');
    $('resConferidas').textContent = fmt(e.conferidas);
    $('resConferidasSub').textContent = 'de ' + fmt(e.remessas) + ' remessa(s) novas desta análise';
    $('resViagem').textContent = fmt(v.incorretas);
    $('resViagemSub').textContent = 'na rota errada de ' + fmt(v.conferidas) + ' conferidas (' + pct(v.taxa) + ') · ' + fmt(v.envios) + ' análise(s) do ID no dia';
    const pend = (s.sem_segmento || 0) + (s.fora_tabela || 0) + (s.aguardando || 0) + (s.sem_rota || 0);
    $('resPendentes').textContent = fmt(pend);
    $('resPendentesSub').textContent = [s.aguardando ? fmt(s.aguardando) + ' aguardando' : '', s.sem_segmento ? fmt(s.sem_segmento) + ' sem 3 Segmentos' : '',
      s.fora_tabela ? fmt(s.fora_tabela) + ' código fora da tabela' : '', s.sem_rota ? fmt(s.sem_rota) + ' rota fora da tabela' : ''].filter(Boolean).join(' · ') || 'nenhuma';
    const avisos = [];
    if (e.estado === 'erro' && e.msg) avisos.push(alerta('erro', e.msg));
    (e.avisos || []).forEach(a => avisos.push(alerta(/^O ID .* estava com a rota/.test(a) ? 'aviso' : 'info', a)));
    trocar($('resAvisos'), avisos);
    $('resRepetir').hidden = e.estado === 'importacao' || (e.estado !== 'erro' && !(pronto && s.aguardando));
    $('resUsarImportacao').hidden = e.modo === 'importacao' || pronto || e.estado === 'consultando';
    $('resCopiar').disabled = !j.erradas.length;
    $('resListaTitulo').textContent = 'Remessas na rota errada deste ID' + (j.totalErradas ? ' (' + fmt(j.totalErradas) + ')' : '');
    const mostrar = j.erradas.slice(0, 500);
    trocar($('resCorpo'), mostrar.map(l => el('tr', {classe: l.envio === e.n ? null : 'anterior'}, [
      el('td', {classe: 'forte', texto: l.remessa}), el('td', {classe: 'vermelho', texto: l.destinoCorreto || '–'}), el('td', {classe: 'vermelho', texto: l.docaCorreta || '–'}),
      el('td', {texto: l.codigo || '–'}), el('td', {texto: l.login, title: l.loginFonte || null}), el('td', {texto: l.turno || '–', title: l.turnoFonte || null}),
      el('td', {texto: l.saca || '–'}), el('td', {texto: String(l.envio)})
    ])));
    const vazia = $('resVazia');
    vazia.hidden = mostrar.length > 0;
    vazia.textContent = pronto ? 'Nenhuma remessa na rota errada neste ID.' : e.estado === 'erro' ? 'A consulta parou: veja o aviso acima.'
      : e.estado === 'importacao' ? 'Esperando o resultado da importação do JMS: siga os passos acima.' : 'Consultando o JMS: as remessas erradas aparecem aqui.';
    if (j.totalErradas > mostrar.length) {
      vazia.hidden = false;
      vazia.textContent = 'Mostrando 500 de ' + fmt(j.totalErradas) + ': use "Ver no histórico" ou baixe a planilha.';
    }
  }
  /** Passo a passo da "Consultas por importação" do JMS (envio no modo importação, ou automático que parou). */
  function desenharImportacao(j) {
    const e = j.envio, caixa = $('resImportacao');
    const mostrar = e.modo === 'importacao' && (e.estado === 'importacao' || e.estado === 'erro' || j.faltam > 0);
    caixa.hidden = !mostrar;
    if (!mostrar) return;
    const qtd = j.faltam || e.remessas;
    $('impBaixar').href = 'api/modelo?dia=' + encodeURIComponent(e.dia) + '&n=' + encodeURIComponent(e.n);
    $('impBaixarInfo').textContent = fmt(Math.min(qtd, j.limiteImportacao || 50000)) + ' remessa(s) sem o 3 Segmentos (a importação aceita até ' + fmt(j.limiteImportacao || 50000) + ')';
    $('impInfo').textContent = e.resultado ? 'Último resultado: ' + (e.resultado.arquivo || 'planilha') + ' · ' + fmt(e.resultado.achadas) + ' remessa(s) desta análise' : '';
    const es = j.estado || {}, semToken = !es.token;
    $('impCentral').disabled = semToken;
    $('impCentralMsg').textContent = semToken ? 'Sem AuthToken o app não consegue olhar a Central de Downloads: envie o arquivo você mesmo (abaixo).'
      : e.central && e.central.msg ? hora(e.central.quando) + ' · ' + e.central.msg + (e.modeloEm && e.estado === 'importacao' ? ' (procura de novo a cada 30 s)' : '')
        : 'Baixe a planilha (passo 1): a partir daí o app procura a cada 30 s.';
    $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length);
  }
  async function enviarResultado() {
    const e = st.envio && st.envio.envio, arq = $('impArquivo').files && $('impArquivo').files[0], res = $('impResultado');
    if (!e || !arq) return;
    if (arq.size > 15 * 1024 * 1024) { res.className = 'resultado erro'; res.textContent = 'Planilha grande demais (máximo 15 MB).'; return; }
    $('impEnviar').disabled = true;
    res.className = 'resultado';
    res.textContent = 'Lendo o resultado do JMS…';
    try {
      const j = await pedirJson('api/resultado', {method: 'POST', json: {dia: e.dia, n: e.n, arquivo: base64(await arq.arrayBuffer()), nomeArquivo: arq.name}});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? j.msg : j.erro;
      if (j.ok) $('impArquivo').value = '';
    } catch (err) { res.className = 'resultado erro'; res.textContent = 'Não consegui enviar: ' + err.message; }
    finally { $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length); }
    ciclo();
  }
  async function procurarCentral() {
    const e = st.envio && st.envio.envio;
    if (!e) return;
    $('impCentral').disabled = true;
    $('impCentralMsg').textContent = 'Procurando na Central de Downloads…';
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(e.dia) + '&n=' + encodeURIComponent(e.n), {method: 'POST', json: {acao: 'central'}});
      $('impCentralMsg').textContent = j.ok ? j.msg : j.erro;
    } catch (err) { $('impCentralMsg').textContent = 'Não consegui procurar: ' + err.message; }
    finally { $('impCentral').disabled = false; }
    ciclo();
  }
  async function trocarModo(acao) {
    const e = st.envio && st.envio.envio;
    if (!e) return;
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(e.dia) + '&n=' + encodeURIComponent(e.n), {method: 'POST', json: {acao}});
      if (!j.ok) window.alert(j.erro || 'Não consegui.');
      $('impResultado').textContent = '';
    } catch (err) { window.alert(err.message); }
    ciclo();
  }
  async function copiarErradas() {
    const lista = st.envio && st.envio.erradas ? st.envio.erradas.map(l => l.remessa) : [];
    if (!lista.length) return;
    const txt = lista.join('\n'), botao = $('resCopiar');
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; }
    catch (e) {
      const ta = el('textarea', {style: 'position:fixed;left:-9999px;top:0'});
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    botao.textContent = ok ? 'Copiadas: ' + fmt(lista.length) : 'Não consegui copiar';
    setTimeout(() => { botao.textContent = 'Copiar as remessas erradas'; }, 2500);
  }
  function verNoHistorico() {
    const e = st.envio && st.envio.envio;
    if (!e) return;
    FILTROS.forEach(k => { st.filtros[k] = ''; });
    st.filtros.viagem = e.viagem;
    st.filtros.ini = e.dia;
    st.filtros.fim = e.dia;
    st.situacao = 'incorreta';
    mostrarAba('dashboard');
    mudou();
  }
  async function apagarEnvio(dia, n) {
    if (!window.confirm('Apagar a análise nº ' + n + '? As remessas dela saem do histórico (as de outras análises ficam).')) return;
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(dia) + '&n=' + encodeURIComponent(n), {method: 'DELETE'});
      if (!j.ok) { window.alert(j.erro || 'Não consegui apagar.'); return; }
      if (st.envioAtual && st.envioAtual.dia === dia && st.envioAtual.n === n) fecharEnvio();
      if (String(st.filtros.envio) === String(n)) st.filtros.envio = '';
      st.analises.dados = null;
      st.aviso = j.msg;
      st.assinaturaAlertas = '';
      setTimeout(() => { st.aviso = ''; st.assinaturaAlertas = ''; }, 15000);
      mudou();
    } catch (e) { window.alert('Não consegui apagar: ' + e.message); }
  }
  async function repetirEnvio() {
    const e = st.envio && st.envio.envio;
    if (!e) return;
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(e.dia) + '&n=' + encodeURIComponent(e.n), {method: 'POST', json: {}});
      if (!j.ok) window.alert(j.erro || 'Não consegui.');
    } catch (err) { window.alert(err.message); }
    ciclo();
  }

  // ------------------------------------------------------------------------------------------------- abas e tema (V2.3)
  function mostrarAba(aba) {
    st.aba = ABAS[aba] ? aba : 'conferir';
    guardar('rre_aba', st.aba);
    document.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== st.aba; });
    document.querySelectorAll('[data-aba]').forEach(b => {
      b.classList.toggle('active', b.dataset.aba === st.aba);
      if (b.dataset.aba === st.aba) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    const a = ABAS[st.aba];
    $('topoAba').textContent = a.eyebrow;
    $('topoTitulo').textContent = a.titulo;
    $('subtitulo').textContent = a.sub;
    // Gráfico criado com a aba escondida fica sem tamanho: ao mostrar o Dashboard, ajusta.
    if (st.aba === 'dashboard') requestAnimationFrame(() => Object.keys(st.graficos).forEach(k => { try { st.graficos[k].resize(); } catch (e) { /* sem gráfico */ } }));
    window.scrollTo({top: 0});
  }
  function trocarTema() {
    const novo = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', novo);
    try { localStorage.setItem('rre_tema', novo); } catch (e) { /* sem armazenamento */ }
    refazerGraficos();
  }
  function dataBr(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : String(d || ''); }
  function guardaTexto(dias) {
    const n = Number(dias) || 0;
    return n >= 365 && n % 365 === 0 ? (n / 365) + (n === 365 ? ' ano' : ' anos') : n >= 360 && n % 30 === 0 ? (n / 30) + ' meses' : fmt(n) + ' dias';
  }

  // ------------------------------------------------------------------------------------------------- análises salvas (V2.3)
  async function carregarAnalises() {
    const seq = ++st.analises.seq, p = new URLSearchParams();
    p.set('dias', st.analises.dias === 'hoje' ? '1' : st.analises.dias);
    if (st.analises.busca) p.set('busca', st.analises.busca);
    try {
      const j = await pedirJson('api/analises?' + p.toString());
      if (seq !== st.analises.seq) return;
      st.analises.dados = j;
      st.analises.carregadoEm = Date.now();
      desenharAnalises(j);
    } catch (e) {
      if (seq !== st.analises.seq) return;
      $('analisesRodape').textContent = 'Não consegui ler as análises salvas: ' + (e && e.message || e);
    }
  }
  function desenharAnalises(j) {
    const lista = j.analises || [], aberta = st.envioAtual;
    document.querySelectorAll('[data-anper]').forEach(b => b.classList.toggle('ativo', b.dataset.anper === st.analises.dias));
    if ($('anBusca').value !== st.analises.busca && document.activeElement !== $('anBusca')) $('anBusca').value = st.analises.busca;
    trocar($('analisesCorpo'), lista.map(e => el('tr', {classe: aberta && aberta.dia === e.dia && aberta.n === e.n ? 'aberta' : null}, [
      el('td', {classe: 'num forte', texto: String(e.n)}), el('td', {texto: dataHoraBr(e.quandoTexto)}), el('td', {classe: 'forte', texto: e.viagem}), el('td', {texto: e.rota}),
      el('td', {classe: 'num', texto: fmt(e.remessas)}), el('td', {classe: 'num' + (e.incorretas ? ' vermelho' : ''), texto: e.conferidas || e.estado === 'pronto' ? fmt(e.incorretas) : '–'}),
      el('td', {classe: 'num', texto: e.conferidas ? pct(e.taxa) : '–'}),
      el('td', {title: e.msg || null}, [el('span', {classe: 'estado-envio ' + e.estado, texto: ESTADOS[e.estado] || e.estado})]),
      el('td', null, [el('div', {classe: 'acoes-linha'}, [
        el('button', {type: 'button', classe: 'btn btn-red', texto: 'Abrir', onclick: () => abrirEnvio(e.dia, e.n, true)}),
        el('button', {type: 'button', classe: 'btn btn-light', texto: 'Dashboard', title: 'Ver esta análise no Dashboard', onclick: () => {
          FILTROS.forEach(k => { st.filtros[k] = ''; });
          st.filtros.ini = e.dia; st.filtros.fim = e.dia; st.filtros.envio = String(e.n); st.situacao = 'incorreta';
          mostrarAba('dashboard'); mudou();
        }}),
        el('button', {type: 'button', classe: 'btn btn-perigo', texto: 'Apagar', onclick: () => apagarEnvio(e.dia, e.n)})
      ])])
    ])));
    $('analisesVazio').hidden = lista.length > 0;
    $('analisesVazio').textContent = st.analises.busca ? 'Nenhuma análise com "' + st.analises.busca + '" no período.' : 'Nenhuma análise no período. As conferências feitas aparecem aqui.';
    const periodo = j.ini === j.fim ? dataBr(j.ini) : dataBr(j.ini) + ' a ' + dataBr(j.fim);
    $('analisesRodape').textContent = fmt(j.total) + ' análise(s) · ' + periodo + (j.total > lista.length ? ' · mostrando as ' + fmt(lista.length) + ' mais recentes' : '') +
      (j.primeiroDia ? ' · salvas desde ' + dataBr(j.primeiroDia) : '');
    $('analisesGuarda').lastElementChild.textContent = 'Salvas por ' + guardaTexto(j.guardaDias);
    $('analisesGuarda').title = 'Cada análise fica salva na pasta dados por ' + guardaTexto(j.guardaDias) + ' (diasGuardados no config.json).';
    $('navAnalises').textContent = j.total ? fmt(j.total) : '';
    $('navAnalises').title = fmt(j.total) + ' análise(s) salva(s) · ' + periodo;
  }

  // ------------------------------------------------------------------------------------------------- filtros
  function sincronizarCampos() {
    Object.keys(CAMPOS).forEach(k => {
      const c = $(CAMPOS[k]);
      if (!((k === 'ini' || k === 'fim') && !st.filtros[k]) && c.value !== st.filtros[k]) {
        if (c.tagName === 'SELECT' && st.filtros[k] && !Array.from(c.options).some(o => o.value === st.filtros[k])) c.appendChild(el('option', {value: st.filtros[k], texto: st.filtros[k]}));
        c.value = st.filtros[k];
      }
      const campo = c.closest('.campo');
      if (campo) campo.classList.toggle('ativo', !!st.filtros[k] && k !== 'ini' && k !== 'fim');
    });
    $('fSeg2').disabled = !st.filtros.seg1;
    if ($('busca').value !== st.busca && document.activeElement !== $('busca')) $('busca').value = st.busca;
    $('tamanho').value = String(st.tamanho);
    $('chipEnvio').hidden = !st.filtros.envio;
    $('chipEnvioTexto').textContent = st.filtros.envio ? 'Análise nº ' + st.filtros.envio : '';
    document.querySelectorAll('[data-atalho]').forEach(b => b.classList.toggle('ativo', atalhoAtivo(b.dataset.atalho)));
  }
  function atalhoAtivo(a) {
    const hoje = st.ultimo && st.ultimo.estado ? st.ultimo.estado.hoje : '';
    if (!hoje) return false;
    const ini = st.filtros.ini || hoje, fim = st.filtros.fim || ini;
    if (a === 'hoje') return ini === hoje && fim === hoje;
    if (a === 'ontem') return ini === somaDias(hoje, -1) && fim === somaDias(hoje, -1);
    if (a === '7') return ini === somaDias(hoje, -6) && fim === hoje;
    if (a === '30') return ini === somaDias(hoje, -29) && fim === hoje;
    return false;
  }
  function desenharOpcoes(op) {
    const textoOpcao = o => o.k + (o.erros ? ' · ' + fmt(o.erros) + ' erro' + (o.erros === 1 ? '' : 's') : '');
    [['rota', 'fRota', 'Todas'], ['correto', 'fCorreto', 'Todos'], ['seg1', 'fSeg1', 'Todos'], ['seg2', 'fSeg2', st.filtros.seg1 ? 'Todos' : 'Escolha o 1º'],
      ['login', 'fLogin', 'Todos']].forEach(([k, id, todos]) => {
      const sel = $(id), lista = op[k] || [];
      if (document.activeElement === sel) return; // não mexe na lista aberta
      const assinatura = todos + '|' + JSON.stringify(lista) + '|' + st.filtros[k];
      if (st.assinaturaOpcoes[k] === assinatura) return;
      st.assinaturaOpcoes[k] = assinatura;
      const opcoesSel = [el('option', {value: '', texto: todos})].concat(lista.map(o => el('option', {value: o.k, texto: textoOpcao(o)})));
      if (st.filtros[k] && !lista.some(o => o.k === st.filtros[k])) opcoesSel.push(el('option', {value: st.filtros[k], texto: st.filtros[k] + ' · sem remessas'}));
      trocar(sel, opcoesSel);
      sel.value = st.filtros[k];
    });
    const assinaturaV = JSON.stringify(op.viagem || []);
    if (st.assinaturaOpcoes.viagem !== assinaturaV) {
      st.assinaturaOpcoes.viagem = assinaturaV;
      trocar($('listaViagens'), (op.viagem || []).map(o => el('option', {value: o.k, label: (o.erros ? fmt(o.erros) + ' erro(s) · ' : '') + fmt(o.n) + ' remessas'})));
    }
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
    const f = st.ultimo && st.ultimo.f, periodo = f ? (f.ini === f.fim ? diaBr(f.ini) : diaBr(f.ini) + ' a ' + diaBr(f.fim)) : '';
    $('kTitulo').textContent = 'Remessas na rota errada' + (periodo ? ' · ' + periodo : '');
    $('kErros').textContent = fmt(k.incorretas);
    const pill = $('kErrosSub');
    pill.className = 'status-pill ' + (k.conferidas && !k.incorretas ? 'good' : 'bad');
    pill.textContent = k.conferidas ? pct(k.taxa) + ' das conferidas' : 'Nenhuma conferida';
    const d = $('kDelta');
    if (k.anterior) {
      const dif = k.incorretas - k.anterior.incorretas;
      d.hidden = false;
      d.textContent = (dif > 0 ? '▲ +' : dif < 0 ? '▼ ' : '= ') + (dif !== 0 ? fmt(dif) + ' ' : '') + 'vs. ' + diaBr(k.anterior.dia) + ' (' + fmt(k.anterior.incorretas) + ')';
      d.title = 'Dia anterior: ' + fmt(k.anterior.incorretas) + ' na rota errada · ' + pct(k.anterior.taxa) + ' das conferidas';
    } else d.hidden = true;
    $('kConferidas').textContent = fmt(k.conferidas);
    $('kConferidasSub').textContent = 'de ' + fmt(k.remessas) + ' remessas enviadas';
    $('kViagens').textContent = fmt(k.viagensComErro);
    $('kViagensSub').textContent = 'de ' + fmt(k.viagens) + ' IDs conferidos';
    $('kEnvios').textContent = fmt(k.envios);
    ['cLogin', 'cTurno', 'cDestino', 'cSegmento'].forEach(id => {
      const filtro = {cLogin: st.filtros.login, cTurno: st.filtros.turno, cDestino: st.filtros.rota, cSegmento: st.filtros.seg1}[id];
      $(id).classList.toggle('filtrando', !!filtro);
    });
    const logins = (g.logins || []).filter(o => o.k !== NAO_INFORMADO), lg = logins[0], semNome = (g.logins || []).find(o => o.k === NAO_INFORMADO);
    $('kLogin').textContent = lg ? lg.k : '–';
    $('kLoginSub').textContent = lg ? fmt(lg.n) + ' erro(s) de ' + fmt(lg.total) + ' remessas bipadas (' + pct(lg.total ? lg.n / lg.total : 0) + ')' + (semNome ? ' · ' + fmt(semNome.n) + ' sem o nome' : '')
      : semNome ? fmt(semNome.n) + ' erro(s) sem o nome de quem bipou' : 'Sem erros no período';
    $('cLogin').dataset.valor = lg ? lg.k : '';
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
    const s = k.situacoes || {};
    $('kSemSeg').textContent = fmt(s.sem_segmento);
    $('kFora').textContent = fmt(s.fora_tabela);
    $('kAguardando').textContent = fmt(s.aguardando);
  }

  // ------------------------------------------------------------------------------------------------- gráficos
  // V2.3: no padrão do DashMaster — cartão com ícone, título e subtítulo, "Gráfico | Tabela", e os números embaixo
  // (Total geral, Maior, ...). Cores do tema (claro/escuro) lidas das variáveis do CSS.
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
  function cores() {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    return {red: v('--red') || '#E60012', ink: v('--ink') || '#1F2430', muted: v('--muted') || '#6B7280', muted2: v('--muted-2') || '#9AA0AB',
      line: v('--line') || '#ECECEF', card: v('--card') || '#FFFFFF', T1: v('--t1') || '#E60012', T2: v('--t2') || '#2A78D6', T3: v('--t3') || '#4A3AA7'};
  }
  function svgUso(id) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use');
    u.setAttribute('href', '#' + id);
    s.appendChild(u);
    return s;
  }
  /** Cria os cartões dos gráficos (uma vez). */
  function montarGraficos() {
    trocar($('graficos'), Object.keys(GRAFICOS).map(nome => {
      const g = GRAFICOS[nome];
      const seg = el('div', {classe: 'seg', role: 'tablist'}, [
        el('button', {type: 'button', role: 'tab', 'aria-selected': 'true', 'data-vista': 'grafico', texto: 'Gráfico'}),
        el('button', {type: 'button', role: 'tab', 'aria-selected': 'false', 'data-vista': 'tabela', texto: 'Tabela'})]);
      seg.addEventListener('click', ev => {
        const b = ev.target.closest('button[data-vista]');
        if (!b) return;
        st.verTabela[nome] = b.dataset.vista === 'tabela';
        seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
        if (st.ultimo && st.ultimo.graficos) desenharGrafico(nome, dadosGrafico(nome, st.ultimo.graficos));
      });
      const area = el('div', {classe: 'chart-wrap' + (g.tipo === 'rosca' ? ' baixo' : '')}, [el('canvas', {role: 'img', 'aria-label': g.titulo}), el('div', {classe: 'chart-empty', hidden: true})]);
      const corpo = g.tipo === 'rosca' ? el('div', {classe: 'pie-layout'}, [area, el('div', {classe: 'pie-legend'})]) : area;
      return el('article', {classe: 'card chart-card' + (g.full ? ' full' : ''), 'data-grafico': nome}, [
        el('div', {classe: 'chart-head'}, [el('span', {classe: 'chart-ico'}, [svgUso(g.ico)]),
          el('div', {classe: 'chart-titles'}, [el('h3', {texto: g.titulo}), el('small', {texto: g.sub})]), el('div', {classe: 'chart-tools'}, [seg])]),
        el('div', {classe: 'chart-corpo'}, [corpo]),
        el('div', {classe: 'chart-table', hidden: true}),
        el('div', {classe: 'rp-stats'})
      ]);
    }));
  }
  const pluginValores = {
    id: 'valores',
    afterDatasetsDraw(chart) {
      const ctx = chart.ctx, meta = chart.getDatasetMeta(0), dados = chart.data.datasets[0].data, c = cores(), deitado = chart.options.indexAxis === 'y';
      ctx.save();
      ctx.font = '700 11.5px ' + FONTE;
      ctx.fillStyle = c.ink;
      ctx.textAlign = deitado ? 'left' : 'center';
      ctx.textBaseline = deitado ? 'middle' : 'bottom';
      meta.data.forEach((barra, i) => { if (dados[i]) ctx.fillText(fmt(dados[i]), deitado ? barra.x + 6 : barra.x, deitado ? barra.y : barra.y - 4); });
      ctx.restore();
    }
  };
  const pluginCentro = {
    id: 'centro',
    afterDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      if (!meta.data.length) return;
      const total = chart.data.datasets[0].data.reduce((a, b) => a + b, 0), x = meta.data[0].x, y = meta.data[0].y, c = cores();
      const ctx = chart.ctx;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = c.ink;
      ctx.font = '900 30px ' + FONTE;
      ctx.fillText(fmt(total), x, y - 8);
      ctx.fillStyle = c.muted;
      ctx.font = '600 11.5px ' + FONTE;
      ctx.fillText('na rota errada', x, y + 16);
      ctx.restore();
    }
  };
  function dadosGrafico(nome, g) {
    const lista = (g && g[nome]) || [];
    if (nome === 'dias') return lista.map(o => ({rotulo: diaBr(o.k), valor: o.n, chave: o.k, total: o.total,
      extra: o.total ? pct(o.n / o.total) + ' das ' + fmt(o.total) + ' conferidas' : (o.remessas ? 'nenhuma conferida' : 'sem análises')}));
    if (nome === 'logins') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total ? 'de ' + fmt(o.total) + ' remessas bipadas (' + pct(o.n / o.total) + ')' : '', chave: o.k, cinza: o.k === NAO_INFORMADO}));
    if (nome === 'viagens') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Rota: ' + o.extra : '', chave: o.k}));
    if (nome === 'segmentos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Deveria ir para: ' + o.extra : '', chave: o.k}));
    if (nome === 'turnos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total ? fmt(o.total) + ' remessas no turno · ' + pct(o.n / o.total) + ' com erro' : '', chave: o.k}));
    return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total && nome === 'destinos' ? 'de ' + fmt(o.total) + ' remessas conferidas no ID' : '', chave: o.k}));
  }
  function aoClicar(nome, chave) {
    if (!chave) return;
    const cfg = GRAFICOS[nome];
    if (cfg.filtro === 'segmento') filtrarSegmento(chave);
    else if (cfg.filtro === 'dia') { st.filtros.ini = chave; st.filtros.fim = chave; mudou(); }
    else if (cfg.filtro) setFiltro(cfg.filtro, chave);
  }
  function opcoesChart(nome, itens) {
    const cfg = GRAFICOS[nome], total = itens.reduce((a, b) => a + b.valor, 0), c = cores();
    const dica = {
      backgroundColor: '#1C1F26', titleFont: {family: FONTE, weight: '700'}, bodyFont: {family: FONTE}, padding: 10, cornerRadius: 8, displayColors: cfg.tipo === 'rosca',
      callbacks: {
        title: ctx => (ctx[0] && itens[ctx[0].dataIndex] ? (nome === 'dias' ? 'Dia ' : '') + itens[ctx[0].dataIndex].rotulo : ''),
        label: ctx => { const it = itens[ctx.dataIndex]; return it ? ' ' + fmt(it.valor) + ' remessa' + (it.valor === 1 ? '' : 's') + ' na rota errada' + (total && nome !== 'dias' ? ' (' + pct(it.valor / total) + ')' : '') : ''; },
        afterLabel: ctx => { const it = itens[ctx.dataIndex]; return it && it.extra ? ' ' + it.extra : ''; }
      }
    };
    const base = {
      responsive: true, maintainAspectRatio: false, animation: {duration: 250},
      onClick: (ev, elementos) => { if (elementos.length && itens[elementos[0].index]) aoClicar(nome, itens[elementos[0].index].chave); },
      onHover: (ev, elementos) => { if (ev.native && ev.native.target) ev.native.target.style.cursor = elementos.length && cfg.filtro ? 'pointer' : 'default'; },
      plugins: {legend: {display: false}, tooltip: dica}
    };
    if (cfg.tipo === 'rosca') return Object.assign(base, {cutout: '66%', layout: {padding: 6}});
    const eixoValor = {beginAtZero: true, grid: {color: c.line}, border: {display: false}, ticks: {color: c.muted, font: {family: FONTE, size: 11}, precision: 0}};
    if (cfg.tipo === 'colunas') {
      return Object.assign(base, {layout: {padding: {top: 22}}, scales: {y: eixoValor,
        x: {grid: {display: false}, border: {color: c.line}, ticks: {color: c.ink, font: {family: FONTE, size: 11, weight: '600'}, autoSkip: true, maxRotation: 0}}}});
    }
    const eixoNome = {grid: {display: false}, border: {color: c.line}, ticks: {color: c.ink, font: {family: FONTE, size: 11.5, weight: '600'}, autoSkip: false,
      callback(v) { return corta(this.getLabelForValue(v), 24); }}};
    return Object.assign(base, {indexAxis: 'y', layout: {padding: {right: 48}}, scales: {x: eixoValor, y: eixoNome}});
  }
  function desenharGraficos(g) {
    Object.keys(GRAFICOS).forEach(nome => {
      try { desenharGrafico(nome, dadosGrafico(nome, g)); }
      catch (e) { console.error('Gráfico ' + nome, e); }
    });
  }
  /** Tema trocado: os gráficos são refeitos com as cores novas. */
  function refazerGraficos() {
    Object.keys(st.graficos).forEach(k => { try { st.graficos[k].destroy(); } catch (e) { /* já foi */ } });
    st.graficos = {};
    if (st.ultimo && st.ultimo.graficos) desenharGraficos(st.ultimo.graficos);
  }
  function desenharGrafico(nome, itens) {
    const cfg = GRAFICOS[nome], cartao = document.querySelector('[data-grafico="' + nome + '"]');
    if (!cartao) return;
    const c = cores(), area = cartao.querySelector('.chart-wrap'), canvas = area.querySelector('canvas'), vazio = area.querySelector('.chart-empty');
    const total = itens.reduce((a, b) => a + b.valor, 0), tabela = !!st.verTabela[nome];
    const corDe = i => (cfg.tipo === 'rosca' ? c[i.rotulo] || c.red : i.cinza ? c.muted2 : c.red);
    cartao.querySelector('.chart-corpo').hidden = tabela;
    vazio.hidden = total > 0;
    trocar(vazio, total > 0 ? [] : [el('div', null, [el('b', {texto: 'Sem dados no período'}), cfg.vazio])]);
    let lista = area.querySelector('.lista-barras');
    if (st.chartOk === true) {
      if (lista) lista.remove();
      canvas.hidden = total === 0;
      const cores_ = itens.map(corDe);
      const dataset = {data: itens.map(i => i.valor), backgroundColor: cores_, hoverBackgroundColor: cfg.tipo === 'rosca' ? cores_ : itens.map(i => (i.cinza ? c.muted : '#B5000E')),
        borderWidth: cfg.tipo === 'rosca' ? 3 : 0, borderColor: c.card, borderRadius: cfg.tipo === 'rosca' ? 0 : 6, maxBarThickness: cfg.tipo === 'colunas' ? 42 : 18};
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
      canvas.hidden = true;
      if (!lista) { lista = el('div', {classe: 'lista-barras'}); area.appendChild(lista); }
      const max = Math.max(1, ...itens.map(i => i.valor));
      trocar(lista, total ? itens.filter(i => i.valor > 0).map(i => el('button', {type: 'button', title: i.rotulo + ': ' + fmt(i.valor) + (i.extra ? ' · ' + i.extra : ''),
        onclick: () => aoClicar(nome, i.chave)}, [
        el('span', {texto: i.rotulo}),
        el('span', {classe: 'barra', style: 'width:' + Math.round(100 * i.valor / max) + '%;background:' + corDe(i)}),
        el('b', {classe: 'num', texto: fmt(i.valor)})
      ])) : []);
    }
    if (cfg.tipo === 'rosca') {
      const horas = {T1: '06h–14h', T2: '14h–22h', T3: '22h–06h'};
      trocar(cartao.querySelector('.pie-legend'), itens.map(i => el('button', {type: 'button', classe: 'pl-row', onclick: () => aoClicar(nome, i.chave), title: 'Filtrar ' + i.rotulo}, [
        el('i', {style: 'background:' + corDe(i)}), el('span', {classe: 'pl-name'}, [i.rotulo, el('small', {texto: horas[i.rotulo] || ''})]),
        el('b', {texto: fmt(i.valor)}), el('em', {texto: total ? pct(i.valor / total) : '–'}),
        el('span', {classe: 'pl-bar'}, [el('span', {style: 'width:' + (total ? Math.round(100 * i.valor / total) : 0) + '%;background:' + corDe(i)})])
      ])).concat([el('div', {classe: 'pl-total'}, ['Total na rota errada', el('b', {texto: fmt(total)})])]));
    }
    desenharTabelaGrafico(cartao, nome, itens, tabela);
    desenharStats(cartao, nome, itens);
  }
  function desenharTabelaGrafico(cartao, nome, itens, ver) {
    const caixa = cartao.querySelector('.chart-table');
    caixa.hidden = !ver;
    if (!ver) { caixa.replaceChildren(); return; }
    const total = itens.reduce((a, b) => a + b.valor, 0), dias = nome === 'dias';
    trocar(caixa, [el('table', {classe: 'data-table'}, [
      el('thead', null, [el('tr', null, [el('th', {texto: dias ? 'Dia' : 'Item'}), el('th', {classe: 'num', texto: 'Rota errada'}), el('th', {classe: 'num', texto: dias ? 'Conferidas' : '%'}),
        el('th', {texto: 'Detalhe'})])]),
      el('tbody', null, itens.filter(i => i.valor > 0 || dias).map(i => el('tr', null, [el('td', {classe: 'forte', texto: i.rotulo}), el('td', {classe: 'num', texto: fmt(i.valor)}),
        el('td', {classe: 'num', texto: dias ? fmt(i.total) : total ? pct(i.valor / total) : ''}), el('td', {texto: i.extra || ''})])))
    ])]);
  }
  /** Os números embaixo do gráfico, como no DashMaster: Total geral, o maior e o segundo (ou o menor, nos turnos e dias). */
  function desenharStats(cartao, nome, itens) {
    const caixa = cartao.querySelector('.rp-stats'), total = itens.reduce((a, b) => a + b.valor, 0);
    const k = st.ultimo && st.ultimo.kpis, geral = nome === 'dias' || nome === 'turnos' || !k ? total : k.incorretas;
    if (!total) { caixa.replaceChildren(); return; }
    const stat = (ico, rotulo, valor, sub, nomeado) => el('div', {classe: 'rp-stat' + (nomeado ? ' named' : '')}, [
      el('span', {classe: 'rp-ico'}, [svgUso(ico)]),
      el('div', {classe: 'rp-copy'}, [el('span', {classe: 'rp-label', texto: rotulo}), el('span', {classe: 'rp-value', texto: valor, title: valor}), sub ? el('span', {classe: 'rp-sub'}, sub) : null])]);
    const parte = v => [el('em', {texto: fmt(v)}), ' · ' + (geral ? pct(v / geral) : '–')];
    const ord = itens.filter(i => i.valor > 0 || nome === 'dias').slice().sort((a, b) => b.valor - a.valor);
    const lista = [stat('i-box', nome === 'dias' ? 'Total no período' : 'Total geral', fmt(geral), [pct(1) + (nome === 'dias' ? ' · ' + fmt(itens.length) + ' dia(s)' : '')])];
    if (nome === 'turnos' || nome === 'dias') {
      const com = nome === 'dias' ? ord.filter(i => i.total > 0) : ord;
      const maior = com[0], menor = com[com.length - 1];
      if (maior) lista.push(stat('i-up', nome === 'dias' ? 'Pior dia' : 'Maior turno', maior.rotulo, parte(maior.valor), true));
      if (menor && menor !== maior) lista.push(stat('i-down', nome === 'dias' ? 'Melhor dia' : 'Menor turno', menor.rotulo, parte(menor.valor), true));
    } else {
      if (ord[0]) lista.push(stat('i-up', 'Maior', ord[0].rotulo, parte(ord[0].valor), true));
      if (ord[1]) lista.push(stat('i-down', '2º maior', ord[1].rotulo, parte(ord[1].valor), true));
    }
    trocar(caixa, lista);
  }

  // ------------------------------------------------------------------------------------------------- envios e remessas
  function desenharEnvios(envios) {
    trocar($('enviosCorpo'), envios.map(e => el('tr', null, [
      el('td', {classe: 'num forte', texto: String(e.n)}), el('td', {texto: dataHoraBr(e.quandoTexto)}), el('td', {texto: e.viagem}), el('td', {texto: e.rota}),
      el('td', {classe: 'num', texto: fmt(e.remessas)}), el('td', {classe: 'num' + (e.incorretas ? ' vermelho' : ''), texto: fmt(e.incorretas)}),
      el('td', {classe: 'num', texto: e.conferidas ? pct(e.taxa) : '–'}), el('td', {title: e.msg || null}, [el('span', {classe: 'estado-envio ' + e.estado, texto: ESTADOS[e.estado] || e.estado})]),
      el('td', null, [el('div', {classe: 'acoes-linha'}, [
        el('button', {type: 'button', classe: 'btn btn-light', texto: 'Abrir', onclick: () => abrirEnvio(e.dia, e.n, true)}),
        el('button', {type: 'button', classe: 'btn btn-light', texto: String(st.filtros.envio) === String(e.n) ? 'Tirar filtro' : 'Filtrar', onclick: () => setFiltro('envio', String(e.n))}),
        el('button', {type: 'button', classe: 'btn btn-perigo', texto: 'Apagar', onclick: () => apagarEnvio(e.dia, e.n)})
      ])])
    ])));
    $('enviosVazio').hidden = envios.length > 0;
  }
  function montarCabecalho() {
    trocar($('tabelaCabecalho'), COLUNAS.map(c => el('th', {scope: 'col', 'data-col': c.k}, [
      c.ord ? el('button', {type: 'button', texto: c.t, title: 'Ordenar por ' + c.t, onclick: () => {
        if (st.ordem === c.ord) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
        else { st.ordem = c.ord; st.dir = c.ord === 'horario' || c.ord === 'dia' || c.ord === 'envio' ? 'desc' : 'asc'; }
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
    trocar($('tabelaCorpo'), t.linhas.map(l => el('tr', null, COLUNAS.map(c => {
      if (c.selo) return el('td', {title: l.detalhe || l.situacaoNome}, [el('span', {classe: 'selo ' + l.situacao, texto: l.situacaoNome})]);
      const v = c.k === 'enviadoEm' ? dataHoraBr(l.enviadoEm) : l[c.k];
      const vazio = v === undefined || v === null || v === '';
      const classe = c.cls || (c.erro && l.situacao === 'incorreta' ? 'vermelho' : '');
      return el('td', {classe: classe || null, title: c.dica && l[c.dica] ? l[c.dica] : vazio ? null : String(v), texto: vazio ? '–' : String(v)});
    }))));
    const vazia = $('tabelaVazia');
    vazia.hidden = t.linhas.length > 0;
    const nomeSit = (SITUACOES.find(x => x[0] === st.situacao) || ['', ''])[1];
    vazia.textContent = t.linhas.length ? '' : st.situacao === 'incorreta' && !st.busca ? 'Nenhuma remessa na rota errada no período com esses filtros.'
      : 'Nenhuma remessa' + (st.situacao !== 'todas' ? ' com a situação "' + nomeSit + '"' : '') + (st.busca ? ' para "' + st.busca + '"' : '') + '.';
    const ini = t.total ? (t.pagina - 1) * st.tamanho + 1 : 0, fim = Math.min(t.total, t.pagina * st.tamanho);
    $('paginaTexto').textContent = t.total ? 'Mostrando ' + fmt(ini) + '–' + fmt(fim) + ' de ' + fmt(t.total) + ' remessas · página ' + fmt(t.pagina) + ' de ' + fmt(t.paginas) : 'Nenhuma remessa';
    $('tabelaInfo').textContent = nomeSit + (st.busca ? ' · busca "' + st.busca + '"' : '') + ' · clique no cabeçalho para ordenar';
    $('pgPrimeira').disabled = $('pgAnterior').disabled = t.pagina <= 1;
    $('pgProxima').disabled = $('pgUltima').disabled = t.pagina >= t.paginas;
    $('pgUltima').dataset.ultima = String(t.paginas);
  }

  // ------------------------------------------------------------------------------------------------- ações do histórico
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
    else { st.filtros.ini = somaDias(hoje, -(Number(tipo) - 1)); st.filtros.fim = hoje; }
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
  const FONTES = {app: 'usando o AuthToken salvo neste app', dashmaster: 'usando o AuthToken do DashMaster deste computador', variavel: 'usando o AuthToken da variável RRE_TOKEN'};
  async function lerConfig(completo) {
    const j = await pedirJson('api/config');
    $('cfgFonte').textContent = FONTES[j.token.fonte] || 'nenhum AuthToken: cole abaixo';
    $('cfgApagar').hidden = !j.token.proprio;
    $('cfgRegistro').textContent = (j.registro || []).join('\n');
    if (completo) {
      $('cfgOperador').value = j.codigoOperador || '';
      $('cfgOperadorResultado').textContent = '';
      $('cfgSoLocal').hidden = !!j.local;
      $('cfgForm').hidden = !j.local;
      $('cfgDias').textContent = j.diasGravados && j.diasGravados.length ? fmt(j.diasGravados.length) + ' dia(s), desde ' + dataBr(j.diasGravados[0]) : 'nenhum ainda';
      $('cfgGuarda').textContent = j.diasGuardados ? 'guardadas por ' + guardaTexto(j.diasGuardados) + ' (diasGuardados no config.json)' : '…';
      $('cfgRegistroBloco').hidden = !j.local;
      const pre = $('cfgRegistro');
      pre.scrollTop = pre.scrollHeight;
    }
  }
  async function abrirConfig() {
    abrir($('dlgConfig'));
    $('cfgResultado').textContent = '';
    $('cfgFonte').textContent = 'carregando…';
    try { await lerConfig(true); } catch (e) { $('cfgFonte').textContent = 'não consegui ler (' + e.message + ')'; }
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
      if (j.ok) setTimeout(ciclo, 600);
      lerConfig(false).catch(() => {});
    } catch (e) { res.className = 'resultado erro'; res.textContent = e.message; }
    finally { $('cfgSalvar').disabled = false; }
  }
  async function salvarOperador() {
    const res = $('cfgOperadorResultado');
    try {
      const j = await pedirJson('api/operador', {method: 'POST', json: {codigo: $('cfgOperador').value}});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? j.msg : j.erro;
      if (j.ok) $('cfgOperador').value = $('cfgOperador').value.trim().toUpperCase();
    } catch (e) { res.className = 'resultado erro'; res.textContent = e.message; }
  }
  async function apagarToken() {
    if (!window.confirm('Apagar o AuthToken salvo neste app? (Se o DashMaster deste computador tiver um, o app passa a usar o dele.)')) return;
    const res = $('cfgResultado');
    try {
      const j = await pedirJson('api/token', {method: 'DELETE'});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? 'AuthToken apagado.' : j.erro;
      lerConfig(false).catch(() => {});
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
      carregarRotas();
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
      if (r.ok) { senhaAberta = false; fechar($('dlgSenha')); $('senha').value = ''; carregarRotas(); ciclo(); }
      else $('senhaErro').textContent = 'Senha errada.';
    } catch (e) { $('senhaErro').textContent = 'Sem conexão com o painel.'; }
  }

  // ------------------------------------------------------------------------------------------------- eventos
  let atrasoBusca = null;
  function ligar() {
    $('formEnvio').addEventListener('submit', enviar);
    $('eRemessas').addEventListener('input', () => { clearTimeout(atrasoContagem); atrasoContagem = setTimeout(contarColadas, 300); });
    $('eArquivo').addEventListener('change', contarColadas);
    $('eLimpar').addEventListener('click', () => { $('eRemessas').value = ''; $('eArquivo').value = ''; $('eResultado').textContent = ''; contarColadas(); });
    $('eViagem').addEventListener('blur', () => { $('eViagem').value = $('eViagem').value.trim().toUpperCase().replace(/\s+/g, ''); });
    $('resCopiar').addEventListener('click', copiarErradas);
    $('resHistorico').addEventListener('click', verNoHistorico);
    $('resRepetir').addEventListener('click', repetirEnvio);
    $('resUsarImportacao').addEventListener('click', () => trocarModo('importacao'));
    $('impAutomatico').addEventListener('click', () => trocarModo('automatico'));
    $('impEnviar').addEventListener('click', enviarResultado);
    $('impCentral').addEventListener('click', procurarCentral);
    $('impBaixar').addEventListener('click', () => setTimeout(ciclo, 1500)); // a planilha baixada liga a busca na Central de Downloads
    $('cfgOperadorSalvar').addEventListener('click', salvarOperador);
    $('impArquivo').addEventListener('change', () => { $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length); $('impResultado').textContent = ''; });
    $('resApagar').addEventListener('click', () => { const e = st.envio && st.envio.envio; if (e) apagarEnvio(e.dia, e.n); });
    Object.keys(CAMPOS).forEach(k => {
      const c = $(CAMPOS[k]);
      c.addEventListener('change', () => {
        let v = c.value.trim();
        if (k === 'viagem') v = v.toUpperCase().replace(/\s+/g, '');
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
    $('chipEnvioTirar').addEventListener('click', () => { st.filtros.envio = ''; mudou(); });
    $('btnLimpar').addEventListener('click', limpar);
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
    $('cLogin').addEventListener('click', () => { if ($('cLogin').dataset.valor) setFiltro('login', $('cLogin').dataset.valor); });
    $('cTurno').addEventListener('click', () => { if ($('cTurno').dataset.valor) setFiltro('turno', $('cTurno').dataset.valor); });
    $('cDestino').addEventListener('click', () => { if ($('cDestino').dataset.valor) setFiltro('rota', $('cDestino').dataset.valor); });
    $('cSegmento').addEventListener('click', () => { if ($('cSegmento').dataset.valor) filtrarSegmento($('cSegmento').dataset.valor); });
    document.querySelectorAll('[data-aba]').forEach(b => b.addEventListener('click', () => { mostrarAba(b.dataset.aba); salvarHash(); if (b.dataset.aba === 'conferir') carregarAnalises(); }));
    $('btnTema').addEventListener('click', trocarTema);
    $('resFechar').addEventListener('click', fecharEnvio);
    document.querySelectorAll('[data-anper]').forEach(b => b.addEventListener('click', () => {
      st.analises.dias = b.dataset.anper;
      guardar('rre_anper', st.analises.dias);
      carregarAnalises();
    }));
    let atrasoAn = null;
    $('anBusca').addEventListener('input', () => { clearTimeout(atrasoAn); atrasoAn = setTimeout(() => { st.analises.busca = $('anBusca').value.trim(); carregarAnalises(); }, 350); });
    document.querySelectorAll('dialog [data-fechar]').forEach(b => b.addEventListener('click', () => fechar(b.closest('dialog'))));
    $('dlgSenha').addEventListener('cancel', ev => ev.preventDefault());
    $('formSenha').addEventListener('submit', entrar);
    $('cfgSalvar').addEventListener('click', salvarToken);
    $('cfgApagar').addEventListener('click', apagarToken);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearTimeout(st.timer);
      else if (Date.now() - st.carregadoEm > 10000) ciclo();
      else agendar();
    });
    window.addEventListener('hashchange', () => {
      const antes = parametros().toString();
      lerHash();
      if (parametros().toString() !== antes) { sincronizarCampos(); ciclo(); }
    });
  }

  function iniciar() {
    const abaSalva = lembrar('rre_aba');
    if (abaSalva && ABAS[abaSalva]) st.aba = abaSalva;
    const per = lembrar('rre_anper');
    if (per && ['hoje', '7', '30', '90'].indexOf(String(per)) >= 0) st.analises.dias = String(per);
    lerHash();
    montarGraficos();
    mostrarAba(st.aba);
    montarCabecalho();
    ligar();
    sincronizarCampos();
    const modoSalvo = lembrar('rre_modo'), radio = modoSalvo && document.querySelector('input[name="eModo"][value="' + (modoSalvo === 'importacao' ? 'importacao' : 'automatico') + '"]');
    if (radio) radio.checked = true;
    const ultimo = lembrar('rre_ultimo');
    if (ultimo && ultimo.viagem) $('eViagem').value = ultimo.viagem;
    const envio = lembrar('rre_envio');
    if (envio && /^\d{4}-\d{2}-\d{2}$/.test(envio.dia) && Number(envio.n) > 0) {
      st.envioAtual = {dia: envio.dia, n: Number(envio.n)};
      $('resultadoEnvio').hidden = false;
      $('resTitulo').textContent = 'Análise nº ' + envio.n;
    }
    carregarRotas();
    carregarChart().then(ok => {
      st.chartOk = ok;
      if (st.ultimo && st.ultimo.graficos) desenharGraficos(st.ultimo.graficos);
      desenharAlertas(st.ultimo);
    });
    ciclo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
