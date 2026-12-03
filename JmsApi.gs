/**
 * J&T Dashboard — Cliente da API JMS (servidor). Nenhum segredo vai ao HTML.
 *
 * Correções da V3 em relação ao JmsApi (1).gs:
 *  1. Routernamelist era enviado com caracteres chineses crus. Cabeçalhos HTTP só
 *     aceitam ASCII; o navegador envia o valor codificado (%E7%BB%8F...%3E...).
 *     Agora o valor é codificado com encodeURIComponent — idêntico à captura.
 *  2. Envio Errado (resumo): a captura inclui countryId: "1" — faltava.
 *  3. Envio Errado (detalhe): faltavam isWrong:"Y" e proxyAreaCode. Sem isWrong o
 *     JMS devolve TODAS as remessas processadas (≈590 mil/dia) em vez dos erros.
 *  4. Triagem Errada: faltavam timeType:"sign" (resumo e detalhe) e
 *     detailType:"wrongType12Count"; o detalhe usa transferAgentCode (não
 *     transferCenterAgentCode) e não envia dateType.
 *  5. Routename por indicador (padrão = rota da página do JMS, igual ao
 *     ErrorSendRate validado no Envio Errado), configurável por propriedade.
 *  6. Routername/Routernamelist reais capturados ao vivo (DevTools) para Triagem
 *     Errada, Falta de Bipagem (Recebimento/Expedição), SC→SC e SC→DC.
 *
 * V3.7 (diagnóstico "gráficos sem valores / fica carregando / dá erro"):
 *  7. Página de detalhe de 1000 registros (antes 100): 10× menos requisições.
 *     Se o JMS recusar ou cortar o tamanho, o robô desce (500, 200, 100...) e
 *     GUARDA o limite aprendido por rota (JMS_PAGE_SIZE_<ROTA>).
 *  8. Dias muito grandes (SC→SC ≈ 34 mil remessas/dia) são baixados em fatias de
 *     horário, sem paginação profunda (o JMS costuma falhar além de ~10 mil).
 *     Se o JMS ignorar a hora no filtro, o robô percebe (a soma das fatias não
 *     bate com o total) e volta ao modo normal.
 *  9. Token expirado agora é reconhecido também quando vem com HTTP 200 + código
 *     da aplicação, redirecionamento ou página HTML de login — a fila pausa a rota
 *     em vez de gastar tentativas, e o painel mostra o que fazer.
 * 10. Mensagem do JMS (código + msg) aparece no erro; antes a tela dizia
 *     "ver excerto abaixo" e não mostrava nada.
 */

function jmsReadProperties_() { return scriptProps_(); }

/**
 * Escolha UMA combinação aprovada para a rota consultada:
 * AUTHTOKEN (padrão se JMS_AUTHTOKEN existir), AUTHTOKEN_COOKIE, AUTHTOKEN_AUTHORIZATION,
 * AUTHTOKEN_COOKIE_AUTHORIZATION, AUTHORIZATION, COOKIE ou AUTHORIZATION_COOKIE.
 */
function jmsAuthMode_(p) {
  const mode = String(p.JMS_AUTH_MODE || (p.JMS_AUTHTOKEN ? 'AUTHTOKEN' :
    p.JMS_AUTHORIZATION && p.JMS_COOKIE ? 'AUTHORIZATION_COOKIE' :
    p.JMS_AUTHORIZATION ? 'AUTHORIZATION' : 'COOKIE')).trim().toUpperCase();
  const accepted = [
    'AUTHTOKEN', 'AUTHTOKEN_COOKIE', 'AUTHTOKEN_AUTHORIZATION',
    'AUTHTOKEN_COOKIE_AUTHORIZATION', 'AUTHORIZATION', 'COOKIE', 'AUTHORIZATION_COOKIE'
  ];
  if (accepted.indexOf(mode) === -1) throw new Error('JMS_AUTH_MODE inválido. Use um dos modos documentados.');
  return mode;
}

/** Assinatura das credenciais atuais: muda quando o responsável troca o token. */
function credentialSignature_() {
  const p = scriptProps_();
  return hashText_([p.JMS_AUTH_MODE, p.JMS_AUTHTOKEN, p.JMS_COOKIE, p.JMS_AUTHORIZATION].join('\u0001'));
}

/**
 * Cabeçalhos de rota do gateway JMS. O padrão de "Routename" é o nome da página
 * do JMS (último trecho da URL da tela), como no ErrorSendRate capturado.
 * Para mudar: JMS_ROUTENAME_<ROTA> e JMS_ROUTENAMELIST_<ROTA>; use NONE para não enviar.
 * <ROTA> = WRONG_SEND | SORTING_ERROR | MISSING_SCAN | SC_SC | SC_DC | DAMAGE | LOSS | PROBLEM_PIECE | ARRIVAL | SEND | TRACKING | LOTS | NOMOVE
 *          | SCANQUERY | PA_MISSING | TRANSIT_PORT
 */
const JMS_ROUTES_ = [
  {key: 'WRONG_SEND', pattern: /\/center_wrong_send_(?:total|detail|sum)(?:\?|$)/, name: 'ErrorSendRate', list: '经营指标>时效>错发率'},
  // Routename correto tem sufixo "|biIndex" (faltava; o resumo aceitava sem, mas o
  // detalhe não). Routernamelist capturado ao vivo no DevTools (tela de Triagem Errada).
  {key: 'SORTING_ERROR', pattern: /\/center_error_rate_new_(?:total|detail|sum|update)(?:\?|$)/, name: 'ErrorRateStandard|biIndex', list: '经营指标>操作>错分率'},
  {key: 'MISSING_SCAN', pattern: /\/center_missscan_next_(?:total|detail|sum)(?:\?|$)/, name: 'BuildSideLeakageNewNew', list: '经营指标>操作>漏扫报表>中心到发漏扫报表new'},
  {key: 'SC_SC', pattern: /\/departure_transport_timely_(?:total_verification|rate_verification|sum_verification)(?:\?|$)/, name: 'OutboundTransshipmentNew', list: '经营指标>时效>出港转运及时率(新)'},
  {key: 'SC_DC', pattern: /\/inward_transport_timely_rate_(?:total|detailed|sum)(?:\?|$)/, name: 'TimelinessRatio', list: '经营指标>时效>进港转运及时率'},
  // Avaria: tela Qualidade de serviço > Gerenciamento de relatórios > Relatório de Taxa de Avaria (/serviceQualityIndex/damageRate).
  // Routename = nome da página (mesma regra das outras telas: a Consulta de Pacote Problemático, capturada,
  // segue ela). O Routernamelist NÃO foi capturado: se o JMS recusar, `alt` tem as variantes que o
  // jmsPost_ tenta sozinho (a que funcionar fica em JMS_ROUTE_AUTO_DAMAGE). Captura manual no DevTools:
  // JMS_ROUTENAME_DAMAGE / JMS_ROUTENAMELIST_DAMAGE (sobrepõem tudo).
  {key: 'DAMAGE', pattern: /\/servicequality\/breakage\/rate\/(?:getBreakageRateData|detailBreakageRateData)(?:\?|$)/, name: 'damageRate', list: '服务质量>报表管理>破损率报表',
    alt: [{name: 'damageRate', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // V4.37 — Extravio: Qualidade de serviço > Gerenciamento de relatórios > Relatório de Taxa de Extravio (/serviceQualityIndex/lossRate).
  // Cabeçalhos capturados no DevTools (PDF do pedido): Routename "lossRate" e Routernamelist "服务质量>报表管理>遗失率报表".
  {key: 'LOSS', pattern: /\/servicequality\/missingStatisticsReport\/(?:page|detailPage)(?:\?|$)/, name: 'lossRate', list: '服务质量>报表管理>遗失率报表',
    alt: [{name: 'lossRate', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // Recebimento: fluxo operacional (Operação > Monitoramento de dados > Monitoramento de tipagem de recebimento (novo),
  // /crisbiIndex/ArriveMonitor). Routename = nome da página; Routernamelist não capturado: variantes em `alt`.
  {key: 'ARRIVAL', pattern: /\/bigdataReport\/detail\/arrivalbyday_\w+(?:\?|$)/, name: 'ArriveMonitor', list: '运营>数据监控>到件扫描监控(新)',
    alt: [{name: 'ArriveMonitor', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // Expedição: fluxo operacional (Operação > Monitoramento de dados > Monitoramento de tipagem de expedição (novo),
  // /crisbiIndex/SendOutMonitor). Routename = nome da página (da URL capturada); Routernamelist não capturado: variantes em `alt`.
  {key: 'SEND', pattern: /\/bigdataReport\/detail\/sendbyday_\w+(?:\?|$)/, name: 'SendOutMonitor', list: '运营>数据监控>发件扫描监控(新)',
    alt: [{name: 'SendOutMonitor', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // Rastreamento do pacote (ID de viagem da Expedição). Cabeçalhos de rota não capturados: primeiro sem eles; se o JMS
  // recusar, as variantes de `alt` são testadas sozinhas (JMS_ROUTENAME_TRACKING / JMS_ROUTENAMELIST_TRACKING mandam).
  {key: 'TRACKING', pattern: /\/podTracking\/inner\/query\/keywordList(?:\?|$)/, name: 'NONE', list: 'NONE',
    alt: [{name: 'trackingExpress', list: 'NONE'}, {name: 'waybillTracking', list: 'NONE'}, {name: 'packageTracking', list: 'NONE'}]},
  // Criação de Lotes (Dispositivo inteligente > Materiais ecológicos > Relatório de estatística > Estatística de Criação Recorrente
  // de Eco Bag). V4.21.3: o JMS respondeu HTTP 403 sem o cabeçalho de rota. V4.21.4: capturado ao vivo no DevTools (print do
  // usuário, tela /app/crisbiIndex/CirculationBagReport): Routename "CirculationBagReport|crisbiIndex" e Routernamelist
  // "智能设备>环保物料>统计报表>循环建包统计" (o navegador manda codificado, como headerSafe_). Se o JMS recusar, as variantes
  // de `alt` são testadas sozinhas (a que funcionar fica em JMS_ROUTE_AUTO_LOTS); JMS_ROUTENAME_LOTS / JMS_ROUTENAMELIST_LOTS
  // sobrepõem tudo.
  {key: 'LOTS', pattern: /\/bigdataReport\/detail\/sdploopbagBuildbag\w+(?:\?|$)/, name: 'CirculationBagReport|crisbiIndex',
    list: '智能设备>环保物料>统计报表>循环建包统计',
    alt: [{name: 'CirculationBagReport|crisbiIndex', list: 'NONE'}, {name: 'CirculationBagReport', list: '智能设备>环保物料>统计报表>循环建包统计'},
      {name: 'CirculationBagReport', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // Sem Movimentação (Indicadores de Negócios > Monitoramento de movimentação em tempo real (novo),
  // /businessIndicatorIndex/TrackRealTimeMonitoringNew). Routename = nome da página (regra das outras telas); os cabeçalhos
  // não aparecem na captura: se o JMS recusar, as variantes de `alt` são testadas sozinhas.
  {key: 'NOMOVE', pattern: /\/bigdataReport\/detail\/trajectory_monitor_\w+(?:\?|$)/, name: 'TrackRealTimeMonitoringNew', list: 'NONE',
    alt: [{name: 'NONE', list: 'NONE'}, {name: 'TrackRealTimeMonitoring', list: 'NONE'}]},
  // V4.4: Consulta das bipagens (tempo real) — Operação > Consulta do pacote (lote e login vazios da Triagem errada). A captura
  // mostra a página "scanQueryConstantlyNew" (menu SCAN_QUERY_CONSTANTLY_NEW); os cabeçalhos de rota não aparecem: se o JMS
  // recusar, as variantes de `alt` são testadas sozinhas (JMS_ROUTENAME_SCANQUERY / JMS_ROUTENAMELIST_SCANQUERY mandam).
  {key: 'SCANQUERY', pattern: /\/operatingplatform\/scanRecordQuery\/listPage(?:\?|$)/, name: 'scanQueryConstantlyNew', list: 'NONE',
    alt: [{name: 'NONE', list: 'NONE'}, {name: 'scanQueryConstantly', list: 'NONE'}]},
  // V4.30: PA SHEIN — Indicadores de Negócios > Operação > Relatório de falta de bipagem > Falta de bipe de coleta
  // (/businessIndicatorIndex/NetworkCollectLeakage). Routename = nome da página (regra das outras telas); Routernamelist não
  // capturado: se o JMS recusar, as variantes de `alt` são testadas sozinhas (JMS_ROUTENAME_PA_MISSING / JMS_ROUTENAMELIST_PA_MISSING mandam).
  {key: 'PA_MISSING', pattern: /\/(?:collect|detail)_take_missscan_new(?:\?|$)/, name: 'NetworkCollectLeakage', list: 'NONE',
    alt: [{name: 'NetworkCollectLeakage|businessIndicatorIndex', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // V4.33: Eficiência do SP GRU — Cabine de dados > Análise de entrada e saída de transbordo novo (/dataCabinndex/TransitPortNew).
  // Routename = nome da página (regra das outras telas); Routernamelist não capturado: se o JMS recusar, as variantes de `alt`
  // são testadas sozinhas (JMS_ROUTENAME_TRANSIT_PORT / JMS_ROUTENAMELIST_TRANSIT_PORT mandam).
  {key: 'TRANSIT_PORT', pattern: /\/transit_out_ports_list(?:\?|$)/, name: 'TransitPortNew', list: 'NONE',
    alt: [{name: 'TransitPortNew|dataCabinndex', list: 'NONE'}, {name: 'NONE', list: 'NONE'}]},
  // Consulta de Pacote Problemático: capturado ao vivo (routename problemPieceQuery).
  {key: 'PROBLEM_PIECE', pattern: /\/servicequality\/problemPiece\/registrationPage(?:\?|$)/, name: 'problemPieceQuery', list: '服务质量>异常管理>问题件管理>问题件查询'}
];

/** Cabeçalho HTTP precisa ser ASCII: codifica como o navegador faz (idempotente). */
function headerSafe_(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  return /[^\x20-\x7E]/.test(s) ? encodeURIComponent(s) : s;
}

function routeOf_(url) { return JMS_ROUTES_.filter(r => r.pattern.test(String(url || '')))[0] || null; }
/** Variante de cabeçalho em teste agora (jmsPost_) — {key, v} — ou null. */
var ROUTE_TRY_ = null;
/** Cabeçalhos de rota: propriedade do usuário > variante em teste > variante aprendida (JMS_ROUTE_AUTO_) > padrão. */
function routeVariant_(route, p) {
  if (ROUTE_TRY_ && ROUTE_TRY_.key === route.key) return ROUTE_TRY_.v;
  const auto = Number(p['JMS_ROUTE_AUTO_' + route.key] || 0);
  return auto > 0 && route.alt && route.alt[auto - 1] ? route.alt[auto - 1] : {name: route.name, list: route.list};
}
function jmsRouteHeaders_(url, p) {
  const h = {};
  const route = routeOf_(url);
  if (!route) return h;
  const nameProp = p['JMS_ROUTENAME_' + route.key];
  const listProp = p['JMS_ROUTENAMELIST_' + route.key];
  const v = routeVariant_(route, p);
  const name = String(nameProp !== undefined && nameProp !== '' ? nameProp : v.name).trim();
  const list = String(listProp !== undefined && listProp !== '' ? listProp : v.list).trim();
  if (name && name.toUpperCase() !== 'NONE') h.Routename = headerSafe_(name);
  if (list && list.toUpperCase() !== 'NONE') h.Routernamelist = headerSafe_(list);
  return h;
}

/** Não registra segredos e impede sobrescrita silenciosa nos extras. */
function jmsHeaders_(url) {
  const p = jmsReadProperties_();
  const mode = jmsAuthMode_(p);
  const headers = {
    Accept: 'application/json, text/plain, */*',
    Lang: p.JMS_LANG || 'PT',
    Langtype: p.JMS_LANGTYPE || 'PT',
    Timezone: p.JMS_TIMEZONE || 'GMT-0300'
  };
  const parts = mode.split('_');
  const values = {
    AUTHTOKEN: String(p.JMS_AUTHTOKEN || '').trim(),
    COOKIE: String(p.JMS_COOKIE || '').trim(),
    AUTHORIZATION: String(p.JMS_AUTHORIZATION || '').trim()
  };
  ['AUTHTOKEN', 'COOKIE', 'AUTHORIZATION'].forEach(function (part) {
    if (parts.indexOf(part) !== -1 && !values[part]) {
      throw new Error('Propriedade de autenticação ausente para o modo selecionado: JMS_' + part);
    }
  });
  if (parts.indexOf('AUTHTOKEN') !== -1) headers.AuthToken = values.AUTHTOKEN;
  if (parts.indexOf('COOKIE') !== -1) headers.Cookie = values.COOKIE;
  if (parts.indexOf('AUTHORIZATION') !== -1) headers.Authorization = values.AUTHORIZATION;

  Object.assign(headers, jmsRouteHeaders_(url || '', p));
  let extra;
  try { extra = JSON.parse(p.JMS_EXTRA_HEADERS_JSON || '{}'); }
  catch (_) { throw new Error('JMS_EXTRA_HEADERS_JSON precisa conter um objeto JSON válido.'); }
  if (!extra || Array.isArray(extra) || typeof extra !== 'object') throw new Error('JMS_EXTRA_HEADERS_JSON precisa ser objeto JSON.');
  const blocked = ['authtoken', 'authorization', 'cookie', 'host', 'accept', 'content-type',
    'content-length', 'routename', 'routenamelist', 'routernamelist'];
  Object.keys(extra).forEach(function (name) {
    if (blocked.indexOf(name.toLowerCase()) !== -1) throw new Error('Cabeçalho duplicado/reservado nos extras: ' + name);
    if (!/^[A-Za-z0-9-]+$/.test(name) || extra[name] === null || typeof extra[name] === 'object') {
      throw new Error('Cabeçalho adicional inválido: ' + name);
    }
    headers[name] = headerSafe_(String(extra[name]));
  });
  return headers;
}

/** V4.22: algum painel deste projeto consulta o JMS? (o pacote da Produção do Sorter só lê o sorter da base) */
function usesJms_() { return Object.keys(INDICATORS).some(k => !INDICATORS[k].sorter); }
function validateJmsAuth_() {
  // V4.22: projeto só com a Produção do Sorter — não precisa de AuthToken (Baixar histórico, Atualizar…).
  if (!usesJms_()) return;
  const p = jmsReadProperties_();
  const mode = jmsAuthMode_(p);
  mode.split('_').forEach(function (key) {
    if (!String(p['JMS_' + key] || '').trim()) {
      throw new Error('Credencial exigida pelo JMS_AUTH_MODE não cadastrada: JMS_' + key);
    }
  });
}

/** payload null = GET (os parâmetros vão na URL). */
function jmsRequestObject_(url, payload) {
  if (payload === null) return {url: url, method: 'get', headers: jmsHeaders_(url), followRedirects: false, muteHttpExceptions: true};
  return {
    url: url,
    method: 'post',
    headers: jmsHeaders_(url),
    contentType: 'application/json;charset=UTF-8',
    payload: JSON.stringify(payload || {}),
    followRedirects: false,
    muteHttpExceptions: true
  };
}

function routeName_(url) { return String(url).split('/').pop().split('?')[0]; }

/** Mensagens do JMS que indicam sessão/credencial recusada (mesmo com HTTP 200). */
const JMS_AUTH_MSG_RE_ = /token|登录|登陆|login|expired|expirad|过期|失效|unauthori|未授权|无权限|权限不足|没有权限|认证|会话|session|sess[aã]o/i;

function parseJmsResponse_(resp, url) {
  const status = resp.getResponseCode();
  const route = routeName_(url);
  if (status === 401) {
    throw new Error('HTTP 401 em ' + route + ': autenticação recusada. Confirme AuthToken, Routename e ' +
      'Routernamelist desta rota e se a integração pelos servidores do Google é autorizada.');
  }
  if (status === 403) throw new Error('HTTP 403 em ' + route + ': sem permissão. Solicite à TI acesso autorizado a essa API.');
  if (status >= 300 && status < 400) {
    throw new Error('HTTP ' + status + ' em ' + route + ': o gateway redirecionou (normalmente para a tela de login: sessão do JMS expirada).');
  }
  if (status === 429) throw new Error('HTTP 429 em ' + route + ': limite de requisições do JMS.');
  if (status >= 500) throw new Error('HTTP ' + status + ' em ' + route + ': JMS temporariamente indisponível.');
  if (status < 200 || status >= 300) throw new Error('HTTP ' + status + ' em ' + route + ': requisição não concluída.');
  const text = resp.getContentText('UTF-8');
  let json;
  try { json = JSON.parse(text); }
  catch (_) {
    const start = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[^\x20-\x7EÀ-ÿ]/g, '?');
    if (/^\s*</.test(String(text || ''))) {
      throw new Error('Sessão do JMS expirada ou bloqueada em ' + route + ': o JMS devolveu uma página HTML em vez de dados (código HTML: ' + start + ').');
    }
    throw new Error('HTTP ' + status + ': resposta não é JSON válido em ' + route + ' (início: ' + start + ')');
  }
  if (!json || typeof json !== 'object' || json.fail === true ||
      (json.code !== undefined && json.code !== null && Number(json.code) !== 1 && Number(json.code) !== 200)) {
    const code = json && json.code !== undefined ? String(json.code) : '?';
    const msg = json && (json.msg || json.message) ? String(json.msg || json.message).replace(/\s+/g, ' ').slice(0, 140) : '';
    if (code === '401' || code === '403' || JMS_AUTH_MSG_RE_.test(msg)) {
      throw new Error('Sessão do JMS expirada ou sem permissão em ' + route + ' (código ' + code + (msg ? ': ' + msg : '') +
        '). Gere um novo AuthToken no JMS e atualize JMS_AUTHTOKEN nas Propriedades do script.');
    }
    throw new Error('JMS recusou a consulta em ' + route + ' (código da aplicação ' + code + (msg ? ': ' + msg : '') + ')');
  }
  return json;
}

/** UrlFetch com mensagem clara para falha de rede e para cota do Google esgotada. */
function urlFetch_(req) {
  noteFetches_(1);
  try { return UrlFetchApp.fetch(req.url, req); }
  catch (e) {
    const m = String(e && e.message || e).slice(0, 200);
    if (errorKind_(m) === 'QUOTA') {
      noteFetchQuotaHit_(m);
      throw new Error('Cota diária do Google esgotada ao consultar o JMS: ' + m);
    }
    throw new Error('Falha de rede ao consultar o JMS: ' + m);
  }
}

/** Várias consultas de uma vez (UrlFetchApp.fetchAll), contadas na cota do dia (V4.4.2). */
function fetchAll_(reqs) {
  noteFetches_(reqs.length);
  try { return UrlFetchApp.fetchAll(reqs); }
  catch (e) { noteFetchQuotaHit_(String(e && e.message || e)); throw e; }
}

function isRetryable_(e) {
  const s = String(e && e.message || e);
  return errorKind_(s) === 'OTHER' && /HTTP 429|HTTP 5\d\d|Falha de rede|não é JSON|timeout|timed out/i.test(s);
}

/**
 * Rota com cabeçalho não capturado (ex.: Avaria): quando o JMS recusa (HTTP 401/403, "sem permissão"
 * ou recusa da aplicação), tenta UMA vez cada variante de `alt`. A que funcionar fica gravada em
 * JMS_ROUTE_AUTO_<ROTA> e passa a ser usada em todas as consultas (inclusive as em paralelo).
 * Uma tentativa por rota a cada execução; com propriedade do usuário (JMS_ROUTENAME_/LIST_) não mexe.
 */
const ROUTE_FALLBACK_TRIED_ = {};
function routeFallback_(url, payload, error) {
  const route = routeOf_(url);
  if (!route || !route.alt || ROUTE_FALLBACK_TRIED_[route.key]) return null;
  const p = jmsReadProperties_();
  if (p['JMS_ROUTENAME_' + route.key] || p['JMS_ROUTENAMELIST_' + route.key]) return null;
  const m = String(error && error.message || error);
  if (errorKind_(m) === 'QUOTA' || /Falha de rede|HTTP 5\d\d|HTTP 429|não é JSON|página HTML/.test(m)) return null;
  // Token vencido ("token失效，请重新登录") não é problema de cabeçalho: nada de requisições extras.
  const jmsMsg = (m.match(/\(código ([^)]*)\)/) || [])[1] || '';
  if (/token|登录|登陆|login|expired|expirad|过期|失效|会话|session|sess[aã]o/i.test(jmsMsg)) return null;
  ROUTE_FALLBACK_TRIED_[route.key] = true;
  const current = routeVariant_(route, p);
  const variants = [{name: route.name, list: route.list}].concat(route.alt);
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    if (v.name === current.name && v.list === current.list) continue;
    ROUTE_TRY_ = {key: route.key, v: v};
    try {
      const json = parseJmsResponse_(urlFetch_(jmsRequestObject_(url, payload)), url);
      if (i === 0) deleteProp_('JMS_ROUTE_AUTO_' + route.key); else setProp_('JMS_ROUTE_AUTO_' + route.key, String(i));
      logSync_('INFO', '', '', 'Rota ' + route.key + ': o JMS aceitou Routename "' + v.name + '" / Routernamelist "' + v.list +
        '" (a combinação anterior foi recusada: ' + m.slice(0, 160) + ').');
      return json;
    } catch (e) { /* próxima variante */ }
    finally { ROUTE_TRY_ = null; }
  }
  return null;
}

function jmsPost_(url, payload, attempts) {
  try { return jmsPostOnce_(url, payload, attempts); }
  catch (e) {
    const json = routeFallback_(url, payload, e);
    if (json) return json;
    throw e;
  }
}
function jmsPostOnce_(url, payload, attempts) {
  validateJmsAuth_();
  const tries = Math.min(3, Math.max(1, Number(attempts) || 1));
  let error, authRetried = false;
  // Resposta já pedida em paralelo (prefetchSummaries_) vale como a 1ª tentativa; as seguintes consultam de novo.
  let pre = takePrefetched_(url, payload);
  for (let i = 0; i < tries; i++) {
    try {
      const resp = pre || urlFetch_(jmsRequestObject_(url, payload));
      pre = null;
      return parseJmsResponse_(resp, url);
    }
    catch (e) {
      error = e;
      // HTTP 401/403 isolado pode ser recusa momentânea do gateway (rajada de requisições):
      // UMA nova tentativa antes de tratar como credencial vencida. Token vencido explícito
      // ("Sessão do JMS...") e erro de regra do JMS não se repetem.
      if (/HTTP 40[13]/.test(String(e.message)) && !authRetried) { authRetried = true; Utilities.sleep(2500); i--; continue; }
      if (!isRetryable_(e) || i + 1 >= tries) throw e;
      Utilities.sleep(800 * Math.pow(2, i));
    }
  }
  throw error || new Error('Falha sem diagnóstico.');
}

/**
 * Resumos em paralelo (V3.24): antes de rodar os resumos da fila (ou o botão "Atualizar"), a página 1 de cada um é
 * pedida ao JMS de uma vez (UrlFetchApp.fetchAll) e guardada aqui. jmsPost_ usa a resposta guardada no lugar da 1ª
 * consulta; resposta com erro segue o caminho normal (novas tentativas, variantes de rota, pausa por credencial).
 * Antes, cada resumo esperava o anterior: ~10 consultas em sequência a cada atualização.
 */
var JMS_PREFETCH_ = {};
function prefetchKey_(url, payload) { return url + '\n' + JSON.stringify(payload || {}); }
function takePrefetched_(url, payload) {
  const k = prefetchKey_(url, payload), e = JMS_PREFETCH_[k];
  if (!e) return null;
  // Resumo igual para dois painéis (Falta de Bipagem no Recebimento e na Expedição): a mesma resposta serve os dois.
  if (--e.left <= 0) delete JMS_PREFETCH_[k];
  return e.resp;
}
/** Consultas de resumo em paralelo por rajada (propriedade JMS_PARALELO_RESUMO; padrão 6). */
function summaryParallel_() { return Math.max(1, Math.min(10, Number(getProp_('JMS_PARALELO_RESUMO', '')) || 6)); }
/** items: [{indicator, date}]. Devolve quantas respostas ficaram guardadas. */
function prefetchSummaries_(items) {
  const reqs = [], keys = [], uses = {};
  (items || []).forEach(it => {
    try {
      const cfg = getIndicatorConfig_(it.indicator), url = endpointFor_(cfg, 'summary');
      const payload = buildPayload_(it.indicator, it.date, 1, APP_CONFIG.PAGE_SIZE, false), k = prefetchKey_(url, payload);
      uses[k] = (uses[k] || 0) + 1;
      if (JMS_PREFETCH_[k] || keys.indexOf(k) >= 0) return;
      reqs.push(jmsRequestObject_(url, payload)); keys.push(k);
    } catch (e) { /* o caminho normal mostra o erro deste resumo */ }
  });
  if (reqs.length < 2 && !keys.some(k => uses[k] > 1)) return 0;
  validateJmsAuth_();
  const par = summaryParallel_();
  let n = 0;
  for (let i = 0; i < reqs.length; i += par) {
    let resp;
    try { resp = fetchAll_(reqs.slice(i, i + par)); }
    catch (e) { return n; } // cota/rede: cada resumo consulta sozinho e mostra o erro como antes
    resp.forEach((r, j) => { if (r) { JMS_PREFETCH_[keys[i + j]] = {resp: r, left: uses[keys[i + j]] || 1}; n++; } });
  }
  return n;
}

function recordsOf_(json) {
  if (!json) return [];
  if (json.data && Array.isArray(json.data.records)) return json.data.records;
  if (Array.isArray(json.records)) return json.records;
  if (json.data && Array.isArray(json.data)) return json.data;
  return [];
}

function pagingOf_(json) {
  const d = (json && json.data) || json || {};
  return {
    total: num_(d.total, 0),
    pages: Math.max(1, num_(d.pages, 1)),
    current: Math.max(1, num_(d.current, 1)),
    size: Math.max(1, num_(d.size, APP_CONFIG.PAGE_SIZE))
  };
}

/**
 * Payloads idênticos às requisições capturadas no DevTools (ver PDFs de cada indicador).
 * `win` (opcional) troca a janela do dia por uma fatia de horário {start, end}.
 */
function buildPayload_(indicatorKey, isoDate, page, size, detail, win) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const centerCode = centerCode_();
  const agentCode = agentCode_();
  const pageNo = page || 1;
  const pageSize = size || APP_CONFIG.PAGE_SIZE;
  const w = win || dayWindow_(isoDate, isOperational_(indicatorKey));

  switch (cfg.apiProfile) {
    case 'wrong_send':
      if (detail) {
        return {current: pageNo, size: pageSize, proxyAreaCode: agentCode, transferCenterCode: centerCode,
          startTime: w.start, endTime: w.end, isWrong: 'Y', countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, transferCenterCode: centerCode, dateType: 'detail',
        startTime: w.start, endTime: w.end, countryId: countryId_()};

    case 'sorting_error': {
      const timeType = getProp_('JMS_SORTING_TIME_TYPE', 'sign');
      if (detail) {
        return {current: pageNo, size: pageSize, transferCenterType: '1', detailType: 'wrongType12Count',
          startTime: w.start, endTime: w.end, timeType: timeType, transferAgentCode: agentCode,
          transferCenterCode: centerCode, countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, dateType: 'day', transferCenterType: '1', timeType: timeType,
        startTime: w.start, endTime: w.end, transferCenterCode: centerCode, countryId: countryId_()};
    }

    case 'missing_receipt':
    case 'missing_dispatch':
      if (detail) {
        return {current: pageNo, size: pageSize,
          detailType: cfg.apiProfile === 'missing_receipt' ? 'billcodeArrive' : 'billcodeOut',
          startTime: w.start, endTime: w.end, agentCode: agentCode, centerCode: centerCode, countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, groupKey: 'day', startTime: w.start, endTime: w.end,
        centerCode: centerCode, countryId: countryId_(), dimension: 'center'};

    case 'pa_receipt':
    case 'pa_dispatch': {
      // V4.30: PA SHEIN — payloads da captura (Falta de bipe de coleta): filial (networkCode), regional (agentCode) e origem do
      // pedido (orderSourceCode) da tela; a lista é a do número vermelho da coluna (missing).
      const pa = paFilter_();
      if (detail) {
        return {current: pageNo, size: pageSize, startTime: w.start, endTime: w.end, agentCode: pa.agentCode, countryId: countryId_(),
          missing: cfg.detail.missing, networkCode: pa.networkCode, orderSourceCode: pa.orderSourceCode.slice()};
      }
      return {current: pageNo, size: pageSize, dayKey: 'day', groupKey: 'network', startTime: w.start, endTime: w.end,
        agentCode: pa.agentCode, countryId: countryId_(), networkCode: pa.networkCode, orderSourceCode: pa.orderSourceCode.slice()};
    }

    case 'sc_sc':
      if (detail) {
        return {current: pageNo, size: pageSize, startTime1: w.start, endTime1: w.end, agentCode: agentCode,
          agentName: agentName_(), arrivalTimely: 4, countryId: countryId_(), distributeCode: centerCode,
          distributeName: centerName_()};
      }
      return {current: pageNo, size: pageSize, distributeId: distributeId_(), distributeName: centerName_(),
        distributeCode: centerCode, countryId: countryId_(), dateType: 'day', startTime: w.start, endTime: w.end};

    case 'damage':
      // Relatório de Taxa de Avaria: por dia estatístico, filtrado pela base (código 30001).
      if (detail) {
        return {current: pageNo, size: pageSize, agentAreaCode: centerCode, type: 1, organizationType: 3,
          countryId: countryId_(), statisticalStartDate: isoDate, statisticalEndDate: isoDate};
      }
      return {current: pageNo, size: pageSize, organizationCode: centerCode, organizationType: 3, dateType: 1,
        countryId: countryId_(), startDate: isoDate, endDate: isoDate};

    case 'loss': {
      // V4.37 — Relatório de Taxa de Extravio, por dia estatístico, com os filtros fixos do pedido: Tipo de organização = transit
      // center (lossOrgType_), Nome da base = SP GRU (JMS_CENTER_CODE), Pedidos principais/filhos = Todos (sem mainSubCode).
      // Formato da captura (Regional: networkCode 370000, orgType 1): o resumo pede networkCode + orgType; a lista do número
      // vermelho, agentCode (Regional) + orgType + beginDate/endDate — e o networkCode da base, para ficar só com ela.
      const org = lossOrgType_() || LOSS_ORGTYPES_[0];
      if (detail) {
        return {current: pageNo, size: pageSize, agentCode: agentCode, networkCode: centerCode, orgType: org,
          beginDate: isoDate, endDate: isoDate, countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, networkCode: centerCode, dateType: 1, orgType: org,
        startDate: isoDate, endDate: isoDate, countryId: countryId_()};
    }

    case 'lot_flow':
      // Estatística de Criação Recorrente de Eco Bag: resumo "Sumário por dia" da unidade SC; detalhe = lista do número
      // vermelho (detailType = coluna do resumo) da nossa base, como nas capturas.
      if (detail) {
        const types = cfg.detail.types || [];
        return {current: pageNo, size: pageSize, detailType: (win && win.type) || (types[0] && types[0].type), startTime: w.start, endTime: w.end,
          proxyAreaCode: agentCode, proxyAreaName: agentName_(), proxySiteCode: centerCode, proxySiteName: centerName_(), countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, totalType: 'center', queryType: 'days', startTime: w.start, endTime: w.end, countryId: countryId_()};

    case 'no_move': {
      // Sem Movimentação: payloads da captura. Tempo real (modleType "modern"): o JMS não recebe data (foto do momento).
      // Resumo: os 6 tipos de bipe da tela, pela nossa base (scanCode); lista: o "Total de pedidos sem movimentação"
      // (queryType 2) de UM tipo, pela Unidade responsável. V3.32, Histórico (no_move_hist, captura com Fonte de dados =
      // Histórico): modleType "history" + Data de início/fim da tela; o resumo pode pedir um período (win.from/win.to).
      const types = cfg.detail.types || [], hist = !!cfg.historyOf;
      const dates = p => {
        if (!hist) return p;
        p.startDate = ((win && win.from) || isoDate) + ' 00:00:00';
        p.endDate = ((win && win.to) || isoDate) + ' 23:59:59';
        return p;
      };
      if (detail) {
        const td = types.filter(t => t.type === (win && win.type))[0] || types[0];
        return Object.assign(dates({current: pageNo, size: pageSize, dutyAgentCode: agentCode, dutyCode: centerCode, modleType: hist ? 'history' : 'modern',
          operateType: [td.op], queryType: 2}), {countryId: countryId_()});
      }
      return Object.assign(dates({current: pageNo, size: pageSize, groupType: 'center', modleType: hist ? 'history' : 'modern', operateType: types.map(t => t.op),
        scanAgentCode: agentCode, scanCode: centerCode}), {countryId: countryId_()});
    }

    case 'sc_dc':
      if (detail) {
        return {current: pageNo, size: pageSize, startTime1: w.start, endTime1: w.end,
          destinationCenterCode: centerCode, destinationFinanceCode: agentCode, isOrderSourceCodeNull: 1,
          isTimely: 2, countryId: countryId_()};
      }
      return {current: pageNo, size: pageSize, dateType: 'day', centerCode: centerCode, countryId: countryId_(),
        startTime: w.start, endTime: w.end};
  }
  throw new Error('apiProfile sem payload: ' + cfg.apiProfile);
}

function endpointFor_(cfg, kind) {
  const key = 'JMS_ENDPOINT_' + cfg.key.toUpperCase() + '_' + kind.toUpperCase();
  const override = getProp_(key, '');
  const url = override || (cfg[kind] && cfg[kind].endpoint) || '';
  if (!/^https:\/\/gw\.jtjms-br\.com\//.test(url)) {
    throw new Error('Endpoint JMS indisponível ou não autorizado para ' + cfg.key + '/' + kind);
  }
  return url;
}

function summaryHasMetric_(row, cfg) {
  return cfg.summary.rateKeys.some(k => row[k] !== undefined && row[k] !== null && row[k] !== '');
}

/**
 * Consulta a taxa OFICIAL do JMS. Nunca preenche lacuna com zero.
 * Sem registro → empty=true (ausência real ≠ erro).
 */
/** `extra` (opcional): parâmetros a mais no resumo, ex.: Avaria {mainSubCode: 1} = só pedidos principais. */
/**
 * V4.37 (Extravio): "Tipo de organização" da tela do Relatório de Taxa de Extravio. A captura do PDF é a da Regional (orgType 1 com
 * networkCode 370000); a da base (transit center, SP GRU 30001) não veio. Na primeira consulta o painel pergunta ao JMS com cada
 * candidato e fica com o que devolve a linha da base (networkCode = JMS_CENTER_CODE), guardado em JMS_EXTRAVIO_ORGTYPE_AUTO.
 * A Propriedade JMS_EXTRAVIO_ORGTYPE (número capturado no DevTools) manda sobre a descoberta.
 */
const LOSS_ORGTYPES_ = [3, 2, 4, 5, 6];
let LOSS_TRY_ORG_ = null;
function lossOrgType_() {
  if (LOSS_TRY_ORG_ !== null) return LOSS_TRY_ORG_;
  const fixed = String(getProp_('JMS_EXTRAVIO_ORGTYPE', '') || '').trim();
  if (/^\d+$/.test(fixed)) return Number(fixed);
  const auto = String(getProp_('JMS_EXTRAVIO_ORGTYPE_AUTO', '') || '').trim();
  return /^\d+$/.test(auto) ? Number(auto) : null;
}
function detectLossOrgType_(indicatorKey, isoDate) {
  const cfg = getIndicatorConfig_(indicatorKey), url = endpointFor_(cfg, 'summary'), center = String(centerCode_()).trim(), seen = [];
  let firstErr = null, answered = 0;
  for (let i = 0; i < LOSS_ORGTYPES_.length; i++) {
    const org = LOSS_ORGTYPES_[i];
    let recs, json;
    LOSS_TRY_ORG_ = org;
    try { json = jmsPost_(url, buildPayload_(indicatorKey, isoDate, 1, APP_CONFIG.PAGE_SIZE, false), 1); recs = recordsOf_(json); answered++; }
    catch (e) {
      // Sessão vencida ou cota: o erro de sempre. Outro erro (o JMS recusou o número): tenta o próximo.
      if (errorKind_(String(e && e.message || e)) !== 'OTHER') throw e;
      if (!firstErr) firstErr = e;
      seen.push(org + ': recusado'); continue;
    } finally { LOSS_TRY_ORG_ = null; }
    if (recs.some(r => String(r.networkCode === undefined || r.networkCode === null ? '' : r.networkCode).trim() === center)) {
      setProp_('JMS_EXTRAVIO_ORGTYPE_AUTO', String(org));
      logSync_('INFO', indicatorKey, isoDate, 'Extravio: Tipo de organização "transit center" = orgType ' + org + ' (linha da base ' + center + ' encontrada).');
      // A resposta serve de 1ª página do resumo do dia (a mesma consulta, sem pedir de novo).
      return {org: org, json: json};
    }
    seen.push(org + ': ' + (recs.length ? recs.slice(0, 2).map(r => String(r.networkName || r.agencyName || '?') + ' ' +
      String(r.networkCode || r.agencyCode || '')).join(', ') : 'sem linhas'));
  }
  // O JMS recusou todas as consultas (fora do ar, erro do relatório): o erro dele, como nos outros painéis.
  if (!answered && firstErr) throw firstErr;
  throw new Error('Extravio: o Relatório de Taxa de Extravio não devolveu a linha da base ' + center + ' com nenhum Tipo de organização ' +
    'testado (orgType ' + seen.join(' · ') + '). No JMS, abra o relatório com Tipo de organização = transit center e Nome da base = SP GRU, ' +
    'clique em Consulta e veja no DevTools o "orgType" do Payload do page; cadastre esse número na Propriedade JMS_EXTRAVIO_ORGTYPE.');
}

function fetchSummaryDay_(indicatorKey, isoDate, extra) {
  const cfg = getIndicatorConfig_(indicatorKey);
  // V4.22: Produção do Sorter — o monitor do sorter da base, não o JMS (Sorter.gs).
  if (cfg.sorter) return sorterSummary_(indicatorKey, isoDate);
  // V4.33: Eficiência do SP GRU — o número do JMS e os colaboradores da base do Feishu (Eficiencia.gs).
  if (cfg.efficiency) return efficiencySummary_(indicatorKey, isoDate);
  const endpoint = endpointFor_(cfg, 'summary');
  // V4.37 (Extravio): na primeira consulta, descobre o número do "transit center" no Relatório de Taxa de Extravio.
  const found = cfg.apiProfile === 'loss' && !lossOrgType_() ? detectLossOrgType_(indicatorKey, isoDate) : null;
  const payloadOf = page => Object.assign(buildPayload_(indicatorKey, isoDate, page, APP_CONFIG.PAGE_SIZE, false), extra || {});
  const json = found && !extra ? found.json : jmsPost_(endpoint, payloadOf(1), 2);
  let records = recordsOf_(json);
  const pg = pagingOf_(json);
  if (pg.pages > 100) throw new Error('O resumo retornou mais de 100 páginas para um único dia: ' + cfg.key + ' ' + isoDate);
  for (let page = 2; page <= pg.pages; page++) {
    const next = jmsPost_(endpoint, payloadOf(page), 2);
    records = records.concat(recordsOf_(next));
  }
  if (pg.total > 0 && records.length !== pg.total) {
    throw new Error('JMS informou ' + pg.total + ' registros no resumo, mas entregou ' + records.length + ' em ' + cfg.key + ' ' + isoDate);
  }
  if (!records.length && json && json.data && !Array.isArray(json.data) && summaryHasMetric_(json.data, cfg)) records = [json.data];
  if (!records.length) return {indicator: indicatorKey, date: isoDate, empty: true};
  // V3.36: foto do momento (Sem Movimentação, Tempo real) não tem data — a tabela é a de AGORA, mesmo que a linha traga outra
  // data (antes, uma linha com a data de ontem fazia a consulta inteira ser descartada e o painel ficava com a foto antiga).
  const sameDate = cfg.snapshot ? records.slice() : records.filter(r => {
    const dateValue = firstValue_(r, ['dateTime', 'dt', 'sendDate', 'scanTime', 'countTime', 'statisticalDate', 'statisticsDate'], null);
    return !dateValue || normalizeDateFromValue_(dateValue, isoDate) === isoDate;
  });
  if (!sameDate.length) return {indicator: indicatorKey, date: isoDate, empty: true};
  // Resumo de várias bases (Fluxo de Lotes): só a linha da nossa base (summary.siteField = JMS_CENTER_CODE).
  if (cfg.summary.siteField) {
    // V4.37: siteStrict (Extravio) = só a linha com o código da base (a da Regional vem com o campo vazio e não pode entrar).
    const strict = !!cfg.summary.siteStrict;
    const own = sameDate.filter(r => { const v = r[cfg.summary.siteField]; return (!strict && (v === undefined || v === null || v === '')) || String(v).trim() === String(centerCode_()); });
    if (!own.length) return {indicator: indicatorKey, date: isoDate, empty: true};
    sameDate.length = 0; own.forEach(r => sameDate.push(r));
  }
  // Uma linha por rota (Expedição): soma as colunas e guarda cada rota.
  if (cfg.summary.sumRecords) return summedSummary_(cfg, indicatorKey, isoDate, sameDate);
  // Uma linha por tipo de bipe (Sem Movimentação): soma as colunas e guarda o total de cada tipo.
  if (cfg.summary.byType) return typedSummary_(cfg, indicatorKey, isoDate, sameDate);
  const parsed = sameDate.map(r => {
    const rd = fieldReader_(r);
    const errorRaw = rd(cfg.summary.errorKeys).value;
    const totalRaw = rd(cfg.summary.totalKeys).value;
    const errors = errorRaw === null ? null : num_(errorRaw, null), total = totalRaw === null ? null : num_(totalRaw, null);
    // Tela sem taxa pronta (Recebimento): taxa = erros ÷ total (não chegadas ÷ deve chegar), em %.
    let rate = cfg.summary.rateFromCounts ? (total > 0 && errors !== null ? errors / total * 100 : (total === 0 ? 0 : null))
      : parsePercent_(rd(cfg.summary.rateKeys).value);
    // V3.35 (Avaria): o 总破损率 da tela é a taxa da própria linha. Com "Pedido principal", um dos campos de taxa do JMS vem
    // com a Qtd processada de Todos (o painel mostrava a taxa de Todos: 189,72 no lugar de 190,51). Vale o campo do JMS que
    // é a taxa da linha; nenhum é: o 1º de rateKeys, como sempre. O painel NUNCA calcula a taxa (só escolhe o campo).
    const rf = cfg.summary.rateFromRow;
    let rateField = null;
    if (rf && !cfg.summary.rateFromCounts && errors !== null && total > 0) {
      const own = errors / total * rf.scale;
      rateField = cfg.summary.rateKeys.filter(k => { const v = parsePercent_(rd([k]).value); return v !== null && Math.abs(v - own) <= 0.011; })[0] || null;
      if (rateField) rate = parsePercent_(rd([rateField]).value);
    }
    if (rf) r = Object.assign({}, r, {rateField: rateField || rd(cfg.summary.rateKeys).key || null});
    return {rate: rate, errors: errors, total: total, raw: r};
  });
  let rate, errors, total;
  if (parsed.length === 1) {
    rate = parsed[0].rate; errors = parsed[0].errors; total = parsed[0].total;
  } else {
    if (parsed.some(p => p.total === null || p.total < 0 || p.rate === null)) {
      throw new Error('Resumo segmentado sem denominadores/taxas completos em ' + cfg.key + ' ' + isoDate);
    }
    const totalWeight = parsed.reduce((s, p) => s + p.total, 0);
    if (!totalWeight) throw new Error('Resumo com denominador zero em ' + cfg.key + ' ' + isoDate);
    rate = parsed.reduce((s, p) => s + p.rate * p.total, 0) / totalWeight;
    total = totalWeight;
    errors = parsed.every(p => p.errors !== null) ? parsed.reduce((s, p) => s + p.errors, 0) : null;
  }
  if (rate === null || !Number.isFinite(rate)) {
    const keys = Object.keys(parsed[0].raw || {}).slice(0, 40).join(', ');
    throw new Error('Taxa oficial ausente na resposta do JMS: ' + cfg.key + ' ' + isoDate +
      '. Campos recebidos: ' + keys + '. Ajuste rateKeys em Config.gs.');
  }
  const scale = JTCore_.rateScale(cfg.goal);
  if (rate < 0 || rate > scale) throw new Error('Taxa oficial inválida de ' + rate + (scale === 100 ? '%' : ' ppm') + ' para ' + cfg.key + ' ' + isoDate);
  return {
    indicator: indicatorKey, date: isoDate, rate: rate, errorCount: errors, totalCount: total, empty: false,
    raw: parsed.length === 1 ? deriveSummaryMetrics_(cfg, parsed[0].raw) : {aggregatedRows: parsed.length, source: 'JMS', date: isoDate}
  };
}

/**
 * Números do resumo que a tela mostra em % ("33.44%" → 33.44) e os que são "o restante" (Fluxo de Lotes: não ecológicas =
 * total − ecológicas; taxa não ecológica = 100% − taxa ecológica). Grava no próprio registro (aba RATES).
 */
function deriveSummaryMetrics_(cfg, raw) {
  const sm = cfg.summary || {};
  if (!raw || (!sm.percentMetrics && !sm.derived)) return raw;
  const out = Object.assign({}, raw);
  (sm.percentMetrics || []).forEach(k => { const v = parsePercent_(out[k]); out[k] = v === null ? null : v; });
  Object.keys(sm.derived || {}).forEach(k => {
    const d = sm.derived[k], a = typeof d.from === 'number' ? d.from : num_(out[d.from], null), b = num_(out[d.minus], null);
    out[k] = a === null || b === null || out[d.minus] === null ? null : Math.round((a - b) * 100) / 100;
  });
  return out;
}

/**
 * Resumo com uma linha por rota (Expedição: sendbyday_total). Cada número do dia = SOMA da coluna (como os totais
 * entre parênteses no cabeçalho da tela: "Número total de remessas(117618)"). raw.routes guarda cada rota:
 * {n: próxima parada, c: código (nextstation do detalhe), m: {número: valor}}. Taxa = não chegadas ÷ total (%).
 */
function summedSummary_(cfg, indicatorKey, isoDate, records) {
  const sm = cfg.summary, rf = sm.routeFields || {};
  const metrics = sm.metrics || [], sums = {}, routes = [];
  metrics.forEach(k => { sums[k] = 0; });
  records.forEach(r => {
    const rd = fieldReader_(r), m = {};
    metrics.forEach(k => { const v = rd([k]).value; m[k] = v === null ? 0 : num_(v, 0); sums[k] += m[k]; });
    const name = String(rd([rf.name || 'nextstation']).value || '').trim(), code = String(rd([rf.code || 'nextstationcode']).value || '').trim();
    if (name || code) routes.push({n: name || code, c: code, m: m});
  });
  const total = sm.totalKeys.reduce((a, k) => a + (sums[k] || 0), 0), errors = sm.errorKeys.reduce((a, k) => a + (sums[k] || 0), 0);
  const raw = Object.assign({date: isoDate, source: 'JMS', rows: records.length}, sums, {routes: routes});
  return {indicator: indicatorKey, date: isoDate, rate: total > 0 ? errors / total * 100 : 0, errorCount: errors, totalCount: total, empty: false, raw: raw};
}

/**
 * Resumo com uma linha por tipo de bipe (Sem Movimentação: trajectory_monitor_total), consultado com os 6 tipos da tela.
 * V3.29 (pedido): o número do painel é a linha com o "Horário da última operação" MAIS RECENTE (a mais próxima de
 * agora), não a soma das linhas: total, dias sem movimentação (day1…day30) e taxa vêm dela; refType = posição do tipo
 * dela em detail.types (1…6) — a lista baixada é a desse tipo. O total de cada tipo continua guardado (cartões de cada
 * tipo de bipe) e allTotal = soma da tabela. refTime = horário dessa linha, como número AAAAMMDDhhmmss (sem fuso).
 * Taxa guardada = Taxa de sem mov 14+ dias da linha (day14 ÷ total), a mesma conta da coluna do JMS.
 */
function typedSummary_(cfg, indicatorKey, isoDate, records) {
  const bt = cfg.summary.byType, types = (cfg.detail && cfg.detail.types) || [], sums = {};
  types.forEach(t => { sums[t.type] = 0; });
  let allTotal = 0;
  // V3.37: tipo reconhecido pelo código (中心到件) ou pelo nome da tela (Chegadas ao centro), com ou sem "código/nome".
  const plain = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const typeOf = full => {
    const parts = String(full || '').split('/').map(x => x.trim()).filter(Boolean);
    return types.filter(t => parts.some(p => p === t.op || plain(p) === plain(t.column)))[0] || null;
  };
  const rows = records.map(r => {
    const rd = fieldReader_(r), opFull = String(rd([bt.field]).value || ''), op = opFull.split('/')[0].trim(), m = {};
    (bt.sums || []).forEach(k => { const v = rd([k]).value; m[k] = v === null ? ((bt.optional || []).indexOf(k) >= 0 ? null : 0) : num_(v, 0); });
    const td = typeOf(opFull);
    if (td) sums[td.type] += m.total || 0;
    allTotal += m.total || 0;
    return Object.assign({op: op, time: String(rd([bt.timeField]).value || '').trim(), typeIdx: td ? types.indexOf(td) + 1 : null}, m);
  });
  // V3.36 (pedido): vale a linha MAIS NOVA — o maior "Horário da última operação" da tabela do JMS; as mais antigas são
  // ignoradas. (A V3.34 usava a "mais próxima do relógio do Brasil": com o horário do JMS adiantado — outro fuso —, a mais
  // próxima era a mais ANTIGA.) Horário lido como data e hora, mesmo com outra grafia. Só um horário absurdo (mais de 1 dia
  // à frente de agora: dado inválido) fica de fora. Empate: a de mais pedidos. Sem horário em nenhuma: a de mais pedidos.
  const limit = opTimeSec_(opTimeNum_(Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss'))) + 86400;
  const tsec = r => { const n = opTimeNum_(r.time); return n === null ? null : opTimeSec_(n); };
  // V3.37: linha sem tipo de bipe reconhecido (ex.: linha de total = soma de tudo) nunca é a escolhida.
  const typed = rows.filter(r => r.typeIdx), base = typed.length ? typed : rows;
  const valid = base.filter(r => tsec(r) !== null && tsec(r) <= limit), pool = valid.length ? valid : base;
  const pick = pool.slice().sort((a, b) => ((tsec(b) || 0) - (tsec(a) || 0)) || (b.total || 0) - (a.total || 0))[0];
  const chosen = bt.pickLatest ? pick : null;
  const out = {};
  (bt.sums || []).forEach(k => { out[k] = chosen ? chosen[k] || 0 : rows.reduce((a, r) => a + (r[k] || 0), 0); });
  const ref = chosen ? chosen.time : rows.reduce((m, r) => r.time > m ? r.time : m, ''), refN = opTimeNum_(ref), digits = refN === null ? '' : String(refN);
  const total = out.total || 0;
  const raw = Object.assign({date: isoDate, source: 'JMS', rows: records.length}, out, sums,
    {allTotal: allTotal, refType: chosen ? chosen.typeIdx : null, refOp: chosen ? chosen.op : '',
      refTime: digits.length === 14 ? Number(digits) : null, refTimeText: ref, types: rows});
  return {indicator: indicatorKey, date: isoDate, rate: total > 0 ? Math.round((out.day14 || 0) / total * 10000) / 100 : 0,
    errorCount: total, totalCount: total, empty: false, raw: raw};
}

/** "2026-10-05 07:59:20" (ou "2026/10/5 7:59", ISO…) → 20261005075920; sem data e hora reconhecíveis: null. */
function opTimeNum_(v) {
  const m = /(\d{4})\D(\d{1,2})\D(\d{1,2})(?:\D+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(String(v === null || v === undefined ? '' : v));
  if (!m) return null;
  const p = x => String(Number(x || 0)).padStart(2, '0');
  return Number(m[1] + p(m[2]) + p(m[3]) + p(m[4]) + p(m[5]) + p(m[6]));
}
/** AAAAMMDDhhmmss → segundos (para medir a distância entre dois horários). */
function opTimeSec_(n) {
  const s = String(n);
  return Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)), Number(s.slice(8, 10)), Number(s.slice(10, 12)), Number(s.slice(12, 14))) / 1000;
}

/**
 * Sem Movimentação · Histórico (V3.32): o resumo de um PERÍODO numa consulta só (Data de início e Data final da tela,
 * modleType "history"). O JMS devolve uma linha por dia (dateTime) e tipo de bipe; cada dia vira um resumo como o do tempo
 * real (typedSummary_: vale a linha do horário mais recente). Dia sem linha no período: empty.
 */
function fetchHistoryRange_(indicatorKey, from, to) {
  const cfg = getIndicatorConfig_(indicatorKey);
  if (!cfg.historyOf || !cfg.summary.byType) throw new Error('Indicador sem Histórico por período: ' + indicatorKey);
  const endpoint = endpointFor_(cfg, 'summary');
  const payloadOf = page => buildPayload_(indicatorKey, to, page, APP_CONFIG.PAGE_SIZE, false, {from: from, to: to});
  const json = jmsPost_(endpoint, payloadOf(1), 2);
  let records = recordsOf_(json);
  const pg = pagingOf_(json);
  if (pg.pages > 50) throw new Error('O Histórico retornou mais de 50 páginas para ' + from + ' a ' + to + ' (' + cfg.key + ')');
  for (let page = 2; page <= pg.pages; page++) records = records.concat(recordsOf_(jmsPost_(endpoint, payloadOf(page), 2)));
  if (pg.total > 0 && records.length !== pg.total) {
    throw new Error('JMS informou ' + pg.total + ' registros no Histórico, mas entregou ' + records.length + ' em ' + cfg.key + ' ' + from + ' a ' + to);
  }
  const byDate = {}, site = cfg.summary.siteField;
  records.forEach(r => {
    // Só a nossa base (Unidade responsável = JMS_CENTER_CODE), se o JMS mandar outras.
    if (site) { const v = r[site]; if (!(v === undefined || v === null || v === '' || String(v) === String(centerCode_()))) return; }
    const dv = firstValue_(r, ['dateTime', 'dt', 'statisticalDate'], null);
    const d = dv ? normalizeDateFromValue_(dv, '') : (from === to ? to : '');
    if (!isIso_(d) || d < from || d > to) return;
    (byDate[d] = byDate[d] || []).push(r);
  });
  return dateRangeIso_(from, to).map(d => byDate[d] ? typedSummary_(cfg, indicatorKey, d, byDate[d]) : {indicator: indicatorKey, date: d, empty: true});
}

/**
 * Números do resumo (summary.metrics) numa janela de horário do dia (Recebimento: turnos pelo resumo).
 * Várias linhas na resposta (ex.: por rota) são somadas.
 */
function fetchSummaryMetrics_(indicatorKey, isoDate, win) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const json = jmsPost_(endpointFor_(cfg, 'summary'), buildPayload_(indicatorKey, isoDate, 1, APP_CONFIG.PAGE_SIZE, false, win), 2);
  let recs = recordsOf_(json);
  if (!recs.length && json && json.data && !Array.isArray(json.data) && typeof json.data === 'object' && !json.data.records) recs = [json.data];
  const out = {};
  (cfg.summary.metrics || []).forEach(k => {
    out[k] = recs.reduce((a, r) => { const v = fieldReader_(r)([k]).value; return a + (v === null ? 0 : num_(v, 0)); }, 0);
  });
  return out;
}

/** Várias janelas do resumo de uma vez (UrlFetchApp.fetchAll); janela com falha é refeita sozinha. */
function fetchSummaryMetricsBatch_(indicatorKey, isoDate, wins) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const endpoint = endpointFor_(cfg, 'summary');
  const payload = w => buildPayload_(indicatorKey, isoDate, 1, APP_CONFIG.PAGE_SIZE, false, w);
  let responses;
  try { responses = fetchAll_(wins.map(w => jmsRequestObject_(endpoint, payload(w)))); }
  catch (e) {
    if (errorKind_(String(e && e.message || e)) === 'QUOTA') throw new Error('Cota diária do Google esgotada ao consultar o JMS: ' + String(e && e.message || e).slice(0, 200));
    responses = wins.map(() => null);
  }
  return wins.map((w, i) => {
    let json;
    try { if (!responses[i]) throw new Error('sem resposta'); json = parseJmsResponse_(responses[i], endpoint); }
    catch (e) {
      const m = String(e && e.message || e);
      if (errorKind_(m) === 'QUOTA' || /Sessão do JMS/.test(m)) throw e;
      return fetchSummaryMetrics_(indicatorKey, isoDate, w);
    }
    let recs = recordsOf_(json);
    if (!recs.length && json && json.data && !Array.isArray(json.data) && typeof json.data === 'object' && !json.data.records) recs = [json.data];
    const out = {};
    (cfg.summary.metrics || []).forEach(k => {
      out[k] = recs.reduce((a, r) => { const v = fieldReader_(r)([k]).value; return a + (v === null ? 0 : num_(v, 0)); }, 0);
    });
    return out;
  });
}

function fetchDetailPage_(indicatorKey, isoDate, page, size, win) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const endpoint = endpointFor_(cfg, 'detail');
  const json = jmsPost_(endpoint, buildPayload_(indicatorKey, isoDate, page, size || detailPageSize_(cfg), true, win), 3);
  const p = pagingOf_(json);
  return {records: recordsOf_(json), total: p.total, pages: p.pages, current: p.current, size: p.size};
}

/** Páginas de uma rajada que falharam e foram refeitas uma a uma (o Recebimento reduz o paralelismo com isso). */
var DETAIL_BATCH_RETRIES_ = 0;
/**
 * Baixa várias páginas em paralelo (UrlFetchApp.fetchAll). Cada item: {page, size, win}.
 * Página com falha é refeita individualmente; credencial/cota recusada sobe na hora.
 */
function fetchDetailBatch_(indicatorKey, isoDate, items) {
  if (!items.length) return [];
  validateJmsAuth_();
  const cfg = getIndicatorConfig_(indicatorKey);
  const endpoint = endpointFor_(cfg, 'detail');
  const reqs = items.map(it => jmsRequestObject_(endpoint, buildPayload_(indicatorKey, isoDate, it.page, it.size, true, it.win)));
  let responses;
  try { responses = fetchAll_(reqs); }
  catch (e) {
    const m = String(e && e.message || e);
    if (errorKind_(m) === 'QUOTA') throw new Error('Cota diária do Google esgotada ao consultar o JMS: ' + m.slice(0, 200));
    responses = items.map(() => null);
  }
  return items.map((it, i) => {
    let json;
    try {
      if (!responses[i]) throw new Error('sem resposta');
      json = parseJmsResponse_(responses[i], endpoint);
    } catch (e) {
      // Cota do Google ou token vencido explícito: para na hora. HTTP 401/403 numa rajada
      // paralela é refeito sozinho (jmsPost_ ainda tenta uma vez a mais antes de desistir).
      const m = String(e && e.message || e);
      if (errorKind_(m) === 'QUOTA' || /Sessão do JMS/.test(m)) throw e;
      DETAIL_BATCH_RETRIES_++;
      json = jmsPost_(endpoint, buildPayload_(indicatorKey, isoDate, it.page, it.size, true, it.win), 3);
    }
    const pg = pagingOf_(json);
    return {page: it.page, records: recordsOf_(json), total: pg.total, pages: pg.pages};
  });
}

/** Compatível com a V3: páginas do dia inteiro no tamanho informado (padrão: o do detalhe). */
function fetchDetailPagesParallel_(indicatorKey, isoDate, pages, size) {
  const s = size || detailPageSize_(getIndicatorConfig_(indicatorKey));
  return fetchDetailBatch_(indicatorKey, isoDate, pages.map(p => ({page: p, size: s})));
}

// ------------------------------------------------------------------ tamanho de página e fatias de horário
const PAGE_SIZE_STEPS_ = [1000, 500, 200, 100, 50, 20];

/** JMS_PAGE_SIZE (forçado) > limite aprendido da rota > padrão; nunca acima do máximo da tela (ex.: Avaria = 100). */
function detailPageSize_(cfg) {
  const cap = cfg.detail && cfg.detail.maxPageSize ? cfg.detail.maxPageSize : 2000;
  const forced = Number(getProp_('JMS_PAGE_SIZE', ''));
  if (forced >= 1) return Math.min(cap, Math.floor(forced));
  const learned = Number(getProp_('JMS_PAGE_SIZE_' + cfg.routeKey, ''));
  if (learned >= 1) return Math.min(cap, Math.floor(learned));
  return Math.min(cap, APP_CONFIG.DETAIL_PAGE_SIZE);
}
function learnPageSize_(cfg, size, why) {
  if (getProp_('JMS_PAGE_SIZE', '')) return;
  if (Number(getProp_('JMS_PAGE_SIZE_' + cfg.routeKey, '')) === size) return;
  setProp_('JMS_PAGE_SIZE_' + cfg.routeKey, size);
  logSync_('INFO', cfg.key, '', 'Tamanho de página do detalhe ajustado para ' + size + ' (' + why + ').');
}
function detailMaxOffset_() {
  const v = getProp_('JMS_DETAIL_MAX_OFFSET', '');
  return v === '' ? APP_CONFIG.DETAIL_MAX_OFFSET : Math.max(0, Number(v) || 0);
}
/** Diferença aceita entre o total do JMS e o que foi baixado (o dia corrente muda durante o download). */
function countTolerance_(total) { return Math.max(3, Math.ceil(Number(total || 0) * 0.005)); }
function nextPow2_(n) { let p = 1; while (p < n) p *= 2; return p; }

/** Divide a janela em n partes contíguas (segundos inteiros, sem sobreposição nem buracos). */
function splitWindow_(win, n) {
  const toSec = s => {
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
  };
  const fmt = sec => new Date(sec * 1000).toISOString().replace('T', ' ').slice(0, 19);
  const a = toSec(win.start), b = toSec(win.end) + 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({start: fmt(a + Math.floor((b - a) * i / n)), end: fmt(a + Math.floor((b - a) * (i + 1) / n) - 1)});
  }
  return out;
}

/**
 * Página 1 do dia inteiro, descobrindo o tamanho de página aceito:
 *  - erro com página grande → tenta menor (1000 → 500 → 200 → 100 → 50 → 20);
 *  - o JMS entregou menos que o pedido (e existe mais) → esse é o limite dele.
 */
function probeDetail_(indicatorKey, isoDate, type) {
  const cfg = getIndicatorConfig_(indicatorKey);
  let size = detailPageSize_(cfg);
  let refused = false;
  const win = type ? Object.assign({type: type}, dayWindow_(isoDate, isOperational_(indicatorKey))) : undefined;
  for (;;) {
    let got;
    try { got = fetchDetailPage_(indicatorKey, isoDate, 1, size, win); }
    catch (e) {
      if (/HTTP 404/.test(String(e.message)) && discoverDetailEndpoint_(cfg, isoDate, size, win)) continue;
      const next = PAGE_SIZE_STEPS_.filter(s => s < size)[0];
      if (errorKind_(e.message) !== 'OTHER' || !next || getProp_('JMS_PAGE_SIZE', '')) throw e;
      logSync_('WARN', indicatorKey, isoDate, 'Página de ' + size + ' registros falhou (' + String(e.message).slice(0, 160) + '); tentando ' + next + '.');
      size = next; refused = true;
      continue;
    }
    const n = got.records.length;
    if (n >= 10 && n < Math.min(size, got.total)) {
      size = n;
      learnPageSize_(cfg, size, 'o JMS devolve no máximo ' + n + ' registros por página');
    } else if (refused) learnPageSize_(cfg, size, 'páginas maiores foram recusadas');
    return {records: got.records, total: got.total, size: size};
  }
}

/**
 * Endereço do detalhe não capturado (Recebimento): com HTTP 404, testa as variantes de detail.candidates
 * no mesmo caminho e guarda a que responder em JMS_ENDPOINT_<INDICADOR>_DETAIL. Uma vez por execução.
 */
const DETAIL_DISCOVERY_TRIED_ = {};
function discoverDetailEndpoint_(cfg, isoDate, size, win) {
  const cands = cfg.detail && cfg.detail.candidates;
  const prop = 'JMS_ENDPOINT_' + cfg.key.toUpperCase() + '_DETAIL';
  if (!cands || !cands.length || DETAIL_DISCOVERY_TRIED_[cfg.key] || getProp_(prop, '')) return false;
  DETAIL_DISCOVERY_TRIED_[cfg.key] = true;
  const basePath = String(cfg.detail.endpoint).replace(/[^\/]+$/, '');
  for (let i = 0; i < cands.length; i++) {
    const url = basePath + cands[i];
    if (url === cfg.detail.endpoint) continue;
    try {
      parseJmsResponse_(urlFetch_(jmsRequestObject_(url, buildPayload_(cfg.key, isoDate, 1, size, true, win))), url);
      setProp_(prop, url);
      logSync_('INFO', cfg.key, isoDate, 'Endereço do detalhe encontrado: ' + cands[i] + ' (o padrão respondeu 404).');
      return true;
    } catch (e) { /* próxima variante */ }
  }
  logSync_('WARN', cfg.key, isoDate, 'Nenhum endereço de detalhe respondeu (' + cands.join(', ') + '). Capture no DevTools a chamada ' +
    'ao clicar num número da tela e cadastre a URL em ' + prop + '.');
  return false;
}

/**
 * Plano de download do dia: janelas (1 = dia inteiro; 2, 4... = fatias de horário) e a
 * lista ordenada de pedaços {w: janela, page}. A página 1 de cada janela já vem baixada.
 * Indicador com várias listas no detalhe (detail.types, ex.: Recebimento "Deve chegar" e "Chegou"):
 * um plano por lista, juntos — cada janela leva o `type` e os pedaços dizem de que lista são.
 */
function planDetailDownload_(indicatorKey, isoDate, validateTotal) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const types = detailTypesForDay_(cfg, indicatorKey, isoDate);
  if (types.length === 1 && types[0] === null) return planDetailType_(indicatorKey, isoDate, validateTotal, null);
  // Lista opcional (Recebimento: sem bipe na etapa anterior / nesta base): se o JMS recusar o detailType ou
  // devolver outra coisa, o dia segue com as outras listas. Sessão expirada e cota continuam parando tudo.
  const plans = [], skipped = {};
  types.forEach(t => {
    const td = (cfg.detail.types || []).filter(x => x.type === t)[0] || {};
    try { plans.push(planDetailType_(indicatorKey, isoDate, validateTotal, t)); }
    catch (e) {
      const msg = String(e && e.message || e);
      if (!td.optional || errorKind_(msg) !== 'OTHER') throw e;
      skipped[t] = publicJmsError_(msg).slice(0, 300);
      logSync_('WARN', indicatorKey, isoDate, 'Lista "' + (td.column || t) + '" (' + t + ') não baixada: ' + msg.slice(0, 300));
    }
  });
  if (!plans.length) throw new Error('Nenhuma lista do detalhe pôde ser baixada para ' + indicatorKey + ' ' + isoDate);
  const windows = [], chunks = [];
  plans.forEach(p => {
    const off = windows.length;
    p.windows.forEach(w => windows.push(w));
    p.chunks.forEach(c => chunks.push({w: c.w + off, page: c.page}));
  });
  // Tamanho de página: o menor aceito (todas as listas usam o mesmo endereço).
  return {size: Math.min.apply(null, plans.map(p => p.size)), total: plans.reduce((a, p) => a + p.total, 0),
    known: plans.reduce((a, p) => a + (p.known || p.total), 0), windows: windows, chunks: chunks,
    sliced: plans.some(p => p.sliced), types: plans.map(p => p.windows[0] ? p.windows[0].type : null), skipped: skipped};
}
/**
 * Listas do detalhe de um dia. Sem Movimentação (detail.typeFromSummary, V3.29): só a lista do tipo da linha do horário
 * mais recente do resumo do dia (metrics.refType); sem essa linha (dia sem resumo novo), todas.
 */
function detailTypesForDay_(cfg, indicatorKey, isoDate) {
  const all = detailTypeOrder_(cfg);
  if (!cfg.detail || !cfg.detail.typeFromSummary) return all;
  const r = getRateDay_(indicatorKey, isoDate), idx = r && r.metrics ? Number(r.metrics.refType) : 0;
  const td = idx > 0 ? (cfg.detail.types || [])[idx - 1] : null;
  if (td) return [td.type];
  // V3.37: linha mais nova sem tipo reconhecido — NUNCA a lista de todos os tipos juntos (era "pegar tudo").
  if (r) throw new Error('A linha mais nova do JMS tem um tipo de bipe que o painel não reconhece: a lista não foi baixada para não juntar todos os tipos. ' +
    'Rode diagnosticarSemMovimentacao() e mande o texto.');
  return all;
}
/**
 * Ordem de download das listas do detalhe: `detail.order` (Recebimento: as listas pequenas primeiro, para as
 * tabelas aparecerem em minutos; "Chegou", a maior, por último). Sem `order`, a ordem de `detail.types`.
 */
function detailTypeOrder_(cfg) {
  const types = cfg.detail.types && cfg.detail.types.length ? cfg.detail.types.map(t => t.type) : [null];
  const order = cfg.detail.order || [];
  const rank = t => { const i = order.indexOf(t); return i < 0 ? order.length + types.indexOf(t) : i; };
  return types.slice().sort((a, b) => rank(a) - rank(b));
}
/**
 * V4.38.3/V4.38.4 (Expedição SC → SC de 30/11: "Detalhe bloqueado: retorno maior que o resumo"): limite de segurança da lista
 * do dia. Era fixo (200 mil): num dia de pico (semana da Black Friday) a lista certa passava dele e o dia ficava sem dados.
 *  - Limite fixo: detail.maxPerDay do painel; sem ele, 600 mil na versão Node.js (200 mil no Apps Script).
 *  - Com o resumo do JMS do dia, o limite sobe até esse número + 50% (+1000). Número de referência: o da lista do tipo
 *    (painéis com várias listas); a quantidade de erros quando a lista é a mesma coisa que os erros; nos outros
 *    (SC → SC: a lista traz os fora do prazo E os sem rota, mais que o número de fora do prazo — por isso a V4.38.3 ainda
 *    bloqueava) o TOTAL do dia (enviadas), que a lista nunca passa.
 *  - Teto de memória: 1,5 milhão (Node.js) / 400 mil (Apps Script). Lista de todas as bases (muito maior que o total do dia
 *    da nossa base) continua bloqueada.
 */
function detailDayLimit_(cfg, indicatorKey, isoDate, type) {
  const node = onNode_();
  const base = (cfg.detail && cfg.detail.maxPerDay) || (node ? APP_CONFIG.NODE_MAX_DETAIL_PER_DAY : APP_CONFIG.MAX_DETAIL_PER_DAY);
  const rate = getRateDay_(indicatorKey, isoDate);
  const n = v => v === null || v === undefined || v === '' || !isFinite(Number(v)) ? null : Number(v);
  let exp = null;
  if (rate) {
    if (type) exp = n(rate.metrics ? rate.metrics[type] : null);
    else if (cfg.detailMatchesErrors) exp = n(rate.errorCount);
    else { const e = n(rate.errorCount), t = n(rate.totalCount); exp = e === null && t === null ? null : Math.max(e || 0, t || 0); }
  }
  if (!(exp > 0)) return {limit: base, expected: exp};
  const ceiling = node ? APP_CONFIG.NODE_MAX_DETAIL_CEILING : APP_CONFIG.MAX_DETAIL_PER_DAY * 2;
  return {limit: Math.max(base, Math.min(ceiling, Math.ceil(exp * 1.5) + 1000)), expected: exp};
}
function planDetailType_(indicatorKey, isoDate, validateTotal, type) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const probe = probeDetail_(indicatorKey, isoDate, type);
  // Confere o total ANTES de gastar requisições com fatias (ex.: payload sem filtro).
  if (validateTotal) validateTotal(probe.total, type);
  const lim = detailDayLimit_(cfg, indicatorKey, isoDate, type), maxPerDay = lim.limit;
  if (probe.total > maxPerDay) {
    throw new Error('Detalhe com ' + probe.total + ' registros em ' + indicatorKey + ' ' + isoDate + (type ? ' (' + type + ')' : '') +
      ': acima do limite de segurança (' + maxPerDay + (lim.expected !== null ? '; resumo do JMS: ' + lim.expected : '') + '). Confira o filtro/payload do detalhe.');
  }
  const full = Object.assign(type ? {type: type} : {}, dayWindow_(isoDate, isOperational_(indicatorKey)));
  let windows = [{start: full.start, end: full.end, type: type, total: probe.total, first: probe.records}];
  let sliced = false;
  const limit = detailMaxOffset_();
  // V4.24.3 (Falta de Bipagem na Expedição com 10.906 remessas e o painel com 10 mil): o total da lista pode vir TRAVADO no
  // limite do JMS (10.000) com mais remessas no dia. Com o total no limite (>=, não só acima), o dia vai em fatias de horário,
  // e o tamanho real do dia é o maior entre a lista e o número do resumo (erros do dia).
  const capped = limit > 0 && probe.total >= limit;
  // Total EXATAMENTE no limite = suspeito de trava: vale o resumo, se for maior. Acima do limite o total é real (Recebimento).
  const known = limit > 0 && probe.total === limit ? Math.max(probe.total, summaryErrorsFor_(cfg, indicatorKey, isoDate, type)) : probe.total;
  // V4.25.4 (Triagem Errada e Falta de Bipagem: 9.140 no JMS e 8.140 no painel): o JMS pagina a lista SEM ordem fixa
  // (current/size, sem ordenação) e, de uma página para outra, repete registros e pula outros — uma página de 1.000 inteira
  // voltou repetida. Lista com mais de uma página vai em fatias de horário de no máximo UMA página cada: sem paginação, nada
  // se repete nem some. (Avaria não tem horário no pedido; agrupados têm o próprio download.)
  if (onePageSliceable_(cfg) && known > probe.size) {
    const r = onePageWindows_(indicatorKey, isoDate, full, type, probe.size, probe.total, known, limit);
    if (r.why) {
      setProp_('JMS_NO_SLICE_' + cfg.routeKey, '1');
      logSync_('WARN', indicatorKey, isoDate, 'Fatias de horário desativadas para ' + cfg.routeKey + ': ' + r.why +
        '. Usando paginação normal, com conferência das remessas repetidas.');
    } else {
      windows = r.windows;
      sliced = true;
    }
  }
  // detail.noSlice (Sem Movimentação): a lista não tem horário — fatias de horário trariam a lista inteira em cada uma.
  else if (capped && !(cfg.detail && cfg.detail.noSlice) && !getProp_('JMS_NO_SLICE_' + cfg.routeKey, '')) {
    let n = Math.min(32, nextPow2_(Math.ceil(known / (limit * 0.5))));
    for (let round = 0; round < 4; round++) {
      const parts = splitWindow_(full, n).map(w => Object.assign(w, type ? {type: type} : {}));
      const firsts = fetchDetailBatch_(indicatorKey, isoDate, parts.map(w => ({page: 1, size: probe.size, win: w})));
      const totals = firsts.map(f => f.total);
      let why = sliceProblem_(totals, probe.total, known, isoDate, limit);
      // Todas as fatias no limite, iguais à lista do dia: ou o JMS ignora a hora, ou cada fatia também veio travada.
      // Uma janela de 2 segundos às 00h decide: com a hora ignorada, ela traz o dia inteiro.
      if (!why && totals.length > 1 && totals.every(x => x === probe.total)) {
        const tiny = fetchDetailBatch_(indicatorKey, isoDate, [{page: 1, size: probe.size,
          win: Object.assign({start: full.start, end: full.start.slice(0, 17) + '01'}, type ? {type: type} : {})}])[0];
        if (tiny.total >= probe.total * 0.5) why = 'uma janela de 2 segundos trouxe ' + tiny.total + ' de ' + probe.total + ' (o JMS ignora a hora)';
      }
      if (why) {
        // A soma das fatias não bate com o dia: o JMS ignora a hora (ou filtra outro campo).
        setProp_('JMS_NO_SLICE_' + cfg.routeKey, '1');
        logSync_('WARN', indicatorKey, isoDate, 'Fatias de horário desativadas para ' + cfg.routeKey + ': ' + why + '. Usando paginação normal.');
        windows = [{start: full.start, end: full.end, type: type, total: probe.total, first: probe.records}];
        sliced = false;
        break;
      }
      windows = parts.map((w, i) => ({start: w.start, end: w.end, type: type, total: firsts[i].total, first: firsts[i].records}));
      sliced = true;
      // Fatia com o total no limite também pode estar travada: divide mais.
      const worst = firsts.reduce((m, f) => Math.max(m, f.total), 0);
      if (worst < limit || n >= 32) break;
      n = Math.min(32, n * nextPow2_(Math.ceil(worst / (limit * 0.8))));
    }
  }
  const chunks = [];
  windows.forEach((w, wi) => {
    const pages = Math.ceil(w.total / probe.size);
    for (let p = 1; p <= pages; p++) chunks.push({w: wi, page: p});
  });
  // Com fatias, a soma delas é o total do dia (a lista do dia inteiro pode ter vindo travada no limite).
  const total = sliced ? Math.max(probe.total, windows.reduce((s, w) => s + w.total, 0)) : probe.total;
  return {size: probe.size, total: total, known: Math.max(known, total), windows: windows, chunks: chunks, sliced: sliced};
}

/** V4.25.4: a lista do indicador pode ir em fatias de horário de uma página (pedido com startTime/endTime). */
function onePageSliceable_(cfg) {
  if (cfg.grouped || cfg.byRoute || cfg.sorter || cfg.apiProfile === 'damage') return false;
  if ((cfg.detail && cfg.detail.noSlice) || getProp_('JMS_NO_SLICE_' + cfg.routeKey, '') || getProp_('JMS_PAGINAR', '')) return false;
  return true;
}
/**
 * V4.25.4: fatias do dia com no máximo uma página cada (a 1ª página de cada fatia já é a fatia inteira). Fatia com mais de uma
 * página é dividida de novo (até 2 minutos); a que ainda passar (pico raro) é paginada. {windows} ou {why} quando o JMS não
 * respeita a hora (a soma das fatias não bate com o dia).
 */
function onePageWindows_(indicatorKey, isoDate, full, type, size, dayTotal, known, limit) {
  const tag = w => (type ? Object.assign(w, {type: type}) : w);
  const firsts = parts => {
    const out = [];
    for (let i = 0; i < parts.length; i += 16) {
      fetchDetailBatch_(indicatorKey, isoDate, parts.slice(i, i + 16).map(w => ({page: 1, size: size, win: w}))).forEach(r => out.push(r));
    }
    return out;
  };
  const secs = w => (Date.parse(w.end.replace(' ', 'T') + 'Z') - Date.parse(w.start.replace(' ', 'T') + 'Z')) / 1000 + 1;
  const parts = splitWindow_(full, Math.min(64, nextPow2_(Math.ceil(known / (size * 0.5))))).map(tag);
  const f1 = firsts(parts);
  let why = sliceProblem_(f1.map(f => f.total), dayTotal, known, isoDate, limit);
  // Todas as fatias com o total do dia: uma janela de 2 segundos às 00h decide se o JMS ignora a hora.
  if (!why && f1.length > 1 && f1.every(f => f.total === dayTotal)) {
    const tiny = firsts([tag({start: full.start, end: full.start.slice(0, 17) + '01'})])[0];
    if (tiny.total >= dayTotal * 0.5) why = 'uma janela de 2 segundos trouxe ' + tiny.total + ' de ' + dayTotal + ' (o JMS ignora a hora)';
  }
  if (why) return {why: why};
  let windows = parts.map((w, i) => ({start: w.start, end: w.end, type: type, total: f1[i].total, first: f1[i].records}));
  for (let round = 0; round < 6; round++) {
    const keep = [], big = [];
    windows.forEach(w => (w.total > size && secs(w) >= 120 ? big : keep).push(w));
    if (!big.length) break;
    const subs = [];
    big.forEach(w => splitWindow_(w, Math.min(16, nextPow2_(Math.ceil(w.total / (size * 0.6))))).forEach(x => subs.push(tag(x))));
    const f2 = firsts(subs);
    subs.forEach((x, i) => keep.push({start: x.start, end: x.end, type: type, total: f2[i].total, first: f2[i].records}));
    windows = keep.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  }
  return {windows: windows};
}
/**
 * V4.25.4: identidade de um registro do JMS (todos os campos, menos o número da linha na página). Página repetida = registros
 * iguais; a mesma remessa com outro bipe (outro horário) é outro registro.
 */
const ROW_NUMBER_FIELDS_ = /^(PAGEHELPER_ROW_ID|ROW_ID|ROWNUM|rowId|rowNum|rownum|row_num|rn|RN)$/;
function recordKey_(r) {
  let s = '';
  Object.keys(r || {}).sort().forEach(k => {
    if (ROW_NUMBER_FIELDS_.test(k)) return;
    const v = r[k];
    s += k + '\u0001' + (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)) + '\u0002';
  });
  // cyrb53: 53 bits (sem guardar o texto do registro na memória).
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * V4.24.3: número do resumo do dia para a lista (erros do dia; Recebimento: o número da lista no resumo). 0 sem resumo ou
 * quando a lista não é a mesma coisa que o número do resumo (detailMatchesErrors falso).
 */
function summaryErrorsFor_(cfg, indicatorKey, isoDate, type) {
  try {
    const r = getRateDay_(indicatorKey, isoDate);
    if (!r) return 0;
    if (type) return Number(r.metrics && r.metrics[type]) || 0;
    return cfg.detailMatchesErrors ? Number(r.errorCount) || 0 : 0;
  } catch (e) { return 0; }
}

/**
 * V4.24.3: as fatias de horário servem? Devolve o motivo quando não servem ('' = servem).
 *  - toda fatia com o mesmo total da lista do dia: o JMS ignora a hora (devolve o dia inteiro em cada uma);
 *  - dia fechado com quase tudo numa fatia: o JMS devolve o dia na janela da 00h;
 *  - soma das fatias bem abaixo do dia (pelo resumo, quando a lista vem travada no limite);
 *  - soma bem acima do dia (só com a lista sem trava: travada, o dia real é maior que o total informado).
 */
function sliceProblem_(totals, dayTotal, known, isoDate, limit) {
  const sum = totals.reduce((s, x) => s + x, 0), top = totals.reduce((m, x) => Math.max(m, x), 0);
  const margin = Math.max(countTolerance_(known), known * 0.05);
  // Total exatamente no limite pode estar travado (o dia real é maior); acima dele, é o total real (como antes da V4.24.3).
  const capped = limit > 0 && dayTotal === limit;
  // Fatia exatamente no limite também pode estar travada: a soma das fatias não diz o tamanho do dia.
  const sliceCapped = limit > 0 && totals.some(x => x === limit);
  if (totals.length > 1 && dayTotal > 0 && totals.every(x => x === dayTotal)) {
    // Todas no limite: quem decide é a janela de 2 segundos (planDetailType_).
    return sliceCapped ? '' : 'cada fatia trouxe o dia inteiro (' + dayTotal + ')';
  }
  if (isoDate < isoToday_() && dayTotal >= 1000 && top >= dayTotal * 0.95 && sum - top < dayTotal * 0.05) {
    return 'uma fatia trouxe ' + top + ' de ' + dayTotal + ' (o dia inteiro)';
  }
  if (!sliceCapped && sum < known - margin) return 'soma das fatias ' + sum + ' < total do dia ' + known;
  if (!capped && sum > known + margin) return 'soma das fatias ' + sum + ' > total do dia ' + known;
  if (top > dayTotal && !capped) return 'uma fatia trouxe ' + top + ', mais que o dia (' + dayTotal + ')';
  return '';
}

// ------------------------------------------------------------------ Avaria: tabela 2 (Consulta de Pacote Problemático)
/** Remessa-mãe: "888000000000103-007" → "888000000000103" (volumes filhos entram na mesma remessa). */
function baseWaybill_(w) { return String(w === null || w === undefined ? '' : w).trim().replace(/-\d{1,4}$/, ''); }

const DAMAGE_SUBJECT_RE_ = /avaria|破损|damage|breakage/i;

/**
 * Registros de pacote problemático das remessas informadas, como na tela: o número das remessas
 * separado por vírgula (até `batch` por consulta, 100 linhas por página). Com as remessas
 * preenchidas o JMS ignora o período; mandamos o dia de hoje, igual à tela.
 */
function fetchRegistrations_(cfg, waybills) {
  const endpoint = endpointFor_(cfg, 'registration');
  const batch = Math.max(1, Math.min(200, (cfg.registration && cfg.registration.batch) || 100));
  const today = isoToday_();
  const out = [];
  for (let i = 0; i < waybills.length; i += batch) {
    const list = waybills.slice(i, i + batch).join(',');
    const payload = page => ({current: page, size: 100, searchType: 1, countryId: countryId_(),
      startTime: today + ' 00:00:00', endTime: today + ' 23:59:59', waybillNo: list});
    const first = jmsPost_(endpoint, payload(1), 3);
    recordsOf_(first).forEach(r => out.push(r));
    const pages = Math.min(pagingOf_(first).pages, 50);
    for (let p = 2; p <= pages; p++) recordsOf_(jmsPost_(endpoint, payload(p), 3)).forEach(r => out.push(r));
  }
  return out;
}

/**
 * Escolhe, por remessa, o registro que conta para a avaria: só registros de avaria
 * (assunto "Avaria.破损问题件"; na falta, o tipo secundário com avaria/破损), preferindo os
 * feitos pela própria base (JMS_CENTER_NAME) e, entre eles, o mais antigo (primeiro bipe).
 */
function pickRegistrations_(regs, centerName) {
  const byWaybill = {};
  (regs || []).forEach(r => {
    const k = baseWaybill_(r.waybillNo);
    if (k) (byWaybill[k] = byWaybill[k] || []).push(r);
  });
  const out = {};
  Object.keys(byWaybill).forEach(k => {
    const list = byWaybill[k];
    let dmg = list.filter(r => DAMAGE_SUBJECT_RE_.test(String(r.probleTypeSubjectName || '')));
    if (!dmg.length) dmg = list.filter(r => DAMAGE_SUBJECT_RE_.test(String(r.secondLevelTypeName || '')) || /avariad/i.test(String(r.secondLevelTypeName || '')));
    if (!dmg.length) return;
    const own = dmg.filter(r => String(r.registrationNetworkName || '').trim().toUpperCase() === String(centerName || '').trim().toUpperCase());
    const pool = own.length ? own : dmg;
    const when = r => String(r.createTime || r.scanTime || '9999');
    out[k] = pool.slice().sort((a, b) => when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0)[0];
  });
  return out;
}

/**
 * Junta a tabela 2 às remessas da tabela 1 (pela remessa) acrescentando registrationTime,
 * registrationBy, registrationNetwork e registrationCode. Remessa sem registro de avaria fica sem esses
 * campos ("Sem informação" nos gráficos de turno/estação/quem registrou).
 */
/** Último erro da tabela 2 nesta execução (mostrado no diagnosticoCompleto). */
var REGISTRATION_ERROR_ = '';
function enrichRegistrations_(indicatorKey, records) {
  const cfg = getIndicatorConfig_(indicatorKey);
  if (!cfg.registration || !records || !records.length) return records;
  // Consulta como na tela do JMS: a remessa como veio na tabela 1 ("…-003") e também a remessa-mãe.
  const seen = {}, waybills = [];
  const add = k => { if (k && !seen[k]) { seen[k] = 1; waybills.push(k); } };
  records.forEach(r => { const w = String(firstValue_(r, cfg.fields.shipment || ['waybillNo'], '') || '').trim(); add(w); add(baseWaybill_(w)); });
  if (!waybills.length) return records;
  let regs;
  try { regs = fetchRegistrations_(cfg, waybills); }
  catch (e) {
    // Oscilação (rede, 5xx, cota): o job tenta de novo depois. Recusa da tabela 2 (rota, permissão, regra):
    // a tabela 1 é gravada mesmo assim — taxa, cliente, produto, tipo e valor aparecem; turno, estação e
    // quem registrou ficam "Sem informação" até corrigir (reimportarDetalhes('damage', de, até)).
    const m = String(e && e.message || e);
    if (errorKind_(m) === 'QUOTA' || isRetryable_(e)) throw e;
    REGISTRATION_ERROR_ = m.slice(0, 300);
    logSync_('WARN', indicatorKey, '', 'Consulta de Pacote Problemático recusada; avarias gravadas sem turno/estação/quem registrou: ' + REGISTRATION_ERROR_);
    return records;
  }
  const chosen = pickRegistrations_(regs, centerName_());
  records.forEach(r => {
    const reg = chosen[baseWaybill_(firstValue_(r, cfg.fields.shipment || ['waybillNo'], ''))];
    if (!reg) return;
    r.registrationTime = reg.createTime || reg.scanTime || '';
    r.registrationBy = reg.createByName || '';
    r.registrationNetwork = reg.registrationNetworkName || '';
    r.registrationCode = reg.code || '';
  });
  return records;
}

/** Testa somente a montagem da requisição e imprime NOMES de cabeçalhos. */
function testJmsLocalConfiguration() {
  const out = Object.keys(INDICATORS).map(function (key) {
    const cfg = getIndicatorConfig_(key);
    const url = endpointFor_(cfg, 'summary');
    const headers = jmsHeaders_(url);
    return {indicador: key, rota: url.split('/').pop(), cabecalhos: Object.keys(headers),
      routename: headers.Routename || '(não enviado)', payloadResumo: buildPayload_(key, '2026-09-19', 1, 20, false),
      payloadDetalhe: buildPayload_(key, '2026-09-19', 1, 20, true)};
  });
  console.log(JSON.stringify({authMode: jmsAuthMode_(jmsReadProperties_()), indicadores: out}, null, 2));
  return out;
}

/** Um POST por indicador (resumo de ontem); imprime status, nunca corpo bruto ou segredos. */
function diagnosticarConexaoJms() {
  validateJmsAuth_();
  const date = addDaysIso_(isoToday_(), -1);
  const result = Object.keys(INDICATORS).map(function (key) {
    const cfg = getIndicatorConfig_(key);
    const url = endpointFor_(cfg, 'summary');
    const item = {indicador: key, rota: url.split('/').pop(), data: date};
    try {
      noteFetches_(1);
      const resp = UrlFetchApp.fetch(url, jmsRequestObject_(url, buildPayload_(key, date, 1, 20, false)));
      item.httpStatus = resp.getResponseCode();
      if (item.httpStatus === 200) {
        const json = parseJmsResponse_(resp, url);
        const rec = recordsOf_(json)[0] || {};
        item.codigoAplicacao = json.code;
        item.registros = recordsOf_(json).length;
        item.taxaEncontrada = parsePercent_(fieldReader_(rec)(cfg.summary.rateKeys).value);
        if (item.taxaEncontrada === null && item.registros) item.camposRecebidos = Object.keys(rec).slice(0, 40);
      }
    } catch (e) { item.erro = publicJmsError_(e.message || e); }
    return item;
  });
  console.log(JSON.stringify(result, null, 2));
  return result;
}

/** Compatível com versões anteriores. */
function diagnoseJmsConnection() { return diagnosticarConexaoJms(); }

/**
 * Quais campos configurados em Config.gs (fields) vieram preenchidos no detalhe.
 * Campo "não encontrado" = gráfico/filtro daquela dimensão aparece vazio (N/A).
 */
function fieldMappingReport_(indicatorKey, records) {
  const cfg = getIndicatorConfig_(indicatorKey);
  const f = cfg.fields || {};
  const used = clientFields_(cfg);
  const sample = (records || []).slice(0, 200);
  const present = {};
  sample.forEach(r => Object.keys(r || {}).forEach(k => { present[normKey_(k)] = 1; }));
  const out = {};
  Object.keys(f).forEach(dim => {
    let filled = 0, key = null, example = null;
    sample.forEach(r => {
      const hit = fieldReader_(r)(f[dim]);
      if (hit.value !== null) { filled++; if (!key) { key = hit.key; example = String(hit.value).slice(0, 40); } }
    });
    // ok = veio preenchido · vazio = o JMS manda o campo, mas sem valor · inexistente = nome não encontrado
    const situacao = key ? 'ok' : f[dim].some(k => present[normKey_(k)]) ? 'vazio' : 'inexistente';
    out[dim] = {configurado: f[dim].join(' | '), encontrado: key, situacao: situacao, usadoNoPainel: used.indexOf(dim) >= 0,
      preenchidos: sample.length ? Math.round(filled / sample.length * 100) + '%' : '—', exemplo: example};
  });
  return {campos: out, camposRecebidos: sample.length ? Object.keys(sample[0]).slice(0, 60) : []};
}

/**
 * Igual a diagnosticarConexaoJms, mas testa o endpoint de DETALHE (não o resumo) de
 * UM indicador — a página que os gráficos/filtros/tabela usam. Não grava nada no banco.
 * Mostra também o mapeamento de campos (quais colunas do JMS alimentam cada gráfico).
 */
function diagnosticarDetalheJms(indicatorKey, date) {
  const key = INDICATORS[indicatorKey] ? indicatorKey : getProp_('JMS_TEST_INDICATOR', 'wrong_send');
  const cfg = getIndicatorConfig_(key);
  validateJmsAuth_();
  const d = isIso_(date) ? date : addDaysIso_(isoToday_(), -1);
  const url = endpointFor_(cfg, 'detail');
  const item = {indicador: key, rota: url.split('/').pop(), data: d, cabecalhosDeRotaEnviados: jmsRouteHeaders_(url, jmsReadProperties_())};
  try {
    noteFetches_(1);
    const resp = UrlFetchApp.fetch(url, jmsRequestObject_(url, buildPayload_(key, d, 1, 20, true)));
    item.httpStatus = resp.getResponseCode();
    // parseJmsResponse_ dá a MESMA mensagem amigável (401/403/timeout/etc.) que o painel mostraria.
    const json = parseJmsResponse_(resp, url);
    item.codigoAplicacao = json.code;
    item.registros = recordsOf_(json).length;
    item.total = pagingOf_(json).total;
    const map = fieldMappingReport_(key, recordsOf_(json));
    item.campos = map.campos;
    item.camposRecebidos = map.camposRecebidos;
  } catch (e) { item.erro = publicJmsError_(e.message || e); item.erroBruto = String(e && e.message || e).slice(0, 300); }
  console.log(JSON.stringify(item, null, 2));
  return item;
}

function testJmsConnection() {
  const date = addDaysIso_(isoToday_(), -1);
  const out = Object.keys(INDICATORS).map(function (key) {
    try {
      const r = fetchSummaryDay_(key, date);
      return {indicator: key, ok: true, empty: !!r.empty, rate: r.empty ? null : r.rate, errorCount: r.empty ? null : r.errorCount};
    } catch (e) { return {indicator: key, ok: false, error: publicJmsError_(e.message || e)}; }
  });
  console.log(JSON.stringify({date: date, result: out}, null, 2));
  return out;
}
