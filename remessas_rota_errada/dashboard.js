/* =====================================================================================================================
   J&T · Conferência de remessas na rota errada · SP GRU — tela (dashboard.js)
   - Envio: ID de viagem + rota + um arquivo do JMS → /api/conferir. O modelo da importação (só as remessas) espera o
     resultado da "Consultas por importação" feita no JMS com esse arquivo: o servidor acha na Central de Downloads e
     confere. O arquivo da Central (com o 3 Segmentos) confere na hora. Nada é pesquisado remessa por remessa.
   - A tela avisa quando a janela preta roda outra versão (o iniciar.bat não foi aberto de novo depois de atualizar).
   - Histórico: /api/painel (o servidor já confere e soma tudo): filtros, cartões, gráficos (Chart.js), envios e remessas.
   - Um pedido por vez (o anterior é cancelado); resposta atrasada é descartada; para quando a aba fica escondida.
   - Gráficos criados uma vez e só atualizados (sem vazar memória). Sem internet para o Chart.js: listas no lugar.
   - Todo texto vindo do JMS ou da lista entra com textContent (nada de HTML montado com dados).
   ===================================================================================================================== */
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const NF = new Intl.NumberFormat('pt-BR');
  const PF = new Intl.NumberFormat('pt-BR', {style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1});
  const COR = {vermelho: '#ED1C24', vermelhoEscuro: '#B5121A', tinta: '#1C1F26', apagado: '#646B78', grade: '#EEF0F3', cinza: '#9AA0AB',
    t1: '#ED1C24', t2: '#2A78D6', t3: '#4A3AA7'};
  const FONTE = '"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
  const CHART_URLS = ['https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.js', 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.4/chart.umd.min.js'];
  const NAO_INFORMADO = 'Não informado';
  const VERSAO_TELA = '2.9.0'; // igual ao package.json (o teste confere)
  const FILTROS = ['ini', 'fim', 'linha', 'rota', 'correto', 'seg1', 'seg2', 'viagem', 'login', 'turno', 'envio'];
  const CAMPOS = {ini: 'fIni', fim: 'fFim', linha: 'fLinha', rota: 'fRota', correto: 'fCorreto', seg1: 'fSeg1', seg2: 'fSeg2', viagem: 'fViagem', login: 'fLogin', turno: 'fTurno'};
  const SITUACOES = [['incorreta', 'Rota errada'], ['correta', 'Rota certa'], ['fora_tabela', 'Código fora da tabela'], ['sem_segmento', 'Sem 3 Segmentos'],
    ['aguardando', 'Esperando o JMS'], ['sem_rota', 'Rota fora da tabela'], ['todas', 'Todas']];
  const ESTADOS = {aguardando: 'Conferindo…', consultando: 'Conferindo…', importacao: 'Esperando o resultado do JMS', pronto: 'Conferido', erro: 'Parou'};
  const COLUNAS = [
    {k: 'remessa', t: 'Remessa', ord: 'remessa', cls: 'forte'},
    {k: 'situacao', t: 'Situação', ord: 'situacao', selo: true},
    {k: 'envio', t: 'Envio nº', ord: 'envio'},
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
  const GRAFICOS = {
    logins: {tipo: 'barras', filtro: 'login', vazio: 'Nenhuma remessa na rota errada com esses filtros.'},
    turnos: {tipo: 'rosca', filtro: 'turno', vazio: 'Nenhuma remessa na rota errada com esses filtros.'},
    destinos: {tipo: 'barras', filtro: 'rota', vazio: 'Nenhuma rota com erro.'},
    segmentos: {tipo: 'barras', filtro: 'segmento', vazio: 'Nenhum segmento com erro.'},
    viagens: {tipo: 'barras', filtro: 'viagem', vazio: 'Nenhum ID com erro.'},
    corretos: {tipo: 'barras', filtro: 'correto', vazio: 'Nenhuma remessa na rota errada.'}
  };

  const st = {
    filtros: {ini: '', fim: '', linha: '', rota: '', correto: '', seg1: '', seg2: '', viagem: '', login: '', turno: '', envio: ''},
    situacao: 'incorreta', busca: '', ordem: '', dir: 'desc', pagina: 1, tamanho: 50,
    ultimo: null, seq: 0, controle: null, timer: null, carregadoEm: 0, falhaRede: '', aviso: '',
    envioAtual: null, envio: null, seqEnvio: 0, controleEnvio: null, enviando: false,
    chartOk: null, graficos: {}, verTabela: {}, assinaturaAlertas: '', assinaturaOpcoes: {}, rotasCarregadas: false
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

  // ------------------------------------------------------------------------------------------------- ciclo de atualização
  let emCiclo = null;
  function ciclo() {
    clearTimeout(st.timer);
    const atual = Promise.all([carregar(), st.envioAtual ? carregarEnvio() : null]).catch(() => {}).finally(() => {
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
    const env = st.envio && st.envio.envio, esperandoJms = env && env.estado === 'importacao';
    st.timer = setTimeout(ciclo, st.falhaRede ? 15000 : ocupado() ? 1500 : esperandoJms ? 5000 : 30000);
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
    $('historicoInfo').textContent = periodo + ' · ' + fmt(j.kpis.envios) + ' envio(s) · ' + fmt(j.kpis.remessas) + ' remessas';
    $('rodape').textContent = 'Conferência de remessas na rota errada · versão ' + j.estado.versao;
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
    if (e && e.versao && e.versao !== VERSAO_TELA) {
      lista.push({tipo: 'erro', texto: 'A janela preta está rodando a versão ' + e.versao + ' e esta tela é da versão ' + VERSAO_TELA + '.',
        extra: 'Feche a janela preta (o app) e abra o iniciar.bat de novo; depois aperte F5 aqui.'});
    }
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
      if (a.acoes) caixa.appendChild(el('div', {classe: 'alerta-acoes'}, a.acoes.map(x => el('button', {type: 'button', classe: 'btn btn-p', texto: x.rotulo, onclick: x.acao}))));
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
  function mostrarArquivo() {
    const arq = $('eArquivo').files && $('eArquivo').files[0];
    $('eContagem').textContent = arq ? 'Arquivo: ' + arq.name + ' (' + fmt(Math.ceil(arq.size / 1024)) + ' KB)' : 'Nenhum arquivo anexado.';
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
    const arq = $('eArquivo').files && $('eArquivo').files[0];
    const erro = m => { res.className = 'resultado erro'; res.textContent = m; };
    if (!viagem) { erro('Digite o ID de viagem.'); $('eViagem').focus(); return; }
    if (!rota) { erro('Escolha a rota do ID.'); $('eRota').focus(); return; }
    if (!arq) { erro('Anexe o modelo com as remessas (运单号导入查询模板) ou o arquivo da Central de Downloads.'); $('eArquivo').focus(); return; }
    if (arq.size > 15 * 1024 * 1024) { erro('Arquivo grande demais (máximo 15 MB).'); return; }
    st.enviando = true;
    $('eEnviar').disabled = true;
    $('eEnviar').textContent = 'Conferindo…';
    res.className = 'resultado';
    res.textContent = 'Lendo o arquivo do JMS…';
    try {
      const j = await pedirJson('api/conferir', {method: 'POST', json: {viagem, rota, arquivo: base64(await arq.arrayBuffer()), nomeArquivo: arq.name}});
      if (!j.ok) { erro(j.erro || 'Não consegui conferir.'); return; }
      guardar('rre_ultimo', {viagem: j.viagem, rota: j.rota});
      res.className = 'resultado ok';
      const ja = j.jaConferidas ? ' (' + fmt(j.jaConferidas) + ' já enviadas antes neste ID)' : '';
      res.textContent = j.modo === 'completou' ? j.msg + ' Conferindo o envio nº ' + j.n + '…'
        : j.modo === 'modelo' && j.faltam ? 'Envio nº ' + j.n + ': ' + fmt(j.lidas) + ' remessa(s) do modelo' + ja + '. ' + (st.ultimo && st.ultimo.estado &&
          st.ultimo.estado.importarNoJms === false ? 'Faça a importação no JMS com este mesmo arquivo: o app acha o resultado na Central de Downloads e confere.'
          : 'O app está fazendo a importação no JMS e vai pegar o resultado na Central de Downloads: acompanhe abaixo.')
          : 'Envio nº ' + j.n + ': ' + fmt(j.lidas) + ' remessa(s)' + ja + '. Conferindo…';
      res.dataset.envio = String(j.n);
      $('eArquivo').value = '';
      mostrarArquivo();
      abrirEnvio(j.dia, j.n, true);
    } catch (e) { erro('Não consegui conferir: ' + e.message); }
    finally {
      st.enviando = false;
      $('eEnviar').disabled = false;
      $('eEnviar').textContent = 'Conferir';
    }
  }
  function abrirEnvio(dia, n, rolar) {
    st.envioAtual = {dia, n};
    st.envio = null;
    guardar('rre_envio', st.envioAtual);
    $('resultadoEnvio').hidden = false;
    $('resTitulo').textContent = 'Envio nº ' + n;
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
  }
  function desenharEnvio(j) {
    const e = j.envio, v = j.viagem || {}, es = j.estado || {}, s = e.situacoes || {};
    $('resTitulo').textContent = 'Envio nº ' + e.n + ' · ID ' + e.viagem;
    $('resSub').textContent = 'Rota do ID: ' + (v.rota || e.rota) + (v.doca ? ' (doca ' + v.doca + ')' : '') + ' · enviado ' + dataHoraBr(e.quandoTexto) +
      ' · ' + fmt(e.lidas) + ' remessa(s)' + (e.jaConferidas ? ', ' + fmt(e.jaConferidas) + ' já enviadas antes' : '') + (e.arquivo ? ' · arquivo ' + e.arquivo : '') +
      (e.colunas && e.colunas.indexOf('login') >= 0 ? ' · com "Digitalizado por"' : '');
    const msgEnvio = $('eResultado');
    if (msgEnvio.dataset.envio === String(e.n) && (e.estado === 'pronto' || e.estado === 'erro')) {
      // A mensagem "Consultando…" do formulário vira o resumo do envio (o detalhe está no resultado abaixo).
      msgEnvio.dataset.envio = '';
      msgEnvio.className = 'resultado ' + (e.estado === 'pronto' ? 'ok' : 'erro');
      msgEnvio.textContent = e.estado === 'pronto' ? 'Envio nº ' + e.n + ' conferido: ' + fmt(e.incorretas) + ' remessa(s) na rota errada. Pode anexar o próximo arquivo.'
        : 'O envio nº ' + e.n + ' parou: veja o aviso no resultado abaixo.';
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
    $('resErrosSub').textContent = e.conferidas ? pct(e.taxa) + ' das conferidas' + (pronto && !e.incorretas ? ' · tudo certo' : '') : (pronto ? 'Nenhuma remessa conferida' : e.estado === 'importacao' ? 'Esperando o resultado do JMS' : 'Conferindo…');
    $('resConferidas').textContent = fmt(e.conferidas);
    $('resConferidasSub').textContent = 'de ' + fmt(e.remessas) + ' remessa(s) novas deste envio';
    $('resViagem').textContent = fmt(v.incorretas);
    $('resViagemSub').textContent = 'na rota errada de ' + fmt(v.conferidas) + ' conferidas (' + pct(v.taxa) + ') · ' + fmt(v.envios) + ' envio(s) do ID hoje';
    const pend = (s.sem_segmento || 0) + (s.fora_tabela || 0) + (s.aguardando || 0) + (s.sem_rota || 0);
    $('resPendentes').textContent = fmt(pend);
    $('resPendentesSub').textContent = [s.aguardando ? fmt(s.aguardando) + (e.estado === 'importacao' ? ' esperando o resultado do JMS' : ' sem o resultado do JMS') : '', s.sem_segmento ? fmt(s.sem_segmento) + ' sem 3 Segmentos' : '',
      s.fora_tabela ? fmt(s.fora_tabela) + ' código fora da tabela' : '', s.sem_rota ? fmt(s.sem_rota) + ' rota fora da tabela' : ''].filter(Boolean).join(' · ') || 'nenhuma';
    const avisos = [];
    if (e.estado === 'erro' && e.msg) avisos.push(alerta('erro', e.msg));
    (e.avisos || []).forEach(a => avisos.push(alerta(/^O ID .* estava com a rota/.test(a) ? 'aviso' : 'info', a)));
    trocar($('resAvisos'), avisos);
    $('resRepetir').hidden = !(e.estado === 'erro' || (e.avisos || []).some(a => /^Quem bipou: (sem acesso ao JMS|.*(AuthToken|página|rede|bloque))/i.test(a)));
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
      : e.estado === 'importacao' ? 'Esperando o resultado da importação do JMS: veja acima.' : 'Conferindo: as remessas erradas aparecem aqui.';
    if (j.totalErradas > mostrar.length) {
      vazia.hidden = false;
      vazia.textContent = 'Mostrando 500 de ' + fmt(j.totalErradas) + ': use "Ver no histórico" ou baixe a planilha.';
    }
  }
  /** Envio do modelo esperando o resultado da "Consultas por importação": o que o app achou na Central de Downloads. */
  function desenharImportacao(j) {
    const e = j.envio, caixa = $('resImportacao'), mostrar = e.estado === 'importacao';
    caixa.hidden = !mostrar;
    if (!mostrar) return;
    const es = j.estado || {}, semToken = !es.token, imp = e.importacao;
    $('impInfo').textContent = fmt(j.faltam) + ' remessa(s) esperando o 3 Segmentos';
    // Passo 1: a importação no JMS (o app faz sozinho, se "importarNoJms" estiver ligado no config.json)
    const appImporta = es.importarNoJms !== false && e.origem === 'modelo';
    $('impPasso1').firstChild.textContent = appImporta ? 'O app faz a importação no JMS (' : 'No JMS, faça a importação com o mesmo modelo (';
    $('impImportar').hidden = !appImporta || !imp || imp.estado === 'enviando';
    $('impImportar').disabled = semToken;
    $('impImportarMsg').textContent = !appImporta ? 'Gestão de pedido JMS de remessa › Consultas por importação › Fazer upload de arquivo › Confirmação de importação.'
      : semToken ? 'Sem AuthToken o app não fala com o JMS: cole o AuthToken em Configurações (ou faça a importação no JMS e anexe abaixo o arquivo da Central).'
        : !imp ? 'Começando a importação…' : hora(imp.quando) + ' · ' + imp.msg;
    $('impImportarMsg').className = 'imp-central' + (imp && imp.estado === 'erro' ? ' vermelho' : '');
    $('impCentral').disabled = semToken;
    $('impCentralMsg').textContent = semToken ? 'Sem AuthToken o app não olha a Central de Downloads: baixe o arquivo lá e anexe abaixo (ou cole o AuthToken em Configurações).'
      : e.central && e.central.msg ? hora(e.central.quando) + ' · ' + e.central.msg + ' (o app olha de novo a cada 30 s)'
        : 'Procurando na Central de Downloads…';
    $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length);
  }
  async function importarDeNovo() {
    const e = st.envio && st.envio.envio;
    if (!e) return;
    $('impImportar').disabled = true;
    $('impImportarMsg').textContent = 'Enviando a planilha ao JMS…';
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(e.dia) + '&n=' + encodeURIComponent(e.n), {method: 'POST', json: {acao: 'importar'}});
      $('impImportarMsg').textContent = j.ok ? j.msg : j.erro;
    } catch (err) { $('impImportarMsg').textContent = 'Não consegui: ' + err.message; }
    finally { $('impImportar').disabled = false; }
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
  /** O arquivo da Central de Downloads anexado no envio que espera: completa o envio (mesmo ID e rota). */
  async function enviarResultado() {
    const e = st.envio && st.envio.envio, arq = $('impArquivo').files && $('impArquivo').files[0], res = $('impResultado');
    if (!e || !arq) return;
    $('impEnviar').disabled = true;
    res.className = 'resultado';
    res.textContent = 'Lendo o arquivo…';
    try {
      const j = await pedirJson('api/conferir', {method: 'POST', json: {viagem: e.viagem, rota: e.rota, arquivo: base64(await arq.arrayBuffer()), nomeArquivo: arq.name}});
      res.className = 'resultado ' + (j.ok ? 'ok' : 'erro');
      res.textContent = j.ok ? (j.modo === 'completou' ? j.msg : 'Envio nº ' + j.n + ' criado com as remessas novas do arquivo.') : j.erro;
      if (j.ok) $('impArquivo').value = '';
    } catch (err) { res.className = 'resultado erro'; res.textContent = err.message; }
    finally { $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length); }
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
    mudou();
    document.querySelector('.divisor').scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  async function apagarEnvio(dia, n) {
    if (!window.confirm('Apagar o envio nº ' + n + '? As remessas dele saem do histórico (as de outros envios ficam).')) return;
    try {
      const j = await pedirJson('api/envio?dia=' + encodeURIComponent(dia) + '&n=' + encodeURIComponent(n), {method: 'DELETE'});
      if (!j.ok) { window.alert(j.erro || 'Não consegui apagar.'); return; }
      if (st.envioAtual && st.envioAtual.dia === dia && st.envioAtual.n === n) fecharEnvio();
      if (String(st.filtros.envio) === String(n)) st.filtros.envio = '';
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
    $('chipEnvioTexto').textContent = st.filtros.envio ? 'Envio nº ' + st.filtros.envio : '';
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
    $('kConferidasSub').textContent = 'de ' + fmt(k.remessas) + ' remessas enviadas · ' + fmt(k.envios) + ' envio(s)';
    $('kViagens').textContent = fmt(k.viagensComErro);
    $('kViagensSub').textContent = 'de ' + fmt(k.viagens) + ' IDs conferidos';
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
    if (nome === 'logins') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total ? 'de ' + fmt(o.total) + ' remessas bipadas (' + pct(o.n / o.total) + ')' : '', chave: o.k, cor: o.k === NAO_INFORMADO ? COR.cinza : ''}));
    if (nome === 'viagens') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Rota: ' + o.extra : '', chave: o.k}));
    if (nome === 'segmentos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.extra ? 'Deveria ir para: ' + o.extra : '', chave: o.k}));
    if (nome === 'turnos') return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total ? fmt(o.total) + ' remessas no turno · ' + pct(o.n / o.total) + ' com erro' : '', chave: o.k}));
    return lista.map(o => ({rotulo: o.k, valor: o.n, extra: o.total && nome === 'destinos' ? 'de ' + fmt(o.total) + ' remessas conferidas no ID' : '', chave: o.k}));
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
    const corDe = i => (cfg.tipo === 'rosca' ? COR[i.rotulo.toLowerCase()] || COR.vermelho : i.cor || COR.vermelho);
    vazio.hidden = total > 0;
    vazio.textContent = total > 0 ? '' : cfg.vazio;
    let lista = area.querySelector('.lista-barras');
    if (st.chartOk === true) {
      if (lista) lista.remove();
      canvas.hidden = total === 0;
      const cores = itens.map(corDe);
      const dataset = {data: itens.map(i => i.valor), backgroundColor: cores, hoverBackgroundColor: cfg.tipo === 'rosca' ? cores : itens.map(i => (i.cor ? '#6B7280' : COR.vermelhoEscuro)),
        borderWidth: cfg.tipo === 'rosca' ? 2 : 0, borderColor: '#FFFFFF', borderRadius: cfg.tipo === 'rosca' ? 0 : 4, maxBarThickness: 18};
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
      trocar(cartao.querySelector('.legenda'), itens.map(i => el('button', {type: 'button', onclick: () => aoClicar(nome, i.chave), title: 'Filtrar ' + i.rotulo}, [
        el('i', {style: 'background:' + corDe(i)}), el('span', {texto: i.rotulo}), el('b', {texto: fmt(i.valor)}),
        el('span', {classe: 'apagado', texto: total ? '(' + pct(i.valor / total) + ')' : ''})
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

  // ------------------------------------------------------------------------------------------------- envios e remessas
  function desenharEnvios(envios) {
    trocar($('enviosCorpo'), envios.map(e => el('tr', null, [
      el('td', {classe: 'forte', texto: String(e.n)}), el('td', {texto: dataHoraBr(e.quandoTexto)}), el('td', {texto: e.viagem}), el('td', {texto: e.rota}),
      el('td', {classe: 'num', texto: fmt(e.remessas)}), el('td', {classe: e.incorretas ? 'vermelho' : null, texto: fmt(e.incorretas)}),
      el('td', {texto: e.conferidas ? pct(e.taxa) : '–'}), el('td', {title: e.msg || null}, [el('span', {classe: 'estado-envio ' + e.estado, texto: ESTADOS[e.estado] || e.estado})]),
      el('td', null, [el('div', {classe: 'acoes-linha'}, [
        el('button', {type: 'button', classe: 'btn btn-p', texto: 'Ver', onclick: () => abrirEnvio(e.dia, e.n, true)}),
        el('button', {type: 'button', classe: 'btn btn-p', texto: String(st.filtros.envio) === String(e.n) ? 'Tirar filtro' : 'Filtrar', onclick: () => setFiltro('envio', String(e.n))}),
        el('button', {type: 'button', classe: 'btn btn-p btn-perigo', texto: 'Apagar', onclick: () => apagarEnvio(e.dia, e.n)})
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
      $('cfgDias').textContent = j.diasGravados && j.diasGravados.length ? j.diasGravados.map(diaBr).join(', ') : 'nenhum ainda';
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
      const ant = (j.anteriores || []).map(t => diaBr(t.desde));
      $('rotasInfo').textContent = (j.erro ? 'Atenção: ' + j.erro + ' · ' : '') + 'Troncal: ' + (at.troncal || '?') + ' · Secundária: ' + (at.secundaria || '?') +
        (j.valeDesde ? ' · Vale desde ' + diaBr(j.valeDesde) + (ant.length ? ' (os dias antes são conferidos com a tabela anterior, de ' + ant.join(', ') + ')' : '') : '') +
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
    $('eArquivo').addEventListener('change', () => { mostrarArquivo(); $('eResultado').textContent = ''; });
    $('eViagem').addEventListener('blur', () => { $('eViagem').value = $('eViagem').value.trim().toUpperCase().replace(/\s+/g, ''); });
    $('resCopiar').addEventListener('click', copiarErradas);
    $('resHistorico').addEventListener('click', verNoHistorico);
    $('resRepetir').addEventListener('click', repetirEnvio);
    $('impEnviar').addEventListener('click', enviarResultado);
    $('impCentral').addEventListener('click', procurarCentral);
    $('impImportar').addEventListener('click', importarDeNovo);
    $('impArquivo').addEventListener('change', () => { $('impEnviar').disabled = !($('impArquivo').files && $('impArquivo').files.length); $('impResultado').textContent = ''; });
    $('cfgOperadorSalvar').addEventListener('click', salvarOperador);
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
    lerHash();
    montarCabecalho();
    ligar();
    sincronizarCampos();
    const ultimo = lembrar('rre_ultimo');
    if (ultimo && ultimo.viagem) $('eViagem').value = ultimo.viagem;
    const envio = lembrar('rre_envio');
    if (envio && /^\d{4}-\d{2}-\d{2}$/.test(envio.dia) && Number(envio.n) > 0) {
      st.envioAtual = {dia: envio.dia, n: Number(envio.n)};
      $('resultadoEnvio').hidden = false;
      $('resTitulo').textContent = 'Envio nº ' + envio.n;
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
