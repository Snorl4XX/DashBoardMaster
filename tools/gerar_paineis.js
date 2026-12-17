#!/usr/bin/env node
'use strict';
/**
 * Gera os pacotes do painel para o Apps Script (desde a V4.3), a partir dos mesmos arquivos do repositório:
 *   <saída>/painel-principal/  → todos os painéis, menos a Criação de Lotes
 *   <saída>/painel-lotes/      → só a Criação de Lotes
 * e os ZIPs JT_DASHMASTER_<versão>_PRINCIPAL.zip e JT_DASHMASTER_<versão>_LOTES.zip. V4.26: sem o pacote dos fluxos (Recebimento e
 * Expedição: fluxo operacional saíram do código).
 * Os pacotes só diferem na linha PACOTE_PAINEIS_ do Config.gs (e no LEIA_ESTE_PAINEL.md).
 *
 * V4.7: também o pacote da versão Node.js (JT_DASHMASTER_<versão>_NODE.zip, pasta "dashmaster/"): os painéis num servidor só
 * (sem cota do Google), com a pasta node (instalador da Oracle Cloud, link público e o passo a passo). V4.15.2 (pedido): os
 * mesmos painéis do pacote principal, sem Recebimento e Expedição (fluxo operacional).
 *
 * V4.21 (pedido "Separar o DASHBOARD DE LOTE/SACA do Dash principal"): a Criação de Lotes sai do painel principal e ganha
 * pacotes próprios — JT_DASHMASTER_<versão>_LOTES.zip (Apps Script, outro projeto) e JT_DASHMASTER_<versão>_LOTES_NODE.zip
 * (pasta "dashmaster-lotes/": porta 3400 e link do Tailscale na porta 10000, no mesmo computador do painel principal).
 *
 * Netlify: também a página do painel para um site do Netlify (JT_DASHMASTER_<versão>_NETLIFY.zip, pasta "dashmaster-netlify/"):
 * a mesma tela, já montada, pedindo os dados ao Apps Script (Api.gs) pelo link /exec — nada instalado no computador.
 *
 * Uso: node tools/gerar_paineis.js [pasta de saída]   (padrão: dist/)
 */
const fs = require('fs');
const path = require('path');
const {zip} = require('../node/lib/report');

const ROOT = path.join(__dirname, '..');
// V4.26 (pedido): Recebimento e Expedição (fluxo operacional) saíram do código — sem o pacote dos fluxos.
// V4.21: o painel de Lotes/Sacas (Criação de Lotes) fica separado do principal (V4.26: separate no Config.gs).
const LOTS = 'lot_flow';
const MAIN_OUT = LOTS;
const LOTS_PACOTE = {so: LOTS, fora: '', nome: 'Criação de Lotes'};
// Pacote Node.js do painel de Lotes: outra pasta, outra porta (V4.21.2: 3400 — a 3100 é do painel do Sorter, a 3200 da
// Pesquisa e a 3300 da Expedição Incorreta). V4.22.5 (pedido "porta diferente para cada dash"): o link do Tailscale na porta
// 10000 (https://NOME.xxxx.ts.net:10000); o principal fica na 443 e o Sorter na 8443 (o Funnel só aceita 443, 8443 e 10000).
// linkVersao: o config.json de quem instalou antes recebe a porta nova uma vez (node/lib/config.js → migrateLinkPort).
const LOTS_NODE = {folder: 'dashmaster-lotes', zip: 'LOTES_NODE', pacote: LOTS_PACOTE,
  padrao: {porta: 3400, portaLink: 10000, caminho: '', linkVersao: 2},
  // Atalho e janela com nome próprio (o atalho "JT DashMaster" do principal não é trocado).
  replace: {'node/iniciar-com-windows.bat': [['JT DashMaster.lnk', 'JT DashMaster Lotes.lnk'], ['"JT DashMaster"', '"JT DashMaster Lotes"'],
    ['o DashMaster vai abrir', 'o painel de Lotes vai abrir']],
    'node/iniciar.bat': [['title J^&T DashMaster (Node.js)', 'title J^&T DashMaster Lotes (Node.js) - porta 3400']]},
  readme: v => `# Painel de Lotes/Sacas (Node.js) — J&T DashMaster ${v}

Painel **separado** do principal, só com a **Criação de Lotes** (sacas ecológicas e não ecológicas). Roda no mesmo computador
do painel principal, sem misturar: pasta, dados, porta e link próprios.

| | Painel principal | Painel de Lotes |
|---|---|---|
| Pasta | C:\\dashmaster | **C:\\dashmaster-lotes** |
| Neste computador | http://localhost:3000 | **http://localhost:3400** |
| Link do Tailscale | https://NOME.xxxx.ts.net | **https://NOME.xxxx.ts.net:10000** |

## Instalar (uma vez)
1. Extraia este ZIP em **C:\\** (fica a pasta C:\\dashmaster-lotes). Não extraia por cima do C:\\dashmaster.
2. Abra C:\\dashmaster-lotes\\node e dê dois cliques em **iniciar.bat**. Deixe a janela preta aberta.
3. Neste computador, abra **http://localhost:3400/config**: cole o AuthToken do JMS, escolha a Data inicial e clique em
   **Baixar histórico**.
4. Para abrir sozinho com o Windows: dois cliques em **iniciar-com-windows.bat** (cria o atalho "JT DashMaster Lotes").
5. **Link do Tailscale:** dois cliques em **link-publico.bat**. Ele liga o link na porta **10000**:
   https://NOME-DO-COMPUTADOR.xxxx.ts.net:10000. Cada painel tem a sua porta no link: principal 443, Sorter 8443, Lotes
   10000. Se a porta já levar para outro painel deste computador, ele avisa e pergunta antes de trocar. Coloque esse link em
   \`"linkPublico"\` no config.json e escolha uma \`"senha"\` (a senha deste painel é separada da do principal).

Para tirar só este link do ar: \`"C:\\Program Files\\Tailscale\\tailscale.exe" funnel --https=10000 off\`

## Quem usava o link com /lotes (versões 4.21.5 a 4.22.4)
Feche a janela preta do painel de Lotes, extraia o ZIP novo em C:\\ (Substituir) e dê dois cliques em **link-publico.bat**. Ele
troca sozinho o config.json para a porta 10000, liga o link https://NOME-DO-COMPUTADOR.xxxx.ts.net:10000 e desliga o /lotes.
Depois abra o **iniciar.bat**.
`};
// V4.22 (pedido "dashboard no mesmo esquema que o principal para http://10.1.166.9"): Produção do Sorter, separada do principal —
// outra pasta, porta 3500 (3000 principal, 3100 Painel do Sorter, 3200 Pesquisa, 3300 Expedição Incorreta, 3400 Lotes). V4.22.5:
// link do Tailscale na porta 8443 (cada painel na sua porta). Sem JMS (semJms): a tela Configurações pede o sorter.
const SORTER = 'sorter_flow';
const SORTER_PACOTE = {so: SORTER, fora: '', nome: 'Produção do Sorter'};
const SORTER_NODE = {folder: 'dashmaster-sorter', zip: 'SORTER_NODE', pacote: SORTER_PACOTE, readmeName: 'LEIA_SORTER.md',
  padrao: {porta: 3500, portaLink: 8443, caminho: '', semJms: true, linkVersao: 2},
  replace: {'node/iniciar-com-windows.bat': [['JT DashMaster.lnk', 'JT DashMaster Sorter.lnk'], ['"JT DashMaster"', '"JT DashMaster Sorter"'],
    ['o DashMaster vai abrir', 'o painel do Sorter vai abrir']],
    'node/iniciar.bat': [['title J^&T DashMaster (Node.js)', 'title J^&T DashMaster Sorter (Node.js) - porta 3500']]},
  readme: v => `# Produção do Sorter (Node.js) — J&T DashMaster ${v}

Painel **separado** do principal, no mesmo esquema dele: lê o monitor do sorter da base (**http://10.1.166.9**, tela
"summary statistics of sorter operation") e **salva cada dia** no banco deste computador, como o painel principal faz com o JMS.
Mesmo visual (cartões, gráficos, filtros, tabela), Data inicial, Baixar histórico e atualização de hora em hora.

| | Painel principal | Produção do Sorter |
|---|---|---|
| Pasta | C:\\dashmaster | **C:\\dashmaster-sorter** |
| Neste computador | http://localhost:3000 | **http://localhost:3500** |
| Link do Tailscale | https://NOME.xxxx.ts.net | **https://NOME.xxxx.ts.net:8443** |

**Importante:** o computador precisa estar **na rede da base** (abrir http://10.1.166.9 no navegador dele). O Google não enxerga a
rede interna: este painel só funciona na versão Node.js.

## O que aparece
- **Cartões:** Total produzido (Sort total), Deu certo (Valid total) e %, Não deu certo (No Sort Code) e %, Anormais, dia anterior
  e um cartão por turno (T1 06h–14h, T2 14h–22h, T3 22h–06h).
- **Gráficos:** evolução diária, evolução por hora, No Sort Code por hora, produção por turno, por sorter (A e B), top 10 balanças
  pela quantidade alimentada (tela "feeder feed quantity"), motivos de falha (No Sort Code, No plan, Chute, Intercept, No Read,
  Multi, Outros) e produção por andar (Layer1/2/3).
- **Filtros:** Sorter, Balança (Induction No.), Turno e Horário.
- **Tabelas:** por horário (as mesmas colunas da tela do sorter e o Total no fim) e a quantidade alimentada por balança.

## Instalar (uma vez)
1. Extraia este ZIP em **C:\\** (fica a pasta C:\\dashmaster-sorter). Não extraia por cima do C:\\dashmaster.
2. Abra C:\\dashmaster-sorter\\node e dê dois cliques em **iniciar.bat**. Deixe a janela preta aberta.
3. Neste computador, abra **http://localhost:3500/config**:
   - **Sorter da base:** o endereço já vem http://10.1.166.9. Clique em **Salvar e testar o sorter**. O teste mostra os números de
     hoje de cada sorter.
   - **Sorter A:** o B é o que o site mostra sem trocar. Para o A, o painel **descobre sozinho** como o site troca (pedido da
     página, arquivo .js do site ou cookie) e guarda. O teste mostra o relatório "descoberta". Se ele não achar, mande um print
     desse relatório. Também dá para colar a troca à mão em "Troca do Sorter A".
   - **Histórico:** escolha a Data inicial, clique em **Salvar data** e depois em **Baixar histórico**.
4. Para abrir sozinho com o Windows: dois cliques em **iniciar-com-windows.bat** (cria o atalho "JT DashMaster Sorter").
5. **Link do Tailscale:** dois cliques em **link-publico.bat**. O link fica na porta **8443**:
   https://NOME-DO-COMPUTADOR.xxxx.ts.net:8443 (principal 443, Lotes 10000). Coloque esse link em \`"linkPublico"\` no config.json
   e escolha uma \`"senha"\`.
   - O Funnel do Tailscale só tem 3 portas (443, 8443 e 10000). A Expedição Incorreta também usa a 8443: se ela estiver no mesmo
     computador, o link-publico.bat avisa. Nesse caso, deixe o Sorter num caminho do link principal: no config.json,
     \`"portaLink": 443\` e \`"caminho": "/sorter"\` (link https://NOME-DO-COMPUTADOR.xxxx.ts.net/sorter).

Para tirar só este link do ar: \`"C:\\Program Files\\Tailscale\\tailscale.exe" funnel --https=8443 off\`

## Ajustes (Configurações → Propriedades)
| Propriedade | Para que serve |
|---|---|
| SORTER_URL | endereço do sorter (padrão http://10.1.166.9) |
| SORTER_TROCA_A | pedido de troca para o Sorter A: {"metodo", "caminho", "corpo"} |
| SORTERS | sorters lidos, na ordem (padrão "B,A") |
| SORTER_PADRAO | o sorter que o site mostra sem trocar (padrão "B") |

Se os dois sorters vierem com os mesmos números, o painel não grava o dia e avisa: a troca não trocou nada. Cada sorter é conferido
pelo título da página do site ("(A套)" / "(B套)"). Os números do dia são os da tela com os filtros 00:00 → 23:59, "no group by",
Induction All e By Layer All (summary statistics); a consulta por hora só divide o dia. As balanças vêm da tela "feeder feed
quantity" (/statis/outlets), do mesmo jeito; se ela não responder, o dia fica com os totais e o LOG avisa.

## Bot do Feishu (opcional)
De hora em hora (minuto 5), um cartão no grupo do Feishu com os dados da hora que fechou (ex.: às 13:05, das 12:00 às 12:59):
produção (Sorter A + B), Valid total, No Sort Code e as balanças (3 que mais, 3 que menos e todas); no fim de cada turno, o total do
turno. No grupo: Configurações do grupo → Bots → Adicionar bot → Bot
personalizado; copie o webhook. Em http://localhost:3500/config, seção **Bot do Feishu**: cole o webhook (e o segredo, se ligou a
assinatura) e clique em **Salvar e mandar um teste**. O computador precisa de internet. Para conferir, rode **diagnosticarSorter** em Configurações → Executar função.

## Premiação do abastecimento (V4.34)
No menu, em Análises: **Premiação** (分拣机供件效率PK奖励机制). Lê **direto do site do sorter** (tela "feeder feed quantity",
Sorter A e B) a quantidade alimentada em cada balança, **hora a hora**, no dia de trabalho (06h → 06h do dia seguinte: T1 06h–14h,
T2 14h–22h, T3 22h–06h). Escolha o dia no topo da tela (‹ › ou o calendário); "Ler de novo" busca no sorter na hora.
- **Classificação de cada hora:** abaixo de 1.800 Não atingiu · 1.800 Atingiu a meta · 2.000 Bom · 2.200 Excelente · 2.400 Excepcional.
- **Campeão de produtividade por hora:** em cada turno, a maior hora de uma balança com 2.400 ou mais (1 garrafa + 1 medalha).
- **Campeões do turno (top 3):** maior média por hora no turno (total ÷ horas em que a balança alimentou), mínimo de 1.800; o 1º
  ganha 1 prêmio Miau + 1 medalha. Sem 3 na meta, aparecem os mais perto e quanto faltou.
- **Campeão geral do dia:** entre todas as balanças de T1, T2 e T3, quem mais produziu no turno (total de pacotes); não usa a
  média (1 mochila + 1 medalha). Só o campeão do turno é pela média.
- **As 3 balanças de cada critério:** logo abaixo do cabeçalho, 9 cartões (um por turno para cada critério da tabela; borda vermelha em cima e quem bateu a meta em verde): por
  hora (as 3 maiores horas, perto ou acima de 2.400), do turno (as 3 maiores médias, perto ou acima de 1.800) e geral (as 3 que mais
  produziram no turno), com quanto faltou ou "bateu a meta".
- **Classificação das horas:** em cada intervalo de 1 hora do dia de trabalho, quantas balanças ficaram em cada faixa da tabela
  de avaliação (passando o mouse, quais). Logo abaixo, um cartão por turno com as balanças que bateram a meta, separadas por faixa,
  com o horário e a quantidade.
- **Ranking do turno:** todas as balanças de cada turno (abas T1, T2, T3) pela média, com as horas que passaram de 1.800, 2.000 e
  2.400; quem tem média de 1.800 ou mais bateu a meta do turno.
- Sem campeão (ninguém com 2.400 numa hora, ou ninguém com média de 1.800 no turno), o lugar fica em branco.
- **Mapa balança × hora:** cada hora colorida pela classificação e a média de cada turno.
Hora parada (nada alimentado) não entra na média; parada dentro de uma hora conta nela — confira antes de entregar o prêmio.

## Bot do fechamento do turno (opcional, V4.32)
No fim de cada turno, na hora exata (14:00, 22:00 e 06:00), um cartão no **grupo principal** do Feishu com o turno que acabou:
- 📦 o total produzido no sorter no turno (Sorter A + B);
- ⏰ os 3 horários mais produzidos do turno (🥇🥈🥉, com a quantidade e a % do turno);
- 🏆 as 3 balanças mais produzidas no turno (sorter, balança, quantidade e % do turno);
- 📊 a produção de cada hora do turno (🥇🥈🥉 nas 3 mais produzidas).
Para mandar alguns minutos depois (o site às vezes fecha a última hora com atraso): Propriedade \`FEISHU_TURNO_MINUTO\` (ex.: 5).

É um bot à parte do de hora em hora. No grupo principal: Configurações do grupo → Bots → Adicionar bot → Bot personalizado
(ex.: "Fechamento do turno"); copie o webhook. Em http://localhost:3500/config, seção **Bot do fechamento do turno**: cole o webhook
(e o segredo, se ligou a assinatura), escolha o turno do teste e clique em **Salvar e mandar um teste**. O T3 é das 22h do dia
anterior às 06h. Para mandar de novo um turno: Configurações → Executar função → **testarFeishuTurno** com "T1", "T2", "T3" ou
"2026-11-24 T2".
`};
// V4.30 (pedido "Desenvolver um dashboard para o PA SHEIN"): Falta de bipagem do PA SHEIN-GRU-SP (pedidos SHEIN), separada do
// principal — outra pasta, porta 3900 (3000 principal, 3100 Painel do Sorter, 3200 Pesquisa, 3300 Expedição Incorreta, 3400 Lotes,
// 3500 Produção do Sorter, 3600 Monitor, 3700 Pátio, 3800 Rota Certa). O Funnel do Tailscale só tem 3 portas (443, 8443 e 10000).
// V4.30.1 (pedido "Coloque no lugar dos lotes"): o link fica na porta 10000, a que era do painel de Lotes —
// https://NOME.xxxx.ts.net:10000. linkVersao 3: quem instalou com /pa-shein recebe a porta 10000 uma vez (config.js → migrateLinkPort).
const PA_SHEIN = 'pa_receipt,pa_dispatch';
const PA_SHEIN_PACOTE = {so: PA_SHEIN, fora: '', nome: 'PA SHEIN'};
const PA_SHEIN_NODE = {folder: 'dashmaster-pa-shein', zip: 'PA_SHEIN_NODE', pacote: PA_SHEIN_PACOTE, readmeName: 'LEIA_PA_SHEIN.md',
  padrao: {porta: 3900, portaLink: 10000, caminho: '', linkVersao: 3},
  replace: {'node/iniciar-com-windows.bat': [['JT DashMaster.lnk', 'JT DashMaster PA SHEIN.lnk'], ['"JT DashMaster"', '"JT DashMaster PA SHEIN"'],
    ['o DashMaster vai abrir', 'o painel do PA SHEIN vai abrir']],
    'node/iniciar.bat': [['title J^&T DashMaster (Node.js)', 'title J^&T DashMaster PA SHEIN (Node.js) - porta 3900']]},
  readme: v => `# PA SHEIN — Falta de bipagem (Node.js) — J&T DashMaster ${v}

Painel **separado** do principal, no mesmo padrão dele (cartões, turnos, gráficos, filtros, tabela, PDF/Excel, PT ⇄ 中文), com a
**falta de bipagem do PA SHEIN-GRU-SP** nos pedidos da SHEIN. Os números são os da tela do JMS **Indicadores de Negócios >
Operação > Relatório de falta de bipagem > Falta de bipe de coleta**, com os filtros Unidade de Análise **Base**, Regional **SPE**,
Nome da filial **PA SHEIN-GRU-SP** e Origem do Pedido **SHEIN**.

| | Painel principal | PA SHEIN |
|---|---|---|
| Pasta | C:\\dashmaster | **C:\\dashmaster-pa-shein** |
| Neste computador | http://localhost:3000 | **http://localhost:3900** |
| Link do Tailscale | https://NOME.xxxx.ts.net | **https://NOME.xxxx.ts.net:10000** |

## Os dois painéis
| Painel | Número do JMS | Turno pelo horário |
|---|---|---|
| **Falta de Bipagem no Recebimento** | Qtd pedidos não bipados no recebimento da coleta (e a taxa) | do bipe de expedição |
| **Falta de Bipagem na Expedição** | Qtd de pacotes com falta de bipe de envio (e a taxa) | de bipagem de recebimento da coleta |

Em cada um: cartões do dia (taxa com a quantidade embaixo, dia anterior, variação e um cartão por turno: T1 06h–14h, T2 14h–22h,
T3 22h–06h), gráficos de **turnos**, **clientes mais afetados** e **segmentos afetados (SC de chegada)**, filtros e a **tabela com
todas as colunas** da lista do JMS. Os dias anteriores ficam salvos: escolha a data ou um período no topo.

## Instalar (uma vez)
1. Extraia este ZIP em **C:\\** (fica a pasta C:\\dashmaster-pa-shein). Não extraia por cima do C:\\dashmaster.
2. Abra C:\\dashmaster-pa-shein\\node e dê dois cliques em **iniciar.bat**. Deixe a janela preta aberta.
3. Neste computador, abra **http://localhost:3900/config**: cole o AuthToken do JMS (o mesmo do painel principal), escolha a
   Data inicial e clique em **Baixar histórico**.
4. Para abrir sozinho com o Windows: dois cliques em **iniciar-com-windows.bat** (cria o atalho "JT DashMaster PA SHEIN").
5. **Link do Tailscale:** dois cliques em **link-publico.bat**. O link fica na porta **10000** (no lugar do painel de Lotes):
   https://NOME-DO-COMPUTADOR.xxxx.ts.net:10000. Se a 10000 ainda levar para o Lotes, ele avisa e pergunta antes de trocar
   (responda S). Coloque esse link em \`"linkPublico"\` no config.json e escolha uma \`"senha"\` (separada da do principal).
   - O Funnel só tem 3 portas (443 principal, 8443 Sorter, 10000 PA SHEIN). Para o Lotes continuar com link, deixe-o num caminho do
     link principal: no config.json do Lotes, \`"portaLink": 443\` e \`"caminho": "/lotes"\`, e rode o link-publico.bat dele
     (link https://NOME-DO-COMPUTADOR.xxxx.ts.net/lotes).

Para tirar só este link do ar: \`"C:\\Program Files\\Tailscale\\tailscale.exe" funnel --https=10000 off\`

## Ajustes (Configurações → Propriedades)
| Propriedade | Para que serve |
|---|---|
| PA_NETWORK_CODE | código da filial (padrão 311040 = PA SHEIN-GRU-SP) |
| PA_AGENT_CODE | código da regional (padrão 370000 = SPE) |
| PA_ORDER_SOURCE | origem do pedido (padrão D102 = SHEIN; mais de uma separada por vírgula) |
`};
// V4.33 (pedido "Desenvolver um dashboard que mostre a eficiência do SP GRU", pacote separado): Eficiência do SP GRU — outra pasta,
// porta 4000 (3000 principal … 3900 PA SHEIN). As 3 portas do Funnel já têm dono (443 principal, 8443 Sorter, 10000 PA SHEIN): o
// link fica num caminho do link principal (https://NOME.xxxx.ts.net/eficiencia). feishuBase: Configurações pede as planilhas do Feishu.
const EFICIENCIA = 'efficiency';
const EFICIENCIA_PACOTE = {so: EFICIENCIA, fora: '', nome: 'Eficiência SP GRU'};
const EFICIENCIA_NODE = {folder: 'dashmaster-eficiencia', zip: 'EFICIENCIA_NODE', pacote: EFICIENCIA_PACOTE, readmeName: 'LEIA_EFICIENCIA.md',
  padrao: {porta: 4000, portaLink: 443, caminho: '/eficiencia', feishuBase: true, linkVersao: 2},
  replace: {'node/iniciar-com-windows.bat': [['JT DashMaster.lnk', 'JT DashMaster Eficiencia.lnk'], ['"JT DashMaster"', '"JT DashMaster Eficiencia"'],
    ['o DashMaster vai abrir', 'o painel de Eficiência vai abrir']],
    'node/iniciar.bat': [['title J^&T DashMaster (Node.js)', 'title J^&T DashMaster Eficiencia (Node.js) - porta 4000']]},
  readme: v => `# Eficiência do SP GRU (Node.js) — J&T DashMaster ${v}

Painel **separado** do principal, no mesmo padrão dele (cartões, turnos, gráficos, filtros, tabelas, PDF/Excel, PT ⇄ 中文), com a
**eficiência do SP GRU**:

> **Eficiência = a da matriz** (planilha "SP GRU 效能监控表", aba "日均效率 Eficiência média diária"). Dia que a matriz ainda não
> preencheu: a mesma conta dela com o volume do JMS — **Qtd processada total ÷ presença (efetivos + temporários)**.

- **Planilhas da matriz no Feishu** (somente leitura, com a **sua conta do Feishu**: o que você consegue abrir, o painel consegue
  ler — não precisa adicionar aplicativo nas planilhas):
  1. **Presentes e programados** por categoria (Administrativo, Assistente Operacional, Operacional, Temporário, Diarista).
  2. **SP GRU 效能监控表:** a eficiência de cada dia e a presença de **efetivos** e **temporários** por turno.
- **Qtd processada total:** JMS › Cabine de dados › **Análise de entrada e saída de transbordo novo** (Regional SPE, SC SP GRU,
  Pedido principal), coluna "Qtd processada total".
- Cada dia lido fica **gravado** no painel. De hora em hora o painel confere as planilhas e relê os dias que mudaram (a matriz
  preenche à mão, às vezes dias depois).

| | Painel principal | Eficiência |
|---|---|---|
| Pasta | C:\\dashmaster | **C:\\dashmaster-eficiencia** |
| Neste computador | http://localhost:3000 | **http://localhost:4000** |
| Link do Tailscale | https://NOME.xxxx.ts.net | **https://NOME.xxxx.ts.net/eficiencia** |

## O que aparece
- **Filtros:** data (no topo), turno e categoria.
- **Cartões:** eficiência do dia (cartão vermelho: da matriz ou calculada), quantidade produzida, presença (efetivos + temporários),
  eficiência e produção do dia anterior, um cartão por turno (T1 06h–14h, T2 14h–22h, T3 22h–06h) e % de presença.
- **Gráficos:** eficiência diária da matriz, produção diária, presença por turno e presentes por categoria.
- **Tabelas:** presença por turno (efetivos e temporários), colaboradores por categoria (presentes e programados) e os dados gerais
  de cada dia (todos os números).

## Instalar (uma vez)
1. Extraia este ZIP em **C:\\** (fica a pasta C:\\dashmaster-eficiencia). Não extraia por cima do C:\\dashmaster.
2. Abra C:\\dashmaster-eficiencia\\node e dê dois cliques em **iniciar.bat**. Deixe a janela preta aberta.
3. Neste computador, abra **http://localhost:4000/config**:
   - **AuthToken do JMS:** o mesmo do painel principal.
   - **Planilhas do Feishu (Eficiência):** App ID e App Secret do aplicativo (só para o login), os **dois links** das planilhas e
     **Entrar com o Feishu** (login oficial do Feishu, uma vez). Depois, **Testar as planilhas**: mostra as abas, as categorias e
     os últimos dias que achou.
   - **Histórico:** escolha a Data inicial e clique em **Baixar histórico**.
4. Para abrir sozinho com o Windows: dois cliques em **iniciar-com-windows.bat** (cria o atalho "JT DashMaster Eficiencia").
5. **Link do Tailscale:** dois cliques em **link-publico.bat**. O link fica no mesmo endereço do principal, com /eficiencia no fim:
   https://NOME-DO-COMPUTADOR.xxxx.ts.net/eficiencia (as 3 portas do Funnel já são do principal, do Sorter e do PA SHEIN). Coloque
   esse link em \`"linkPublico"\` no config.json e escolha uma \`"senha"\` (separada da do principal).

Para tirar só este link do ar: \`"C:\\Program Files\\Tailscale\\tailscale.exe" funnel --https=443 --set-path=/eficiencia off\`

## Aplicativo do Feishu (uma vez)
O aplicativo serve só para o **login** com a sua conta; ele **não** precisa ser adicionado às planilhas da matriz.
1. https://open.feishu.cn/app → o aplicativo (ou **Criar aplicativo personalizado**). **Credenciais:** copie o **App ID** e o
   **App Secret**.
2. **Permissões e escopos** (权限管理) → permissões de **usuário** (用户身份): \`sheets:spreadsheet:readonly\`,
   \`wiki:wiki:readonly\`, \`docx:document:readonly\` (a tabela EFI GRU é uma planilha dentro de um documento) e
   \`offline_access\` (renova o acesso sozinho).
3. **Segurança** (安全设置) → **URL de redirecionamento** (重定向URL): \`http://localhost:4000/config/feishu/retorno\` (o endereço
   exato aparece no cartão das Configurações; se abrir as Configurações por outro endereço, cadastre esse também).
4. **Publique uma versão** (版本管理与发布). Se a empresa pedir aprovação do administrador, ela precisa ser aprovada.

## Ajustes (Configurações → Propriedades)
| Propriedade | Para que serve |
|---|---|
| EF_AGENT_CODE | código da regional (padrão 370000 = SPE) |
| EF_SITE_CODE | código do SC (padrão 30001 = SP GRU) |

Para conferir a conta de um dia: Configurações → Executar função → **diagnosticarEficiencia** (data opcional, padrão ontem).
`};
// V4.40 (pedido "tirar o sem movimentação do dash principal e colocar em um link separado — ele não carrega por conta da quantidade
// de remessas"): Sem Movimentação separada — outra pasta, porta 4100 (3000 principal … 4000 Eficiência), processo, fila e banco
// próprios. As 3 portas do Funnel já têm dono: o link fica num caminho do link principal (https://NOME.xxxx.ts.net/sem-movimentacao).
// importarDoPrincipal: na 1ª vez traz do banco do principal (C:\dashmaster) os dias já salvos e o AuthToken (node/lib/importar.js).
const SEM_MOV = 'no_move';
const SEM_MOV_PACOTE = {so: SEM_MOV, fora: '', nome: 'Sem Movimentação'};
const SEM_MOV_NODE = {folder: 'dashmaster-sem-movimentacao', zip: 'SEM_MOVIMENTACAO_NODE', pacote: SEM_MOV_PACOTE, readmeName: 'LEIA_SEM_MOVIMENTACAO.md',
  padrao: {porta: 4100, portaLink: 443, caminho: '/sem-movimentacao', importarDoPrincipal: SEM_MOV, linkVersao: 1},
  replace: {'node/iniciar-com-windows.bat': [['JT DashMaster.lnk', 'JT DashMaster Sem Movimentacao.lnk'], ['"JT DashMaster"', '"JT DashMaster Sem Movimentacao"'],
    ['o DashMaster vai abrir', 'o painel da Sem Movimentacao vai abrir']],
    'node/iniciar.bat': [['title J^&T DashMaster (Node.js)', 'title J^&T DashMaster Sem Movimentacao (Node.js) - porta 4100']]},
  readme: v => `# Sem Movimentação (Node.js) — J&T DashMaster ${v}

Painel **separado** do principal (V4.40), com a **Sem Movimentação** (JMS › Indicadores de Negócios › Monitoramento de movimentação
em tempo real): o mesmo painel que estava no principal — cartões, linha do horário mais recente, gráficos, filtros, tabela, PDF/Excel,
PT ⇄ 中文 e a **Fonte de dados** Tempo real / Histórico.

**Por que separado:** a lista da Sem Movimentação é muito grande e fazia o painel principal não carregar. Aqui ela tem processo,
fila de downloads e banco próprios: se ela demorar, o principal não sente nada.

| | Painel principal | Sem Movimentação |
|---|---|---|
| Pasta | C:\\dashmaster | **C:\\dashmaster-sem-movimentacao** |
| Neste computador | http://localhost:3000 | **http://localhost:4100** |
| Link do Tailscale | https://NOME.xxxx.ts.net | **https://NOME.xxxx.ts.net/sem-movimentacao** |

## Dias anteriores
- **Cada dia fica salvo** neste painel (a última foto do dia). Escolha a data ou um período no topo.
- **Na primeira vez que abre**, ele traz sozinho do painel principal (C:\\dashmaster) os dias da Sem Movimentação que já estavam
  salvos lá. A janela preta mostra "Dias trazidos do painel principal: N". Nada é apagado nem mudado no principal.
- **Histórico do JMS:** em "Fonte de dados", escolha **Histórico** e as datas: o painel consulta o JMS e guarda esses dias.

## AuthToken do JMS
Vem sozinho do painel principal (na primeira vez e sempre que ele for trocado lá, em até 10 minutos). Se quiser, cole um
aqui em **http://localhost:4100/config**: ele vale até o principal trocar o dele.

## Instalar (uma vez)
1. Extraia este ZIP em **C:\\** (fica a pasta C:\\dashmaster-sem-movimentacao). Não extraia por cima do C:\\dashmaster.
2. Abra C:\\dashmaster-sem-movimentacao\\node e dê dois cliques em **iniciar.bat**. Deixe a janela preta aberta.
3. Abra **http://localhost:4100**. Os dias do principal já aparecem; a foto de agora vem no próximo horário (a cada 2 h) ou no
   botão **Atualizar**.
4. Para abrir sozinho com o Windows: dois cliques em **iniciar-com-windows.bat** (cria o atalho "JT DashMaster Sem Movimentacao").
5. **Link do Tailscale:** dois cliques em **link-publico.bat**. O link fica no mesmo endereço do principal, com /sem-movimentacao
   no fim: https://NOME-DO-COMPUTADOR.xxxx.ts.net/sem-movimentacao. Coloque esse link em \`"linkPublico"\` no config.json e, se
   quiser, uma \`"senha"\` (separada da do principal).

Para tirar só este link do ar: \`"C:\\Program Files\\Tailscale\\tailscale.exe" funnel --https=443 --set-path=/sem-movimentacao off\`

## Se o principal estiver em outra pasta
No config.json deste painel (C:\\dashmaster-sem-movimentacao\\node\\config.json): \`"bancoPrincipal": "D:\\\\pasta\\\\node\\\\dados\\\\dashmaster.db"\`
e reinicie. Para trazer os dias de novo, apague a propriedade IMPORTADO_DO_PRINCIPAL em Configurações → Propriedades.

## Ajustes (Configurações → Propriedades)
| Propriedade | Para que serve |
|---|---|
| SEM_MOVIMENTACAO_HORAS | de quantas em quantas horas a foto é tirada (padrão 2) |
`};
const PACOTE_RE = /^const PACOTE_PAINEIS_ = \{[^\n]*\};$/m;
// V4.15.2 (pedido): a versão Node.js com os painéis do principal (sem Recebimento e Expedição). V4.21: e sem a Criação de Lotes.
// V4.35 (pedido "adicionar o dash de eficiência no dash principal"): + a Eficiência SP GRU (painel separado; mais = vai junto).
const MAIN_PACOTE = {so: '', fora: MAIN_OUT, nome: '', mais: 'efficiency'};
const NODE_PACOTE = MAIN_PACOTE;

const GS_ORDER = ['Config', 'Core', 'Utils', 'JmsApi', 'Storage', 'Expedicao', 'Sorter', 'Eficiencia', 'Analytics', 'Report', 'Triggers', 'Code', 'Api'];
// V4.22: Sorter.gs (Produção do Sorter) só vai nos pacotes Node.js — o Google não enxerga a rede da base.
const GS_APPS = GS_ORDER.filter(f => f !== 'Sorter');
const HTML = ['Index', 'Client', 'Styles', 'Mascot'];

const PACKAGES = [
  {
    id: 'principal', zip: 'PRINCIPAL', pacote: MAIN_PACOTE,
    readme: v => `# Painel principal — J&T DashMaster ${v}

Este pacote é o **painel principal**. Ele mostra:
- Envio Errado e Triagem Errada;
- Falta de Bipagem no Recebimento e na Expedição;
- Expedição SC → SC e SC → DC;
- Avaria e Extravio (V4.37);
- Eficiência SP GRU (V4.35; V4.36: a da matriz, das planilhas do Feishu);
- Resultados.

**V4.40: a Sem Movimentação saiu do principal** (pedido: a lista dela é muito grande e o painel não carregava). Ela tem pacote
próprio: \`JT_DASHMASTER_..._SEM_MOVIMENTACAO_NODE.zip\` (Node.js, porta 4100, link /sem-movimentacao). No Apps Script, quem quiser
continuar vendo coloca a Propriedade do script \`REATIVAR_PAINEIS\` = \`no_move\`.

**V4.35: o Deslacre (linha secundária e linha troncal) saiu do código** (pedido). Os dias já baixados dele ficam guardados, mas não
são mais consultados nem mostrados.

**Eficiência SP GRU:** lê duas planilhas da matriz no Feishu com a sua conta. Na versão Node.js: Configurações → **Planilhas do
Feishu (Eficiência)** — App ID, App Secret, os dois links e **Entrar com o Feishu**. No aplicativo do Feishu: permissões de usuário
\`sheets:spreadsheet:readonly\`, \`wiki:wiki:readonly\`, \`docx:document:readonly\` e \`offline_access\`, e a URL de redirecionamento
\`http://localhost:3000/config/feishu/retorno\` (o endereço exato aparece no cartão).

**V4.21: a Criação de Lotes (sacas) saiu daqui.** Ela tem pacotes próprios: \`JT_DASHMASTER_..._LOTES.zip\` (Apps Script) e \`JT_DASHMASTER_..._LOTES_NODE.zip\` (Node.js, link próprio no Tailscale). V4.26: ela fica fora do principal mesmo com \`PAINEIS_FORA\` preenchida.

Desde a V4.8, Envio Errado, Triagem Errada e Falta de Bipagem na Expedição usam as docas e rotas de carregamento da tabela de 11/10 (tabelas em \`DOCKS_EXPEDICAO\` no Config.gs).

**V4.26: Recebimento e Expedição (fluxo operacional) saíram do código** (pedido). As tarefas deles que ficaram na fila são encerradas sozinhas.

## Como instalar (no projeto do Apps Script que você já usa)
1. No editor do Apps Script, abra cada arquivo e troque todo o conteúdo pelo arquivo de mesmo nome deste pacote: os \`.gs\` e os \`.html\`.
2. Clique em **Implantar → Gerenciar implantações → ✏️ → Nova versão**. O link do painel não muda.
3. Recarregue o painel com Ctrl+F5.

Não precisa mexer em Propriedades do script. Se você tinha colocado \`PAINEIS_FORA\`, pode apagar ou deixar.

Os dados antigos do Recebimento e da Expedição continuam na planilha, mas não são mais baixados nem mostrados.

## Arquivos
${fileList()}
`
  }
];

// V4.21: painel de Lotes/Sacas separado (Apps Script).
PACKAGES.push({
  id: 'lotes', zip: 'LOTES', pacote: LOTS_PACOTE,
  readme: v => `# Painel de Lotes/Sacas — J&T DashMaster ${v}

Este pacote é o **painel de Lotes/Sacas** separado do principal (pedido V4.21). Ele mostra só a **Criação de Lotes** (sacas
ecológicas e não ecológicas, destinos das sacas vermelhas com chip), com os Resultados dela. O nome embaixo do logo é
"Criação de Lotes".

## Como instalar (uma vez)
1. Abra https://script.google.com → **Novo projeto** (de preferência noutra conta Google: a cota diária é por conta). Nome: "JT Lotes".
2. Crie cada arquivo \`.gs\` (**+ → Script**) e cada \`.html\` (**+ → HTML**) com o mesmo nome deste pacote, sem a extensão, e cole o conteúdo.
3. Em **Configurações do projeto**, marque "Mostrar arquivo de manifesto appsscript.json" e cole o \`appsscript.json\` deste pacote.
4. Em **Propriedades do script**, adicione as propriedades **JMS_** do painel principal (ex.: \`JMS_AUTHTOKEN\` e \`JMS_AUTH_MODE\`) e **DATA_START_DATE** (AAAA-MM-DD).
5. Rode **setupProject** (▶ Executar, autorize) e depois **startFullHistory**.
6. **Implantar → Nova implantação → App da Web**. O link que aparece é o link do painel de Lotes.

**Quando o AuthToken do JMS vencer:** troque \`JMS_AUTHTOKEN\` aqui **e** no painel principal.

## Arquivos
${fileList()}
`
});

function fileList() {
  return GS_APPS.map(f => '- `' + f + '.gs`').concat(HTML.map(f => '- `' + f + '.html`'), ['- `appsscript.json`']).join('\n');
}

function versionOf(config) { const m = config.match(/VERSION:\s*'([^']+)'/); return m ? m[1] : '?'; }

/** Linha PACOTE_PAINEIS_ do Config.gs de um pacote ({so, fora, nome}). */
function pacoteLine(pacote) {
  return 'const PACOTE_PAINEIS_ = ' + JSON.stringify(pacote).replace(/"/g, "'").replace(/,'/g, ", '").replace(/':/g, "': ")
    .replace(/^\{/, '{').replace(/'(so|fora|nome|mais)': /g, '$1: ') + ';';
}

/** Monta os pacotes em `outDir`. Devolve [{id, dir, zip}]. */
function build(outDir, opts) {
  opts = opts || {};
  const root = opts.root || ROOT;
  const extra = fs.readdirSync(root).filter(f => /\.gs$/.test(f) && GS_ORDER.indexOf(f.slice(0, -3)) < 0).map(f => f.slice(0, -3));
  if (extra.length) throw new Error('Arquivo .gs fora da lista do gerador: ' + extra.join(', ') + ' (inclua em GS_ORDER).');
  const config = fs.readFileSync(path.join(root, 'Config.gs'), 'utf8');
  if (!PACOTE_RE.test(config)) throw new Error('Config.gs sem a linha PACOTE_PAINEIS_ (o gerador não sabe separar os painéis).');
  const version = versionOf(config);
  // 4.4.0 → V4_4; 4.4.1 → V4_4_1 (correção com nome próprio, para não confundir com o ZIP anterior).
  const parts = version.split('.');
  const tag = 'V' + (parts[2] && parts[2] !== '0' ? parts.slice(0, 3) : parts.slice(0, 2)).join('_');
  fs.mkdirSync(outDir, {recursive: true});
  return PACKAGES.map(pkg => {
    const dir = path.join(outDir, 'painel-' + pkg.id);
    fs.rmSync(dir, {recursive: true, force: true});
    fs.mkdirSync(dir, {recursive: true});
    const files = [];
    const put = (name, data) => { fs.writeFileSync(path.join(dir, name), data); files.push({name, data: Buffer.from(data)}); };
    const line = pacoteLine(pkg.pacote);
    put('LEIA_ESTE_PAINEL.md', pkg.readme(version));
    GS_APPS.forEach(f => {
      let text = fs.readFileSync(path.join(root, f + '.gs'), 'utf8');
      if (f === 'Config') text = text.replace(PACOTE_RE, line);
      put(f + '.gs', text);
    });
    HTML.forEach(f => put(f + '.html', fs.readFileSync(path.join(root, f + '.html'), 'utf8')));
    put('appsscript.json', fs.readFileSync(path.join(root, 'appsscript.json'), 'utf8'));
    put('LEIA_PRIMEIRO.md', fs.readFileSync(path.join(root, 'LEIA_PRIMEIRO.md'), 'utf8'));
    const zipPath = path.join(outDir, 'JT_DASHMASTER_' + tag + '_' + pkg.zip + '.zip');
    fs.writeFileSync(zipPath, zip(files));
    return {id: pkg.id, dir, zip: zipPath, line};
  });
}

/**
 * Pacote da versão Node.js: os arquivos do repositório e a pasta node, sem os testes, os dados e o config.json de quem gerou.
 * V4.15.2 (pedido): Config.gs com a linha do pacote principal (sem Recebimento e Expedição). A Propriedade PAINEIS_FORA,
 * preenchida em Configurações, vale mais que o pacote (ex.: "nenhum" traz os dois de volta).
 */
function buildNode(outDir, opts) {
  opts = opts || {};
  const root = opts.root || ROOT;
  // V4.21: opts.variant = LOTS_NODE (painel de Lotes separado: outra pasta, porta, atalho e link).
  const vr = opts.variant || null, folder = vr ? vr.folder : 'dashmaster';
  const config = fs.readFileSync(path.join(root, 'Config.gs'), 'utf8');
  const parts = versionOf(config).split('.');
  const tag = 'V' + (parts[2] && parts[2] !== '0' ? parts.slice(0, 3) : parts.slice(0, 2)).join('_');
  if (!PACOTE_RE.test(config)) throw new Error('Config.gs sem a linha PACOTE_PAINEIS_ (o gerador não sabe separar os painéis).');
  const files = [];
  const fix = (rel, buf) => {
    const subs = vr && vr.replace && vr.replace[rel.split(path.sep).join('/')];
    if (!subs) return buf;
    let t = buf.toString('utf8');
    subs.forEach(([a, b]) => { if (t.indexOf(a) < 0) throw new Error('Pacote ' + vr.zip + ': "' + a + '" não está em ' + rel); t = t.split(a).join(b); });
    return Buffer.from(t);
  };
  const add = (rel, data) => files.push({name: folder + '/' + rel.split(path.sep).join('/'), data: fix(rel, data || fs.readFileSync(path.join(root, rel)))});
  GS_ORDER.forEach(f => add(f + '.gs', f === 'Config' ? Buffer.from(config.replace(PACOTE_RE, pacoteLine(vr ? vr.pacote : NODE_PACOTE))) : null));
  HTML.forEach(f => add(f + '.html'));
  ['appsscript.json', 'LEIA_PRIMEIRO.md'].forEach(f => add(f));
  const skip = /^node\/(test|dados|node_modules|link-netlify)(\/|$)|^node\/config\.json$|^node\/.*\.log$/;
  (function walk(rel) {
    fs.readdirSync(path.join(root, rel), {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).forEach(d => {
      const r = rel + '/' + d.name;
      if (skip.test(r)) return;
      if (d.isDirectory()) walk(r); else add(r);
    });
  })('node');
  // Padrões do pacote (porta e porta do link): uma chave por linha, para o link-publico.bat ler cada uma.
  if (vr && vr.padrao) add(path.join('node', 'padrao.json'), Buffer.from(JSON.stringify(vr.padrao, null, 2) + '\n'));
  if (vr && vr.readme) add(vr.readmeName || 'LEIA_LOTES.md', Buffer.from(vr.readme(versionOf(config))));
  fs.mkdirSync(outDir, {recursive: true});
  const zipPath = path.join(outDir, 'JT_DASHMASTER_' + tag + '_' + (vr ? vr.zip : 'NODE') + '.zip');
  fs.writeFileSync(zipPath, zip(files));
  return {zip: zipPath, files: files.map(f => f.name)};
}

// ------------------------------------------------------------------ Netlify
// google.script.run do navegador → POST no link /exec do Apps Script (Api.gs). O link fica em link-apps-script.txt (a pessoa
// cola com o Bloco de Notas antes de arrastar a pasta no Netlify). Texto puro no corpo: sem pré-verificação de CORS.
const NETLIFY_BRIDGE = String.raw`<script>
(function () {
  var painel = document.documentElement.getAttribute('data-painel') || 'principal';
  var KEY = 'jt_senha_' + painel;
  var LINK_MSG = 'Falta o link do Apps Script: abra o arquivo link-apps-script.txt (no Bloco de Notas), cole o link do App da Web ' +
    '(termina em /exec) e arraste a pasta de novo no Netlify.';
  var REDE_MSG = 'Não consegui falar com o Apps Script. Confira o link em link-apps-script.txt e se a implantação do App da Web ' +
    'está com "Quem pode acessar: Qualquer pessoa".';
  var JSON_MSG = 'O Apps Script não respondeu como esperado. Confira se o arquivo Api.gs foi colado no projeto e se a implantação ' +
    'foi atualizada (Implantar → Gerenciar implantações → editar → Nova versão), com "Quem pode acessar: Qualquer pessoa".';
  var link = fetch('link-apps-script.txt', {cache: 'no-store'}).then(function (r) { return r.ok ? r.text() : ''; }, function () { return ''; })
    .then(function (t) {
      var o = {};
      String(t || '').split(/\r?\n/).forEach(function (l) { var m = l.match(/^\s*(principal|fluxos)\s*=\s*(\S*)/); if (m) o[m[1]] = m[2]; });
      var url = (o[painel] || o.principal || '').trim();
      return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(url) ? url : '';
    });
  function lerSenha() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function guardarSenha(v) { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* só nesta visita */ } }
  var senhaAtual = lerSenha(), pedindo = null;
  /** Pergunta a senha uma vez (vários pedidos ao mesmo tempo esperam a mesma resposta). */
  function pedirSenha(erro) {
    if (pedindo) return pedindo;
    pedindo = new Promise(function (resolve) {
      var box = document.createElement('div');
      box.setAttribute('style', 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:rgba(10,12,16,.72);font:15px system-ui,sans-serif');
      box.innerHTML = '<form style="background:#fff;color:#1f2430;border-radius:14px;padding:24px;width:min(92vw,340px);display:grid;gap:12px;box-shadow:0 10px 40px rgba(0,0,0,.35)">' +
        '<b style="font-size:18px">Painel J&amp;T</b><label for="jtSenha">Senha do painel</label>' +
        '<input id="jtSenha" type="password" autocomplete="current-password" style="font-size:16px;padding:10px;border:1px solid #c9ccd3;border-radius:8px">' +
        '<span id="jtSenhaErro" style="color:#c62828;font-size:13px"></span>' +
        '<button style="background:#E60012;color:#fff;border:0;border-radius:8px;padding:11px;font-weight:700;font-size:15px">Entrar</button></form>';
      document.body.appendChild(box);
      box.querySelector('#jtSenhaErro').textContent = erro || '';
      var input = box.querySelector('#jtSenha');
      input.focus();
      box.querySelector('form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (!input.value) return;
        senhaAtual = input.value;
        guardarSenha(senhaAtual);
        box.remove();
        pedindo = null;
        resolve();
      });
    });
    return pedindo;
  }
  function chamar(url, fn, args, tentativa) {
    var enviada = senhaAtual;
    return fetch(url, {method: 'POST', redirect: 'follow', credentials: 'omit', headers: {'Content-Type': 'text/plain;charset=utf-8'},
      body: JSON.stringify({fn: fn, args: args, senha: enviada})})
      .then(function (r) { return r.text(); }, function () { throw new Error(REDE_MSG); })
      .then(function (t) {
        var j;
        try { j = JSON.parse(t); } catch (e) { throw new Error(JSON_MSG); }
        if (j && j.senha && tentativa < 5) {
          // Outro pedido já trocou a senha: tenta com a nova antes de perguntar.
          if (senhaAtual && senhaAtual !== enviada) return chamar(url, fn, args, tentativa + 1);
          if (enviada) { senhaAtual = ''; guardarSenha(''); }
          return pedirSenha(enviada ? 'Senha incorreta.' : '').then(function () { return chamar(url, fn, args, tentativa + 1); });
        }
        return j;
      });
  }
  function runner(ok, fail) {
    return new Proxy({}, {get: function (_, name) {
      if (name === 'withSuccessHandler') return function (fn) { return runner(fn, fail); };
      if (name === 'withFailureHandler') return function (fn) { return runner(ok, fn); };
      if (name === 'withUserObject') return function () { return runner(ok, fail); };
      if (typeof name !== 'string') return undefined;
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var onFail = function (e) { if (fail) fail(e); else if (window.console) console.error(e); };
        link.then(function (url) {
          if (!url) throw new Error(LINK_MSG);
          return chamar(url, name, args, 0);
        }).then(function (j) {
          if (j && j.ok) { if (ok) ok(j.result); } else onFail(new Error(j && j.error || 'Erro no Apps Script.'));
        }).catch(function (e) { onFail(e instanceof Error ? e : new Error(String(e))); });
      };
    }});
  }
  window.google = window.google || {};
  window.google.script = {run: runner(null, null), host: {close: function () {}, setHeight: function () {}, setWidth: function () {}}};
  window.__PLATAFORMA__ = 'netlify';
})();
</script>`;

const NETLIFY_LINK_TXT = `# J&T DashMaster no Netlify: link do Apps Script
#
# 1. No Apps Script: Implantar > Gerenciar implantacoes > copie a URL do App da Web (termina em /exec).
# 2. Cole o link depois do sinal de igual, na linha "principal" (sem aspas), e salve.
# 3. Arraste a pasta inteira no Netlify (app.netlify.com/drop, ou na aba Deploys do seu projeto).

principal = 
`;

const NETLIFY_LEIA = v => `J&T DASHMASTER ${v} NO NETLIFY
================================

A tela do painel fica no Netlify (gratis). Os dados continuam vindo do seu
Apps Script (a busca do JMS roda la, como hoje). Nada e instalado no computador.

1. No Apps Script do painel: Arquivo + > Script > nome Api > cole o Api.gs >
   Salvar. Em Configuracoes do projeto > Propriedades do script, crie
   SENHA_PAINEL com a senha da equipe (recomendado).
2. Implantar > Gerenciar implantacoes > editar (lapis) > Versao: Nova versao >
   Quem pode acessar: Qualquer pessoa > Implantar. Copie a URL (termina em /exec).
3. Nesta pasta: botao direito em link-apps-script.txt > Abrir com > Bloco de
   Notas > cole a URL depois de "principal =" > Salvar.
4. Abra app.netlify.com/drop (com sua conta do Netlify) e arraste esta pasta.
   O link https://....netlify.app e o painel.

Pagina: index.html = painel principal.
`;

/** Monta o Index.html como o doGet fazia, mas estático: o boot vem do endereço da página e o google.script.run vira pedido ao /exec. */
function netlifyPage(root, info, painel) {
  const read = n => fs.readFileSync(path.join(root, n), 'utf8');
  const boot = '(function () { var p = new URLSearchParams(location.search), ind = p.get("ind") || "", lang = p.get("lang") || "";' +
    ' var IND = ' + JSON.stringify(info.indicators) + ';' +
    ' return {lang: lang === "zh" || lang === "pt" ? lang : "", indicator: IND.indexOf(ind) >= 0 ? ind : "", view: p.get("view") === "results" ? "results" : "dashboard"}; })()';
  let html = read('Index.html');
  const parts = [
    [/<\?!=\s*include\('Styles'\);?\s*\?>/, () => read('Styles.html')],
    // V4.25: o Maomao saiu da página (o aviso "Fora da meta" saiu de todos os painéis); o Mascot.html continua no pacote.
    [/<\?!=\s*boot\s*\?>/, () => boot],
    [/<\?!=\s*coreSource_\(\);?\s*\?>/, () => info.core],
    [/<\?!=\s*include\('Client'\);?\s*\?>/, () => read('Client.html')]
  ];
  parts.forEach(([re, fn]) => {
    if (!re.test(html)) throw new Error('Index.html sem ' + re + ' (o gerador do Netlify precisa ser atualizado).');
    const text = fn();
    html = html.replace(re, () => text);
  });
  if (/<\?/.test(html.replace(/<\?xml[^>]*\?>/g, ''))) throw new Error('Index.html tem marcas do Apps Script que o gerador do Netlify não conhece.');
  html = html.replace(/<html([^>]*)>/i, (m, a) => '<html' + a + ' data-painel="' + painel + '">');
  const head = '\n  <title>' + info.appName.replace(/&/g, '&amp;') + '' + '</title>\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' + NETLIFY_BRIDGE + '\n';
  // Logo depois do <meta charset> (ele tem que ficar nos primeiros bytes da página).
  if (!/<meta charset="UTF-8">/i.test(html)) throw new Error('Index.html sem <meta charset="UTF-8">.');
  return html.replace(/<meta charset="UTF-8">/i, m => m + head);
}

/** Pasta e ZIP do site do Netlify. Devolve {dir, zip, files}. */
function buildNetlify(outDir, opts) {
  opts = opts || {};
  const root = opts.root || ROOT;
  const {createContext} = require(path.join(root, 'tests', 'mocks.js'));
  const ctx = createContext({quiet: true, root});
  // INDICATORS e APP_CONFIG são const no Config.gs: não ficam no objeto global, só no escopo do script.
  const vm = require('vm');
  const info = {core: ctx.coreSource_(), indicators: vm.runInContext('Object.keys(INDICATORS)', ctx),
    appName: String(vm.runInContext('APP_CONFIG.APP_NAME', ctx) || 'J&T Express')};
  if (info.core.indexOf('</script') >= 0) throw new Error('Core.gs não pode conter </script.');
  const version = versionOf(fs.readFileSync(path.join(root, 'Config.gs'), 'utf8'));
  const parts = version.split('.');
  const tag = 'V' + (parts[2] && parts[2] !== '0' ? parts.slice(0, 3) : parts.slice(0, 2)).join('_');
  const dir = path.join(outDir, 'dashmaster-netlify');
  fs.rmSync(dir, {recursive: true, force: true});
  fs.mkdirSync(dir, {recursive: true});
  const files = [];
  const put = (name, data) => {
    fs.writeFileSync(path.join(dir, name), data);
    files.push({name: 'dashmaster-netlify/' + name, data: Buffer.from(data)});
  };
  put('index.html', netlifyPage(root, info, 'principal'));
  put('link-apps-script.txt', NETLIFY_LINK_TXT.replace(/\n/g, '\r\n'));
  put('LEIA-ME.txt', NETLIFY_LEIA(version).replace(/\n/g, '\r\n'));
  put('Api.gs', fs.readFileSync(path.join(root, 'Api.gs'), 'utf8'));
  const zipPath = path.join(outDir, 'JT_DASHMASTER_' + tag + '_NETLIFY.zip');
  fs.writeFileSync(zipPath, zip(files));
  return {dir, zip: zipPath, files: files.map(f => f.name)};
}

if (require.main === module) {
  const out = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
  build(out).forEach(r => console.log(r.id + ': ' + r.dir + '\n  ' + r.zip + '\n  ' + r.line));
  const n = buildNode(out);
  console.log('node: ' + n.zip + ' (' + n.files.length + ' arquivos)');
  const nl = buildNode(out, {variant: LOTS_NODE});
  console.log('node (lotes): ' + nl.zip + ' (' + nl.files.length + ' arquivos)');
  const ns = buildNode(out, {variant: SORTER_NODE});
  console.log('node (sorter): ' + ns.zip + ' (' + ns.files.length + ' arquivos)');
  const np = buildNode(out, {variant: PA_SHEIN_NODE});
  console.log('node (pa shein): ' + np.zip + ' (' + np.files.length + ' arquivos)');
  const ne = buildNode(out, {variant: EFICIENCIA_NODE});
  console.log('node (eficiencia): ' + ne.zip + ' (' + ne.files.length + ' arquivos)');
  const nm = buildNode(out, {variant: SEM_MOV_NODE});
  console.log('node (sem movimentacao): ' + nm.zip + ' (' + nm.files.length + ' arquivos)');
  const w = buildNetlify(out);
  console.log('netlify: ' + w.zip + ' (' + w.files.length + ' arquivos)');
}

module.exports = {build, buildNode, buildNetlify, netlifyPage, PACKAGES, LOTS_NODE, SORTER_NODE, PA_SHEIN_NODE, EFICIENCIA_NODE, SEM_MOV_NODE, MAIN_OUT};
