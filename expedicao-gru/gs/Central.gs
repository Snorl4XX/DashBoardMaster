/** J&T SP GRU | Central V0.16 — economia de UrlFetch e proteção de cota; integração isolada de comunicação;  alertas automáticos de saída;  colunas A:C congeladas; datas sem mesclagem na fronteira; docas corrigidas, placas fictícias e alinhamento; destaque das faixas de setores; ajustes de docas e aliases; visual corporativo, docas padrão e abas auxiliares ocultas; DC BAU na ESTEIRA. Base V0.4.8 — centralização das datas e ajuste automático de colunas; histórico quinzenal e cache preservados; nova programação, independente do script original.
 * Instalação: planilha nova > Extensões > Apps Script > colar este arquivo.
 * Propriedade do script: JMS_AUTHTOKEN. Execute instalarExpedicaoGRU uma vez.
 */
const EXP = {
  ABA:'PROGRAMACAO_EXPEDICAO', HIST:'HISTORICO_EXPEDICAO', INICIO:'2026-12-01', ANCORAGEM:'2026-12-15', TZ:'America/Sao_Paulo', URL:'https://gw.jtjms-br.com', ORIGEM:'30001',
  HEAD:['ID DE VIAGEM','SAÍDA','CORTE','STATUS OPERACIONAL','STATUS','PACOTES EXPEDIDOS','DOCA','VEICULO','CPF MOTORISTA','PLACA CAVALO','PLACA CARRETA','MOTORISTA CHEGADA','TRANSPORTADORA','DATA SAÍDA','HORA LACRE','LACRE','OCUPAÇÃO'],
  get HEAD_TRONCAL(){return [...this.HEAD,'CORTE ORIGINAL'];},
  LADOS:{A:['GO-GYN','SC-BNU','RS-NSR','RS EST','BA-FEC','MG CGE'],B:['CE-FOR','PR-SJS','PE-JGS','RJ-SJM','SE-AJU','AM-MAO','SP BRE'],C:['ES-SRR','MT-CGB','NE RBP','PA-ANA','PI-THE','DF-BSB','SP RBP'],ESTEIRA:['DC JDF-MG','M110','MS CGR','DC BAU-SP']},
  OPS:['PROGRAMADO','CONFERIR PROGRAMAÇÃO','CONCLUÍDO','AGUARDANDO CONDUTOR','FALTA MDFe','NÃO PROGRAMADO','FALTA CIOT'],
  DOCAS:[...Array.from({length:20},(_,i)=>'DOCA '+String(i+5).padStart(2,'0')),...Array.from({length:7},(_,i)=>'DOCA '+String(i+38)),'BOLSÃO',...Array.from({length:22},(_,i)=>'ESTEIRA '+String(i+1).padStart(2,'0')),'ESTEIRA 23','ESTEIRA 24'],
  MANUAIS:[3,6,16], CORES:{A:'#B91C2C',B:'#B91C2C',C:'#B91C2C',ESTEIRA:'#B91C2C',X:'#B91C2C'},
  LARGURAS:[185,120,260,220,140,160,125,110,140,120,120,280,260,175,175,280,115]
};
/** V1.5 (servidor) — LAYOUT FIXO: o script não mede mais o conteúdo a cada atualização
 * (autoResize deixava as linhas com ~65 px e as larguras mudando a cada hora).
 * Larguras padrão: aplicadas UMA vez por aba; depois disso o que for ajustado à mão na planilha fica.
 * Alturas: sempre as mesmas (as linhas são regravadas a cada atualização). Dados em 1 linha (sem quebra). */
const LAYOUT_EXP={VERSAO:'L1',CAB:42,DATA:38,LADO:34,DADOS:28,VAZIA:21,
  get LARG_TRONCAL(){return [...EXP.LARGURAS,190];},
  get LARG_SEC(){return [...EXP.LARGURAS,175,175,280,190];}};
function largurasPadraoExp_(sh,larguras){
  const p=PropertiesService.getScriptProperties(),chave='EXP_GRU_LARG_'+LAYOUT_EXP.VERSAO+'_'+sh.getParent().getId()+'_'+sh.getSheetId();
  if(p.getProperty(chave)===String(larguras.length))return false;
  larguras.forEach((w,i)=>sh.setColumnWidth(i+1,w));
  p.setProperty(chave,String(larguras.length));
  return true;
}
function layoutFixoExp_(sh,N,n,datas,lados,larguras){
  if(n<1)return;
  largurasPadraoExp_(sh,larguras);
  sh.getRange(1,1,n,N).setVerticalAlignment('middle');
  sh.getRange(1,1,1,N).setWrap(true).setHorizontalAlignment('center');
  // Dados: uma linha só, cortada na borda da célula (o texto inteiro aparece ao clicar).
  if(n>1)sh.getRange(2,1,n-1,N).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  for(const r of datas)sh.getRange(r,3).setWrap(false).setHorizontalAlignment('center').setFontSize(12);
  for(const r of lados)sh.getRange(r,2).setWrap(false).setHorizontalAlignment('center');
  sh.setRowHeight(1,LAYOUT_EXP.CAB);
  if(n>1)sh.setRowHeights(2,n-1,LAYOUT_EXP.DADOS);
  for(const r of datas)sh.setRowHeight(r,LAYOUT_EXP.DATA);
  for(const r of lados)sh.setRowHeight(r,LAYOUT_EXP.LADO);
  // Linhas vazias que sobraram abaixo (de dias que saíram) voltam à altura normal.
  if(sh.getMaxRows()>n)sh.setRowHeights(n+1,sh.getMaxRows()-n,LAYOUT_EXP.VAZIA);
}
function onOpen(e){
  SpreadsheetApp.getUi().createMenu('🔄 EXPEDIÇÃO J&T')
    .addItem('Atualizar tudo — Troncal + Secundária','atualizarTudoExpedicaoGRU')
    .addSeparator()
    .addItem('Atualizar somente Troncal','atualizarExpedicaoGRU')
    .addItem('Atualizar somente Secundária','atualizarSecundariaGRU')
    .addSeparator()
    .addItem('Ir para hoje — Troncal','irParaHojeTroncalGRU')
    .addItem('Ir para hoje — Secundária','irParaHojeSecundariaGRU')
    .addItem('Aplicar alertas de saída','aplicarAlertasSaidaGRU')
    .addItem('Avisar transportadora — copiar mensagem','abrirAvisoTransportadoraGRU')
    .addSeparator()
    .addItem('Ativar automático — 1 hora (ambas)','ativarCentralExpedicaoGRU')
    .addItem('Desativar automático (ambas)','desativarCentralExpedicaoGRU')
    .addToUi();
  // Central V0.3: navegação apenas na abertura real da planilha.
  if(e && e.source){
    try{
      const ss=e.source, atual=ss.getActiveSheet();
      const nome=atual && atual.getName()==='PROGRAMACAO_SECUNDARIA'?'PROGRAMACAO_SECUNDARIA':EXP.ABA;
      const destino=ss.getSheetByName(nome)?nome:'PROGRAMACAO_SECUNDARIA';
      if(!navegarHojeCentralGRU_(ss,destino)) console.log('Central: faixa de hoje não localizada.');
    }catch(err){console.warn('Central: navegação inicial indisponível: '+err.message);}
  }
}

/** CENTRAL V0.3 — navegação local; não consulta JMS nem altera células. */
function navegarHojeCentralGRU_(ss,nome){
  const sh=ss.getSheetByName(nome);
  if(!sh || sh.getLastRow()<2)return false;
  const hoje=Utilities.formatDate(new Date(),EXP.TZ,'dd/MM/yyyy');
  const alvo='PROGRAMAÇÃO — '+hoje;
  const titulos=sh.getRange(2,3,sh.getLastRow()-1,1).getDisplayValues();
  const i=titulos.findIndex(r=>String(r[0]).trim()===alvo);
  if(i<0)return false;
  // Seleciona A da faixa de data; o título permanece em C.
  // A seleção solicita a navegação vertical, sem alterar conteúdo ou formatação.
  ss.setActiveSheet(sh);
  sh.getRange(i+2,1).activate();
  return true;
}
function irParaHojeTroncalGRU(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss)return;
  if(!navegarHojeCentralGRU_(ss,EXP.ABA))ss.toast('A faixa de hoje ainda não foi encontrada. Atualize a programação Troncal.','EXPEDIÇÃO J&T',6);
}
function irParaHojeSecundariaGRU(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss)return;
  if(!navegarHojeCentralGRU_(ss,'PROGRAMACAO_SECUNDARIA'))ss.toast('A faixa de hoje ainda não foi encontrada. Atualize a programação Secundária.','EXPEDIÇÃO J&T',6);
}
function instalarExpedicaoGRU(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss) throw new Error('Abra uma planilha Google Sheets e execute o script vinculado a ela.');
  tokenExp_();
  PropertiesService.getScriptProperties().setProperty('EXP_GRU_PLANILHA_ID',ss.getId());
  ss.setSpreadsheetTimeZone(EXP.TZ); ss.setSpreadsheetLocale('pt_BR');
  controleExp_(ss); onOpen();
  atualizarExpedicaoGRU();
  ativarExpedicaoHora();
}
function planilhaExp_(){
  const id=PropertiesService.getScriptProperties().getProperty('EXP_GRU_PLANILHA_ID');
  if(id) return SpreadsheetApp.openById(id);
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss) throw new Error('Execute instalarExpedicaoGRU primeiro.');
  return ss;
}
function tokenExp_(){
  const t=PropertiesService.getScriptProperties().getProperty('JMS_AUTHTOKEN');
  if(!t || !t.trim()) throw new Error('Configure JMS_AUTHTOKEN nas propriedades do script.');
  return t.trim();
}
function ativarExpedicaoHora(){
  desativarExpedicaoHora();
  ScriptApp.newTrigger('atualizarExpedicaoGRU').timeBased().everyHours(1).create();
  planilhaExp_().toast('Atualização automática de hora em hora ativada.','EXPEDIÇÃO J&T',5);
}
function desativarExpedicaoHora(){
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='atualizarExpedicaoGRU').forEach(t=>ScriptApp.deleteTrigger(t));
}
function diaExp_(d){return Utilities.formatDate(d,EXP.TZ,'yyyy-MM-dd');}
function deslocarDiaExp_(iso,n){return new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
function faixaDiasExp_(inicio,fim){const a=[];for(let d=inicio;d<=fim;d=deslocarDiaExp_(d,1))a.push(d);return a;}
// Arquivamento em ciclos de 15 dias, ancorados em 15/12/2026.
// A data de corte é fixa dentro do ciclo: ontem permanece na aba principal.
function corteArquivoExp_(hoje){
  const delta=Math.floor((Date.parse(hoje+'T00:00:00Z')-Date.parse(EXP.ANCORAGEM+'T00:00:00Z'))/86400000);
  if(delta<0)return EXP.INICIO;
  const ultimo=deslocarDiaExp_(EXP.ANCORAGEM,Math.floor(delta/15)*15);
  return deslocarDiaExp_(ultimo,-1);
}
function diasExp_(agora){
  const hoje=diaExp_(agora),inicio=corteArquivoExp_(hoje);
  return faixaDiasExp_(inicio<EXP.INICIO?EXP.INICIO:inicio,deslocarDiaExp_(hoje,2));
}
function concluidoExp_(row){return !!row&&normExp_(row[4])==='CONCLUÍDO';}
function nomeAbaExp_(iso){return iso.split('-').reverse().join('-');}
function isoAbaExp_(nome){return /^\d{2}-\d{2}-\d{4}$/.test(nome)?nome.split('-').reverse().join('-'):'';}
function dataExp_(v){
  if(v instanceof Date) return isNaN(v.getTime())?null:v;
  if(!v) return null;
  // Servidor V1.3: número de série do Sheets (célula de data sem o formato de data) e texto dd/MM/yyyy [- HH:mm].
  if(typeof v==='number')return v>20000&&v<90000?new Date(Math.round((v-25569)*86400000)+3*3600000):null;
  let s=String(v).trim();
  const br=/^(\d{2})\/(\d{2})\/(\d{4})(?:\s*-?\s*(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if(br)s=br[3]+'-'+br[2]+'-'+br[1]+'T'+(br[4]||'00')+':'+(br[5]||'00')+':'+(br[6]||'00')+'-03:00';
  if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s)) s=s.replace(' ','T')+'-03:00';
  const d=new Date(s); return isNaN(d.getTime())?null:d;
}
function normExp_(v){return String(v||'').trim().toUpperCase().replace(/[\s-]+/g,' ');}
function ladoExp_(dest){if(destinoBauExp_(dest))return 'ESTEIRA';for(const k of ['A','B','C','ESTEIRA']) if(EXP.LADOS[k].some(x=>normExp_(x)===normExp_(dest)))return k;return 'X';}
function statusExp_(v){return ({0:'PLANEJADO',1:'PROGRAMADO',2:'CARREGANDO',3:'EM TRÂNSITO',4:'CONCLUÍDO',5:'CANCELADO'})[String(v)]||('STATUS '+String(v??''));}
function textoExp_(v){return String(v??'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim();}
function seguroExp_(v){return typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;}
function requisicaoExp_(path,token){return {url:EXP.URL+path,method:'get',headers:{Authtoken:token,Accept:'application/json, text/plain, */*',Lang:'PT',Langtype:'PT',Timezone:'GMT-03:00'},muteHttpExceptions:true};}
function jsonExp_(response){
  const http=response.getResponseCode(); if(http<200||http>=300) throw new Error('HTTP '+http);
  const j=JSON.parse(response.getContentText());
  if(!j||j.fail===true||j.succ===false||(j.code!=null&&Number(j.code)!==1)) throw new Error('Resposta JMS inválida ou sessão expirada.');
  // Servidor V1.3: dia sem viagens pode vir como {code:1, data:null}. Antes isso derrubava a atualização inteira.
  if(j.data==null){if(j.code!=null||j.succ===true)return {records:[],total:0,pages:0};throw new Error('Resposta JMS inválida ou sessão expirada.');}
  return j.data;
}
// V0.16: contabiliza tentativas (fetchAll conta cada requisição, não cada lote).
let EXP_METRICAS_FETCH_ = null;
function iniciarMetricasFetchExp_(modulo){EXP_METRICAS_FETCH_={modulo,tentadas:0,detalhesEvitados:0};}
function registrarMetricasFetchExp_(){
  if(EXP_METRICAS_FETCH_)console.log('URLFETCH GRU | '+EXP_METRICAS_FETCH_.modulo+' | requisições tentadas: '+EXP_METRICAS_FETCH_.tentadas+' | detalhes evitados: '+EXP_METRICAS_FETCH_.detalhesEvitados);
  EXP_METRICAS_FETCH_=null;
}
function fetchExp_(url,req){if(EXP_METRICAS_FETCH_)EXP_METRICAS_FETCH_.tentadas++;return UrlFetchApp.fetch(url,req);}
function fetchAllExp_(reqs){if(EXP_METRICAS_FETCH_)EXP_METRICAS_FETCH_.tentadas+=reqs.length;return UrlFetchApp.fetchAll(reqs);}
function erroCotaFetchExp_(e){const msg=String(e?.message||e||'');return /url\s*fetch/i.test(msg)&&/quota|cota|limit|limite|too many times|muitas vezes/i.test(msg);}
function propagarCotaFetchExp_(e){if(erroCotaFetchExp_(e))throw e;}
// Detalhes completos são revalidados em uma janela distribuída de 6h ou quando o estado muda.
// A listagem principal (status, corte, saída, hora de lacre e placas) continua a cada hora.
function janelaDetalhesExp_(id,hora){let h=0;for(const ch of String(id))h=(h*31+ch.charCodeAt(0))%6;return h===hora%6;}
function precisaDetalheExp_(valor,mudou,final,id,hora){return !valor||mudou||(!final&&janelaDetalhesExp_(id,hora));}
function prepararDetalheExp_(t,x,valor){
  // Cache guarda apenas marcador de tentativa, nunca CPF, nome, token ou placa em claro.
  const assinatura=JSON.stringify([t.path,x.shipmentState,x.driverName,x.plateNumber,x.plateNumberTwo,t.tipo==='lacre'?(x.actuallockTime||x.lockTime||''):'']);
  t.chave='GRU_D16_'+Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,assinatura));
  t.preenchido=!!valor;return t;
}
function filtrarDetalhesExp_(tarefas){
  try{
    const cache=CacheService.getScriptCache(),out=[];
    for(let i=0;i<tarefas.length;i+=100){const lote=tarefas.slice(i,i+100),marcas=cache.getAll(lote.map(t=>t.chave));for(const t of lote){const m=marcas[t.chave];if(m==='retry'||(m==='ok'&&t.preenchido)){if(EXP_METRICAS_FETCH_)EXP_METRICAS_FETCH_.detalhesEvitados++;}else out.push(t);}}
    return out;
  }catch(e){console.warn('Cache de detalhes indisponível; consulta normal mantida.');return tarefas;}
}
function marcarDetalhesExp_(ok, retry){
  try{const cache=CacheService.getScriptCache();if(Object.keys(ok).length)cache.putAll(ok,3600);if(Object.keys(retry).length)cache.putAll(retry,7200);}catch(e){console.warn('Não foi possível registrar o cache de detalhes.');}
}

// Servidor V1.3 — consulta DIA A DIA: hoje, amanhã e depois de amanhã primeiro. Um dia com erro não derruba os outros
// (o que já estava na planilha para aquele dia fica). Nos três dias da frente também pede à parte as viagens PLANEJADAS (0)
// e PROGRAMADAS (1): o JMS pode deixá-las fora da consulta sem status. Resumo por dia em EXP_RESUMO_ (aba de controle e servidor).
var EXP_RESUMO_ = null;
function isoViagemExp_(it){const c=dataExp_(it&&it.plannedDepartureTime);return c?diaExp_(c):((it&&it.__diaConsulta)||'');}
function paginasJmsExp_(montar,token,rotulo){
  const todos=[];let ultima='';
  for(let pagina=1;pagina<=300;pagina++){
    const req=requisicaoExp_(montar(pagina),token),d=jsonExp_(fetchExp_(req.url,req));
    const recs=Array.isArray(d.records)?d.records:Array.isArray(d.list)?d.list:Array.isArray(d.rows)?d.rows:null;
    if(!recs)throw new Error(rotulo+': resposta sem lista de viagens.');
    if(!recs.length)break;
    const assinatura=recs.map(x=>String(x&&(x.shipmentNo||x.id)||'')).join('|');
    if(assinatura===ultima)break; // o JMS repetiu a última página: acabou
    ultima=assinatura;todos.push(...recs);
    const pages=Number(d.pages),total=Number(d.total),tam=Number(d.size)||100;
    if(Number.isFinite(pages)&&pages>0){if(pagina>=pages)break;}
    else if(Number.isFinite(total)&&total>0){if(todos.length>=total)break;}
    else if(recs.length<tam)break;
  }
  return todos;
}
function buscarProgramacaoExp_(token,dias,hoje){
  const mapa=new Map(),jms={},erros={};
  EXP_RESUMO_={jms,erros,dias:dias.slice(),hoje:hoje||diaExp_(new Date())};
  if(!dias.length)return mapa;
  hoje=EXP_RESUMO_.hoje;
  const frente=[hoje,deslocarDiaExp_(hoje,1),deslocarDiaExp_(hoje,2)];
  const ordem=frente.filter(d=>dias.includes(d)).concat(dias.filter(d=>!frente.includes(d)).reverse());
  let ok=0,primeiroErro=null;
  for(const dia of ordem){
    const base='&size=100&startCode='+EXP.ORIGEM+'&startDateTime='+encodeURIComponent(dia+' 00:00:00')+'&endDateTime='+encodeURIComponent(dia+' 23:59:59')+'&searchType=manage';
    const extras=frente.includes(dia)?['','&shipmentState=0','&shipmentState=1']:[''];
    try{
      for(const extra of extras){
        const lista=paginasJmsExp_(p=>'/transportation/tmsShipment/page?current='+p+base+extra,token,'Programação '+dia);
        for(const it of lista){
          if(!it||typeof it!=='object')continue;
          const id=String(it.shipmentNo||'').trim().toUpperCase();if(!id)continue;
          if(it.startCode!=null&&String(it.startCode)!==''&&String(it.startCode)!==EXP.ORIGEM)continue;
          if(!dataExp_(it.plannedDepartureTime))it.__diaConsulta=dia; // sem corte: fica no dia consultado
          if(!dias.includes(isoViagemExp_(it)))continue;
          const old=mapa.get(id);if(!old||String(it.updateTime||'')>=String(old.updateTime||''))mapa.set(id,it);
        }
      }
      ok++;
    }catch(e){
      propagarCotaFetchExp_(e);
      erros[dia]=String(e&&e.message||e).slice(0,200);if(!primeiroErro)primeiroErro=e;
      console.warn('JMS '+dia+': '+erros[dia]+' — mantidas as viagens que já estavam na planilha para esse dia.');
    }
  }
  // Todos os dias falharam (ex.: token vencido): erro de verdade, como antes.
  if(!ok&&primeiroErro)throw primeiroErro;
  for(const it of mapa.values()){const iso=isoViagemExp_(it);jms[iso]=(jms[iso]||0)+1;}
  console.log('JMS por dia (Troncal): '+frente.filter(d=>dias.includes(d)).map(d=>d.slice(8)+'/'+d.slice(5,7)+': '+(jms[d]||0)+(erros[d]?' (ERRO)':'')).join(' · ')+
    (Object.keys(erros).length?' · dias com erro: '+Object.keys(erros).sort().join(', '):''));
  return mapa;
}
// Central V0.5: o primeiro corte OBSERVADO não muda quando o JMS altera o corte.
function corteOriginalExp_(original,atual){return dataExp_(original)||dataExp_(atual)||'';}
function ficticiaExp_(r){
  const placa=v=>String(v??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  return String(r[8]??'').replace(/\D/g,'')==='77560366031'||placa(r[9])==='ZZZ9999'||[r[9],r[10]].some(v=>placa(v)==='XXX0000');
}
// Central V0.8: preencher apenas doca vazia na programação ativa; não sobrescrever escolhas manuais.
const DOCAS_PADRAO_EXP_ = Object.freeze({
  'GO GYN':'DOCA 05','SC BNU':'DOCA 06','RS NSR':'DOCA 07','RS EST':'DOCA 07','BA FEC':'DOCA 09','MG CGE':'DOCA 10',
  'CE FOR':'DOCA 15','PR SJS':'DOCA 16','PE JGS':'DOCA 17','SP BRE':'DOCA 18','SE AJU':'DOCA 19','AM MAO':'DOCA 20',
  'ES SRR':'DOCA 38','MT CGB':'DOCA 39','NE RBP':'DOCA 40','SP RBP':'DOCA 40','PA ANA':'DOCA 41','PI THE':'DOCA 42','DF BSB':'DOCA 44',
  'M110':'ESTEIRA 21','DC JDF MG':'ESTEIRA 21','D105 BAU':'ESTEIRA 22','DC BAU':'ESTEIRA 22','DC BAU SP':'ESTEIRA 22','MS CGR':'ESTEIRA 23'
});
function aplicarDocaPadraoExp_(r,corrigirAntigo=false){
  if(!r || !r[0])return r;
  const destino=normExp_(r[1]),doca=String(r[6]??'').trim();
  // V0.11: corrigir o antigo padrão DOCA 07 de ES SRR; outras escolhas existentes permanecem.
  if(!doca || (corrigirAntigo===true && destino==='ES SRR' && normExp_(doca)==='DOCA 07'))r[6]=DOCAS_PADRAO_EXP_[destino]||'';
  return r;
}
const PALETA_JMS_EXP_=[['CONCLUÍDO','#E2F0E8','#256342'],['EM TRÂNSITO','#E3EDF7','#315E88'],['CARREGANDO','#FFF0D9','#875A19'],['PROGRAMADO','#EEF1F4','#414C58'],['PLANEJADO','#F1F3F5','#56616D'],['CANCELADO','#FCE8E8','#A32630']];
const PALETA_OPS_EXP_=[['CONCLUÍDO','#E2F0E8','#256342'],['PROGRAMADO','#E3EDF7','#315E88'],['CONFERIR PROGRAMAÇÃO','#FFF0D9','#875A19'],['AGUARDANDO CONDUTOR','#FFF0D9','#875A19'],['FALTA MDFe','#FCE8E8','#A32630'],['FALTA CIOT','#FCE8E8','#A32630'],['NÃO PROGRAMADO','#EEF1F4','#414C58']];
// Ocultar, nunca excluir. Manter pelo menos uma programação visível.
function ocultarAbasAuxiliaresExp_(ss){
  const nomes=new Set([EXP.ABA,'PROGRAMACAO_SECUNDARIA']);
  const programacoes=ss.getSheets().filter(s=>nomes.has(s.getName()));
  if(!programacoes.length)return;
  for(const s of programacoes)if(s.isSheetHidden())s.showSheet();
  const atual=ss.getActiveSheet();
  if(atual&&!nomes.has(atual.getName()))ss.setActiveSheet(programacoes[0]);
  // Servidor V1.4: a aba TOKEN JMS (trocar o token pela planilha) fica visível.
  for(const s of ss.getSheets())if(!nomes.has(s.getName())&&s.getName()!=='TOKEN JMS'&&!s.isSheetHidden())s.hideSheet();
}
function fundoLinhasExp_(sh,start,rows,N){
  sh.getRange(start,1,rows.length,N).setBackgrounds(rows.map((r,i)=>Array(N).fill(ficticiaExp_(r)?'#FFF2CC':(i%2?'#F5F6F8':'#FFFFFF')))).setFontColor('#151515');
  // V0.11: centralizar explicitamente a coluna DOCA/ESTEIRA nos dois módulos.
  sh.getRange(start,7,rows.length,1).setHorizontalAlignment('center').setVerticalAlignment('middle');
  // Destaque apenas visual: não substituir corte, partida real ou corte original por texto.
  sh.getRange(start,3,rows.length,1).setNotes(rows.map(r=>[ficticiaExp_(r)?'VIAGEM FICTÍCIA — CPF ou placa provisória. Horário preservado.':'']));
}
// Fictícios são excluídos das regras de status para manter o destaque da linha inteira.
function blocosReaisExp_(blocos,grid){
  const out=[];for(const b of blocos){let run=0;for(let i=0;i<=b.n;i++){
    if(i<b.n&&!ficticiaExp_(grid[b.start+i-1])){run++;continue;}
    if(run){out.push({start:b.start+i-run,n:run});run=0;}
  }}return out;
}
function regrasStatusPaletaExp_(sh,blocos,col,pares){
  if(!blocos.length)return [];
  return pares.map(([v,bg,fg])=>SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(v).setBackground(bg).setFontColor(fg).setRanges(blocos.map(b=>sh.getRange(b.start,col,b.n,1))).build());
}
function regrasCorteAlteradoExp_(sh,blocos,col){
  const letra=col===18?'R':'U';
  return blocos.map(b=>SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=($C'+b.start+'>0)*($'+letra+b.start+'>0)*($C'+b.start+'<>$'+letra+b.start+')').setFontColor('#B90012').setBold(true).setRanges([sh.getRange(b.start,3,b.n,1),sh.getRange(b.start,col,b.n,1)]).build());
}
/** CENTRAL V0.13 — alertas de saída por formatação condicional. Não consulta JMS. */
const MARCA_ALERTA_SAIDA_EXP_='ALERTA_SAIDA_GRU_V1';
function regrasAlertasSaidaExp_(sh,rules){
  // Somente as duas programações ativas. Histórico e cabeçalhos intactos.
  const nome=sh.getName();
  if(![EXP.ABA,'PROGRAMACAO_SECUNDARIA'].includes(nome))return rules;
  const n=sh.getLastRow()-1;
  if(n<1)return rules;
  const N=nome===EXP.ABA?EXP.HEAD_TRONCAL.length:21;
  const original=nome===EXP.ABA?'R':'U';
  const linha=sh.getRange(2,1,n,N),cortes=[sh.getRange(2,3,n,1),sh.getRange(2,N,n,1)];
  const marcadores=sh.getRange(2,9,n,3);
  // Fórmulas sem separadores de argumentos: compatíveis com o locale pt_BR.
  // N("...") vale zero e permite identificar/remover apenas nossas regras na reaplicação.
  const marca='+N("'+MARCA_ALERTA_SAIDA_EXP_+'")';
  const ativa='($A2<>"")*ISNUMBER($C2)*($N2="")*(($E2="PLANEJADO")+($E2="PROGRAMADO")+($E2="CARREGANDO"))';
  const fict='($A2<>"")*((($I2&"")="77560366031")+(($I2&"")="775.603.660-31")+(UPPER(TRIM($J2))="ZZZ9999")+(UPPER(TRIM($J2))="XXX0000")+(UPPER(TRIM($K2))="XXX0000"))';
  const alterado='ISNUMBER($'+original+'2)*($C2<>$'+original+'2)';
  const minutos='(($C2-NOW())*1440)';
  const faixas=[
    [minutos+'<0','#F4CCCC'],
    ['('+minutos+'>=0)*('+minutos+'<=15)','#FFD8A8'],
    ['('+minutos+'>15)*('+minutos+'<=30)','#FFF2CC'],
    ['('+minutos+'>30)*('+minutos+'<=60)','#DCEBFA']
  ];
  const novas=[];
  // O amarelo nas células I:K tem prioridade, inclusive durante alertas de atraso.
  novas.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=('+fict+marca+')>0').setBackground('#FFF2CC').setFontColor('#151515').setRanges([marcadores]).build());
  for(const [cond,cor] of faixas){
    const base=ativa+'*('+cond+')';
    // Preservar a sinalização de corte alterado nas duas células de horário.
    novas.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=('+base+'*'+alterado+marca+')>0').setBackground(cor).setFontColor('#B90012').setBold(true).setRanges(cortes).build());
    novas.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=('+base+marca+')>0').setBackground(cor).setRanges([linha]).build());
  }
  // A ordem importa: primeiro fictícios I:K, depois alertas, depois as regras já existentes.
  const antigas=rules.filter(r=>{const c=r.getBooleanCondition();return !c||!c.getCriteriaValues().some(v=>typeof v==='string'&&v.includes(MARCA_ALERTA_SAIDA_EXP_));});
  return novas.concat(antigas);
}
function aplicarAlertasSaidaGRU(){
  const ss=planilhaExp_(),lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error('Atualização em andamento. Tente novamente após a conclusão.');
  try{
    // Configuração da planilha inteira: recalcular funções voláteis como NOW() a cada minuto.
    ss.setRecalculationInterval(SpreadsheetApp.RecalculationInterval.MINUTE);
    let total=0;
    for(const nome of [EXP.ABA,'PROGRAMACAO_SECUNDARIA']){
      const sh=ss.getSheetByName(nome);
      if(!sh||sh.getLastRow()<2)continue;
      if(sh.getRange(1,1).getDisplayValue()!==EXP.HEAD[0]||sh.getRange(1,3).getDisplayValue()!=='CORTE')throw new Error('Cabeçalho incompatível: '+nome);
      sh.setConditionalFormatRules(regrasAlertasSaidaExp_(sh,sh.getConditionalFormatRules()));total++;
    }
    SpreadsheetApp.flush();
    ss.toast('Alertas de saída aplicados em '+total+' programações. Recálculo a cada minuto.','EXPEDIÇÃO J&T',8);
  }finally{lock.releaseLock();}
}

/** Servidor V1.6 — CABEÇALHO FORA DO LUGAR. Antes, se a linha 1 não começasse com "ID DE VIAGEM" (linha inserida em cima,
 * linha 1 apagada, A1 digitado por cima, aba classificada), a aba era recusada ("incompatível") e NADA mais atualizava,
 * nem a Troncal nem a Secundária. Agora o cabeçalho é procurado em qualquer linha; se ele sumiu, a aba é aceita quando as
 * colunas ainda batem (faixas "PROGRAMAÇÃO — dd/mm/aaaa" na C e status do JMS na E). A atualização seguinte regrava a aba
 * do zero com o cabeçalho na linha 1, mantendo as viagens e os campos manuais.
 * Coluna inserida ou apagada (campos deslocados) continua recusada: ler assim misturaria doca, status e lacre.
 * cabecalhos: formatos aceitos ([0] = o atual). → {linhaCab (1…, 0 = sem cabeçalho), cab, formato, dados, notas, reparar} */
function tabelaExp_(sh,cabecalhos,largura){
  const nome=sh.getName(),lr=sh.getLastRow(),lc=Math.min(largura,sh.getMaxColumns());
  const pad=l=>l.length<largura?l.concat(Array(largura-l.length).fill('')):l;
  if(lr<1)return {linhaCab:1,cab:pad([]),formato:0,dados:[],notas:[],reparar:false};
  const faixa=sh.getRange(1,1,lr,lc),disp=faixa.getDisplayValues().map(pad),vals=faixa.getValues().map(pad),notasA=sh.getRange(1,1,lr,1).getNotes();
  const norm=v=>String(v==null?'':v).trim().toUpperCase();
  // Quantos nomes estão na coluna certa; 0 se algum nome está na coluna vizinha (coluna inserida/apagada).
  const casa=(l,h)=>{let n=0;for(let i=0;i<h.length;i++){const v=norm(l[i]);if(v===h[i])n++;else if(v&&(v===h[i-1]||v===h[i+1]))return 0;}return n;};
  const heads=cabecalhos.map(h=>h.map(norm)),minimo=Math.ceil(heads[0].length*0.75);
  let linhaCab=0,formato=0;
  for(let r=0;r<lr&&!linhaCab;r++)for(let f=0;f<heads.length;f++)if(casa(disp[r],heads[f])>=minimo){linhaCab=r+1;formato=f;break;}
  const deslocado=()=>disp.some(l=>l.filter(v=>heads[0].includes(norm(v))).length>=5);
  const erroColunas='Aba '+nome+': as colunas estão fora do lugar (alguma coluna foi inserida ou apagada). Desfaça com Ctrl+Z ou em Arquivo > Histórico de versões; o servidor volta a atualizar sozinho.';
  if(!linhaCab){
    if(deslocado())throw new Error(erroColunas);
    // Sem cabeçalho (linha 1 apagada): só aceita se as colunas ainda batem.
    const titulo=l=>/PROGRAMAÇÃO — \d{2}\/\d{2}\/\d{4}/.test(String(l[2]));
    const viagens=vals.filter(l=>String(l[0]||'').trim()&&dataExp_(l[2]));
    const statusOk=l=>!norm(l[4])||/^(PLANEJADO|PROGRAMADO|CARREGANDO|EM TRÂNSITO|CONCLUÍDO|CANCELADO|STATUS\b)/.test(norm(l[4]));
    const alinhada=(disp.some(titulo)||viagens.length>0)&&viagens.filter(statusOk).length>=Math.ceil(viagens.length*0.8);
    if(!alinhada)throw new Error('Aba '+nome+': não achei o cabeçalho (ID DE VIAGEM, SAÍDA, CORTE…) nem as viagens no lugar certo. Desfaça a última mudança (Ctrl+Z) ou volte a aba em Arquivo > Histórico de versões; o servidor volta a atualizar sozinho.');
  }
  const cab=linhaCab?disp[linhaCab-1]:cabecalhos[0].concat(Array(Math.max(0,largura-cabecalhos[0].length)).fill(''));
  const fora=new Set(linhaCab?[linhaCab-1]:[]);
  const dados=vals.filter((_,r)=>!fora.has(r)),notas=notasA.filter((_,r)=>!fora.has(r));
  const reparar=linhaCab!==1||cabecalhos[formato].some((x,i)=>norm(disp[0][i])!==norm(x));
  if(reparar)console.warn('Aba '+nome+': '+(linhaCab?'cabeçalho achado na linha '+linhaCab+(linhaCab===1?' com células trocadas':''):'linha do cabeçalho não existe mais')+
    '. A aba será regravada arrumada (cabeçalho na linha 1), mantendo as viagens e os campos manuais.');
  return {linhaCab,cab,formato,dados,notas,reparar};
}
// Formato antigo da Troncal: STATUS na D e STATUS OPERACIONAL na M.
function cabecalhosTroncalExp_(){const h=EXP.HEAD;return [h,[...h.slice(0,3),h[4],...h.slice(5,13),h[3],...h.slice(13)]];}
function lerAbasExp_(ss){
  const abas=new Map(), anteriores=new Map(), arquivados=new Map(), espelhos=new Map(), ativosNativos=new Map(), reparar=new Set();
  let layoutAntigo=false;
  const unificada=ss.getSheetByName(EXP.ABA);
  const migrada=PropertiesService.getScriptProperties().getProperty('EXP_GRU_ABA_UNICA')===ss.getId();
  const fontes=ss.getSheets().filter(sh=>isoAbaExp_(sh.getName())&&!migrada);
  const hist=ss.getSheetByName(EXP.HIST);
  if(hist)fontes.unshift(hist);
  if(unificada)fontes.push(unificada); // A aba nova tem prioridade sobre os backups.
  for(const sh of fontes){
    const unica=sh.getName()===EXP.ABA, arquivo=sh.getName()===EXP.HIST, iso=isoAbaExp_(sh.getName());
    if(sh.getLastRow()<1)continue;
    let antigo,temOriginal,dados,notas;
    if(unica||arquivo){
      // V1.6: acha o cabeçalho mesmo fora da linha 1 (antes: "Aba … incompatível" e nada mais atualizava).
      const t=tabelaExp_(sh,cabecalhosTroncalExp_(),18);
      if(t.reparar)reparar.add(sh.getName());
      const extraHead=String(t.cab[17]||'').trim();
      if(extraHead&&extraHead!=='CORTE ORIGINAL')throw Error('Coluna R ocupada em '+sh.getName()+'. Preserve os dados antes de migrar.');
      antigo=t.formato===1; temOriginal=!t.linhaCab||extraHead==='CORTE ORIGINAL';
      dados=t.dados.map(l=>l.slice(0,temOriginal?18:17));
      // A nota do ID identifica espelhos mesmo quando misturados com viagens nativas.
      notas=unica?t.notas:[];
    }else{
      if(sh.getRange(1,1).getDisplayValue()!==EXP.HEAD[0])continue;
      antigo=sh.getRange(1,4).getDisplayValue()==='STATUS';
      temOriginal=sh.getMaxColumns()>=18&&sh.getRange(1,18).getDisplayValue()==='CORTE ORIGINAL';
      const n=sh.getLastRow()-1;
      notas=[];dados=n>0?sh.getRange(2,1,n,temOriginal?18:17).getValues():[];
    }
    const linhas=new Map(); let totalIds=0;
    let secaoEspelho=false, secaoIso='';
    for(const [idx,raw] of dados.entries()){
      const base=raw.slice(0,17);
      const row=antigo?[...base.slice(0,3),base[12],...base.slice(3,12),...base.slice(13)]:base;
      row.push(corteOriginalExp_(temOriginal?raw[17]:null,row[2]));
      const id=String(row[0]||'').trim().toUpperCase();
      if(!id){
        const tit=/PROGRAMAÇÃO — (\d{2})\/(\d{2})\/(\d{4})/.exec(String(raw[2]||''));if(tit)secaoIso=tit[3]+'-'+tit[2]+'-'+tit[1];
        if(unica&&(raw[1]||raw[2])){
          secaoEspelho=String(raw[1])===TITULO_BAU_EXP_;
          if(secaoEspelho||String(raw[1])==='LADO ESTEIRA')layoutAntigo=true;
        }
        continue;
      }
      if(unica&&(secaoEspelho||notas[idx]?.[0]===NOTA_BAU_EXP_)){espelhos.set(id,row);continue;}
      totalIds++;
      const corte=dataExp_(row[2]), data=corte?diaExp_(corte):(iso||secaoIso);
      // Servidor V1.3: antes uma única linha assim (ID digitado sem corte) parava TODAS as atualizações.
      if(!data){console.warn('Viagem '+id+' em '+sh.getName()+' sem data de corte válida: ignorada nesta atualização (corrija a coluna CORTE).');continue;}
      if(!linhas.has(id))linhas.set(id,row);
      if(arquivo)arquivados.set(id,{row,iso:data});
      if(unica)ativosNativos.set(id,{row,iso:data});
      const old=anteriores.get(id); const score=r=>EXP.MANUAIS.filter(i=>r[i]!==''&&r[i]!=null).length;
      if(!old||unica||(!arquivo&&!arquivados.has(id)&&score(row)>score(old.row)))anteriores.set(id,{row,iso:data});
    }
    if(!unica&&!arquivo)abas.set(iso,{sh,linhas,totalIds,antigo});
  }
  return {abas,anteriores,arquivados,espelhos,ativosNativos,layoutAntigo,reparar};
}
// O nome do array de motoristas não foi fornecido: procura objetos com driveCpf.
function motoristasExp_(obj,out=[]){
  if(!obj||typeof obj!=='object')return out;
  if(!Array.isArray(obj)&&Object.prototype.hasOwnProperty.call(obj,'driveCpf'))out.push(obj);
  for(const v of Object.values(obj))if(v&&typeof v==='object')motoristasExp_(v,out);
  return out;
}
function motoristaExp_(data,nome){
  const a=motoristasExp_(data); return a.find(x=>Number(x.sortNum)===1)||a.find(x=>normExp_(x.driverName)===normExp_(nome))||null;
}
function lacresExp_(data){
  if(!Array.isArray(data.records))throw new Error('Lacres: records ausente.');
  return data.records.map(x=>String(x.billCode||'').trim()).filter(Boolean);
}
function enriquecerExp_(mapa,anteriores,token){
  const resultados=new Map(), tarefas=[]; const hora=Math.floor(Date.now()/3600000);
  for(const [id,it] of mapa){
    const old=anteriores.get(id)?.row; const mesmo=old&&normExp_(old[11])===normExp_(it.driverName)&&normExp_(old[9])===normExp_(it.plateNumber)&&normExp_(old[10])===normExp_(it.plateNumberTwo);
    const mudouStatus=!old||normExp_(old[4])!==statusExp_(it.shipmentState);
    const lacre=dataExp_(it.actuallockTime), oldLacre=old&&dataExp_(old[14]);
    const mesmoLacre=lacre&&oldLacre&&lacre.getTime()===oldLacre.getTime();
    const final=[3,4].includes(Number(it.shipmentState));
    const r={cpf:mesmo?String(old[8]||''):'',nome:it.driverName||'',lacres:mesmoLacre?String(old[15]||''):''}; resultados.set(id,r);
    if(it.driverName||it.plateNumber){if(precisaDetalheExp_(r.cpf,!mesmo||mudouStatus,final,id,hora))tarefas.push(prepararDetalheExp_({id,tipo:'cpf',path:'/transportation/tmsShipment/traceDetail?shipmentNo='+encodeURIComponent(id)},it,r.cpf));else if(EXP_METRICAS_FETCH_)EXP_METRICAS_FETCH_.detalhesEvitados++;}
    if(lacre){if(precisaDetalheExp_(r.lacres,!mesmoLacre||!mesmo||mudouStatus,final,id,hora))tarefas.push(prepararDetalheExp_({id,tipo:'lacre',path:'/transportation/trackingDeatil/locking/scan/page?current=1&size=50&shipmentNo='+encodeURIComponent(id)},it,r.lacres));else if(EXP_METRICAS_FETCH_)EXP_METRICAS_FETCH_.detalhesEvitados++;}
  }
  let falhas=0; const pendentes=filtrarDetalhesExp_(tarefas);
  for(let i=0;i<pendentes.length;i+=15){
    const lote=pendentes.slice(i,i+15),ok={},retry={}; let responses;
    try{responses=fetchAllExp_(lote.map(t=>requisicaoExp_(t.path,token)));}catch(e){propagarCotaFetchExp_(e);falhas+=lote.length;for(const t of lote)retry[t.chave]='retry';marcarDetalhesExp_(ok,retry);continue;}
    for(let j=0;j<lote.length;j++){
      const t=lote[j],r=resultados.get(t.id);
      try{
        const data=jsonExp_(responses[j]);
        if(t.tipo==='cpf'){
          const m=motoristaExp_(data,r.nome);
          if(m&&m.driveCpf){r.cpf=String(m.driveCpf);r.nome=m.driverName||r.nome;}
          else throw Error('CPF ausente no detalhe');
        }else{
          let a=lacresExp_(data); const pages=Number(data.pages??Math.ceil(Number(data.total||0)/50));
          if(!Number.isFinite(pages)||pages<0||pages>100)throw new Error('Paginação lacre inválida.');
          for(let p=2;p<=pages;p++){const req=requisicaoExp_(t.path.replace('current=1','current='+p),token);a=a.concat(lacresExp_(jsonExp_(fetchExp_(req.url,req))));}
          if(!a.length)throw Error('Lacre ausente no detalhe');
          r.lacres=[...new Set(a)].join(', ');
        }
        ok[t.chave]='ok';
      }catch(e){propagarCotaFetchExp_(e);falhas++;retry[t.chave]='retry';}
    }
    marcarDetalhesExp_(ok,retry);
  }
  return {resultados,falhas};
}
function linhaExp_(id,it,old,extra){
  const row=[id,it.endName||'',dataExp_(it.plannedDepartureTime)||'','',statusExp_(it.shipmentState),it.scanMainWaybillNum==null?'':Number(it.scanMainWaybillNum),'',it.vehicleTypegroup||it.plateNumberTwoVehicleType||it.vehicletypeName||'',extra.cpf,it.plateNumber||'',it.plateNumberTwo||'',extra.nome,textoExp_(it.carrierName),dataExp_(it.actualDepartureTime)||'',dataExp_(it.actuallockTime)||'',extra.lacres,''];
  if(old)for(const i of EXP.MANUAIS)row[i]=old[i];
  row.push(corteOriginalExp_(old?.[17],old?.[2]||row[2]));
  return row.map(seguroExp_);
}
// Consulta de IDs antigos ainda abertos, sem varrer todo o histórico.
// Cada ID utiliza o filtro shipmentNos já observado no endpoint JMS.
function buscarPendentesArquivoExp_(anteriores,dias,token,mapa){
  const tarefas=[];let falhas=0;
  for(const [id,o] of anteriores){
    if(o.iso<EXP.INICIO||o.iso>=dias[0]||mapa.has(id)||concluidoExp_(o.row)||normExp_(o.row[4])==='CANCELADO')continue;
    const path='/transportation/tmsShipment/page?shipmentNos='+encodeURIComponent(id)+'&current=1&size=40&searchType=manage&startDateTime='+encodeURIComponent(o.iso+' 00:00:00')+'&endDateTime='+encodeURIComponent(dias[dias.length-1]+' 23:59:59');
    tarefas.push({id,path});
  }
  for(let i=0;i<tarefas.length;i+=15){
    const lote=tarefas.slice(i,i+15);let responses;
    try{responses=fetchAllExp_(lote.map(t=>requisicaoExp_(t.path,token)));}catch(e){propagarCotaFetchExp_(e);falhas+=lote.length;continue;}
    for(let j=0;j<lote.length;j++)try{
      const d=jsonExp_(responses[j]);if(!Array.isArray(d.records))throw new Error('records ausente');
      const itens=d.records.filter(it=>String(it.shipmentNo||'').trim().toUpperCase()===lote[j].id&&String(it.startCode||'')===EXP.ORIGEM&&dataExp_(it.plannedDepartureTime)&&diaExp_(dataExp_(it.plannedDepartureTime))>=EXP.INICIO);
      itens.sort((a,b)=>String(b.updateTime||'').localeCompare(String(a.updateTime||'')));
      if(itens.length)mapa.set(lote[j].id,itens[0]);
    }catch(e){propagarCotaFetchExp_(e);falhas++;}
  }
  return falhas;
}
function inserirDiaExp_(porDia,iso,id,row){if(!porDia.has(iso))porDia.set(iso,new Map());porDia.get(iso).set(id,row);}
function verificarGravacaoExp_(sh,porDia){
  const esperados=new Set([...porDia.values()].flatMap(m=>[...m.keys()]));
  const n=sh.getLastRow()-1;
  const gravados=n>0?sh.getRange(2,1,n,1).getDisplayValues().flat().map(x=>x.trim().toUpperCase()).filter(Boolean):[];
  if(gravados.length!==esperados.size||new Set(gravados).size!==esperados.size||gravados.some(id=>!esperados.has(id)))throw new Error('Falha na conferência dos IDs em '+sh.getName()+'.');
}
// Central V0.6 — DC BAU permanece na SPE; a Troncal tem uma visualização operacional.
// V0.7: manter reconhecimento da seção antiga apenas para migração.
const TITULO_BAU_EXP_='DC BAU — SECUNDÁRIA';
const NOTA_BAU_EXP_='Viagem da Secundária. Edite os campos manuais em PROGRAMACAO_SECUNDARIA.';
function destinoBauExp_(v){return /^DC BAU(?: SP)?$/.test(normExp_(v));}
function espelhosBauExp_(ss,nativos,corte,anteriores){
  const fonte=ss.getSheetByName('PROGRAMACAO_SECUNDARIA');
  if(!fonte||!fonte.getLastRow()){
    if(anteriores&&anteriores.size)throw Error('Fonte DC BAU indisponível. Espelho existente preservado.');
    return new Map();
  }
  if(typeof lerSpeGru_!=='function')throw Error('Módulo Secundaria.gs indisponível.');
  const out=new Map();
  for(const [id,o] of lerSpeGru_(ss)){
    if(nativos.has(id)||o.iso<corte||!destinoBauExp_(o.row[1]))continue;
    const row=o.row.slice(0,17);
    row.push(corteOriginalExp_(o.row[20],o.row[2]));
    out.set(id,{iso:o.iso,row});
  }
  return out;
}
function acrescentarBauExp_(porDia,espelhos){
  for(const [id,o] of espelhos)inserirDiaExp_(porDia,o.iso,id,o.row);
  return new Set(espelhos.keys());
}
// Chamado ao fim da atualização SPE, com o lock já adquirido; sem nova consulta JMS.
function sincronizarBauTroncalExp_(ss){
  const sh=ss.getSheetByName(EXP.ABA);if(!sh||!sh.getLastRow())return;
  const {anteriores,ativosNativos,espelhos,layoutAntigo,reparar}=lerAbasExp_(ss);
  const agora=new Date(),corte=corteArquivoExp_(diaExp_(agora));
  const novos=espelhosBauExp_(ss,anteriores,corte,espelhos);
  if(!layoutAntigo&&!reparar.has(EXP.ABA)&&novos.size===espelhos.size&&[...novos].every(([id,o])=>JSON.stringify(o.row)===JSON.stringify(espelhos.get(id))))return;
  const porDia=new Map(diasExp_(agora).map(d=>[d,new Map()]));
  for(const [id,o] of ativosNativos)inserirDiaExp_(porDia,o.iso,id,o.row);
  const ids=acrescentarBauExp_(porDia,novos);
  renderExp_(sh,porDia,ids);SpreadsheetApp.flush();verificarGravacaoExp_(sh,porDia);
  console.log('DC BAU: '+ids.size+' viagens SPE espelhadas na Troncal.');
}
function atualizarExpedicaoGRU(){
  const lock=LockService.getScriptLock(); if(!lock.tryLock(10000)){console.log('Atualização em andamento.');return;}
  const inicio=Date.now(); let ss; iniciarMetricasFetchExp_('TRONCAL');
  try{
    ss=planilhaExp_(); const token=tokenExp_(), agora=new Date(), hoje=diaExp_(agora), dias=diasExp_(agora), corte=corteArquivoExp_(hoje);
    if(!dias.length)throw new Error('Período anterior ao início configurado.');
    const {abas,anteriores,arquivados,espelhos,reparar}=lerAbasExp_(ss);
    const mapa=buscarProgramacaoExp_(token,dias,hoje);
    const recebidos=mapa.size;
    let congelados=0;
    // A listagem por período ainda pode retornar concluídos; não refazer detalhes nem sobrescrever seus dados.
    for(const [id] of mapa)if(concluidoExp_(anteriores.get(id)?.row)){mapa.delete(id);congelados++;}
    const falhasArquivo=buscarPendentesArquivoExp_(anteriores,dias,token,mapa);
    const {resultados,falhas}=enriquecerExp_(mapa,anteriores,token);
    const todos=new Map(anteriores);
    for(const [id,it] of mapa){
      const iso=isoViagemExp_(it);
      todos.set(id,{iso,row:linhaExp_(id,it,anteriores.get(id)?.row,resultados.get(id))});
    }
    const porDia=new Map(dias.map(d=>[d,new Map()])),historico=new Map();
    // Releitura dos campos manuais antes de gravar, inclusive no histórico.
    const recentes=lerAbasExp_(ss).anteriores;
    for(const [id,o] of todos){
      const r=recentes.get(id)?.row;if(r)for(const i of EXP.MANUAIS)o.row[i]=r[i];
      // Dados anteriores a dezembro não são consultados; se já existiam, são guardados sem perda.
      const antigo=o.iso<EXP.INICIO||o.iso<corte;
      inserirDiaExp_(antigo?historico:porDia,o.iso,id,o.row);
    }
    const idsBau=acrescentarBauExp_(porDia,espelhosBauExp_(ss,todos,corte,espelhos));
    // V1.6: o cabeçalho das duas abas já foi conferido por lerAbasExp_ (que aceita e arruma o cabeçalho fora do lugar).
    const sh=ss.getSheetByName(EXP.ABA)||ss.insertSheet(EXP.ABA);
    const hist=ss.getSheetByName(EXP.HIST)||ss.insertSheet(EXP.HIST);
    // Primeiro gravar e conferir histórico; só depois retirar registros da programação.
    // Evitar reconstruir o histórico quando não houve alteração.
    const listaHist=[...historico.values()].flatMap(m=>[...m.entries()]);
    const alterouHist=hist.getLastRow()===0||reparar.has(EXP.HIST)||hist.getMaxColumns()<18||hist.getRange(1,18).getDisplayValue()!=='CORTE ORIGINAL'||listaHist.length!==arquivados.size||listaHist.some(([id,row])=>JSON.stringify(row)!==JSON.stringify(arquivados.get(id)?.row));
    const faltaOriginalHist=!alterouHist&&hist.getLastRow()>1&&hist.getRange(2,1,hist.getLastRow()-1,18).getValues().some(r=>r[0]&&!dataExp_(r[17]));
    const propsVisual=PropertiesService.getScriptProperties();
    const revisarVisualHist=propsVisual.getProperty('EXP_GRU_VISUAL_HIST_V011')!==ss.getId();
    if(alterouHist||faltaOriginalHist||revisarVisualHist){renderExp_(hist,historico);SpreadsheetApp.flush();verificarGravacaoExp_(hist,historico);propsVisual.setProperty('EXP_GRU_VISUAL_HIST_V011',ss.getId());}
    else {ajustarVisualExp_(hist);}
    const corrigirDocaAntiga=propsVisual.getProperty('EXP_GRU_DOCA_V011')!==ss.getId();
    renderExp_(sh,porDia,idsBau,corrigirDocaAntiga);SpreadsheetApp.flush();verificarGravacaoExp_(sh,porDia);
    propsVisual.setProperty('EXP_GRU_DOCA_V011',ss.getId());
    // Garantia de que nenhum ID ficou simultaneamente na programação e no histórico.
    const ativos=new Set([...porDia.values()].flatMap(m=>[...m.keys()]));
    if(listaHist.some(([id])=>ativos.has(id)))throw new Error('ID duplicado entre programação e histórico.');
    PropertiesService.getScriptProperties().setProperty('EXP_GRU_ABA_UNICA',ss.getId());
    sh.showSheet();
    for(const {sh:antiga} of abas.values())antiga.hideSheet();
    controleExp_(ss); const ctl=ss.getSheetByName('CONTROLE_VERSOES');
    ctl.getRange('A8:B12').setValues([['Última atualização',new Date()],['Viagens recebidas',recebidos],['Falhas nos detalhes',falhas+falhasArquivo],['Datas consultadas',dias[0]+' a '+dias[dias.length-1]+' · JMS '+[hoje,deslocarDiaExp_(hoje,1),deslocarDiaExp_(hoje,2)].map(d=>d.slice(8)+'/'+d.slice(5,7)+': '+((EXP_RESUMO_&&EXP_RESUMO_.jms[d])||0)).join(' · ')+(EXP_RESUMO_&&Object.keys(EXP_RESUMO_.erros).length?' · ERRO em '+Object.keys(EXP_RESUMO_.erros).sort().join(', '):'')],['Duração (s)',Math.round((Date.now()-inicio)/1000)]]);
    ctl.getRange('B8').setNumberFormat('dd/MM/yyyy HH:mm:ss');
    ajustarVisualControleExp_(ctl);
    ocultarAbasAuxiliaresExp_(ss);
    console.log('Concluídos preservados: '+congelados+'; Histórico: '+listaHist.length+'; Corte do histórico: '+corte+'; Falhas em pendentes antigos: '+falhasArquivo);
    SpreadsheetApp.flush();
    ss.toast('JMS: '+recebidos+' viagens; '+congelados+' concluídas preservadas; '+(falhas+falhasArquivo)+' falhas.','EXPEDIÇÃO J&T',8);
  }catch(e){if(ss)ss.toast(e.message,'ERRO EXPEDIÇÃO',10);throw e;}finally{registrarMetricasFetchExp_();lock.releaseLock();}
}
function renderExp_(sh,porDia,idsBau=new Set(),corrigirDocaAntiga=false){
  const rank={A:0,B:1,C:2,ESTEIRA:3,X:4};
  const ehEspelho=r=>idsBau.has(String(r[0]).trim().toUpperCase());
  const grupoDe=r=>ehEspelho(r)?'ESTEIRA':ladoExp_(r[1]);
  const ordem=r=>{const l=ladoExp_(r[1]);return l==='X'?999:EXP.LADOS[l].findIndex(x=>normExp_(x)===normExp_(r[1]));};
  const N=EXP.HEAD_TRONCAL.length,grid=[EXP.HEAD_TRONCAL],secoes=[],blocos=[],datas=[];
  let total=0;
  for(const iso of [...porDia.keys()].sort()){
    const rows=[...porDia.get(iso).values()]; if(sh.getName()===EXP.ABA)rows.forEach(r=>aplicarDocaPadraoExp_(r,corrigirDocaAntiga)); total+=rows.length;
    rows.sort((a,b)=>rank[grupoDe(a)]-rank[grupoDe(b)]||ordem(a)-ordem(b)||normExp_(a[1]).localeCompare(normExp_(b[1]))||(dataExp_(a[2])?.getTime()||0)-(dataExp_(b[2])?.getTime()||0)||String(a[0]).localeCompare(String(b[0])));
    const faixaData=Array(N).fill('');faixaData[2]='PROGRAMAÇÃO — '+iso.split('-').reverse().join('/');grid.push(faixaData);datas.push(grid.length);
    for(const l of ['A','B','C','ESTEIRA','X']){
      const grupo=rows.filter(r=>grupoDe(r)===l);if(l==='X'&&!grupo.length)continue;
      const faixa=Array(N).fill('');faixa[1]=l==='ESTEIRA'?'ESTEIRA':l==='X'?'SEM LADO DEFINIDO':'LADO '+l;grid.push(faixa);secoes.push({linha:grid.length,l});
      const start=grid.length+1;grid.push(...grupo);if(grupo.length)blocos.push({start,n:grupo.length,l});
    }
  }
  const needed=grid.length;
  if(sh.getMaxRows()<needed)sh.insertRowsAfter(sh.getMaxRows(),needed-sh.getMaxRows());
  if(sh.getMaxColumns()<N)sh.insertColumnsAfter(sh.getMaxColumns(),N-sh.getMaxColumns());
  const clearN=Math.max(sh.getLastRow(),needed);const area=sh.getRange(1,1,clearN,N);
  if(sh.getFilter())sh.getFilter().remove();
  // V0.4.3: remover validações antigas explicitamente em toda a área gerenciada,
  // inclusive nas linhas vazias, antes de gravar a nova ordem de colunas.
  sh.getRange(1,1,sh.getMaxRows(),N).clearDataValidations();
  SpreadsheetApp.flush();
  area.breakApart();area.clear();area.clearNote();
  SpreadsheetApp.flush();
  const target=sh.getRange(1,1,needed,N);target.setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle');
  for(const i of [0,8,9,10,15])sh.getRange(1,i+1,needed,1).setNumberFormat('@');
  target.setValues(grid);
  sh.getRange(1,1,1,N).setBackground('#E60012').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center').setWrap(true);
  sh.setRowHeight(1,42);sh.setFrozenRows(1);sh.setFrozenColumns(3);
  const ops=SpreadsheetApp.newDataValidation().requireValueInList(EXP.OPS,true).setAllowInvalid(false).build();
  const docas=SpreadsheetApp.newDataValidation().requireValueInList(EXP.DOCAS,true).setAllowInvalid(false).build();
  for(const b of blocos){
    const {start,n,l}=b;
    sh.getRange(start,1,n,N).setHorizontalAlignment('center');
    fundoLinhasExp_(sh,start,grid.slice(start-1,start-1+n),N);
    sh.getRange(start,1,n,N).setBorder(true,true,true,true,true,true,'#DDDDDD',SpreadsheetApp.BorderStyle.SOLID);
    for(const i of EXP.MANUAIS)sh.getRange(start,i+1,n,1).setFontWeight('bold');
    sh.getRange(start,18,n,1).setNumberFormat('dd/MM/yyyy - HH:mm');
    sh.getRange(start,3,n,1).setNumberFormat('dd/MM/yyyy - HH:mm');
    for(const i of [13,14])sh.getRange(start,i+1,n,1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
    sh.getRange(start,6,n,1).setNumberFormat('#,##0');
    // A ESTEIRA pode misturar viagens Troncal e espelhos. Validações somente nas nativas.
    sh.getRange(start,4,n,1).setDataValidation(ops);
    sh.getRange(start,7,n,1).setDataValidation(docas);
    if(l==='ESTEIRA'){
      const linhas=grid.slice(start-1,start-1+n);
      sh.getRange(start,1,n,1).setNotes(linhas.map(r=>[ehEspelho(r)?NOTA_BAU_EXP_:'']));
      for(let i=0;i<n;i++)if(ehEspelho(linhas[i])){
        for(const col of EXP.MANUAIS)sh.getRange(start+i,col+1).clearDataValidations().setNote('Espelho DC BAU. Alterações devem ser feitas na Secundária.');
      }
    }
    // V0.4.1: fórmula sem separadores de argumentos (independente do locale).
    // Se o Sheets rejeitar a validação, o onEdit e a deduplicação da importação continuam ativos.
    const idRange = sh.getRange(start,1,n,1);
    const idFormula = '=((A'+start+'="")+(SUMPRODUCT(--($A$2:$A$'+sh.getMaxRows()+'=A'+start+'))=1))>0';
    try {
      idRange.setDataValidation(SpreadsheetApp.newDataValidation()
        .requireFormulaSatisfied(idFormula).setAllowInvalid(false).build());
    } catch (err) {
      console.warn('Validação de ID não aplicada; onEdit permanece ativo: '+err.message);
    }
  }
  for(const s of secoes){
    const faixa=sh.getRange(s.linha,1,1,N);
    faixa.setBackground(EXP.CORES[s.l]).setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center').setBorder(true,null,true,null,null,null,'#941626',SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  }
  for(const linha of datas){
    sh.getRange(linha,1,1,N).setBackground('#29313B').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(12).setVerticalAlignment('middle');
    // A:C congeladas. Título em C, sem mesclagem atravessando C:D.
    sh.getRange(linha,3).setHorizontalAlignment('center');
  }
  // V1.5: layout fixo (larguras padrão uma vez por aba, alturas sempre iguais, dados em 1 linha).
  ajustarVisualExp_(sh);
  const reais=blocosReaisExp_(blocos,grid);
  const rules=[...regrasCorteAlteradoExp_(sh,reais,18),
    ...regrasStatusPaletaExp_(sh,reais,5,PALETA_JMS_EXP_),
    ...regrasStatusPaletaExp_(sh,reais,4,PALETA_OPS_EXP_)];
  sh.getRange(1,18).setNote('Primeiro corte registrado por esta versão. Para viagens existentes, utiliza o corte salvo antes da atualização. Não editar.');
  sh.setConditionalFormatRules(regrasAlertasSaidaExp_(sh,rules));
  if(typeof atualizarComunicacaoSeDisponivelGRU_==='function')atualizarComunicacaoSeDisponivelGRU_(sh);
}
// V0.4.8 — ajuste exclusivamente visual, compartilhado por programação e histórico.
function ajustarVisualExp_(sh){
  const N=EXP.HEAD_TRONCAL.length,n=sh.getLastRow(); if(n<1)return;
  const titulos=n>1?sh.getRange(2,1,n-1,3).getDisplayValues():[];
  const datas=[], lados=[];
  titulos.forEach((r,i)=>{
    if(!r[0] && /^PROGRAMAÇÃO — /.test(r[2]))datas.push(i+2);
    else if(!r[0] && (/^(LADO (A|B|C|ESTEIRA)|ESTEIRA|SEM LADO DEFINIDO)$/.test(r[1])||r[1]===TITULO_BAU_EXP_)){
      if(r[1]==='LADO ESTEIRA')sh.getRange(i+2,2).setValue('ESTEIRA');
      lados.push(i+2);
    }
  });
  // Migra históricos antigos sem reconstruir os dados.
  if(sh.getFrozenColumns()!==3)congelarABCExp_(sh);
  // V0.10: reaplicar o destaque também no histórico que não foi reconstruído.
  for(const linha of lados){
    sh.getRange(linha,1,1,N).setBackground(EXP.CORES.A).setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(12).setHorizontalAlignment('center').setBorder(true,null,true,null,null,null,'#941626',SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  }
  // V1.5: nada de autoResize — larguras padrão (uma vez por aba) e alturas fixas.
  layoutFixoExp_(sh,N,n,datas,lados,LAYOUT_EXP.LARG_TRONCAL);
}
/** CENTRAL V0.12 — migração visual local: não consulta JMS nem altera valores. */
function congelarABCExp_(sh){
  if(!sh || sh.getMaxColumns()<3)return false;
  const n=sh.getLastRow();
  if(n>1){
    const faixa=sh.getRange(2,3,n-1,1);
    const titulos=faixa.getDisplayValues();
    const datas=new Set();
    titulos.forEach((r,i)=>{if(/^PROGRAMAÇÃO — \d{2}\/\d{2}\/\d{4}$/.test(String(r[0]).trim()))datas.add(i+2);});
    // Só desmesclar antigas faixas de data, ancoradas em C.
    for(const m of faixa.getMergedRanges()){
      if(m.getColumn()===3 && m.getNumRows()===1 && m.getNumColumns()>1 && datas.has(m.getRow()))m.breakApart();
    }
    for(const linha of datas){
      sh.getRange(linha,3).setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(false);
      sh.setRowHeight(linha,LAYOUT_EXP.DATA);
    }
  }
  sh.setFrozenColumns(3);
  return true;
}
function congelarColunasProgramacaoGRU(){
  const ss=planilhaExp_(),lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error('Atualização em andamento. Execute novamente quando terminar.');
  try{
    let total=0;
    for(const nome of [EXP.ABA,EXP.HIST,'PROGRAMACAO_SECUNDARIA','HISTORICO_SECUNDARIA']){
      if(congelarABCExp_(ss.getSheetByName(nome)))total++;
    }
    SpreadsheetApp.flush();
    ss.toast('Colunas A, B e C congeladas em '+total+' abas.','EXPEDIÇÃO J&T',6);
  }finally{lock.releaseLock();}
}

function ajustarVisualControleExp_(sh){
  const n=sh.getLastRow();if(n<1)return;
  const area=sh.getRange(1,1,n,4);area.setWrap(false);
  SpreadsheetApp.flush();sh.autoResizeColumns(1,4);
  const min=[100,200,140,460],max=[260,400,250,800];
  for(let i=0;i<4;i++)sh.setColumnWidth(i+1,Math.max(min[i],Math.min(max[i],sh.getColumnWidth(i+1)+20)));
  area.setWrap(true).setVerticalAlignment('middle');SpreadsheetApp.flush();
  if(n>1)sh.autoResizeRows(2,n-1);sh.setRowHeight(1,42);
}
// Rejeita duplicidade de ID digitado em qualquer aba diária, inclusive entre datas.
function onEdit(e){
  if(!e||!e.range)return;const sh=e.range.getSheet();if(![EXP.ABA,EXP.HIST].includes(sh.getName())||e.range.getColumn()!==1||sh.getRange(1,1).getDisplayValue()!==EXP.HEAD[0])return;
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try{
    const ss=e.source, seen=new Set();const first=e.range.getRow(),last=e.range.getLastRow();
    for(const s of ss.getSheets()){
      if(![EXP.ABA,EXP.HIST].includes(s.getName())||s.getLastRow()<2||s.getRange(1,1).getDisplayValue()!==EXP.HEAD[0])continue;
      const ids=s.getRange(2,1,s.getLastRow()-1,1).getDisplayValues();
      ids.forEach((r,i)=>{const n=i+2;if(s.getSheetId()===sh.getSheetId()&&n>=first&&n<=last)return;const id=String(r[0]).trim().toUpperCase();if(id)seen.add(id);});
    }
    for(let n=Math.max(first,2);n<=last;n++){
      const cell=sh.getRange(n,1),id=cell.getDisplayValue().trim().toUpperCase();if(!id)continue;
      if(seen.has(id)){if(first===last&&e.range.getNumColumns()===1&&e.oldValue&&!seen.has(String(e.oldValue).trim().toUpperCase()))cell.setValue(e.oldValue);else cell.clearContent();ss.toast('ID duplicado rejeitado.','EXPEDIÇÃO',5);}else seen.add(id);
    }
  }finally{lock.releaseLock();}
}
function controleExp_(ss){
  const sh=ss.getSheetByName('CONTROLE_VERSOES')||ss.insertSheet('CONTROLE_VERSOES');
  if(sh.getLastRow()===0){
    sh.getRange(1,1,6,4).setValues([['VERSÃO','ETAPA','SITUAÇÃO','OBSERVAÇÃO'],['V0.0','Original','Preservado','Não substituir o projeto anterior'],['V0.2','17 colunas','Definido','14 automáticas e 3 manuais'],['V0.3.1','Lados A/B/C','Definido','18 destinos'],['V0.4','JMS + Sheets','Em teste','Consulta real e detalhes ainda não homologados'],['V1.0','Homologação','Pendente','Após validação pelo usuário']]);
    sh.getRange('A1:D1').setBackground('#E60012').setFontColor('#FFFFFF').setFontWeight('bold');sh.setFrozenRows(1);[100,200,140,460].forEach((w,i)=>sh.setColumnWidth(i+1,w));
  }  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.1')) {
    sh.appendRow(['V0.4.1','Validação de ID','Em teste','Fórmula sem separadores; proteção onEdit preservada']);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.2')) {
    sh.appendRow(['V0.4.2','Layout e migração','Em teste','Status operacional D; lados coloridos; corte com data e hora']);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.3')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.3','Validações antigas','Em teste','Limpeza explícita antes da gravação; lista operacional somente em D']]);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.4')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.4','Lacres e docas','Em teste','Largura automática limitada; quebra de texto; 51 opções manuais de doca/esteira']]);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.5')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.5','Destinos e LADO ESTEIRA','Em teste','RS EST: A; SP RBP: C; DC JDF-MG e MS CGR: ESTEIRA']]);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.6')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.6','Aba única por data','Em teste','Histórico em sequência; antigas abas ocultas como backup']]);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.7')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.7','Histórico e cache','Em teste','A:B congeladas; mescla C:Q; início 01/12; concluídos preservados; histórico a cada 15 dias']]);
  }
  if (!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='V0.4.8')) {
    sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['V0.4.8','Ajuste visual','Em teste','Datas centralizadas; largura e altura automáticas na programação, histórico e controle']]);
  }

  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.5'))sh.getRange(Math.max(13,sh.getLastRow()+1),1,1,4).setValues([['CENTRAL V0.5','Corte original e fictícios','Em teste','R: primeiro corte observado; paleta J&T; fictícios amarelos por CPF ou placa']]);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.6'))sh.appendRow(['CENTRAL V0.6','DC BAU e horários','Em teste','Espelho SPE por data; horários preservados; campos manuais na origem']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.7'))sh.appendRow(['CENTRAL V0.7','ESTEIRA','Em teste','DC BAU integrado à ESTEIRA; espelhos identificados por nota interna; migração da seção anterior']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.8'))sh.appendRow(['CENTRAL V0.8','Visual e docas padrão','Em teste','Paleta suave; docas somente quando vazias; abas auxiliares ocultas']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.9'))sh.appendRow(['CENTRAL V0.9','Ajuste de docas','Em teste','DC JDF-MG/M110: ESTEIRA 21; RS EST/RS NSR: DOCA 07; RJ SJM manual; valores existentes preservados']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.10'))sh.appendRow(['CENTRAL V0.10','Destaque das faixas','Em teste','Faixas de setores em vermelho escuro e texto branco; demais cores e regras preservadas']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.11'))sh.appendRow(['CENTRAL V0.11','Docas e fictícios','Em teste','ES SRR: DOCA 38 (corrige antigo padrão 07 uma vez); SP RBP: DOCA 40; XXX0000 em ambas as placas; alinhamento de docas/esteiras']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.12'))sh.appendRow(['CENTRAL V0.12','Congelamento A:C','Em teste','ID, destino e corte fixos; título de data em C sem mesclagem atravessando a fronteira']);
  if(!sh.getRange(1,1,sh.getLastRow(),1).getDisplayValues().some(r=>r[0]==='CENTRAL V0.13'))sh.appendRow(['CENTRAL V0.13','Alertas de saída','Em teste','Formatação condicional nas programações; NOW a cada minuto após aplicarAlertasSaidaGRU; fictícios I:K preservados']);
}


/** CENTRAL V0.1 — controle unificado; motores Troncal V0.4.8 e SPE V0.1.2 intactos. */
function instalarCentralExpedicaoGRU(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss)throw new Error('Abra a planilha vinculada e execute a instalação.');
  if(typeof atualizarSecundariaGRU!=='function'||typeof editarSpeGru_!=='function')throw new Error('O módulo Secundaria.gs V0.1.2 deve estar instalado.');
  tokenExp_(); tokenSpeGru_();
  const p=PropertiesService.getScriptProperties();
  const id=p.getProperty('EXP_GRU_PLANILHA_ID');
  if(id&&id!==ss.getId())throw new Error('A planilha vinculada não corresponde à planilha já configurada.');
  if(!id)p.setProperty('EXP_GRU_PLANILHA_ID',ss.getId());
  ativarCentralExpedicaoGRU();
  console.log('Central instalada. Recarregue a planilha para visualizar o menu.');
}
function atualizarTudoExpedicaoGRU(){
  const falhas=[];
  for(const [nome,fn] of [['TRONCAL',atualizarExpedicaoGRU],['SECUNDÁRIA',atualizarSecundariaGRU]]){
    try{console.log('Central: iniciando '+nome);fn();console.log('Central: chamada finalizada '+nome);}
    catch(e){falhas.push(nome+': '+e.message);console.error(nome+': '+e.message);if(erroCotaFetchExp_(e))break;}
  }
  if(falhas.length)throw new Error(falhas.join(' | '));
  // Os motores possuem controle próprio de lock e podem sinalizar que a execução foi pulada.
  planilhaExp_().toast('Chamadas dos dois módulos finalizadas. Confira os logs e horários de atualização.','EXPEDIÇÃO J&T',8);
}
function ativarCentralExpedicaoGRU(){
  if(typeof atualizarSecundariaGRU!=='function'||typeof editarSpeGru_!=='function')throw new Error('Instale o módulo Secundaria.gs V0.1.2.');
  const ss=planilhaExp_();
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error('Atualização em andamento. Tente ativar novamente após a execução.');
  const novos=[];
  try{
    const antigos=ScriptApp.getProjectTriggers();
    // Dois gatilhos horários em janelas distintas: cada módulo conserva seu próprio limite de execução.
    novos.push(ScriptApp.newTrigger('atualizarExpedicaoGRU').timeBased().everyHours(1).nearMinute(5).inTimezone(EXP.TZ).create());
    novos.push(ScriptApp.newTrigger('atualizarSecundariaGRU').timeBased().everyHours(1).nearMinute(35).inTimezone(EXP.TZ).create());
    if(!antigos.some(t=>t.getHandlerFunction()==='editarSpeGru_'))novos.push(ScriptApp.newTrigger('editarSpeGru_').forSpreadsheet(ss).onEdit().create());
    const remover=new Set(['atualizarExpedicaoGRU','atualizarSecundariaGRU','menuSpeGru_']);
    // Remover apenas os antigos, depois de criar os novos. Não tocar em gatilhos de outros projetos/funções.
    antigos.filter(t=>remover.has(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
  }catch(e){
    // Se a criação falhar, remover os novos parcialmente instalados.
    for(const t of novos){try{ScriptApp.deleteTrigger(t);}catch(_){} }
    throw e;
  }finally{lock.releaseLock();}
  ss.toast('Troncal e Secundária: atualização automática de hora em hora.','EXPEDIÇÃO J&T',8);
}
function desativarCentralExpedicaoGRU(){
  const nomes=new Set(['atualizarExpedicaoGRU','atualizarSecundariaGRU']);
  ScriptApp.getProjectTriggers().filter(t=>nomes.has(t.getHandlerFunction())).forEach(t=>ScriptApp.deleteTrigger(t));
  // A proteção onEdit da Secundária e o menu simples onOpen são preservados.
  planilhaExp_().toast('Atualização automática das duas programações desativada.','EXPEDIÇÃO J&T',5);
}
