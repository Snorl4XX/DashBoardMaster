# J&T DASHMASTER V4.40.0 — Painel de Indicadores (Google Apps Script ou Node.js)

Painel web no padrão J&T (branco e vermelho), bilíngue **PT-BR ⇄ 中文**, publicado como Web App do Google Apps Script — um link para toda a equipe.

*Feito por Caike Oliveira.*

## V4.40.0 — Envio Errado com todos os registros do JMS e Sem Movimentação em painel separado

Pedido: "Ele não está carregando os dados de envio errado, não está puxando todos os dados do JMS" (o cartão bate com o JMS, mas a
tabela e os gráficos mostram menos) e "tira o código do sem movimentação do dash principal e coloca em um link separado — ele não
carrega por conta da quantidade de remessas; salva dos dias anteriores os dados puxados pelo JMS".

**Envio Errado**
- **Causa:** a lista do JMS tem um registro por **envio errado**, e a mesma remessa pode ser enviada errado mais de uma vez no dia
  (outra saca, outro destino, outro horário). O painel juntava as linhas da mesma remessa e ficava só com a primeira: o cartão
  (número do JMS) mostrava, por exemplo, 1.250 e a tabela/gráficos 1.180.
- **Agora:** cada registro do JMS é uma linha, como na lista do JMS. A tabela, os gráficos, as docas, os logins e a janela de
  remessas somam o mesmo que o cartão. Registro repetido de verdade (o mesmo vindo em duas páginas) continua contando uma vez.
- **Dias já baixados:** ao abrir a versão nova, os dias dos últimos 120 do Envio Errado gravados no formato antigo entram na fila
  **uma vez** para baixar de novo (só a lista, poucas páginas por dia). Em alguns minutos os números ficam completos.

**Sem Movimentação fora do principal**
- O painel principal **não consulta, não baixa e não mostra** mais a Sem Movimentação (nem o Histórico dela). Ele fica mais leve
  e volta a carregar normal.
- Ela ganhou **pacote próprio**: `JT_DASHMASTER_V4_40_SEM_MOVIMENTACAO_NODE.zip` (pasta **C:\dashmaster-sem-movimentacao**, porta
  **4100**, link **https://NOME.xxxx.ts.net/sem-movimentacao**), com processo, fila e banco próprios — se ela demorar, o principal
  não sente nada. A tela é a mesma de antes (cartões, gráficos, filtros, tabela, Tempo real / Histórico).
- **Dias anteriores:** na primeira vez que abre, o painel novo **traz sozinho do principal** (C:\dashmaster) os dias da Sem
  Movimentação que já estavam salvos lá (com as listas). Daí em diante, cada dia fica salvo nele. O principal não é alterado.
- **AuthToken:** vem sozinho do principal (na primeira vez e sempre que for trocado lá, em até 10 minutos).
- Passo a passo: `LEIA_SEM_MOVIMENTACAO.md` dentro do ZIP.
- **Apps Script:** quem usa o painel pelo Google e quiser continuar vendo a Sem Movimentação lá: Propriedade do script
  `REATIVAR_PAINEIS` = `no_move`.

## V4.39.0 — Triagem Errada: tabelas por rota de carregamento

Pedido: duas tabelas iguais às tabelas dinâmicas dos prints, no padrão da tabela "Segmentos ofensores", com a escolha do turno,
a escolha do tipo de erro e o clique na linha mostrando as remessas.

- **Rota de carregamento × segmento × lote** (装车线路 × 段码 × 包号): Rota de carregamento | Segmento (1º e 2º) | Número do
  lote | Contagem de remessa. As células da rota e do segmento ficam **mescladas**, como no Excel, com o total do grupo embaixo do
  nome. Em rota com muitas linhas, o nome acompanha a rolagem.
- **Rota de carregamento × segmento** (装车线路 × 段码): a linha da rota com o total (ex.: DC GRU-SP 227) e os segmentos embaixo.
- **Ordem:** da maior contagem para a menor (rota, depois segmento, depois lote). Linha **Total geral** no fim. Coluna "% do
  total" e barrinha vermelha, como na "Segmentos ofensores".
- **Turno em cada tabela:** Todos / T1 (06h–14h) / T2 (14h–22h) / T3 (22h–06h), com a quantidade de cada um ("Sem turno" aparece
  só quando houver).
- **Tipo de erro em cada tabela:** "Todos os tipos" ou um tipo da lista, com a quantidade. Cada tabela guarda a própria escolha.
  Os filtros do topo do painel continuam valendo para as duas.
- **Clique:** na linha do lote, na célula da rota, na célula do segmento, na linha da rota ou no Total geral. Abre a janela de
  remessas (Excel e CSV), já com o turno e o tipo escolhidos na tabela.
- **Lote vazio** aparece como VOLUMOSOS (regra do painel desde a V4.25; no Excel aparece "(em branco)"). Rota sem cadastro de
  doca aparece como "Sem informação".

## V4.38.6 — Extravio sem espaço vazio: gráficos lado a lado

Pedido: "Não deixe espaço vazio no Extravio, deixa um do lado do outro" (prints de "Origens do pedido com mais extravios" e
"Extravio real × fora do prazo" sozinhos na linha).

- **Causa:** o gráfico "Remessas mais caras" ocupava a largura toda e ficava no meio dos outros; a conta que estica o último
  gráfico de número ímpar olhava o painel inteiro, então sobrava um cartão sozinho antes dele e outro depois.
- **Extravio agora:** Evolução diária na largura toda e, embaixo, dois por linha: Extravio real × fora do prazo | Remessas mais
  caras; Tipo primário | Tipo secundário; Origens do pedido | Datas de abertura do ticket.
- **Remessas mais caras na metade da tela:** as **10** mais caras (cabem sem rolar), com o número da remessa em até 3 linhas.
- **Todos os painéis:** a conta do gráfico que fica sozinho passou a ser feita em cada trecho entre os gráficos de largura toda,
  então nenhum cartão fica com um buraco ao lado (quando o número é ímpar, só o último do trecho ocupa a linha inteira).

## V4.38.5 — A tela aberta se atualiza sozinha (e o gráfico "Remessas mais caras" aparece)

Pedido: "O gráfico de remessas de alto valor não está aparecendo no Extravio" — "ele é para mostrar as remessas mais caras no
gráfico de coluna".

- **Por que não aparecia:** a lista de gráficos de cada painel vem quando a página abre. Uma aba aberta antes da atualização (por
  exemplo, a TV com o painel o dia todo) continuava com a tela antiga, sem o gráfico novo, mesmo com o servidor já atualizado.
- **Agora:** a cada 2 minutos o painel confere a versão do servidor. Se mudou, a tela **recarrega sozinha** (uma vez) e volta para
  o mesmo painel. Se mesmo assim continuar a versão antiga (cache do navegador ou a pasta do Netlify antiga), aparece o aviso
  "Versão nova do painel" com o que fazer (Ctrl+F5; no Netlify, publicar a pasta nova).
- **Conferir a versão:** ela aparece no menu lateral, embaixo do nome do painel (ex.: v4.38.5).
- **O gráfico:** continua sendo uma coluna por remessa com o valor dela, as 15 mais caras da maior para a menor. Remessa com valor
  zero não entra; sem nenhuma remessa com valor no período, o cartão diz isso em vez de ficar vazio.

## V4.38.4 — Expedição SC → SC: limite maior e o dia bloqueado volta na hora

Pedido: "Ficou bugado, você não alterou nada! Corrija esse problema novamente, aumente o limite e coloque o gráfico."

- **Por que a V4.38.3 não resolveu:** ela comparava a lista com o número de **fora do prazo** do resumo. Só que a lista do SC → SC
  traz os fora do prazo **e** os sem rota cadastrada, bem mais que o número de fora do prazo. Em 30/11 a lista continuou acima do
  limite. Além disso, um dia que falhou 4 vezes só era tentado de novo 12 h depois.
- **Limite maior:** na versão Node.js, o limite fixo da lista de um dia subiu de 200 mil para **600 mil**.
- **Limite pelo total do dia:** nos painéis em que a lista não é a mesma coisa que os erros (SC → SC), a referência agora é o
  **total de enviadas do dia** no resumo do JMS: a lista pode ir até esse total + 50%, com teto de **1,5 milhão**. Nos painéis em
  que a lista é a dos erros (Envio Errado, Falta de bipagem, Avaria…), a referência continua sendo os erros.
- **Dia bloqueado volta na hora:** ao abrir a versão nova, os dias com a lista bloqueada pelo limite antigo (como o 30/11 do
  SC → SC) voltam para a fila na mesma hora, sem esperar as 12 h. Depois de baixar, os gráficos e a tabela do dia aparecem.
- A lista de todas as bases (muito maior que o total da nossa base) continua bloqueada, com os dois números no aviso.

## V4.38.3 — Expedição SC → SC: dia de pico não fica mais "Sem dados"

Pedido: corrigir o erro do painel Expedição SC → SC "30/11/2026: erro no download: Detalhe bloqueado: retorno maior que o resumo.
Nova tentativa automática".

- **Causa:** antes de baixar a lista do dia, o painel confere quantos registros o JMS vai mandar. Acima de um limite fixo
  (200 mil por dia) ele bloqueava, para não gravar uma lista sem filtro (todas as remessas). Em 30/11 (semana da Black Friday) o
  SC → SC teve muito mais remessas fora do prazo que o normal, e a lista certa passou desse limite.
- **Correção:** o limite agora acompanha o **resumo do JMS do dia** (o número de fora do prazo da tela; nos painéis com várias
  listas, o número de cada lista): vale o maior entre o limite fixo e esse número + 50% (+1.000), até o teto de memória (1 milhão
  na versão Node.js). Vale para todos os painéis.
- **Continua bloqueada** a lista muito maior que o resumo (o JMS ignorou o filtro): nesse caso o aviso agora mostra os dois
  números — "(lista do JMS: X; resumo: Y)" — para saber na hora se é pico ou lista sem filtro.
- **O dia 30/11:** o painel já tenta de novo sozinho. Depois de instalar esta versão, a próxima tentativa (ou o botão Atualizar)
  baixa a lista. Um dia grande demora mais para baixar (são muitas páginas no JMS).

## V4.38.2 — Extravio: gráfico "Remessas mais caras"

Pedido: "No dashboard de Extravio vou querer um gráfico de coluna que mostra as remessas mais caras."

- **Onde:** no Extravio, logo depois do gráfico "Extravio real × fora do prazo", na largura toda.
- **O gráfico:** uma coluna por remessa, com o **valor da arbitragem** dela (a coluna de valor da lista do JMS, a mesma da tabela),
  as **15 mais caras** da maior para a menor. Em cima de cada coluna, o valor e a parte do valor total da lista.
- **Dica** (passar o mouse): remessa, valor com centavos, % do total, origem do pedido e tipo secundário.
- **Cartões embaixo:** valor total da lista (e quantas remessas têm valor), a remessa mais cara e as 15 somadas (% do total).
- **Visão Tabela:** remessa, valor e % do valor total.
- **Filtros:** segue todos os filtros do painel (Pedidos principais/filhos, tipo, origem, turno…) e o período escolhido.
- **Clique** numa coluna, no nome da remessa, num cartão ou numa linha da tabela abre a janela de remessas (com Excel e CSV).

## V4.38.1 — Meta até 1% e clique nas linhas das tabelas

Pedido: "Quero que arrume a meta dos indicadores de falta de bipagem e envio errado: para ficar na meta eles devem estar abaixo ou
igual a 1%; se passar desse valor está fora da meta" e "quando selecionar a linha de uma tabela, que apareça as informações desse
valor, igual à função dos cartões e colunas".

- **Meta:** Envio Errado, Falta de Bipagem no Recebimento e Falta de Bipagem na Expedição ficam **na meta com a taxa até 1,00%**
  (1,00% está na meta; 1,01% fora). A conta usa a taxa como aparece na tela (2 casas: 1,004% = 1,00%, na meta). O cartão mostra
  "Meta ≤ 1,00%"; a Evolução diária, os Resultados e o menu lateral seguem a mesma regra. O painel PA SHEIN não mudou (continua
  "abaixo de 1,00%").
- **Linhas das tabelas abrem as remessas** (a mesma janela dos cartões e colunas: valores, turnos, busca, Excel e CSV):
  - **Segmentos ofensores** (Envio Errado): a linha abre as remessas daquele 1º segmento, destino correto e próxima parada;
  - **Dados gerais:** a linha de cada dia abre as remessas do dia; a linha **Total**, as do período;
  - **Tabela do JMS** (Sem Movimentação): a linha abre os pedidos daquele dia e tipo da última operação (só a linha em destaque tem a
    lista baixada; nas outras, a janela explica); a linha **Total**, todos os pedidos da lista.

## V4.38.0 — Clique num número e veja as remessas dele

Pedido: "Quando clicar nas colunas, nos cartões ou balões deve abrir uma aba que mostra as remessas que fazem parte desses dados"
(vídeo do Controle de Pátio), "quero um padrão de designer do dash principal", "que eu consiga baixar essa tabela quando aberta",
"quero os valores envolvidos quando seleciono a opção" e "a opção nessas tabelas de selecionar o turno envolvido".

- **O que abre a janela** (clique, ou Tab + Enter no teclado):
  - **Cartões:** taxa do dia, ocorrências, dia anterior, cada turno (T1/T2/T3), os cartões "com mais" (login, cliente…), os de valor
    (Avaria/Extravio) e os da Sem Movimentação ("mais de N dias", turnos, "com mais");
  - **Gráficos:** cada coluna, a etiqueta em cima dela (o "balão" com o número) e o nome embaixo; cada fatia e cada linha da
    legenda da pizza; cada dia da Evolução diária e dos gráficos diários; cada coluna dos painéis Top N por turno;
  - **Cartõezinhos embaixo dos gráficos** (Total geral, Maior, Menor, Top N somados, turnos) e cada linha da visão Tabela dos gráficos.
- **A janela** (mesmo visual do painel: título vermelho, botões e a tabela da Tabela de remessas):
  - **Valores do item:** quantidade na lista, número do gráfico ou do cartão (oficial do JMS quando é o caso), participação no total,
    valor (Avaria/Extravio), taxa do dia quando for o cartão da taxa, e o período. Os filtros do painel aparecem embaixo.
  - **Turno:** botões Todos / T1 / T2 / T3 (e "Sem turno", quando houver) com a quantidade de cada um. Os valores, a tabela e o
    download seguem o turno escolhido.
  - **Busca**, ordenação por coluna (clique no cabeçalho) e páginas de 100 linhas.
  - **Baixar Excel** (.xlsx, feito no navegador: aba "Remessas" com o cabeçalho travado e aba "Valores" com os números do item, o
    turno, a busca e os filtros) ou **CSV**. O arquivo tem só o que está na janela (turno e busca escolhidos), todas as páginas.
  - Fecha no **Fechar**, no **Esc** ou clicando fora.
- **Dia fora do período aberto** (ex.: um dia antigo na Evolução diária ou o cartão do dia anterior): a janela avisa que essas
  remessas não estão carregadas e tem o botão para abrir esse período no painel.
- **Período grande** (o painel carregou só os totais): a janela avisa para escolher um período menor.
- **Sem Movimentação · Histórico de vários dias:** a lista é a do dia mais recente do período (a janela avisa).
- A Eficiência e a Produção do Sorter não têm remessas: nada abre nelas.

## V4.37.3 — Sem Movimentação · Histórico: o Total do período (semana, mês), como no JMS

Pedido: "Corrija o problema do dashboard principal. Ele não está mostrando o total de um intervalo de dias, por exemplo do mês e
semanal" (vídeo do Histórico do JMS com a linha **Total** no fim da tabela).

- **Histórico com mais de um dia** (Fonte de dados = Histórico, Data de início antes da Data final): o painel passa a mostrar a
  **linha Total do JMS** — a soma de **todas** as linhas do período (cada dia e cada tipo de bipe), coluna a coluna:
  - **Cartão vermelho:** o Total de pedidos sem movimentação do período, com quantas linhas e dias somou, a **Qtd pedidos em trânsito**
    do período e, embaixo, a linha mais recente do último dia (a que a lista de pedidos usa).
  - **Cartões "Sem mov. há mais de N dias":** a soma do período. **Taxas 14+ e 30+ dias:** soma de +14 (ou +30) ÷ soma do total, a
    mesma conta da linha Total do JMS.
  - **Gráfico diário e Dados gerais:** cada dia é a soma das linhas do JMS do dia (os dias somam o Total), com a linha **Total** no fim
    da tabela.
  - **Tabela do JMS no período:** todas as linhas (dia × tipo de bipe), com a coluna Qtd pedidos em trânsito e a linha **Total** no fim,
    como na tela do JMS. Tabelas longas rolam com o cabeçalho e o Total fixos.
  - **Aging (dias sem movimentação):** sem filtro, as colunas do Total do período.
- **Continua do último dia com linha:** a lista de pedidos, os filtros, os turnos e os gráficos da lista (o JMS baixa a lista de um dia).
- **Um dia só** continua como antes: a linha com o horário mais recente do dia.
- **Atalhos novos no Histórico:** **Mês atual** e **Mês anterior** (o mês inteiro), além de Hoje, Dia anterior, 7 dias e 30 dias.
  Período de 31 dias: a consulta vai sem o dia anterior, para não passar do limite de 31 dias.
- A **Qtd pedidos em trânsito** (`halfwayCount`) passa a ser guardada em cada linha. Dias consultados antes desta versão mostram "—"
  até o período ser consultado de novo (o Histórico sempre consulta o JMS ao aplicar as datas).
- Para os números baterem com o JMS, a tela do JMS tem de estar com a mesma **Unidade de Análise** do painel (Sorting Center SP GRU);
  com Regional, o JMS soma as bases da regional.

## V4.37.2 — Extravio: o filtro "Pedidos principais/filhos" segue os números do JMS

Pedido: "O filtro tem que seguir os valores do JMS quando tiver alteração."

- **Escolhendo Pedido principal ou Pedido secundário,** todos os números oficiais da tela passam a ser os da linha do JMS dessa opção:
  - taxa, pedidos extraviados, dia anterior e variação (como já era);
  - **valor total extraviado** (o "Valor extraviado" da tela; antes era a soma da lista);
  - o gráfico **extravio real × fora do prazo (SLA)** (antes, com a opção escolhida, vinha da lista).
  - Com outro filtro da lista (tipo, origem…), esses dois voltam a ser contados pela lista, como antes.
- **Quando o JMS muda:** a cada atualização, se qualquer número de Todos do dia mudar no JMS (inclusive só o valor ou o extravio real /
  fora do prazo, com a mesma quantidade), as duas opções são consultadas de novo. Antes isso só acontecia quando mudavam a quantidade ou a
  Qtd processada.
- Sem filtro nenhum (Todos), o valor total extraviado também passa a ser o do JMS ("Oficial JMS"), com as remessas da lista embaixo.
- A Avaria continua igual (ela não tem esses números a mais no resumo).

## V4.37.1 — Extravio: filtro "Pedidos principais/filhos", como no JMS

Pedido: "Sobre o dashboard de Extravio quero colocar o mesmo filtro do JMS" (Pedidos principais/filhos: Todos, Pedido secundário,
Pedido principal).

- O filtro **Pedidos principais/filhos** aparece primeiro nos filtros do Extravio, com Todos, Pedido principal e Pedido secundário,
  como na tela do JMS. Funciona igual ao da Avaria:
  - **Todos** (padrão): a taxa e os números de sempre.
  - **Uma opção:** a taxa, a quantidade e a Qtd processada do cartão vermelho passam a ser as **do JMS para essa opção**. O resumo é
    consultado com o código da opção, e o painel nunca calcula uma taxa própria. A "Linha do JMS" no cartão mostra os 3 números da tela
    (Qtd processada, Qtd de pedidos extraviados e Taxa de Extravio).
  - **Gráficos e tabela:** as remessas de cada opção são separadas pela lista do JMS dessa opção; dia sem essa lista usa o sufixo
    "-001" (pedido filho).
- **Códigos do JMS:**
  - Pedido principal = `mainSubCode: "MAIN"`, o mesmo da tela da Avaria (mesmo grupo de relatórios).
  - Pedido secundário: o painel descobre sozinho e testa primeiro o código que a Avaria já achou. Se o JMS não responder a nenhum, a
    opção fica sem taxa ("—", com o motivo) e o aviso diz o que cadastrar:
    `JMS_ORDERKIND_LOSS = {"param":"mainSubCode","main":"MAIN","sub":"<código>"}`.
- Testes: o teste do SC → DC de hora em hora (IDs de viagem de saída) passou a usar um relógio de teste que anda 1 ms a cada leitura.
  Antes ele dependia da velocidade da máquina e falhava às vezes; o painel não mudou.

## V4.37.0 — Painel novo: Extravio

Pedido: "Quero fazer um novo dashboard, agora de Extravio" (PDF "Dados para puxar informação sobre EXTRAVIO") e "a meta de Extravio é
de abaixo 800 ppm".

- **Onde:** no painel principal, depois da Avaria (menu "Extravio"). Lê o JMS em Qualidade de serviço > Gerenciamento de relatórios >
  **Relatório de Taxa de Extravio**, com os filtros fixos do PDF: Tipo de organização = **transit center**, Pedidos principais/filhos =
  **Todos**, Nome da base = **SP GRU | 30001**. Cabeçalhos de rota iguais à captura (Routename `lossRate`).
- **Cartão vermelho:** a **Taxa de Extravio** do JMS, em **ppm** (a mesma coluna da tela), com a **meta abaixo de 800 ppm** (800 já fica
  fora).
- **Cartões:**
  - pedidos extraviados no dia (o número vermelho da tela). Pode ter meio pedido quando a responsabilidade é dividida: aparece "168,5",
    como o "5463.50" do JMS;
  - dia anterior e variação;
  - valor total extraviado e a remessa mais cara;
  - a origem do pedido e o tipo secundário com mais extravios.
- **Gráficos:**
  - evolução diária (Linha, Colunas ou Tabela);
  - **extravio real × fora do prazo (SLA)**, pelos números oficiais do resumo (os dois somam o total);
  - tipo primário e tipo secundário;
  - origens do pedido com mais extravios;
  - datas de abertura do ticket;
  - unidade responsável, só quando houver mais de uma.
- **Filtros:** extravio real / fora do prazo, tipo primário, tipo secundário, origem do pedido e unidade responsável.
- **Tabela:** a lista do número vermelho (até 100 por página no JMS), com data estatística, número do ticket, remessa, tipo de produto,
  tipos primário e secundário, extravio real / fora do prazo, valor da arbitragem, origem do pedido, unidade responsável,
  responsabilidade (1,00 ou 0,50), abertura e conclusão do ticket.
- **Tipo de organização "transit center":** o PDF tem a captura da **Regional** (orgType 1, networkCode 370000); o número do transit
  center não aparece nela.
  - Na primeira consulta, o painel testa os números possíveis (3, 2, 4, 5, 6) e fica com o que devolve a linha da base SP GRU.
  - O número achado fica guardado em `JMS_EXTRAVIO_ORGTYPE_AUTO`.
  - A linha da Regional nunca entra no painel.
  - Se nenhum número devolver a base, o painel não grava nada e mostra o passo a passo: no JMS, abrir o relatório com transit center
    e SP GRU, clicar em Consulta, ver o `orgType` do Payload do `page` no DevTools e cadastrar esse número em `JMS_EXTRAVIO_ORGTYPE`
    (Configurações > Propriedades).
- **Proteção:** a lista do dia não é gravada se vier muito maior que o número do resumo (payload sem o filtro da base).
- Testado com o JMS simulado (dados fictícios). Ainda não foi testado com o JMS real.

## V4.36.7 — Evolução diária em colunas (Linha · Colunas · Tabela)

Pedido: "na evolução diária quero que adicione a opção de gráficos de coluna, pode deixar o gráfico de linha e a tabela" e "na
etiqueta de valores que fica em cima das colunas, a taxa em cima e embaixo a quantidade".

- Os botões da **Evolução diária** passam a ser **Linha** (o gráfico de antes, que continua sendo o padrão), **Colunas** e **Tabela**,
  em todos os painéis que têm a evolução (principal, Lotes, PA SHEIN, Sorter e Eficiência).
- **Colunas:** cada coluna na cor da meta do dia (verde na meta, vermelha fora; sem meta, vermelha), com a meta tracejada por cima.
  A etiqueta de cada coluna mostra a **taxa em cima** e a **quantidade embaixo** (a mesma do "Erros" da dica e da tabela). Ela aparece
  em todas as colunas onde cabe; no celular ou no Histórico longo, só no último dia, na maior e na menor taxa. A legenda explica a
  etiqueta.
- Os gráficos diários de número (ex.: Eficiência diária da matriz, Produção diária, Evolução diária · Sort total, pedidos sem
  movimentação) também ganharam os três botões; cada um abre no tipo de antes.
- Os cartões embaixo (dias na meta, maior e menor taxa) não mudam.

## V4.36.6 — Rotas de 30/11 (GRU 378-04 no DC SSZ-SP, SP BRE na 18, RJ SJM nas 21/22) e de 23/11 (LDB, MIA e RJ2)

Pedido: comunicado "Alteração de rota do GRU 378-04" e as tabelas "Atualizado em 30/11" (longa distância e secundárias).

| Código / rota | Antes | Desde |
|---|---|---|
| **GRU 378-04** (SVT 02-SP) | DC GRU-SP — DOCA 23 (linha 2) | **30/11:** **DC SSZ-SP — DOCA 07 · DC SSZ-SP** (linha 6) |
| **SP BRE** (SOD, SP, SP1, STM, VCP) e o DC JND 02-SP | DOCAS 21/22 (esteira 2) | **30/11:** **DOCA 18** (esteira 4) |
| **RJ SJM** (RJ, RJ1, VDC, CDG, RJ2) | DOCA 18 (esteira 4) | **30/11:** **DOCAS 21/22** (esteira 2) |
| **LDB** e **MIA** (paradas DC LDB-PR e MGF-PR) | SP BRE | **23/11:** **PR SJS — DOCA 16** (esteira 4) |
| **RJ2** (código novo) | — | **23/11:** **RJ SJM** |

- A tabela de 30/11 troca o SP BRE e o RJ SJM de lugar (o RJ SJM aparece com "número original da doca" 18). Se for engano da
  tabela, é só voltar as duas linhas de `TRONCAL_2026_11_30_` no `Config.gs`.
- LDB, MIA e RJ2 aparecem em vermelho ("Adicionar novo código inicial") na tabela de 30/11. A tabela de rotas do app Remessas na rota
  errada já tinha essa mudança, "atualizado em 23/11", por isso ela vale desde 23/11.
- O segmento pela fórmula do WPS também muda: GRU 378-04 → DC SSZ-SP (desde 30/11), LDB/MIA → PR SJS e RJ2 → RJ SJM (desde 23/11).
  O GRU,378-04 continua na linha secundária no Recebimento.
- O resto das tabelas é igual ao de 22/11 (conferido linha a linha, inclusive a tabela secundária).
- Expedição A/B/C: SP BRE (18), RJ SJM (21/22) e PR SJS (16) ficam na **Expedição B**.
- Vale pelo dia da remessa: antes de 23/11 (e de 30/11) o histórico continua como era. Nada é baixado de novo: as docas são calculadas
  na leitura.
- Os apps separados (Expedição Incorreta, Rota Certa e Remessas na rota errada) têm a tabela de rotas própria e não mudam com esta versão.

## V4.36.5 — Eficiência: números das planilhas entram na hora em todos os dias

Pedido: "não está aparecendo" (em Dados gerais, só o último dia tinha as categorias).

- Antes, cada dia com números novos nas planilhas ia para a fila e só era gravado depois de consultar o JMS de novo — com a fila
  cheia ou o JMS pausado, as categorias esperavam. Agora o dia que já tem o volume do JMS recebe os números das planilhas **na hora**
  (na conferência de hora em hora e no **Testar as planilhas**), sem consultar o JMS. Só o dia novo (sem o volume do JMS) vai para
  a fila.
- Gráfico **Presença por turno** em rosca, com o total no meio (pedido "colocar o gráfico de turno em gráfico circular com o número
  total no meio. Padrão dos dashboards anteriores").

## V4.36.4 — Eficiência: a tabela EFI GRU é uma planilha dentro de um documento; categorias do formulário antigo removidas

O teste das planilhas mostrou a causa das categorias vazias: "O link do wiki não é de uma planilha (tipo docx)". A tabela EFI GRU
(presentes e programados por categoria) é uma **planilha dentro de um documento** do Feishu.

- O painel agora lê as planilhas que ficam dentro de um documento (cada planilha do documento; vale a que tem as categorias).
- Precisa de mais uma permissão de **usuário** no aplicativo do Feishu: \`docx:document:readonly\`. Depois de adicionar, publique a
  versão e clique em **Entrar com o Feishu** de novo (o acesso antigo não tem essa permissão). Sem ela, o teste diz qual falta.
- **Categorias do formulário antigo:** os números de categoria que apareciam ("os dados estão iguais" aos do formulário) eram os
  gravados da época da base do formulário (Headcount, V4.33). Eles saem dos dias gravados uma vez, ao abrir o painel — agora só valem
  as categorias lidas da tabela EFI GRU. A eficiência e a presença da matriz (planilha 效能监控表) continuam.

## V4.36.3 — Eficiência: gráficos iguais aos cartões e categorias no dia certo

Pedidos: "Ainda está dando o mesmo erro, corrija imediatamente isso. Faz uma análise completa." e "Tem dias mostrando os resultados
de categoria e outros dias mostrando dados aleatórios que não fazem sentido".

Análise (o caminho inteiro do número: planilha → número do dia → lista do dia → gráfico/tabela):
- **Gráfico e tabelas atrás do cartão:** eles liam a lista do dia gravada à parte, que só era refeita quando a fila rodava. Agora
  os gráficos, as tabelas e os relatórios da Eficiência são montados **na hora, dos mesmos números dos cartões** — não ficam mais
  diferentes do cartão.
- **Números no dia errado ("dados aleatórios"):** o cabeçalho da planilha EFI GRU é digitado à mão. Uma data digitada errada
  levava os números daquela coluna para outro dia. Agora vale a **posição** da coluna (as vizinhas em sequência, 2 colunas por
  dia): a data errada é corrigida e aparece no teste; uma data repetida na linha é ignorada (vale a primeira).
- **Ano das datas sem ano ("01-nov"):** agora é o ano que põe mais datas entre 1 ano atrás e daqui a 60 dias (antes era pela
  última coluna preenchida — colunas futuras já preenchidas puxavam o ano para trás). Uma data isolada fora de ordem não vira o ano.
- **Números errados gravados antes:** as categorias gravadas por uma leitura antiga são trocadas pela leitura atual (a conferência
  de hora em hora põe esses dias na fila sozinha).
- **Conferir com a planilha:** Configurações → Planilhas do Feishu → **Testar as planilhas** mostra em "planilha1" os últimos dias
  com **as colunas de onde vieram** os números (ex.: "2026-11-26 (colunas KL-KM): Administrativo 30/30 · …") e as datas do
  cabeçalho que foram corrigidas. O cartão e o gráfico de categorias dizem o motivo quando faltam as categorias no dia.

## V4.36.2 — Eficiência: gráficos e tabelas com o T1 e as categorias

Pedido: "O valor do T1 aparece no cartão, porém não aparece no gráfico de coluna e tabelas. Corrigir isso! Também a separação de
colaboradores por categoria não está aparecendo os dados."

- Causa: a lista do dia (que alimenta os gráficos e as tabelas) só era refeita quando o **total** de presentes ou o volume do dia
  mudava. O T1 ("TI") e as categorias mudam sem mudar o total (que vem da linha 合计) — o cartão (resumo) atualizava e a lista não.
- Agora a lista da Eficiência é refeita **sempre** junto com o resumo do dia. E, uma vez ao atualizar, o painel refaz as listas de
  todos os dias já gravados (aparece no LOG: "lista(s) de dia refeitas").

## V4.36.1 — Eficiência: T1 ("TI") e os presentes por categoria (planilha EFI GRU)

Pedido: "O dash não está pegando os dados de presença das categorias de colaboradores da tabela EFI GRU. E você ignorou o do T1,
arrumar isso."

- **T1:** na aba "人员出勤 Presença de colaboradores" o turno está escrito **"TI"** (com a letra I). Agora "TI", "TII" e "TIII"
  valem como T1, T2 e T3; e com 3 linhas de turno, a que não tiver nome reconhecido fica com o turno que falta.
- **Categorias (planilha de presentes e programados):** a linha das datas não é mais descartada inteira por uma data repetida ou
  fora de ordem; as datas sem ano ("01-nov") ganham o ano pela linha inteira (de dezembro para janeiro = ano seguinte; o último dia
  preenchido fica até hoje) e são lidas como aparecem na tela; a aba certa é a que tem as categorias (o link sem ?sheet= pode abrir
  em outra aba); a planilha pode ter até 4000 colunas (2 por dia).
- **Testar as planilhas** agora mostra também a "planilha1": as abas da planilha, quantas datas achou, a primeira e a última e as
  categorias encontradas. O cartão da eficiência avisa quando falta a presença por categoria no dia.
- Os dias já gravados são relidos sozinhos na conferência de hora em hora (ou na hora, com **Testar as planilhas**).

## V4.36.0 — Eficiência: os números da matriz, das planilhas do Feishu (com a sua conta)

Pedido: "Quero puxar de dois lugares, um lugar para puxar a quantidade e o segundo o restante dos dados. São tudo do Feishu, porém é
criado pela matriz e só consigo adicionar informação e visualizar. Também quero que salve os dados quando você puxar. Lá é atualizado
manualmente." e "não tenho permissão para adicionar App".

- **Eficiência do dia = a da matriz** (planilha "SP GRU 效能监控表", aba "日均效率 Eficiência média diária"). Dia que a matriz ainda
  não preencheu: a mesma conta dela com o volume do JMS (Qtd processada total ÷ presença de efetivos + temporários) — o cartão diz
  "Calculada" e avisa. No período: a média das eficiências dos dias.
- **Duas planilhas** (Configurações → **Planilhas do Feishu (Eficiência)**):
  1. **Presentes e programados** por categoria (Administrativo, Assistente Operacional, Operacional, Temporário, Diarista) → % de
     presença, gráfico e tabela por categoria.
  2. **SP GRU 效能监控表** → a eficiência da matriz e a aba "人员出勤 Presença de colaboradores" (efetivos e temporários por turno e
     o total) → presença, cartões por turno, gráfico e tabela por turno.
- **Sem adicionar aplicativo nas planilhas:** o painel lê com a **sua conta do Feishu** (login oficial do Feishu: botão **Entrar com
  o Feishu**, uma vez). O que você consegue abrir, o painel consegue ler — **somente leitura**. O acesso é renovado sozinho; o
  painel guarda só o acesso da conta (nunca a senha) e ele não aparece na tela. **Desconectar** apaga o acesso.
- As planilhas são lidas **pelas datas do cabeçalho e pelos nomes das linhas e colunas** (não pela posição): blocos de mês um
  embaixo do outro, datas como "01-nov", "2026/11/14" ou data do Feishu, colunas mescladas — tudo é entendido.
- **Dados gravados:** cada dia lido fica salvo no painel. Se a matriz apagar ou mudar o dia depois, o painel continua com o que leu
  (e relê o que mudou). **De hora em hora** o painel confere as planilhas e põe na fila os dias que mudaram ou ganharam números.
- Para conferir: Configurações → **Testar as planilhas** (abas, categorias, linhas da presença e os últimos dias) ou Executar função
  → **diagnosticarEficiencia** (um dia: volume do JMS, números das planilhas e a eficiência que vale).

**No aplicativo do Feishu (uma vez):** permissões de **usuário** \`sheets:spreadsheet:readonly\`, \`wiki:wiki:readonly\` e
\`offline_access\`; em **Segurança → URL de redirecionamento**, o endereço que aparece no cartão (ex.:
\`http://localhost:3000/config/feishu/retorno\`; no painel separado da Eficiência, porta 4000); publique uma versão.

## V4.35.4 — Premiação (Sorter): sem os 4 cartões do resumo

Pedido (print dos cartões do topo): "tirar esses cartões também". Saíram os 4 cartões do resumo (Balanças que alimentaram, Balanças
que bateram a meta, Horas excepcionais e Campeão geral do dia). Logo abaixo do cabeçalho vêm os 9 cartões das 3 balanças; o campeão
geral continua marcado neles e no ranking.

## V4.35.3 — Premiação (Sorter): mais enxuta (sem a tabela do resultado, os gráficos e os quadros de turno e do dia)

Pedido (print da tabela "Resultado da premiação / 奖励项目"): "Tirar essa parte." A tabela saiu da tela. Depois (print dos três
gráficos): "tirar esse também" — os gráficos Campeão por hora, Campeão do turno e Campeão geral também saíram. E o quadro do dia
("Dia · T1 + T2 + T3": campeão geral e quem mais produziu em cada turno) e os quadros de cada turno (T1, T2, T3: campeão da hora
e campeão do turno) também saíram. Os vencedores continuam nos 9 cartões das 3 balanças (por hora, do turno e geral, um por turno);
a "Classificação das horas", os cartões por turno com as balanças na meta, o ranking, o mapa balança × hora e as regras continuam.

## V4.35.2 — Premiação (Sorter): quem bateu a meta com o fundo verde

Pedido (print do cartão do turno): "Os que bateu a meta preencher com verde na tela de fundo." Nos cartões das 3 balanças, a linha de
quem bateu a meta tem o fundo verde (e a borda verde); a etiqueta "bateu a meta" fica clara por cima.

## V4.35.1 — Premiação (Sorter): cartões das 3 balanças sem o fundo vermelho

Pedido (print dos cartões): "Tirar essa cor vermelha, deixa no formato da parte da tela de fundo, só deixa uma borda vermelha na parte
de cima do cartão." Os 9 cartões (por hora, do turno e geral, um por turno) agora têm o fundo e as cores dos outros cartões da tela e
uma borda vermelha no topo; o número continua em vermelho e "bateu a meta" em verde.

## V4.35.0 — Painel principal: Eficiência SP GRU dentro; Deslacre retirado do código

Pedido: "Agora vamos alterar o dash principal, quero adicionar o dash de eficiência nele, retirar totalmente os dashboards de Deslacre,
os dois, até do arquivo do dash."

- **Eficiência SP GRU no principal:** o pacote principal (Node.js e Apps Script) traz a Eficiência (Qtd processada do JMS ÷
  colaboradores presentes da base do Feishu). No Config.gs do pacote: `PACOTE_PAINEIS_ = {so: '', fora: 'lot_flow', nome: '', mais:
  'efficiency'}` — `mais` = painéis separados que também vão no pacote. `PAINEIS_FORA = efficiency` tira de novo.
  - Node.js: Configurações mostra o cartão **Base do Feishu (colaboradores)** (App ID, App Secret e link da base) quando o pacote tem a
    Eficiência. Apps Script: Propriedades do script FEISHU_APP_ID, FEISHU_APP_SECRET e FEISHU_BASE_LINK.
  - O pacote próprio da Eficiência (dashmaster-eficiencia, porta 4000) continua sendo gerado; quem usar a Eficiência pelo principal
    pode desligar o separado.
- **Deslacre (linha secundária) e Deslacre (linha troncal) saíram do código** (Config, JmsApi, Expedicao, Storage, Triggers, Client,
  Styles, Analytics e os testes): sem painel, sem consulta ao JMS, sem cartões próprios, sem `diagnosticarDeslacre` /
  `diagnosticarDeslacreTroncal` e sem a migração da V4.20. Os dias já baixados ficam na planilha/banco, mas não são mais lidos.
  Quem tinha `unseal` em REATIVAR_PAINEIS / PAINEIS_FORA: o nome é ignorado.
  - A tela /token (troca do AuthToken pelo link) continua testando o token numa consulta pequena ao JMS (Consulta de Viagens); isso
    não é o painel.
- O pacote principal passa a ter 8 painéis do JMS + a Eficiência.

## V4.34.6 — Premiação: as 3 balanças de cada turno em cada critério (cartões vermelhos)

Pedido (print dos cartões do resumo): "Quero cartão que mostre as três balanças … junto com essas do print. Campeão de produtividade
por hora: as três balanças de cada turno que chegou perto ou que passou desse valor do critério. Campeão de produtividade do turno: as
três balanças de cada turno que chegou perto ou que passou. Campeão geral entre os três turnos: as três balanças de cada turno que
produziu mais. Destaca com uma cor vermelha os cartões. Fazer um cartão para cada turno representando cada critério."

- Logo abaixo dos cartões do resumo, 9 cartões vermelhos: uma linha por critério e um cartão por turno (T1, T2, T3), cada um com as 3
  balanças (🥇🥈🥉):
  - **Por hora:** as 3 balanças com a maior hora do turno (cada balança pela sua melhor hora), com o intervalo e "bateu a meta" (≥ 2.400)
    ou quanto faltou.
  - **Do turno:** as 3 maiores médias do turno, com as horas com produção e "bateu a meta" (≥ 1.800) ou quanto faltou.
  - **Geral:** as 3 que mais produziram no turno (total de pacotes); o campeão geral do dia aparece marcado, os outros com quanto
    ficaram abaixo dele.

## V4.34.5 — Premiação: classificação hora a hora e um cartão por turno

Pedido (print da tabela "Classificação das horas"): "Adicionar cartão que mostra a balança que bateu as metas dos critérios
estabelecidos na tabela, um cartão para cada turno. … Mudar a tabela Classificação das horas / 评价标准: colocar a quantidade de
intervalo de horários que bateu a meta no dia, a cada 1 hora. Esse somatório não faz sentido, tirar isso. Tira o que mostra o total."

- **Classificação das horas / 评价标准**: as faixas da tabela de avaliação nas linhas e uma coluna para cada intervalo de 1 hora
  (06h–07h … 05h–06h, agrupados em T1, T2 e T3). Cada célula é quantas balanças ficaram naquela faixa naquela hora, colorida pela
  classificação; passando o mouse, aparecem quais balanças e quanto. Saíram a linha do total, a coluna do dia e os %.
- Novo **cartão por turno** (T1, T2, T3) com as balanças que bateram a meta, separadas pelas faixas da tabela (Excepcional,
  Excelente, Bom, Atingiu a meta), cada uma com o intervalo de 1 hora e a quantidade. Faixa sem ninguém fica com "—".

## V4.34.4 — Premiação: cartão "Balanças que bateram a meta"

Pedido (sobre o cartão "Horas na meta (≥ 1.800): 0 / 243"): "Tira esse valor de quantidade, agora quero que fique somente o valor das
balanças que bateram a meta." O cartão agora é **Balanças que bateram a meta**: só o número de balanças com média do turno de 1.800 ou
mais (a meta do prêmio do turno) em pelo menos um turno — cada balança conta uma vez — e embaixo quantas em cada turno. Sai o "/ 243"
(horas de balança) e o %.

## V4.34.3 — Premiação: resultado da tabela no fundo padrão

Pedido (print da tabela do resultado): "tira essa cor e coloque na cor padrão de fundo." As células do vencedor de T1, T2 e T3 na
tabela "Resultado da premiação" não têm mais o fundo creme: ficam no fundo padrão da tabela, como as outras colunas.
- Pedido "isso está muito feio, melhora" (cabeçalho da Premiação): novo cabeçalho no estilo do cartão da taxa do dia (faixa
  vermelha com o troféu), título em português e chinês, a data com ‹ › num grupo só, o botão "Ler de novo" em destaque e etiquetas
  com a situação (Em andamento / Dia fechado), o dia de trabalho (06h → 06h), Sorter A e B e a hora da leitura.
- Pedido "arruma isso também" (Regras de premiação): um cartão por prêmio, com número, ícone, nome em português e chinês, o critério
  igual ao da tabela, o prêmio em destaque e "como é contado"; os requisitos gerais em lista com ícones, nas duas línguas.

## V4.34.2 — Premiação: sem campeão fica em branco; ranking de todas as balanças

Pedido (print do gráfico do campeão por hora): "Ficou bugado, refazer! … Se não tiver campeão, deixar em branco. … muita gente passou
de 1800 alcançando mais de 2000. Porque eles não aparecem?"

- Sem campeão, o lugar fica em branco: no gráfico (sem barra cinza e sem "sem campeão" escrito em cima da linha da meta), na tabela
  do resultado e nos quadros dos turnos e do dia. Sai também o "mais perto da meta".
- Novo **Ranking do turno** (abas T1, T2, T3): todas as balanças pela média do turno, com classificação, horas com produção, horas
  ≥ 1.800, ≥ 2.000 e ≥ 2.400, melhor hora e total. Quem tem média de 1.800 ou mais fica em cima; os de baixo, separados e mais claros.
- Pedido "você misturou a média com as outras opções … teve gente que produziu mais": só o **campeão do turno** (2º da tabela) é pela
  média. O **campeão geral** agora é quem **mais produziu no turno (total de pacotes)** entre todas as balanças de T1, T2 e T3, sem média
  e sem o mínimo de 1.800 (antes era a melhor média entre os campeões de turno). O quadro e o gráfico dele mostram o total de pacotes.
- O gráfico do top 3 de cada turno ficou deitado (uma linha por colocação), para o nome e a média não encostarem uns nos outros.
- Pedido "segue essa tabela, não foge dela": a tabela do resultado tem as mesmas 6 colunas e os mesmos textos da tabela de premiação
  (奖励项目, Tipo de premiação, 获奖标准, Critério de premiação, 奖励金额（建议）, Premiação sugerida), e o vencedor de T1, T2 e T3 ao
  lado. Os quadros e os gráficos usam o mesmo nome e o mesmo critério da tabela.
- Pedido "deixa os gráficos bonitos para poder entender o campeão": nos três gráficos o campeão fica em dourado (borda da barra e o
  rótulo em pílula dourada), os outros ficam claros; cada gráfico tem a legenda "dourado = campeão" e a linha da meta explicada.
- Pergunta "o segundo da tabela não é para mostrar a média?": é a média, sim. Agora a palavra **média** aparece em todo lugar do campeão
  do turno (tabela, quadros, 2º e 3º, gráfico e o título do eixo), para não confundir com o número de uma hora só.
- Gráficos com o título do eixo (pacotes na hora / média por hora no turno) e a linha da meta sempre visível.

## V4.34.1 — Premiação: um quadro para cada prêmio

Pedido (print dos turnos): "Tem como fazer também para os outros que são: Campeão de produtividade por turno e campeão geral entre os
três turnos."

- Em cada turno, o **Campeão de produtividade do turno** ganhou o mesmo quadro do campeão da hora: nome, a média por hora em número
  grande, horas com produção, classificação, prêmio (Miau + medalha), horas na meta e a melhor hora. O 2º e o 3º ficam logo abaixo
  ("Top 3 do turno") e as outras balanças na meta aparecem em "Também na meta".
- Depois dos três turnos, o quadro **Campeão geral entre os três turnos** (o dia inteiro): o vencedor no mesmo formato (mochila +
  medalha) e os três campeões de turno lado a lado, com barra, classificação e quanto faltou para o campeão.

## V4.34.0 — Premiação do abastecimento (Produção do Sorter)

Pedido: "Desenvolva um dashboard que mostre o resultado de premiação … Os três que bateram a meta em cada turno. … Vamos medir a
meta por balanças" (Mecanismo de Competição e Premiação por Produtividade no Abastecimento da Esteira de Triagem — 分拣机供件效率PK
奖励机制), "pegar os intervalos de horários, de uma em uma hora" e "puxar diretamente do sorter (o link do IP)".

- Nova tela **Premiação** no menu do pacote da Produção do Sorter (Análises). Lê direto do site do sorter (feeder feed quantity, Sorter
  A e B) a quantidade alimentada por balança em cada hora do dia de trabalho (06h → 06h). Guarda 5 min (dia em andamento) ou 6 h (dia
  fechado) na memória; "Ler de novo" busca na hora.
- Classificação de cada balança × hora pela tabela: < 1.800 Não atingiu · 1.800–1.999 Atingiu a meta · 2.000–2.199 Bom ·
  2.200–2.399 Excelente · 2.400+ Excepcional.
- Por turno: **campeão de produtividade por hora** (a maior hora ≥ 2.400; garrafa + medalha) e **top 3 do turno** (maior média por
  hora, mínimo 1.800; o 1º ganha prêmio Miau + medalha). **Campeão geral do dia**: o campeão de turno com a maior média (mochila +
  medalha).
- Média do turno = total da balança ÷ horas em que ela alimentou (hora parada fica fora, como pede a regra de descontar paradas).
- Mapa balança × hora colorido, com a média de cada turno, e as regras e os requisitos gerais na tela.

## V4.33.1 — Eficiência: o cartão diz por que faltam os colaboradores

Pedido: "Não está pegando os dados" (print: Qtd processada do JMS certa, colaboradores vazios em 24/11; a base só tinha linhas de
25/11). Num dia sem colaboradores, o cartão vermelho agora diz o motivo:
- a base do Feishu não foi lida → "clique em Salvar e testar a base" (Configurações mostra o erro);
- a base foi lida mas não tem linhas desse dia → "o último dia na base é DD/MM/AAAA".

## V4.33.0 — Painel Eficiência do SP GRU (pacote separado)

Pedido: "Desenvolver um dashboard que mostre a eficiência do SP GRU", com os dados da base do Feishu (colaboradores presentes e
programados) e do JMS (quantidade produzida). Pacote **separado** (`JT_DASHMASTER_V4_33_EFICIENCIA_NODE.zip`, pasta
`C:\dashmaster-eficiencia`, porta **4000**, link `https://NOME.xxxx.ts.net/eficiencia`). Passo a passo no `LEIA_EFICIENCIA.md`.

- **Conta:** Eficiência = **Qtd processada total** ÷ **colaboradores presentes** (todos: Administrativo, Assistente Operacional,
  Operacional, Temporário e Diarista, somando os 3 turnos do dia). No período: a soma das quantidades ÷ a soma dos presentes.
- **JMS:** Cabine de dados › Análise de entrada e saída de transbordo novo (`transit_out_ports_list`, Regional SPE 370000, SC SP GRU
  30001, Pedido principal). "Qtd processada total" = `transhipmentNum`; os outros números da linha entram na tabela.
- **Feishu:** base Headcount (uma linha por turno), lida pela API do Feishu com um aplicativo da empresa (App ID e App Secret em
  Configurações → **Base do Feishu**) e o link da base (o do wiki serve, com `?table=…`). Somente leitura. Duas linhas do mesmo dia
  e turno: vale a enviada por último. O nome de quem enviou não é lido.
- **Filtros:** data, turno e função. Com filtro, os colaboradores seguem o filtro e a eficiência continua a do dia inteiro (o JMS
  não separa a quantidade por turno).
- **Cartões:** eficiência do dia (cartão vermelho no formato novo, com a minilinha de 14 dias), quantidade produzida,
  colaboradores presentes (de programados), eficiência e produção do dia anterior, T1/T2/T3 e % de presença.
- **Gráficos:** eficiência diária, produção diária, presentes por turno e por função.
- **Tabelas:** por turno e por função (presentes e programados) e os dados gerais de cada dia (eficiência, produção, presentes,
  programados, % presença, presentes por turno e por função e os números do JMS).
- Teste e conferência: **Salvar e testar a base** (colunas reconhecidas e últimos dias) e Executar função →
  `diagnosticarEficiencia` (a conta de um dia).

## V4.32.1 — Bot do fechamento do turno na hora exata e com o top 3

Pedido: "mudar o horário de envio para a hora exata em vez de 5 minutos depois da hora" e "mostrar os três horários mais produzidos
e as três balanças mais produzidas".

- **Na hora exata:** 14:00 (T1), 22:00 (T2) e 06:00 (T3). Para atrasar uns minutos (se o site do sorter fechar a última hora com
  atraso): Propriedade `FEISHU_TURNO_MINUTO` (ex.: 5). O bot de hora em hora continua no minuto 5 (`FEISHU_MINUTO`; agora aceita 0).
- **3 horários mais produzidos** (🥇🥈🥉, com a quantidade, a % do turno e Sorter A · Sorter B) e **3 balanças mais produzidas**
  (🥇🥈🥉, sorter, balança, quantidade e % do turno), no lugar da hora e da balança campeãs. Na produção por hora, as medalhas
  marcam as 3 mais produzidas.

## V4.32.0 — Bot do fechamento do turno (Produção do Sorter)

Pedido: "Baseado no Bot de produção do Sorter, quero criar um bot que mostra a hora mais produzida, a balança que teve maior número
no turno correspondente. Ele vai soltar os dados no grupo principal quando for no final do turno. Mostrar também a quantidade total
produzida no sorter pelo turno."

- **Quando:** no fim de cada turno — às 14:05 (T1, 06h–14h), 22:05 (T2, 14h–22h) e 06:05 (T3, 22h do dia anterior às 06h). Uma
  mensagem por turno. Se a última hora do turno ainda estiver zerada no site, espera até o minuto 15 e manda como estiver.
- **Onde:** no grupo principal do Feishu, por um bot à parte (`FEISHU_TURNO_WEBHOOK` e, com assinatura, `FEISHU_TURNO_SEGREDO`,
  em Configurações → **Bot do fechamento do turno**). O bot de hora em hora continua igual, nos grupos dele.
- **O cartão:**
  - 📦 total produzido no turno (Sorter A + B, com a parte de cada um);
  - ⏰ hora mais produzida (quantidade e % do turno, com A e B);
  - 🏆 balança com o maior número no turno (sorter, balança / 供包台, quantidade e % do turno);
  - 📊 produção de cada hora do turno, em duas colunas, com ⭐ na mais produzida.
- Os números vêm direto do site do sorter, como no bot de hora em hora: a janela do turno inteiro (sem agrupar) para o total e as
  balanças, e cada hora para a hora mais produzida.
- Sem acesso ao sorter: 3 tentativas; depois, um aviso no grupo principal (o próximo turno sai normalmente).
- Teste: **Salvar e mandar um teste** (o último turno que fechou, ou T1/T2/T3) ou Executar função → `testarFeishuTurno`
  ("T2" ou "2026-11-24 T2"). O resultado mostra os números enviados, sem o webhook nem o segredo.

## V4.31.0 — Cartão da taxa do dia no formato do print

Pedido: "Mudar o cartão que mostra a taxa do dia para o formato do print que anexei", em todos os painéis do principal.

- **Cabeçalho:** ícone num quadrado, um traço e o título em maiúsculas ("TAXA DO DIA 23/11/2026").
- **À esquerda:** a taxa bem grande e, embaixo, as pílulas "✕ Fora da meta" / "✓ Na meta" e "Meta ≤ 0,50%".
- **À direita**, depois de um traço vertical, uma informação por linha, com ícone e separador:
  - 📅 Dia anterior: **0,84%** · 22/11/2026;
  - camadas: Por turno: T1 **0,13%** + T2 **0,19%** + T3 **0,31%** = **0,63%**;
  - ⓘ Taxa oficial do JMS · não muda com filtros (agora sempre aparece).
- **Embaixo**, de ponta a ponta: a minilinha dos 14 dias, com pontos brancos, área em degradê e a meta tracejada.
- As medidas acompanham a largura do cartão, como no print. Na tela de 1920 px ele fica igual à imagem. Em telas menores
  os textos da direita podem quebrar em duas linhas; no celular, o número fica em cima e as informações embaixo.
- Vale para os 10 painéis do principal: Envio Errado, Triagem Errada, Falta de Bipagem no Recebimento e na Expedição,
  SC → SC, SC → DC, Avaria (ppm com a unidade menor), Sem Movimentação e os dois Deslacres (mesmo formato, com os números
  deles: quantidade, dia anterior e as linhas de consulta do JMS).
- Com filtro de turno, as linhas da direita mostram a participação do turno, a taxa do dia (todos os turnos), o dia
  anterior do turno e a explicação; no período, entra a linha "N de N dias com taxa · Último dia".
- Substitui a proposta anterior do cartão centralizado (não aprovada).

## V4.30.0 — Painel PA SHEIN (falta de bipagem no recebimento e na expedição)

Pedido: "Desenvolver um dashboard para mostrar os dados de falta de bipagem no recebimento e expedição", seguindo o padrão do
painel principal, para o **PA SHEIN-GRU-SP** (pedidos SHEIN).

- **Pacote separado** `JT_DASHMASTER_V4_30_PA_SHEIN_NODE.zip` (pasta `C:\dashmaster-pa-shein`, porta **3900**, link
  `https://NOME.xxxx.ts.net:10000` — pedido "Coloque no lugar dos lotes": a porta 10000 do link, que era do painel de Lotes; quem
  instalou com `/pa-shein` passa para a 10000 sozinho, uma vez; atalho "JT DashMaster PA SHEIN"). Passo a passo no `LEIA_PA_SHEIN.md`.
- **Fonte:** JMS › Indicadores de Negócios › Operação › Relatório de falta de bipagem › Falta de bipe de coleta, com os filtros
  Unidade de Análise Base, Regional SPE, filial PA SHEIN-GRU-SP (311040) e Origem do Pedido SHEIN (D102). Resumo
  `collect_take_missscan_new` e lista `detail_take_missscan_new` (número vermelho de cada coluna).
- **Dois painéis:**
  - *Falta de Bipagem no Recebimento* — "Qtd pedidos não bipados no recebimento da coleta" e a taxa; turno pelo **Horário do bipe
    de expedição**.
  - *Falta de Bipagem na Expedição* — "Qtd de pacotes com falta de bipe de envio" e a taxa; turno pelo **Horário de bipagem de
    recebimento da coleta**.
- Em cada um, como no principal: cartão da taxa do dia com a quantidade e a parte de cada turno, dia anterior, variação, cartões
  por turno (T1/T2/T3), SC de chegada e cliente mais afetados, evolução diária dos dias anteriores, gráficos de **turnos**,
  **clientes mais afetados** e **segmentos afetados (SC de chegada)**, filtros e a **tabela com todas as colunas** (data, remessa,
  pedidos, turno, SC de chegada, cliente, origem, hora de chegada ao SC, bipe de coleta, bipe de recebimento da coleta e bipe de
  expedição). Meta: 1,00%, a mesma da Falta de Bipagem do principal.
- **Intervalo de horário** (pedido "mais um gráfico no PA SHEIN, agora um de intervalo de horário"): gráfico ao lado dos turnos,
  pelo mesmo horário que define o turno de cada painel, com os botões **Ranking** (10 horas com mais ocorrências) e **24 h** (as 24
  horas em ordem, 00h–01h … 23h–00h), cartões de maior/menor intervalo, filtro por intervalo e a coluna "Intervalo de horário" na
  tabela e no relatório.
- O painel principal não muda (os dois painéis do PA SHEIN só aparecem no pacote deles). Ajuste visual que vale para os dois: a
  legenda do gráfico de rosca (turnos) desce para baixo dele em cartões estreitos.
- Propriedades: `PA_NETWORK_CODE` (311040), `PA_AGENT_CODE` (370000), `PA_ORDER_SOURCE` (D102), `PA_NETWORK_NAME`.

## V4.29.3 — Tabelas de 22/11 (NAT, BJE, MA, SJP e PPB fora do SP BRE)

Pedido: tabelas "Atualizado em 22/11" (longa distância e secundárias), "Código de alocação de carga das rotas tronco e de
distribuição do SP GRU" e o comunicado urgente de PPB e MA.

| Código | Até 21/11 | Desde 22/11 |
|---|---|---|
| NAT | SP BRE (21/22) | **CE FOR — DOCA 15** (esteira 4, Expedição B) |
| BJE | SP BRE (21/22) | **PI THE — DOCA 42** (esteira 3, Expedição C) |
| MA (MA SLZ) | SP BRE (21/22) | **PI THE — DOCA 42** (esteira 3, Expedição C) |
| SJP | SP BRE (21/22) | **SP RBP — DOCA 40** (esteira 3, Expedição C) |
| PPB | SP BRE (21/22) | **DC BAU-SP — Esteira 22** (linha 5, "DC PPB-SP") |

- O **SP BRE** fica só com LDB, MIA, SOD, SP, SP1, STM e VCP. As próximas paradas DC NAT-RN, DC BJE-PI, DC SLZ-MA, DC SJP-SP e
  DC PPB-SP vão junto com o código. O segmento pela fórmula do WPS também muda (NAT → CE FOR, BJE/MA → THE, SJP → SP RBP, PPB → DC BAU-SP).
- O resto das tabelas é igual ao da V4.29.2 (conferido linha a linha, inclusive a tabela secundária).
- Vale **desde 22/11 (dia todo)**, a data das tabelas; até 21/11 o histórico continua como era. Nada é baixado de novo.

## V4.29.2 — XAP pela rota SC BNU (comunicado de 18/11)

Pedido: comunicado "Alteração de rota" e a tabela "Atualizado em 18/11".

- **A partir das 11h30 de 18/11, o XAP vai pela rota SC BNU (DOCA 06, esteira 7)** e sai do SP BRE (docas 21/22): código XAP,
  "BRE - XAP" e a próxima parada DC XAP-SC. O segmento pela fórmula do WPS também passa a ser SC BNU.
- **Vale pelo horário do bipe da remessa:** no dia 18/11, o que foi bipado antes das 11h30 continua no SP BRE; das 11h30 em diante,
  SC BNU. Dias 19/11 em diante: SC BNU. Remessa sem horário no dia 18/11 fica com a rota nova.
- O resto da tabela de 18/11 é igual ao da V4.29.1 (conferido linha a linha). Nada é baixado de novo: as docas são calculadas na leitura.
- Os apps separados Expedição Incorreta e Rota Certa têm a tabela de rotas própria (na tela de rotas de cada um) e não mudam com esta versão.

## V4.29.1 — Tabela de 16/11 atualizada (2ª versão)

Pedido: a tabela "Alteração das docas de carregamento das rotas de longa distância a partir de 16 de novembro" foi atualizada.
Em relação à versão anterior (V4.28):

- **RJ SJM na DOCA 18** (esteira 4) e **SP BRE nas DOCAS 21/22** (esteira 2). A 1ª versão da tabela tinha os dois trocados
  (SP BRE na 18 e RJ SJM nas 21/22). O DC JND 02-SP, carregado com o SP BRE, fica nas 21/22 com ele.
- **DC SBN-SP com o SBN 375-11** ("Adicionar novo código inicial"), também como segmento da linha secundária no Recebimento.
- O resto da tabela é o mesmo da V4.28 (AM MAO na 20 confirmado; GRU 402-09/10 no DC TBT-SP, que já estavam).
- Vale desde 16/11, como a tabela: os dias 16/11 em diante passam a mostrar as docas certas na hora (nada é baixado de novo).

## V4.29.0 — Trocar o AuthToken pelo link (página /token)

Pedido: "colocar a config dele como link compartilhável".

- **Página `/token` no link do painel** (ex.: `https://nome-do-computador.xxxx.ts.net/token`), igual à do Monitor de Recebimento:
  qualquer pessoa da equipe com o link troca o AuthToken do JMS quando ele vencer, sem entrar no computador do servidor.
- **Só salva o que o JMS aceitar:** o painel testa o AuthToken numa consulta pequena ao JMS antes de salvar. Token errado ou vencido
  é recusado e o painel continua com o anterior. Depois de salvar, a fila recomeça sozinha.
- A página não mostra o token salvo e não mexe em mais nada (a tela Configurações continua só no computador do servidor, ou com
  `senhaConfig`). Se o painel tem `senha`, a página pede a mesma senha do painel. Muitas tentativas seguidas: espera 1 minuto.
- O aviso de "token vencido" do painel passa a dizer para colar o AuthToken novo na página `/token` do mesmo link, e a tela
  Configurações mostra esse link.
- Desligar: `"trocaTokenPeloLink": false` no `node/config.json`.

## V4.28.0 — Docas e rotas de 16/11

Pedido: as tabelas "Alteração das docas de carregamento das rotas de longa distância a partir de 16 de novembro" e "… das rotas
secundárias a partir de 16 de novembro" (atualizadas em 16/11) — "trocaram as docas dos destinos, mudaram tudo".

- **Linha principal, docas novas** (vale pelo dia da remessa, desde 16/11; até 15/11 continua com as docas da época):

  | Esteira (DWS) | Doca → rota |
  |---|---|
  | 7 | 05 GO GYN · 06 SC BNU · 07 RS NSR · 08 DC TBT-SP (era 23) · 09 BA FEC (era 18) · 10 MG CGE (era 19) |
  | 4 | 15 CE FOR (era 09) · 16 PR SJS · 17 PE JGS · **18 RJ SJM (era 10; corrigido na V4.29.1)** · 19 SE AJU (era 15) |
  | 2 | **20 AM MAO (rota nova: AM e BVB)** · **21/22 SP BRE** (corrigido na V4.29.1) · 23 DC GRU-SP (era 44) |
  | 3 | 44 DF BSB (era 38) · 43 DC SBN-SP (era 08) · 42 PI THE (era 41) · 41 PA ANA (era 20) · 40 SP RBP (era 39) · 39 MT CGB (era 42) · 38 ES SRR (era 40) |

- **SP BRE sem BAU, JDF, AM, BVB, MRB, RO, TO e AC** ("Excluir" da tabela): MRB, RO, TO e AC (RBR) vão para o **DF BSB**, AM e BVB para
  o **AM MAO**, JDF para o **DC JDF-MG** e BAU para o **DC BAU-SP**. O DC JND 02-SP (BRE 381-06/07/12), carregado com o SP BRE, vai junto
  para a doca 18.
- **Rotas secundárias** (esteiras 6 e 5) nas posições novas (ex.: S-PENHA-SP = Esteira 24, F S-PENHA 02-SP = Esteira 25, DC S-MOO 02-SP =
  Esteira 10); **DC JDF-MG, DC BAU-SP e MS CGR** entram na tabela secundária (21, 22 e 23, "Docagem de carreta"). O DC SSZ-SP continua
  doca: "DOCA 07 · DC SSZ-SP" (para não somar com a DOCA 07 do RS NSR).
- Nomes da tabela: "SBN" agora é **DC SBN-SP** e "THE" é **PI THE** (a partir de 16/11).
- Vale para as docas da Expedição, a próxima parada (Envio Errado, Triagem Errada, SC → SC), as esteiras do SC → DC e o segmento
  pela fórmula do WPS (AM/BVB → AM MAO, BAU → DC BAU-SP, JDF → DC JDF-MG, MRB/RO/TO/AC → DF BSB). Nada precisa ser baixado de novo:
  as docas são calculadas na leitura.

## V4.27.1 — Painel não trava com 1 a 2 meses e a fila espera a internet voltar

Pedido: "de 1 mês a 2 meses ele trava e não mostra" e o erro "Falha de rede ao consultar o JMS: fetch failed (ENOTFOUND)".

- **Tela mais rápida com período longo.** Medido num computador 4× mais lento que o de teste (parecido com um notebook comum),
  Falta de Bipagem na Expedição com 11 mil remessas por dia (fictícias):

  | | Antes | Agora |
  |---|---|---|
  | 1 mês (abrir de novo) | ~7 s | 3,1 s |
  | 2 meses (1ª vez) | 17,5 s | 8,3 s |
  | 2 meses (abrir de novo) | 13,8 s | 5,4 s |
  | Tela parada sem responder (2 meses) | 13–14 s | ~4,5 s |

  Por quê: a mesma lista de 700 mil remessas era contada várias vezes (cartões, opções dos filtros, gráficos) e cada remessa
  repetida era conferida montando um texto "data|remessa". Agora cada conta é feita uma vez e reaproveitada, a conferência usa os
  números do dicionário e a parte de cada turno sai de uma passada só. Os números são os mesmos de antes.
- **Sem internet ou sem DNS no computador do painel** (`ENOTFOUND`, `ECONNREFUSED`, `ETIMEDOUT`…): a fila **pausa 5 min e tenta de
  novo**, sem gastar tentativa e sem marcar erro no dia. Antes cada tarefa gastava as 4 tentativas em poucos minutos e ficava com
  erro por até 12 h, mesmo com a internet de volta (os dias ficavam sem a lista). O topo do painel mostra "Sem conexão com o JMS
  desde HH:MM". Se continuar: confira a internet do computador do painel; se o JMS abre no navegador dele e o painel não, a rede
  usa proxy (veja LEIA_NODE: `HTTPS_PROXY` e `NODE_USE_ENV_PROXY`).

## V4.27.0 — 2 meses no painel: listas guardadas no navegador, sem limite de 500 mil e sem cota no Node

Pedido: "abrir os 2 meses no painel demora; quero que puxe os dados e armazena eles" e "pensei que foi tirado essa questão de cota".

Medido com volume parecido com o real (Falta de Bipagem na Expedição, 62 dias × 11 mil = 682 mil remessas, dados fictícios):

| | Antes | Agora |
|---|---|---|
| Remessas nos gráficos | 500 mil (17 dias fora: "Limite de 500.000 remessas") | 682 mil (os 62 dias) |
| Baixado pelo navegador ao abrir de novo | 27 MB toda vez | 8 KB (os dias já guardados não vêm de novo) |
| Tempo na tela (abrir de novo) | 6,3 s | 3,0 s |

- **Listas guardadas no navegador:** a lista de cada dia fica guardada no navegador (IndexedDB). Ao abrir um período, o painel
  manda o que já tem e o servidor só manda os dias novos ou que mudaram (hoje, um dia baixado de novo, IDs de viagem novos).
  A 1ª vez em cada navegador baixa tudo; depois, só o que mudou. Dias com mais de 100 dias saem sozinhos. Vale para os painéis
  de remessas (não para Sem Movimentação e Lotes). Janela anônima ou navegador sem espaço: funciona como antes.
- **Node: até 1 milhão de remessas por consulta** (antes 500 mil). Os 2 meses da Falta de Bipagem na Expedição cabem inteiros.
- **Contagem de remessas mais rápida** na tela (era contada várias vezes, com 700 mil linhas levava mais de 2 s).
- **Fila:** a lista de um dia que você abriu na tela (período sem a lista) é baixada logo depois das taxas, antes das listas dos
  outros painéis (vale 6 h).
- **Cota:** no Node não existe cota do Google. A propriedade `COTA_GOOGLE` (e `RECEBIMENTO_MIN_POR_DIA` / `EXPEDICAO_MIN_POR_DIA`)
  era gravada pelo próprio Node para desligar os tetos; agora sai sozinha e não aparece mais em Configurações.

## V4.26.0 — Fluxos fora do código, Lotes só no painel dela e Sem Movimentação por último na fila

Pedido: "desativei os dash de fluxo operacional de recebimento e expedição. Retirar do código para não influenciar. Deixar por
último os dados do Sem Movimentação. Também tirei o dash do lote do principal."

- **Recebimento: fluxo operacional** e **Expedição: fluxo operacional** saíram do código: configuração, consultas ao JMS, download
  por rota, diagnósticos (`diagnosticarRecebimento`, `diagnosticarExpedicao`), o pacote separado dos fluxos (FLUXOS) e a página
  `fluxos.html` do Netlify. Nem `PAINEIS` nem `REATIVAR_PAINEIS` trazem de volta.
- As tarefas deles que ficaram na fila são **encerradas uma vez** ("painel retirado do código (V4.26)") e não contam mais na fila do
  menu. Os dados antigos ficam no banco, sem uso.
- **Criação de Lotes:** painel separado. Só aparece no pacote dela (LOTES / LOTES_NODE, porta 3400) ou com `PAINEIS` = `lot_flow`.
  No principal ela fica fora **mesmo com `PAINEIS_FORA` preenchida** (antes, uma `PAINEIS_FORA` antiga trazia os Lotes de volta).
- **Fila:** a Sem Movimentação (foto do momento: número e lista) agora roda **depois de tudo** (antes ia na frente). Ordem:
  1. taxas do dia de todos os painéis (dia mais novo primeiro);
  2. listas de remessas (com os IDs de viagem do SC → DC e as bipagens da Triagem Errada);
  3. juntar os arquivos do dia;
  4. Sem Movimentação.

  Abrir a Sem Movimentação no painel continua buscando a foto de agora na hora.
- Atualizar: troque os arquivos (Node.js: extraia o ZIP por cima de C:\dashmaster) e abra de novo. Não precisa mexer em
  Propriedades; se você tinha `PAINEIS_FORA`, pode apagar ou deixar.

## V4.25.7 — Avaria: os gráficos somam o período inteiro (dias sem lista são baixados na hora)

Pedido (print da Avaria com "PARCIAL" em todos os gráficos e 310 avarias em 30 dias): "não arrumou nada, continua o mesmo problema".
- **Causa de verdade:** os gráficos somam a **lista** de avarias de cada dia. Os dias em que o download da lista deu erro no
  JMS ficavam esperando a autocorreção diária (12 h depois do erro); com 30 dias, os gráficos somavam só os 2 ou 3 dias que
  tinham a lista (por isso o "PARCIAL" e 310), enquanto o cartão mostrava o total do JMS. Reproduzido: 360 nos gráficos
  contra 3.600 no cartão, e continuava assim depois de o JMS voltar.
- **Agora:** ao abrir um período, os dias sem a lista (erro, nunca baixados ou pela metade) vão para a fila **na hora**. No
  alto aparece "Baixando a lista de N dia(s) do período" e o painel confere a cada 30 s: conforme os dias chegam, os
  gráficos se completam sozinhos, sem recarregar a página (teste: 360 → 3.600, "Detalhes completos").
- Se o JMS continuar recusando a lista de algum dia, o selo vermelho "Erro: …" mostra a mensagem do JMS.
- Dia que acabou de dar erro não é pedido de novo antes de 10 min (propriedade `REPEDIR_LISTA_MIN`).
- Vale para todos os painéis (não só a Avaria).

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_7_NODE.zip`.

## V4.25.6 — Avaria (e todos os painéis): o período escolhido sempre chega aos gráficos

Pedido: "no dashboard de Avaria, coloco o período de 30 dias, ele não atualiza os dados do gráfico e dá erro".
- **Causa:** a tela era desenhada de uma vez; um erro em **qualquer** parte (ex.: os cartões) parava o resto. As datas mudavam
  para os 30 dias, aparecia "Não foi possível carregar os dados" e os gráficos ficavam com o período anterior.
- **Agora:** cada parte (cartões, gráficos, Resultados, painéis, tabela) é desenhada separada, e cada gráfico também. Se uma
  parte falhar, o resto atualiza com o período e o aviso diz **qual parte e o motivo** ("Cartões: …"). Gráfico com erro mostra
  o motivo no próprio cartão.
- No servidor, as listas e taxas de "Pedidos principais/filhos" (só da Avaria) não derrubam mais o painel: sem elas, o filtro
  usa o sufixo "-001".
- Se o aviso aparecer, mande um print dele: ele diz exatamente o que corrigir.

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_6_NODE.zip`.

## V4.25.5 — Lista menor que o JMS: conferência de hora em hora e aviso no cartão

Pedido: "novamente com os problemas". Na V4.25.4 os dias com falta eram baixados de novo **uma vez só**, na atualização, e o painel
continuava mostrando "Detalhes completos" sem aviso até o download terminar (e um dia que o JMS corrigisse depois ficava velho).
- **Conferência de hora em hora:** todo dia fechado dos últimos 62 dias em que a lista tem menos remessas que o "Erros no dia" do
  JMS volta para a fila sozinho (dias com "contagem diferente": últimos 7, a cada 6 h). Ao abrir um dia assim no painel, ele já
  entra na fila na hora.
- **Aviso no cartão "Erros no dia"** (em vermelho): "Lista com 8.140 de 9.140 do JMS: baixando de novo (na fila)", ou "nova
  conferência em até 1 h", ou "O JMS entregou 8.140 de 9.140 na lista" quando o próprio JMS não entrega tudo. No alto, o selo
  "Lista menor que o JMS em N dia(s)" no lugar de "Detalhes completos" (passe o mouse para ver os dias).
- Hoje (dia ainda aberto no JMS) fica fora: a lista acompanha o resumo de hora em hora.
- O rodapé do menu mostra a versão: confira se está **v4.25.5** no computador/servidor que você abre (notebook e Oracle são
  atualizados separadamente).

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_5_NODE.zip` (inclui a correção da V4.25.4).

## V4.25.4 — Detalhe igual ao JMS (Triagem Errada e Falta de Bipagem com 1.000 a menos)

Pedido: "os dados não estão batendo com a quantidade do JMS" (Erros no dia 9.140 · 8.140 remessas no detalhe).
- **Causa:** o JMS entrega a lista em páginas de 1.000 **sem ordem fixa**. De uma página para outra ele repetiu uma página
  inteira (a 4 de novo no lugar da 5) e os 1.000 registros dela nunca chegaram. O robô conferia o total **bruto** (9.140
  recebidos = 9.140 do JMS) e marcava o dia como completo, mas o painel guarda cada remessa uma vez: 8.140.
- **Correção 1 — sem paginação:** a lista do dia vai em **fatias de horário de no máximo uma página** cada (1.000). Cada fatia vem
  inteira, então não tem página para repetir ou pular. O horário de pico é dividido de novo até caber.
- **Correção 2 — conferência pelas remessas diferentes:** o dia só fica completo quando os registros **diferentes** batem com o
  JMS. Se faltar (rota em que o JMS ignora a hora), as páginas são baixadas de novo uma por vez, com outros tamanhos, até completar;
  se mesmo assim faltar, o dia fica "contagem diferente" e o painel avisa quantas faltam (antes ficava "completo" calado).
- **Dias já gravados:** os dos últimos 62 dias com menos remessas que os erros do JMS são baixados de novo, uma vez, sozinhos.
- Vale para Envio Errado, Triagem Errada, Falta de Bipagem no Recebimento e na Expedição, SC → SC e SC → DC (Avaria: só a
  conferência, a lista dela não tem horário).
- Propriedade `JMS_PAGINAR` = `1` volta para a paginação (só para diagnóstico).

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_4_NODE.zip`. Depois de ligar, a fila baixa de novo os dias com falta
(a barra "Fila" mostra o andamento); em seguida o "Erros no dia" e as remessas no detalhe ficam iguais.

## V4.25.3 — Painel principal (Node.js): o período inteiro chega ao painel e ao relatório

Pedido: "no dash principal está faltando dados para analisar; analisa cada parte e encontre o motivo". O que cortava dados:
- **Painel — limite de 150 mil remessas por consulta.** O limite foi feito para o Google Apps Script (6 min e 50 MB por chamada).
  A Falta de Bipagem na Expedição tem ~11 mil remessas por dia: em **"30 dias" só 13 dias entravam** nos gráficos, nos filtros e
  na tabela (o resto ficava no aviso "Limite de 150.000 remessas"). No Node.js (notebook e Oracle) o limite agora é
  **500 mil remessas**, com 3.000 arquivos e 90 s de leitura por consulta: o mês inteiro entra (teste com 330 mil: ~3 s na tela).
- **Relatório (Excel/PDF) — parava em 60 mil remessas.** Excel de 7 dias da Expedição saía com 55 mil de 77 mil; gráficos, totais
  e a aba Dados ficavam menores que a tela. No Node, o relatório lê as **mesmas remessas do painel** (a aba Dados do PDF continua
  com as 1.500 primeiras e o aviso; o Excel leva todas).
- **Excel do mês — 3 GB de memória.** A formatação da aba Dados era guardada célula por célula. Agora é guardada por intervalo e o
  arquivo é comprimido em pedaços: o Excel de 330 mil remessas sai em ~20 s e coube em 1,5 GB.
- **Recebimento/Expedição/Sem Movimentação (agrupados):** no Node, as combinações vão inteiras ao navegador até o mesmo limite
  (antes, acima de 60 mil, a tabela mostrava só as 2.000 maiores).
- Conferido e sem corte: limite do JMS de 10 mil por consulta (resolvido na V4.24.3), teto de segurança de 200 mil por dia,
  tabela em páginas de 50 e listas dos filtros.
- **Google Apps Script: sem mudança** (continua 150 mil no painel e 60 mil no relatório, por causa da cota do Google).
  A propriedade `DASHBOARD_MAX_ROWS` continua mudando o limite (no Node, até 1 milhão).

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_3_NODE.zip` (os dados já baixados aparecem na hora, sem baixar de novo).

## V4.25.2 — Sem o cartão "Sobre o indicador"

Pedido: "retirar essa parte". O cartão **"Sobre o indicador"** (explicação do indicador, da V4.25) saiu de **todos os painéis**.
Os filtros vão direto para os cartões da taxa. O resto da V4.25 e da V4.25.1 continua igual.

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_2_NODE.zip`.

## V4.25.1 — Falta de Bipagem no Recebimento: segmentos secundários pelas tabelas

Pedido: "os valores do segmento secundário estão errados, devem seguir essas tabelas; tem segmento que pertence à principal".
- **Linha secundária = só os pares de 1º + 2º segmento das tabelas de 24/10**:
  - a das esteiras: GRU 404-00 a 404-13, DC SSZ-SP (GRU 378-00/01/02/03/05/06), DC S-MOO 02-SP (SP 364-00, 435-00, 350-00,
    365-00, 381-12, 430-01/05/07/08/09 e MOO 430-00 a 09), NOD e VLANA;
  - a dos DCs: SBN 375-00 a 10, DC TBT-SP (SP 402-01/03/05, 421-00; GRU 402-00 a 08 e 402-09/10 do comunicado de 30/10)
    e DC GRU-SP (SP 395-05/06/07, 381-04; GRU 381-00 a 05, 11, 13, 14, 15, 18 a 21; 378-04).
- **Todo o resto é da linha troncal (principal)**, com o 1º segmento: PA,722-00 → PA; RJ,314-00 → RJ.
- Filtros: **Segmentos Secundários** lista só os pares das tabelas (ex.: GRU,404-04); **Segmentos Principais** só os da troncal.
  Nenhum dos dois tem mais o "Sem informação" das remessas da outra linha.
- Vale na hora, também para os dias já baixados (calculado na leitura).

**Atualizar:** igual à V4.25, com o `JT_DASHMASTER_V4_25_1_NODE.zip`.

## V4.25.0 — Mudanças nos gráficos (PDF "Mudanças nos gráficos dos dashboards")

**Todos os painéis**
- Saiu o aviso **"Fora da meta / Na meta" do Maomao**. No lugar, o cartão **"Sobre o indicador"** (saiu na V4.25.2) com a explicação de cada
  indicador (o que é, impacto ou causa, meta), em PT e 中文. Dá para recolher; o painel lembra a escolha.
  - Erro de Abrangência (registrado como N23c) aparece junto com a **Triagem Errada**;
  - "Expedido, mas não chegou" (N29a, 6 h depois do bipe de deslacre) aparece nos dois painéis do **Deslacre**.

**Avaria:** meta **120 ppm** (antes 90): tem que ficar abaixo.

**Falta de Bipagem na Expedição**
- Saíram **Logins mais ofensores**, **IDs de viagem de recebimento** e **Docas por turno**.
- "Segmentos ofensores (1º segmento)" virou **Destinos afetados**, com um **filtro Destinos afetados** (os mesmos valores).
- Novo gráfico **Expedições ofensoras** e **filtro Expedição**: Expedição A = docas 05 a 14, B = 15 a 23, C = 38 a 44.
  Esteira = "Esteiras"; sem doca = "Sem informação".
- **Docas × esteiras** (tabelas de 24/10): os segmentos da tabela regional (linhas 6 e 5 do DWS) mostram **"Esteira" + o número**
  da tabela, por exemplo GRU,404-04 → **Esteira 20**, DC S-MOO 02-SP → **Esteira 11/12**, NOD → Esteira 17/18.
  - O **DC SSZ-SP continua doca** (DOCA 08/09).
  - Pela mesma tabela: DC TBT-SP na **DOCA 23** (era 14), DC GRU-SP na 44 (com SP 395-05/06/07), SBN na 08.
  - Vale desde 24/10, pelo dia da remessa; os dias antes continuam com as docas da época.

**Envio Errado:** saiu **Docas por turno**; entraram o gráfico **Expedições ofensoras** e o **filtro Expedição** (docas pela
próxima parada, com as esteiras da Last Mile).

**Triagem Errada**
- Lote sem numeração aparece como **VOLUMOSOS** (antes "Sem informação"), na tela e no relatório.
- Docas e esteiras pela mesma tabela de 24/10. Por exemplo, a base destino F S-MGUE-SP → Esteira 20.

**Falta de Bipagem no Recebimento**
- Saíram **Logins mais ofensores** e **Destinos ofensores (próxima parada)**.
- "Segmentos ofensores" virou **dois gráficos**:
  - **linha troncal**: 1º segmento, as siglas GO, SC, MG, SP…;
  - **linha secundária**: 1º + 2º segmento juntos, por exemplo **GRU,404-04**. São SBN, DC TBT-SP, DC GRU-SP, DC SSZ-SP, MOOCA,
    NOD, VLANA e as esteiras GRU 404-xx.
- O filtro de Segmento virou dois: **Segmentos Principais** (só o 1º segmento) e **Segmentos Secundários** (os dois juntos).
- Os dias já baixados guardavam só o 1º segmento. Na primeira execução da versão nova, os **últimos 31 dias são baixados de novo**
  sozinhos (só a lista, que é pequena). Enquanto isso, a linha sai só pelo 1º segmento.

**Atualizar (painel principal, Node.js):** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_25_NODE.zip` em `C:\`
(Substituir tudo) e abra o `C:\dashmaster\node\iniciar.bat` (ou o atalho). No navegador, **Ctrl+F5**.

## V4.24.3 — Falta de Bipagem na Expedição: dias com mais de 10 mil remessas

Pedido: o painel não mostrava todos os dados, faltavam ~mil. A planilha do JMS de 04/11 tem **10.906** remessas; o painel
mostrava **10.000**.
- **Causa:** a lista do JMS informa no máximo **10.000** no total (limite do JMS) e não entrega além disso. O painel só
  dividia o dia em horários **acima** de 10 mil; com o total travado em exatamente 10.000, baixava 10.000 e marcava o dia como
  completo.
- **Correção:** com a lista no limite (10 mil ou mais), o dia é baixado em **fatias de horário** (2, 4, 8… até 32 partes, cada
  uma abaixo do limite). O tamanho real do dia é conferido pelo **número do resumo** (o mesmo dos cartões). Vale para todos os
  painéis do JMS com lista grande.
- **Dias já baixados:** na primeira execução da versão nova, os dias dos últimos 31 com a lista travada em 10 mil (ou com menos
  remessas que o resumo) são **baixados de novo** sozinhos, só a lista. Leva alguns minutos (fila).
- **Se o JMS não separar por horário** (o painel confere sozinho): o painel grava o que o JMS entrega e
  mostra embaixo da tabela **"O JMS entregou X de Y remessas em DD/MM (limite do JMS)"**, em vez de esconder a diferença. Antes,
  nesse caso, o dia dava erro e ficava com a lista de horas antes.

**Atualizar (painel principal, Node.js):** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_24_3_NODE.zip` em `C:\`
(Substituir tudo) e abra o `C:\dashmaster\node\iniciar.bat` (ou o atalho). No navegador, **Ctrl+F5**. Em uns 10 a 20 minutos
(fila), confira 04/11 na Falta de Bipagem na Expedição: a tabela deve mostrar **10.906 remessas**, igual à planilha.

## V4.24.2 — Rotas de 10/11: PA MRB, TO PMW, RO PVH e AC RBR de volta ao SP BRE

Aviso urgente de 10/11/2026 e a tabela atualizada "Código de alocação de carga das rotas tronco e de distribuição do SP GRU":
**PA MRB, TO PMW, RO PVH e AC RBR voltam do DF BSB para o SP BRE** (SP GRU-BRE). O SP GRU-BSB fica só com DF. O resto da
tabela não mudou (CDG no SP GRU-SJM, JPN no SP GRU-CGB, VDC no SP GRU-SJM…).
- **Vale pelo dia da remessa**, como as trocas anteriores: **desde 10/11** TO, MRB, RO e AC (e RBR) vão para o **SP BRE**
  (docas 21/22, Esteira 2); **de 01/11 a 09/11** continuam no **DF BSB** (doca 38, Esteira 3); antes de 01/11, SP BRE.
- Muda em todos os painéis que usam as rotas: **Envio Errado**, **Triagem Errada**, **Falta de Bipagem na Expedição**,
  **Expedição SC → SC** e **SC → DC** (docas, esteiras e "segmento"), todos do **painel principal**. Os painéis de Lotes,
  Produção do Sorter e fluxos não usam as rotas (não precisam atualizar).
- Os dias já baixados mudam sozinhos (as docas e o segmento são calculados na hora de mostrar): não precisa baixar de novo.
- App **Expedição Incorreta 1.9.3:** planilha padrão de rotas com a mesma troca (veja o LEIA-ME do app para atualizar a sua).
- Testes: o da migração V4.8 usava "hoje" e venceu com o calendário (só olha 31 dias); agora fixa o relógio em 20/10/2026.

**Atualizar (painel principal, Node.js):** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_24_2_NODE.zip` em `C:\`
(Substituir tudo) e abra o `C:\dashmaster\node\iniciar.bat` (ou o atalho). No navegador, **Ctrl+F5**.
**Atalho que não abre:** confira se o atalho aponta para a pasta certa (`"C:\dashmaster\node\node.exe" "C:\dashmaster\node\server.js"`
só funciona com o `node.exe` dentro de `C:\dashmaster\node`; com o Node.js instalado, use o `iniciar.bat`), se o Windows
bloqueou o arquivo (botão direito → Propriedades → **Desbloquear**) e se o painel já não está aberto em outra janela ("porta 3000
já está em uso"). O `iniciar.bat` mostra o motivo na janela preta.

## V4.24.1 — Nuvem (Oracle): principal, Lotes e Monitor de Recebimento no mesmo servidor

Pedido: não depender do computador ligado. Os painéis do JMS podem ficar num servidor grátis da Oracle, ligado 24 h.
- **`node/instalar-oracle.sh`:** um serviço por painel, com o nome da pasta (`dashmaster` = principal, `dashmaster-lotes` =
  Lotes). Antes, instalar o Lotes no mesmo servidor trocava o serviço do principal e usava a porta 3000 dele; agora o Lotes
  fica na 3400 (`padrao.json` do pacote).
- **`node/link-publico.sh`:** usa a porta do link e o caminho do `config.json`, como o `link-publico.bat`: principal na 443,
  Lotes na 10000 (`https://NOME.ts.net:10000`).
- **Monitor de Recebimento** (pacote próprio, 1.4): `instalar-nuvem.sh` e `link-publico.sh`, link na **8443** e o mesmo
  AuthToken do principal do servidor.
- **A Produção do Sorter e o bot do Feishu não vão para a nuvem:** o site do sorter (10.1.166.9) só abre na rede da base.
- Passo a passo: **`node/ORACLE_CLOUD.md`** (seção 6b: Lotes e Monitor no mesmo servidor).

**No Windows não muda nada** (só os arquivos `.sh` e o guia da nuvem). Pacotes: `JT_DASHMASTER_V4_24_1_NODE.zip` e
`JT_DASHMASTER_V4_24_1_LOTES_NODE.zip`.

## V4.24.0 — Painel principal: meta da Triagem Errada (≤ 0,50%) e gráficos lado a lado

- **Triagem Errada:** na meta com a taxa **menor ou igual a 0,50%** — 0,50% está na meta. A comparação usa as 2 casas da tela
  (0,504% aparece e conta como 0,50%). O selo mostra "Meta ≤ 0,50%" e o texto do Maomao diz "até 0,50%".
- **Gráficos lado a lado:** no painel principal, os gráficos ficam **dois por linha** em telas largas (a partir de 1200 px);
  a Evolução diária continua na linha inteira, e com número ímpar de gráficos o último ocupa a linha. Em tela menor (notebook
  pequeno, celular), um por linha. Os painéis separados (Lotes e Produção do Sorter) continuam com um gráfico por linha.

**Atualizar (painel principal, Node.js):** feche a janela preta do painel principal, extraia o `JT_DASHMASTER_V4_24_NODE.zip` em
`C:\` (Substituir), abra o `iniciar.bat` e aperte **Ctrl+F5** no navegador. (Apps Script: `JT_DASHMASTER_V4_24_PRINCIPAL.zip`.)

## V4.23.9 — Bot do Feishu em mais de um grupo

Pedido "adicionar o bot em outro grupo que mostre os mesmos valores": no Feishu, cada grupo tem o seu bot e o seu webhook; o painel
agora manda **a mesma mensagem para até 5 grupos**.
- Em Configurações → **Bot do Feishu**, escolha **Grupo 2** (3, 4, 5), cole o webhook do bot desse grupo (e o segredo, se ligou a
  assinatura) e clique em **Salvar e mandar um teste** — o teste vai só para esse grupo. **Desligar o bot deste grupo** apaga só
  o dele. O Grupo 1 continua sendo o de antes (`FEISHU_WEBHOOK`); os outros ficam em `FEISHU_WEBHOOK_2`… e `FEISHU_SEGREDO_2`…
- De hora em hora, todos os grupos recebem o mesmo cartão. Se um grupo falhar, a nova tentativa manda só para ele (o grupo que já
  recebeu não recebe de novo). `testarFeishu` sem parâmetro de grupo manda para todos.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_9_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`.

## V4.23.8 — Bot do Feishu: período sem produção = zerado

Pedido: "quando o sorter não produzir nada, deixar zerado; quando não houver dados no período, mostrar zerado — ele está mostrando
dados de período anterior mesmo quando um dos sorters não produziu". A V4.23.4 misturava a hora com números acumulados do dia
(total, turnos e balanças desde 00:00), então um sorter parado continuava aparecendo com números de antes.
- Cada cartão mostra **só a hora que fechou**, exatamente como o site mostra essa janela (ex.: 16:00 às 16:59, "no group by"),
  **sorter por sorter**: sorter parado = **0** ("Sorter A 1.035 · Sorter B 0"); balança parada na hora = 0.
- Hora sem produção: "😴 Sem produção nesta hora", tudo zerado; a lista de balanças de um sorter parado vira uma linha com 0.
- Sem busca em outra consulta: o bot não usa mais números de outro período (a "consulta por hora" da V4.23.6/7 saiu).
- Hora zerada espera só até o minuto 15 (`FEISHU_ESPERA`) caso o site ainda feche a hora; depois sai com 0.
- No fim de cada turno (14h, 22h e 06h), o total do turno. `testarFeishu` com o parâmetro `16` manda a hora das 16:00 às 16:59.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_8_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`.

## V4.23.7 — Bot do Feishu: hora com linha zerada

Print do usuário (17:11): o cartão das 16h–17h veio com tudo 0, mas com a lista das balanças — o site respondeu a janela de uma
hora com **uma linha zerada** (nulos), não com "nenhuma linha", e a V4.23.6 só usava a consulta por hora quando não vinha linha.
- Agora a consulta por hora entra sempre que a janela vem **zerada** (totais, balanças e fechamento do turno).
- Hora ainda vazia: o bot espera e tenta de 5 em 5 minutos até o minuto **55** (`FEISHU_ESPERA`); se sair zerado, o cartão diz
  "O site do sorter não tinha números para esta hora".
- `testarFeishu` com o parâmetro `16` mostra em `oQueOSiteRespondeu`, para cada sorter: `totaisDaJanela`,
  `totaisPelaConsultaPorHora`, `horasComDadosNoSite` (ex.: "0h até 15h" = o site ainda não tem as 16h) e `totalDoDiaNoSite`.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_7_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`.

## V4.23.6 — Bot do Feishu: hora com zero (16h–17h)

Print do usuário: o cartão das 16h–17h chegou com tudo **0** e sem nenhuma balança — o site devolveu **nenhuma linha** para a
janela de uma hora (16:00 às 16:59), nos dois sorters.
- **Sem linha na janela:** os números da hora vêm da consulta por hora (a mesma dos gráficos "por hora" do painel): Sort total,
  Valid total, No Sort Code e as balanças da hora; o fechamento do turno, somando as horas do turno.
- **Hora ainda vazia** (o site pode demorar alguns minutos para fechar a hora): o bot espera e tenta de 5 em 5 minutos até o
  minuto 30; depois manda como estiver (sorter parado = zero).
- **Mandar uma hora escolhida:** Configurações → Executar função → `testarFeishu` com o parâmetro `16` (16:00 às 16:59 de hoje)
  ou `2026-11-04 16`. O resultado mostra `oQueOSiteRespondeu` (linhas da janela e o número da consulta por hora) — mande um print
  dele se algo não bater.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_6_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`.

## V4.23.5 — Bot do Feishu: os dados de cada hora

Pedido "tem que mandar em 1 hora, 1 hora: das 01h até 02h, os dados desse período; das 12h às 13h, desse período": cada cartão
traz **só os números da hora que fechou**, pedidos ao site do sorter para essa janela (ex.: às 13:05, de 12:00:00 a 12:59:59,
"no group by", Induction All, By Layer All — os mesmos filtros dos prints):
- ⏱️ Sort total da hora (Sorter A + B e cada um), ✅ Valid total e ❌ No Sort Code (com %), e o turno da hora;
- 🏆 as 3 balanças que mais e 🐢 as 3 que menos processaram **na hora**, e 📋 todas as balanças de cada sorter na hora
  (sem produção = 0 ⚠️);
- 🏁 **no fim de cada turno** (cartões das 13h–14h, 21h–22h e 05h–06h): o total do turno que fechou (T1 06h–14h, T2 14h–22h,
  T3 22h–06h, que começa no dia anterior).

Sem acesso ao sorter (computador fora da rede da base), o grupo recebe **um aviso só** em vez de cartões com zero; quando o acesso
volta, o cartão seguinte diz "O acesso ao sorter voltou".

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_5_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. Para ver na hora: Configurações → Bot do Feishu → **Salvar e mandar um teste**.

## V4.23.4 — Bot do Feishu: cartão com emojis e "Balança" em chinês

Pedido "deixar as mensagens do bot mais bonitas, com emojis; colocar em chinês a palavra Balança": o cartão ganhou emojis
(📊 título, ⏱️ hora, 📦 volumes, 📈 total do dia, 🌅🌇🌙 turnos, 🥇🥈🥉 as que mais processaram, 🔻 as que menos, 📋 todas as
balanças, ⚠️ balança parada) e cada balança aparece também em chinês: "Balança 07 / 供包台07".

- **Figurinhas/imagens:** o bot personalizado (webhook) do Feishu não manda imagem — para isso o Feishu exige subir a imagem por
  um app da empresa (app_id e segredo do app). Os emojis funcionam.
- **Foto do bot (ex.: MAOMAO):** é escolhida no próprio Feishu, ao adicionar o bot no grupo (nome, descrição e foto). Se o bot já
  existe e o Feishu não deixar trocar a foto, remova e adicione de novo com a foto — o webhook muda: cole o novo em Configurações.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_4_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. Para ver o cartão novo: Configurações → Bot do Feishu → **Salvar e mandar um teste**.

## V4.23.3 — Produção do Sorter: Evolução diária com os filtros

Pedido "quando trocar os filtros, o gráfico de Evolução Diária deve mostrar os resultados desse filtro": sem filtro, o gráfico
continua com o número oficial do sorter de cada dia; **com filtro** (Sorter, Turno, Horário), cada coluna é o Sort total do dia
com o filtro — e com o filtro de **Balança**, a quantidade alimentada na(s) balança(s) ("Evolução diária · quantidade
alimentada"). O texto embaixo do título diz "Com os filtros". Os cartões Dia escolhido / Maior / Menor / Média acompanham.
Dias sem a lista baixada ficam sem coluna. (Servidor: `getDailySeries`.)

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_3_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e aperte **Ctrl+F5** no navegador.

## V4.23.2 — Bot do Feishu: todas as balanças

Pedido "o bot mostre todos os dados das balanças": depois das 3 que mais e das 3 que menos processaram, o cartão do Feishu traz
**todas as balanças de cada sorter** (Sorter A e Sorter B), com a quantidade alimentada no dia e o total do sorter, em duas
colunas. Balança que não alimentou nada no dia aparece com **0 ⚠️**.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_2_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. O webhook do bot continua salvo. Para ver na hora: Configurações → Bot do Feishu →
**Salvar e mandar um teste** (sem colar nada de novo).

## V4.23.1 — Produção do Sorter: sem a "Tabela de remessas"

Pedido "Eliminar Tabela de remessas": a Produção do Sorter não mostra mais a tabela de remessas no fim do painel (Config.gs →
`hideDetailTable`). As tabelas por horário, por balança e os Dados gerais continuam. Os outros painéis não mudam.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_1_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e aperte **Ctrl+F5** no navegador.

## V4.23.0 — Produção do Sorter: bot do Feishu (resumo de hora em hora no grupo)

De hora em hora (no minuto 5), o painel da Produção do Sorter atualiza o dia no sorter e manda no grupo do Feishu um cartão com:
- **Produção da hora que fechou** (Sort total, Sorter A + B, e cada sorter) e o **total do dia até agora**;
- **Produção por turno** no dia (T1 06h–14h, T2 14h–22h, T3 22h–06h);
- **As 3 balanças que mais processaram** e **as 3 que menos processaram** no dia (quantidade alimentada; sorter + balança —
  a Balança 19 do A é outra máquina que a do B; balanças sem produção no dia não entram).

Os números são os mesmos do painel. Se o sorter não responder, a mensagem sai com os números da última atualização e um aviso.

**Ligar:**
1. No grupo do Feishu: Configurações do grupo → **Bots** → **Adicionar bot** → **Bot personalizado**. Copie o endereço do webhook
   (`https://open.feishu.cn/open-apis/bot/v2/hook/…`). Em segurança, pode ligar a **Assinatura** (copie o segredo) ou colocar a
   palavra-chave **Sorter**.
2. Em `http://localhost:3500/config`, seção **Bot do Feishu**: cole o webhook (e o segredo, se ligou a assinatura) e clique em
   **Salvar e mandar um teste**. A mensagem chega no grupo na hora.
3. Pronto: depois disso, uma mensagem por hora, enquanto o painel estiver ligado. **Desligar o bot** apaga o webhook.

O webhook e o segredo ficam só neste computador (Propriedades `FEISHU_WEBHOOK` e `FEISHU_SEGREDO`, escondidas na tela). Outro
minuto: Propriedade `FEISHU_MINUTO` (padrão 5). O computador precisa de internet para falar com o Feishu.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_23_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`.

## V4.22.13 — Produção do Sorter: filtros, cartões e gráficos com os mesmos números

"Os valores do filtro não batem com os gráficos":
- **Mesmo momento:** os cartões vêm do resumo do dia e os filtros/gráficos, da lista do dia. A lista só era refeita se a anterior
  tivesse mais de 1 h — na prática ficava até 2 h atrás dos cartões. Agora ela é refeita junto com o resumo (sempre que o número
  do sorter muda): cartões, filtros e gráficos do mesmo momento. (Com `ATUALIZACAO_MIN` = 5 em Configurações → Propriedades,
  tudo passa a atualizar a cada 5 minutos.)
- **Filtro de balança:** com ele, as listas dos outros filtros (Sorter, Turno, Horário) contam a quantidade alimentada, como os
  gráficos e o cartão vermelho (antes contavam o Sort total do sorter inteiro).
- Sem filtro: a soma da lista de sorters = o cartão vermelho (Sort total).

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_13_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e aperte **Ctrl+F5** no navegador. Para ver na hora, clique em **Atualizar** no painel.

## V4.22.12 — Produção do Sorter: filtro de balança muda cartão e gráficos

"Quando troco os filtros, os cartões e gráficos ficam fixos": os filtros **Sorter**, **Turno** e **Horário** já mudavam tudo, mas o
filtro **Balança** só mudava o Top 10 e a tabela por balança — o site do sorter só separa por balança a quantidade alimentada
(tela "feeder feed quantity"); Sort total, Valid total, No Sort Code, motivos e andares vêm só do sorter inteiro.

- Com o filtro de balança, o **cartão vermelho** mostra o que foi **alimentado na(s) balança(s)** escolhida(s) (com o oficial do
  sorter embaixo), e os gráficos **por hora**, **por turno** e **por sorter** mostram a quantidade alimentada.
- Um aviso embaixo dos filtros diz o que muda e o que continua do sorter inteiro; os cartões que não mudam dizem "Sorter inteiro".
- Inclui a V4.22.11 (o número ao lado de cada opção do filtro é o Sort total, não 1 milhão).

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_12_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. No navegador, aperte **Ctrl+F5**.

## V4.22.11 — Produção do Sorter: número do filtro (1 milhão)

Na lista do filtro **Sorter** aparecia "Sorter B 1.122.969": o número ao lado de cada opção somava todos os números da tela juntos
(Sort total + Valid total + andares + balanças…), e o mesmo volume entrava umas 4 vezes. Agora ele é o **Sort total** do período
(Sorter, Turno e Horário); no filtro **Balança**, a quantidade alimentada. Só o número da lista mudou: cartões, gráficos e o filtro
em si já estavam certos. Não precisa baixar os dias de novo.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_11_SORTER_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. No navegador, aperte **Ctrl+F5**.

## V4.22.10 — Produção do Sorter: números com os filtros dos prints

Os prints e as respostas enviados (GRU-B) mostraram como o site entrega os números: `start` 00:00 → `end` 23:59, **time group by
= no group by**, **Induction No. = All**, **By Layer = All**. A tela "feeder feed quantity" assim devolve uma linha só
(`2026-11-04 00:00~2026-11-04 23:59`) com a quantidade de cada balança (`total_1` … `total_36`).

- **Total do dia = o da tela:** o painel pede o `summary.data` e a tela das balanças com esses mesmos filtros (o mesmo pedido do
  navegador: data como `2026-11-4`, `page=1&limit=10`, `group=0`). Os cartões (Sort total, Valid total, No Sort Code…) e a
  quantidade de cada balança são esses números.
- **Por hora:** a consulta por hora (`group=60`) só divide o dia em horas, para os gráficos por hora e por turno. O que ela não
  tiver fica sem turno e horário ("N/A"); se ela não responder, as balanças aparecem com o total do dia.
- O horário `00:00~23:59` (o dia inteiro) não vai mais para a hora 0.
- O teste em **Configurações → Salvar e testar o sorter** mostra, em cada sorter, `hoje.sortTotal` (o número da tela, para
  comparar com o print), `hoje.somaDasHoras` e `telaBalancas` (linhas, horário, colunas e se veio por hora).
- Os dias já baixados são baixados de novo (uma vez).

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_10_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e clique em **Salvar e testar o sorter** em `http://localhost:3500/config`.

## V4.22.9 — Produção do Sorter: balanças vazias

O painel não mostrava os valores das balanças. A leitura da tela "feeder feed quantity" só aceitava o horário como
`2026-11-04 07:00`. Em outro formato (ex.: `2026-11-4 7:00`, sem o zero, como o site escreve as datas), cada linha era
descartada sem aviso.

- Agora ela aceita `2026-11-4 7:00`, `11-4 7:00` e `07:00`, e ignora a linha "Total" da tabela.
- Se o horário vier num formato desconhecido, as balanças não somem mais: com 24 linhas, vale a ordem das linhas como a hora;
  senão, a quantidade do dia inteiro (sem turno e horário). O LOG avisa e mostra um exemplo do horário.
- O teste em **Configurações → Salvar e testar o sorter** mostra, em cada sorter, o que essa tela devolveu (`telaBalancas`:
  linhas, exemplo de horário, colunas de balança e como as horas foram lidas), além de quantas balanças e quanto alimentaram hoje.
- Os dias já baixados são baixados de novo (uma vez).

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_9_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e clique em **Salvar e testar o sorter** em `http://localhost:3500/config`.

## V4.22.8 — Produção do Sorter: balanças pela tela "feeder feed quantity"

O HTML enviado mostrou de onde o site tira os números de cada balança: a tela **"feeder feed quantity"** (`/statis/outlets`).
Ela busca no mesmo endereço (pedido AJAX com `start`, `end` e `group`) e devolve, por horário, uma coluna por balança
(`total_1` … `total_36`), para o sorter escolhido na sessão. A consulta de totais (`summary.data`) não serve para balança: com
`inductionno` 1…40, ela devolvia o total do sorter inteiro.

- Os totais (Sort total, Valid total, No Sort Code, motivos e andares) continuam vindo da consulta de totais, **sem balança**.
- A quantidade de cada balança vira a lista **Alimentação**, com uma consulta por sorter por dia (antes eram 40).
- **Gráfico** "Top 10 balanças · quantidade alimentada" e **tabela nova** "Quantidade alimentada por balança", com todas as
  balanças e o Total. A tabela por horário ganhou a coluna Alimentação.
- O site não dá o No Sort Code por balança: o gráfico "Top 10 balanças · No Sort Code" saiu.
- O filtro **Balança** vale só para a quantidade alimentada. Os totais do sorter não mudam com ele.
- Se a tela "feeder feed quantity" não responder, o dia fica com os totais (aviso no LOG).
- **Uma vez:** os dias já baixados são baixados de novo. O teste em Configurações mostra, para cada sorter, quantas balanças e
  quanto alimentaram hoje.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_8_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e, em `http://localhost:3500/config`, clique em **Salvar e testar o sorter**.

## V4.22.7 — Produção do Sorter: balanças somadas 40 vezes e A/B conferidos (PDF "ALTERAÇÃO NO DASH SORTER")

**O que estava errado:**
- As 40 balanças vinham com o mesmo número (505.017 de Sort total e 92 de No Sort Code). O site devolve o **total do sorter
  inteiro** quando o número da balança não vale para ele, e o painel perguntava as balanças "1 a 40". Cada uma vinha com o total,
  e o painel somava 40 vezes (20.200.680 = 40 × 505.017). Isso afetava os gráficos de balança, o "Produção por sorter" e a
  tabela; os cartões (número oficial) estavam certos.
- O Sorter B era lido sem escolher (o que o site mostra numa sessão nova). Se o padrão do site fosse outro, A e B se misturavam.

**O que mudou:**
- **Balanças:** se duas ou mais balanças vierem iguais ao total, o painel não soma nada por balança. Ele procura a lista certa no
  `<select>` "Induction No./区" da tela de estatística do site (`/statis/...`) e lê de novo com ela (fica em
  `SORTER_BALANCAS_SITE`). Se não achar, guarda só o total (balança "N/A"), avisa no LOG e os gráficos de balança ficam vazios até
  a lista certa (Propriedade `SORTER_BALANCAS`, os valores do "Induction No./区").
- **A e B:** a descoberta grava a troca dos dois: A = `selecteddb=DB2` e B = `selecteddb=DB1`. Cada sessão escolhe o seu
  sorter de propósito, e o painel confere pelo título da página do site ("(A套)" / "(B套)"). Se uma sessão mostrar o outro sorter,
  vale o que o site mostra (aviso no LOG); se as duas mostrarem o mesmo, o dia não é gravado.
- **Uma vez:** os dias já baixados entram na fila de novo, e a troca antiga (só a do A) é descoberta de novo com a do B.
- O teste em Configurações mostra, para cada sorter, a página "(A套)" / "(B套)" e de onde vem a lista de balanças.

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_7_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e, em `http://localhost:3500/config`, clique em **Salvar e testar o sorter**. Os dias antigos
são refeitos sozinhos pela fila.

## V4.22.6 — link-publico.bat numa janela só

Na V4.22.4, o `link-publico.bat` abria uma segunda janela e a primeira piscava e fechava. Parecia que tinha fechado sozinho.
Agora ele roda numa janela só, que fica aberta até você fechar no X. Sem o `node\lib\link.js` (pacote antigo), ele liga o link
sem a conferência de porta, sem mostrar erro.

**Atalho na Área de Trabalho:** aponte para o `link-publico.bat` do painel, e não para o `tailscale.exe`. O `tailscale.exe`
aberto direto sempre fecha na hora, porque é um comando, sem janela. Para criar o atalho: botão direito no `link-publico.bat` →
**Enviar para** → **Área de trabalho (criar atalho)**. Depois renomeie (ex.: "Link Sorter").

## V4.22.5 — Uma porta do link para cada painel

Pedido: "porta diferente para cada dash". O Funnel do Tailscale só aceita **3 portas** no link público (443, 8443 e 10000).
Então fica assim:

| Painel | Porta no computador | Link do Tailscale |
|---|---|---|
| Principal | 3000 | `https://NOME.ts.net` (443) |
| Produção do Sorter | 3500 | `https://NOME.ts.net:8443` |
| Lotes/Sacas | 3400 | `https://NOME.ts.net:10000` |

- Quem instalou antes (Lotes em `/lotes`, Sorter em `/sorter`): o `link-publico.bat` troca sozinho o `config.json` para a
  porta nova, uma vez só (`"linkVersao": 2`), liga o link novo e desliga o `/lotes` / `/sorter` antigo do mesmo painel.
- **Antes de ligar**, o `link-publico.bat` confere se a porta do link já leva para **outro** painel deste computador. Se levar,
  ele avisa qual e pergunta se é para trocar (S/N), em vez de derrubar o outro sem avisar.
- A **Expedição Incorreta** também usa a 8443. Se ela estiver no mesmo computador do Sorter, não sobra porta: deixe o Sorter
  num caminho do link principal (no `config.json` do Sorter: `"portaLink": 443` e `"caminho": "/sorter"`).
- O `link-publico.bat` usa o Node.js (`node\lib\link.js`) para isso; sem o Node.js, ele liga o link como antes, sem conferir.
- **Atualizar** (painel principal): entre 0h e 6h, o botão não atualizava o dia de ontem dos painéis que se atualizam a cada
  poucas horas (Criação de Lotes). Agora atualiza.

**Atualizar:** em cada painel (Lotes e Sorter), feche a janela preta, extraia o ZIP novo em `C:\` (Substituir), dê dois cliques
no `link-publico.bat` e depois abra o `iniciar.bat`. No principal, só troque o `link-publico.bat` (e a pasta `node\lib`).

## V4.22.4 — link-publico.bat não some mais

Com dois cliques, o `link-publico.bat` fechava antes de dar para ler a mensagem. Agora ele se abre de novo numa janela
`cmd /k`, que fica aberta mesmo se o Windows parar o arquivo no meio. No fim, a janela continua aberta: feche no X depois de ler.

**Vários painéis no mesmo computador e no mesmo link do Tailscale** (na V4.22.5 cada um passou a ter a sua porta do link):
- Cada painel tem a **sua porta** no computador: principal 3000, Lotes 3400, Sorter 3500.
- Dois painéis **na mesma porta do link e sem caminho** (ex.: os dois em `:10000`) dão errado: o último `link-publico.bat` que
  rodar fica com o link, e o outro some.
- Para ver o que está ligado: `"C:\Program Files\Tailscale\tailscale.exe" funnel status`. Para desligar um link antigo na
  10000: `"C:\Program Files\Tailscale\tailscale.exe" funnel --https=10000 off`.

**Atualizar:** troque o `link-publico.bat` da pasta `node` de cada painel pelo novo (é o mesmo arquivo nos três).

## V4.22.3 — Produção do Sorter: o pedido exato da troca (selecteddb)

O HTML da janela "device choose" (`/dbselectview?from=top`) mostrou o pedido que o site faz:
- `<form method="post" action="http://10.1.166.9/dbselect">`, com um botão por sorter (`data-connectionname` DB1 = B, DB2 = A), o
  campo oculto vazio `selecteddb` e o `_token`;
- o clique copia o DB do botão para o `selecteddb` e manda `$.ajax` **POST /dbselect** com `{_token, selecteddb}`. Resposta
  `code` 1 (ou -1) = trocou, e a página vai para `/home`.

A descoberta agora lê isso direto do formulário e do script:
- o campo oculto vazio recebe o valor do botão;
- o mesmo pedido no formulário e no `$.ajax` vira um só;
- ela lê `$.ajax` longos e não confunde `dataType` com o método.

A troca do Sorter A fica `{"metodo": "POST", "caminho": "/dbselect", "corpo": "selecteddb=DB2", "pagina": "/dbselectview?from=top"}`.
O `_token` é sempre o da sessão, lido da janela na hora. O teste em Configurações mostra o título da página de cada sorter
("(B套)" / "(A套)").

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_3_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e, em `http://localhost:3500/config`, clique em **Salvar e testar o sorter**.

## V4.22.2 — Produção do Sorter: a troca do Sorter A como o site faz de verdade

O HTML do site mostrou como ele troca de sorter:
- "switch device" abre uma janela à parte: `xadmin.open('device choose', 'http://10.1.166.9/dbselectview?from=top', 500, 350)`;
- nela há um botão por sorter: `<input value="Cross-belt GRU-A" type="button" lay-filter="login" data-connectionname="DB2">` (o B é o
  `DB1`). O site troca a **conexão** (o banco do sorter A ou do B), e a página passa a mostrar "巴西GRU分拣机(A套)" no título.

A descoberta da V4.22.1 não abria essa janela e não lia o `data-connectionname`. Agora ela:
- abre as janelas chamadas por `xadmin.open` / `layer.open` / iframe (só janelas e links, nunca o endereço de um pedido);
- lê o valor do botão (`connectionname=DB2`) e os campos fixos do pedido;
- testa primeiro os pedidos que usam esse campo, inclusive `/login`. Se o código do clique não estiver em nenhum arquivo que o
  painel lê, testa o endereço da janela sem o "view" (`/dbselect`);
- no relatório, mostra o título da página depois da troca (deve aparecer "(A套)").

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_2_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e, em `http://localhost:3500/config`, clique em **Salvar e testar o sorter**.

## V4.22.1 — Produção do Sorter: o Sorter A é descoberto sozinho

A captura do DevTools mostrou as consultas do Sorter A, mas nenhum pedido de troca. Agora o painel **descobre sozinho** como o
site escolhe o sorter:
- abre a página `/home` e os arquivos `.js` do próprio site que ela carrega (sem as bibliotecas, como jQuery e layui);
- acha a opção "GRU-A" (valor da lista, data-id, onclick, link ou script), os pedidos que o código faz e os cookies que ele grava;
- testa cada jeito numa sessão nova e compara o Sort total dos últimos 7 dias com o do sorter padrão. Tem que mudar, e não pode
  mudar o site para todo mundo (se mudar, o painel não usa e volta o site para o B);
- grava o que funcionou em `SORTER_TROCA_A` (com `"auto": true`). Se um dia parar de valer, ele esquece e descobre de novo.

Isso roda sozinho uma vez por dia enquanto falta a troca, e na hora em **Configurações → Salvar e testar o sorter**. O teste
mostra o relatório "descoberta", só com nomes e números (nunca token nem valor de cookie da sessão).

**Atualizar:** feche a janela preta da Produção do Sorter, extraia o `JT_DASHMASTER_V4_22_1_SORTER_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e, em `http://localhost:3500/config`, clique em **Salvar e testar o sorter**.

## V4.22.0 — Produção do Sorter, no esquema do principal (painel separado)

Painel novo e **separado** do principal: **Produção do Sorter**. Ele lê o monitor do sorter da base (`http://10.1.166.9`, tela
"summary statistics of sorter operation") e **salva cada dia** no banco do computador, como o principal faz com o JMS.

**Como funciona:**
- Mesmo visual do principal: cartões, gráficos, filtros, tabela, Data inicial, Baixar histórico e atualização de hora em hora.
- Cada hora de cada balança (Induction No.) de cada sorter (A e B) vira uma linha por número da tela: Sort total, Valid total,
  Anormais, cada motivo (No Sort Code, No plan, Chute, Intercept, No Read, Multi, Outros) e cada andar (Layer1/2/3).
- **Cartões:** Total produzido, Deu certo e %, Não deu certo (No Sort Code) e %, Anormais, dia anterior e um cartão por turno.
- **Gráficos:** evolução diária, evolução por hora (24 h em ordem), No Sort Code por hora, turnos, por sorter, top 10 balanças
  (Sort total e No Sort Code), motivos de falha e andares.
- **Filtros:** Sorter, Balança, Turno e Horário.
- **Tabela por horário** igual à da tela do sorter, com o Total no fim.

**Onde roda:**
- Só na versão Node.js, num computador **dentro da rede da base**. O Google (Apps Script) não enxerga a rede interna, por isso o
  `Sorter.gs` não vai nos pacotes do Apps Script.
- Pacote próprio: `JT_DASHMASTER_V4_22_SORTER_NODE.zip`, pasta `C:\dashmaster-sorter`, porta **3500**.
- Link do Tailscale: o mesmo endereço do principal com **/sorter** no fim.
- Não pede AuthToken do JMS: a tela Configurações mostra **Sorter da base** (endereço e troca do Sorter A) no lugar dele.
- Nunca aparece no painel principal, nem com `PAINEIS_FORA`.

**Sorter A e B:** o site mostra um sorter por sessão. O B é o que o site mostra sem trocar. O A precisa do pedido de troca
(`SORTER_TROCA_A`), o mesmo que o Painel do Sorter (porta 3100) usa; o `_token` é sempre o da sessão. Se os dois vierem com os
mesmos números, o dia não é gravado e o erro explica (a troca não trocou nada). Diagnóstico: `diagnosticarSorter`.

**Instalar:** passo a passo no `LEIA_SORTER.md` do ZIP.

**Painel principal e Lotes:** nada muda (só a versão).

## V4.21.6 — Turnos que enviaram errado as sacas ecológicas (painel de Lotes)

Gráfico novo no painel de Lotes/Sacas, logo depois de "Sacas ecológicas enviadas incorretamente": **Turnos que enviaram
sacas ecológicas incorretamente**. São as mesmas sacas daquele gráfico (ecológicas com destino fora da lista do comunicado
"Envio de sacas vermelhas com chip"), contadas pelo turno do tempo de ensacamento. T1, T2 e T3 aparecem sempre, na ordem
(turno sem erro fica com 0). Sacas sem destino e sacas não ecológicas não contam. Funciona com os filtros e em período grande.

**Atualizar:** feche a janela preta do painel de Lotes, extraia o `JT_DASHMASTER_V4_21_6_LOTES_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. Os dados, a senha e o link `/lotes` continuam.

## V4.21.5 — Link do painel de Lotes igual ao do principal (/lotes)

O painel de Lotes/Sacas sai da porta 10000 e passa para o mesmo endereço do principal, com **/lotes** no fim:
`https://NOME-DO-COMPUTADOR.xxxx.ts.net/lotes`. O `link-publico.bat` do pacote de Lotes liga o Funnel na porta 443 só no
caminho `/lotes` (`--set-path=/lotes`), sem mexer no link do principal (a raiz do mesmo endereço).
- O servidor de Lotes atende com e sem o `/lotes` no pedido. Neste computador continua em `http://localhost:3400`.
- A senha do painel de Lotes usa um cookie próprio, para não sair do principal quando entra no de Lotes (e vice-versa).
- Novo no `config.json`: `"caminho"` (ex.: `"/lotes"`). Vazio = painel na raiz do link, como o principal.

**Atualizar (quem usava o link com :10000):**
1. Desligue o link antigo: `"C:\Program Files\Tailscale\tailscale.exe" funnel --https=10000 off`
2. Feche a janela preta do painel de Lotes, extraia o `JT_DASHMASTER_V4_21_5_LOTES_NODE.zip` em `C:\` (Substituir) e abra
   o `iniciar.bat`. Ele troca sozinho no `config.json`: `"caminho": "/lotes"`, `"portaLink": 443` e o `"linkPublico"`
   sem o `:10000`.
3. Dois cliques no `link-publico.bat`. Link novo: `https://NOME-DO-COMPUTADOR.xxxx.ts.net/lotes`.

## V4.21.4 — Criação de Lotes com os cabeçalhos da tela do JMS

O print do DevTools (tela "Estatística de Criação Recorrente de Eco Bag") mostrou os cabeçalhos que o JMS espera. O painel
agora manda os mesmos:
- **Routename:** `CirculationBagReport|crisbiIndex`;
- **Routernamelist:** `智能设备>环保物料>统计报表>循环建包统计` (Dispositivo inteligente > Materiais ecológicos >
  Relatório de estatística > Estatística de criação recorrente). O navegador manda codificado (`%E6%99%BA…`), e o painel
  também.

A variante aprendida na V4.21.3, se houver, é esquecida uma vez. Se o JMS recusar a lista, o painel testa sozinho a variante só
com o Routename.

**Atualizar:** feche a janela preta do painel de Lotes, extraia o `JT_DASHMASTER_V4_21_4_LOTES_NODE.zip` em `C:\`
(Substituir), abra o `iniciar.bat` e clique em **Atualizar**. A porta (3400), a senha, o link e os dados continuam.

## V4.21.3 — Criação de Lotes: "HTTP 403: sem permissão no JMS"

**O que aparecia:** "Não foi possível atualizar: HTTP 403: sem permissão no JMS (Criação de Lotes)".

**Por quê:** o JMS confere o cabeçalho **Routename** (o nome da tela). O painel consultava as sacas sem ele.

**Agora:**
- O painel manda **Routename = CirculationBagReport**, o nome da tela "Estatística de Criação Recorrente de Eco Bag"
  (`/app/crisbiIndex/CirculationBagReport`, no PDF das sacas).
- Se o JMS ainda recusar, o painel testa sozinho `CirculationBagReport|crisbiIndex`, sem cabeçalho e os nomes antigos.
  Ele guarda o que funcionar e usa nas próximas consultas. Isso vale também no botão Atualizar.

**Atualizar:** feche a janela preta do painel de Lotes, extraia o `JT_DASHMASTER_V4_21_3_LOTES_NODE.zip` em `C:\`
(Substituir) e abra o `iniciar.bat`. O `config.json` (porta, senha, link) e os dados continuam. Depois clique em **Atualizar**.

**Se continuar o 403**, o nome certo está na tela do JMS:
1. Abra a tela no JMS e aperte F12 → Rede (Network) → Consultar.
2. Clique na linha `sdploopbagBuildbagCount` → Cabeçalhos da solicitação.
3. Copie só os valores de **routename** e **routernamelist**. **Nunca** copie o AuthToken nem o Cookie.
4. Em `C:\dashmaster-lotes\node`, rode:
   `node dashmaster.js propriedade JMS_ROUTENAME_LOTS <valor>` e `node dashmaster.js propriedade JMS_ROUTENAMELIST_LOTS <valor>`.

Outra causa possível: o usuário do AuthToken não tem acesso à tela no JMS. Nesse caso, o navegador também mostra
"sem permissão" ao abrir a tela.

## V4.21.2 — Painel de Lotes/Sacas na porta 3400

**O que acontecia:** "a porta já está sendo usada". A porta 3100 do painel de Lotes é a mesma do painel do **Sorter**.

**Agora:** o painel de Lotes usa a porta **3400** (http://localhost:3400). Portas dos apps no mesmo computador:

| App | Porta |
|---|---|
| Painel principal | 3000 |
| Sorter | 3100 |
| Pesquisa no Rastreamento | 3200 |
| Expedição Incorreta | 3300 |
| **Lotes/Sacas** | **3400** |

O link do Tailscale do painel de Lotes continua na porta **10000** (`https://NOME.xxxx.ts.net:10000`).

**Quem já extraiu o ZIP de Lotes** (o `config.json` já foi criado com a 3100):
1. Feche a janela preta do painel de Lotes.
2. Abra `C:\dashmaster-lotes\node\config.json` no Bloco de Notas, troque `"porta": 3100` por `"porta": 3400` e salve.
3. Dois cliques em `iniciar.bat`.
4. No cmd, rode `"C:\Program Files\Tailscale\tailscale.exe" funnel --https=10000 off`. Depois dê dois cliques em `link-publico.bat`:
   o link :10000 passa a abrir o painel da porta 3400.

## V4.21.1 — Tabela de rotas atualizada: AC RBR no SP GRU-BSB

**Pedido:** "Mudanças nas rotas, mudar o dashboard", com a tabela "Código de alocação de carga das rotas tronco e de
distribuição do SP GRU" atualizada.

- A tabela confirma a V4.19: **SP GRU-BSB = DF, PA MRB, TO PMW, RO PVH e AC RBR**, e o AC saiu do SP GRU-BRE. O painel já
  fazia assim desde 01/11 (o comunicado dizia o mesmo).
- Nova: **AC = RBR** (Rio Branco). A parada escrita **"AC RBR"** (nome da tabela) e o código **RBR** entram na rota DF BSB,
  junto com "DC RBR-AC" e o código AC. Isso vale:
  - no Envio Errado, na Triagem Errada e no SC → SC (doca 38);
  - na Falta de Bipagem na Expedição e no Segmento (base);
  - no SC → DC (Esteira 3).

  Antes de 01/11, o AC continua no SP BRE.
- As outras linhas da tabela são iguais às do painel: nada mais muda.

**Atualizar:** Node.js — extraia o `JT_DASHMASTER_V4_21_1_NODE.zip` em `C:\` (Substituir). Apps Script — troque o `Config.gs`
(ou todos os arquivos do `JT_DASHMASTER_V4_21_1_PRINCIPAL.zip`) e faça uma Nova versão. O painel de Lotes não usa rotas.

## V4.21 — Painel de Lotes/Sacas separado do principal, com link próprio no Tailscale

**Pedido:** "Separar o DASHBOARD DE LOTE/SACA do Dash principal. Quero fazer separadamente e crie um link com tails."

- O **painel principal** não tem mais a Criação de Lotes (menu, Resultados e fila).
- A Criação de Lotes ganhou **pacotes próprios**:

| Pacote | Para quê |
|---|---|
| `JT_DASHMASTER_V4_21_LOTES_NODE.zip` | **Node.js**, no mesmo computador do principal: pasta `C:\dashmaster-lotes`, porta **3400** (V4.21.2), link do Tailscale na porta **10000** |
| `JT_DASHMASTER_V4_21_LOTES.zip` | Apps Script, num projeto novo (de preferência noutra conta Google) |

**Três painéis no mesmo computador, cada um com o seu link:**

| | Pasta | Neste computador | Link do Tailscale |
|---|---|---|---|
| Painel principal | `C:\dashmaster` | http://localhost:3000 | `https://NOME.xxxx.ts.net` (porta 443) |
| Expedição Incorreta | `C:\expedicao_incorreta` | http://localhost:3300 | `https://NOME.xxxx.ts.net:8443` |
| **Lotes/Sacas** | `C:\dashmaster-lotes` | **http://localhost:3400** | **`https://NOME.xxxx.ts.net:10000`** |

O Tailscale Funnel só aceita as portas 443, 8443 e 10000: as três estão em uso.

**Instalar o painel de Lotes (Node.js):**
1. Extraia o `JT_DASHMASTER_V4_21_LOTES_NODE.zip` em `C:\`. Fica a pasta `C:\dashmaster-lotes` (não extraia por cima do
   `C:\dashmaster`).
2. Em `C:\dashmaster-lotes\node`, dois cliques em **iniciar.bat**. A janela preta fica aberta.
3. Abra **http://localhost:3400/config**:
   - cole o AuthToken do JMS;
   - escolha a Data inicial;
   - clique em **Baixar histórico**.
4. Dois cliques em **iniciar-com-windows.bat**. Ele cria o atalho "JT DashMaster Lotes" e não mexe no do principal.
5. Dois cliques em **link-publico.bat**. Ele liga o link `https://NOME.xxxx.ts.net:10000` e não mexe nos outros links.
6. Coloque esse link em `"linkPublico"` no `C:\dashmaster-lotes\node\config.json` e escolha uma `"senha"`. Depois
   reinicie a janela preta.

**Atualizar o painel principal:**
- **Node.js:** extraia o `JT_DASHMASTER_V4_21_NODE.zip` em `C:\` (Substituir).
- **Apps Script:** troque os arquivos pelos do `JT_DASHMASTER_V4_21_PRINCIPAL.zip` e faça uma Nova versão.
- **Se você colocou `PAINEIS_FORA`** nas propriedades, ela vale mais que o pacote. Troque por
  `arrival_flow,send_flow,lot_flow`. No Node.js, na pasta `C:\dashmaster\node`:
  `node dashmaster.js propriedade PAINEIS_FORA arrival_flow,send_flow,lot_flow`.
- Os dados de Lotes já baixados no principal continuam lá (nada é apagado), mas não aparecem mais.

**Novo no Node.js:** `node/padrao.json` (vem no ZIP de Lotes) define a porta do painel e a do link; o `config.json` de quem
instalou vale mais. O `link-publico.bat` lê a porta do link (`portaLink`: 443, 8443 ou 10000).

## V4.20 — Sacas ecológicas por destino (Criação de Lotes) e Deslacre pela Data inicial

### Criação de Lotes: destinos das sacas ecológicas
**Pedido:** tirar o gráfico com os números das sacas e mostrar os destinos que receberam a saca ecológica (vermelha com chip):
os enviados incorretamente e os corretos, pela tabela do comunicado "Envio de sacas vermelhas com chip".

- **Saiu:** o gráfico "Sacas com maior quantidade" (números das sacas). O filtro "Número dos lotes" e a tabela continuam.
- **Novo — Sacas ecológicas enviadas incorretamente:** sacas ecológicas cujo "Destino de desembalagem" **não** está na lista
  do comunicado (top 10).
- **Novo — Destinos que receberam as sacas ecológicas corretamente:** sacas ecológicas para os SCs e DCs da lista (top 10).
- **Lista autorizada** (comunicado de 24/08/2026), em `ECO_BAG_SITES_2026_08_24_` no Config.gs:
  - **31 SCs**, por exemplo SP BRE, MG CGE, BA FEC e PR SJS;
  - **26 DCs**, por exemplo DC MGF-PR, DC JDF-MG, DC VCP, DC CDG-RJ e DC EXT-MG.
- Na comparação dos nomes, maiúsculas, hífens e o "-UF" do fim não contam: "DC VCP-SP" é o "DC VCP" da lista.
- Saca sem destino não entra nos dois gráficos.
- Vale para todo o histórico, sem baixar nada de novo (o destino já está gravado).
- **Para mudar a lista:** edite `ECO_BAG_SITES_2026_08_24_` no Config.gs.

### Deslacre (secundária e troncal): tempo até a Data inicial
**Pedido:** medir do deslacre até o **início** do bipe de recebimento, e não mais até o último.
- Antes: "Data final" do Bipe de descarregamento. Agora: **Data inicial**.
- Sempre a linha "Bipe de descarregamento" do Site de carga e descarga **SP GRU**, pelo código da base e, sem ele, pelo nome.
- Tempo de cada ID = Data inicial − horário de deslacração. Se houver mais de um descarregamento na SP GRU, vale a mediana.
- O tempo mediano, o cartão do ID de maior tempo, os gráficos por turno e o top 10 usam o tempo novo.
- A coluna da tabela passa a ser **"Bipe de recebimento (Data inicial)"**.
- **Dias já baixados:** uma vez, os dias do Deslacre dos últimos 62 entram na fila de novo. Os Registros de carga e
  descarga de cada ID são consultados de novo e o tempo é refeito pela Data inicial. Dias mais antigos que isso ficam
  com o cálculo antigo.

**Atualizar:**
- **Apps Script:** troque todos os arquivos pelos do `JT_DASHMASTER_V4_20_PRINCIPAL.zip` e faça Implantar → Gerenciar
  implantações → ✏️ → Nova versão. Não precisa rodar nenhuma função: a fila refaz os dias do Deslacre sozinha.
- **Node.js:** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_20_NODE.zip` em `C:\` (Substituir) e abra o
  atalho DashMaster.

## V4.19 — Rotas de 01/11 (TO, MRB, RO e AC pelo DF BSB) e unidades novas do DC TBT-SP

**Pedido:** "Alterações nas rotas, mudar os indicadores que mexem com rotas". Vieram três comunicados e a tabela "Código de
alocação de carga das rotas tronco e de distribuição do SP GRU".

**O que mudou, com a data de cada um** (os dias anteriores continuam com as rotas da época):

| Desde | Mudança |
|---|---|
| 30/10/2026 | F SJC-SP (GRU 402-08), F UBT-SP (GRU 402-09) e F CRZ-SP (GRU 402-10) vão pelo **DC TBT-SP** |
| 01/11/2026 | TO, MRB, RO e AC (TO PMW, PA MRB, RO PVH e DC RBR-AC) saem do **SP BRE** e vão pelo **DF BSB** |
| 01/11/2026 | Pela tabela da mesma data: CDG (DC CDG-RJ) no **SP GRU-SJM** e JPN no **SP GRU-CGB**, fora do SP BRE |

**Painéis que mudam** (tudo é calculado na leitura, sem baixar nada de novo):
- **Envio Errado, Triagem Errada e Expedição SC → SC:** rota e doca pela próxima parada. "PA MRB" desde 01/11 → DF BSB,
  doca 38. As unidades novas (F SJC-SP, F UBT-SP, F CRZ-SP) → DC TBT-SP.
- **Falta de Bipagem na Expedição:** rota e doca pelo código do segmento ("TO" desde 01/11 → DF BSB). No Envio Errado
  e aqui, a coluna **Segmento (base)** (fórmula do WPS) também segue as datas.
- **Expedição SC → DC:** esteira pela próxima parada. Desde 01/11, TO PMW, PA MRB, RO PVH e DC RBR-AC → DF BSB, **Esteira 3**
  (antes Esteira 2, com o SP BRE). As unidades novas → DC TBT-SP, Esteira 2.

**Atenção:** a tabela ainda mostra "AC" na linha SP GRU-BRE. Segui o comunicado: as cargas de AC vão pelo DF BSB.
(V4.21.1: a tabela atualizada confirma — AC RBR no SP GRU-BSB.)

**App Expedição Incorreta (separado):** a planilha padrão de rotas (versão 1.9.2) já vem com essas mudanças. Quem já usa o app
envia o `rotas.xlsx` novo em Configurações → "Enviar planilha de rotas", ou edita a planilha como no LEIA-ME do app.

**Atualizar:**
- **Apps Script:** troque `Config.gs` e `Core.gs` (ou todos os arquivos do `JT_DASHMASTER_V4_19_PRINCIPAL.zip`) e faça
  Implantar → Gerenciar implantações → ✏️ → Nova versão. O painel dos fluxos (Recebimento e Expedição) não usa essas
  tabelas e pode ficar como está.
- **Node.js:** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_19_NODE.zip` em `C:\` (Substituir) e abra o
  atalho DashMaster.

## V4.18 — Criação de Lotes no painel principal

**Pedido (arquivos "desenvolvendo dashboard de criação de lotes" e "INFORMAÇÕES PARA PUXAR DADOS SOBRE SACAS"):**
"Colocar esse dashboard no dash principal. Seguir as instruções fornecidas."

O painel **Criação de Lotes** (antes "Fluxo de Lotes", retirado na V4.7) volta ao menu do painel principal, refeito como o
pedido. Os dados vêm da mesma tela do JMS: Dispositivo inteligente > Materiais ecológicos > Relatório de estatística >
**Estatística de Criação Recorrente de Eco Bag**.
- O resumo do dia é o `sdploopbagBuildbagCount`.
- A lista do número vermelho "Total de pacotes construídos" é o `sdploopbagBuildbagDetail`, com `detailType` igual a `packageSum`.
  A coluna **Saca** de cada linha diz se ela é ecológica ou não.

**Por padrão, as duas sacas juntas.** Gráficos e cartões mostram ecológicas e não ecológicas somadas. Com o filtro
**Tipo de sacas**, tudo passa a mostrar só a escolhida, inclusive a evolução diária e o dia anterior.

**Filtros:** data · Tipo de sacas (Todos / Ecológica / Não ecológica) · Tipo de entrada e saída (Todos / Saída de porto /
Entrada, como na tela do JMS) · Número dos lotes · Destinos (Destino de desembalagem) · Turnos (pelo Tempo de ensacamento).

**Cartões:**
- **Quantidade de sacas criadas** no dia e, embaixo, as **remessas nos lotes criados**.
- **Quantidade gerada no dia anterior**, com as remessas.
- **Porcentagem de criação da Saca Ecológica** (Taxa de uso de Saca Ecológica do JMS) e **da Não Ecológica** (o restante).
- **Número de sacas ecológicas criadas** com as **remessas dentro da Saca Ecológica** embaixo.
- **Número de sacas não ecológicas criadas** com as remessas dentro dela embaixo (o restante: total − ecológica).
- Um cartão por turno (T1, T2, T3) com a quantidade criada.

**Gráficos:**
- Turnos;
- Evolução diária;
- Entrada / saída;
- Sacas ecológicas / não ecológicas;
- **Destinos com maior envio** (novo);
- Sacas com maior quantidade (remessas dentro da saca).

Os gráficos separados de ecológicas e de não ecológicas saíram: o filtro faz isso.

**Tabela "Geral":** todas as colunas da lista do JMS:
- Número da saca e Tipo de entrada e saída;
- Tipo de ensacamento, Origem da criação e Chip;
- Tipo de saca e **Quantidade de remessas na saca**;
- Tempo de ensacamento e **Turno**;
- Destino de desembalagem.

Embaixo, a tabela "Dados gerais" mostra os números do resumo, dia a dia.

**Dias já baixados antes da V4.7:** "Chegada" e "Partida" aparecem como **Entrada** e **Saída de porto**, sem baixar de novo.

**Atualização e cota:** atualiza sozinho a cada 3 horas (Propriedade `LOTES_HORAS`), como antes da V4.7. O botão **Atualizar**
consulta na hora. Na simulação da conta Gmail (painel principal, 7 dias de histórico), o uso por dia ficou em
**10,3 min** (antes 6,6 min, de 90 min), com 535 consultas ao JMS por dia (de 20 mil). Nenhuma execução foi barrada pela cota.

**Se der erro:** no editor do Apps Script, rode **`diagnosticarLotes`**. Ele compara a lista com o resumo, sem mostrar
número de saca.

**Atualizar:**
- **Apps Script:** troque todos os arquivos pelos do `JT_DASHMASTER_V4_18_PRINCIPAL.zip` e faça Implantar → Gerenciar
  implantações → ✏️ → Nova versão. Não precisa rodar nenhuma função nem mexer em `REATIVAR_PAINEIS`: os dias entram na fila sozinhos.
- **Node.js:** feche a janela preta do painel, extraia o `JT_DASHMASTER_V4_18_NODE.zip` em `C:\` (Substituir) e abra o
  atalho DashMaster.

## V4.17.1 — Link público (Tailscale): a janela não fecha mais sozinha

**O que acontecia:** "o Tailscale não quer abrir o terminal, ele está fechando sozinho".

**Por quê:**
- O `tailscale.exe` (pasta `C:\Program Files\Tailscale`) é um comando, não um programa com tela. Dois cliques nele abrem
  uma janela preta que fecha na hora. O programa Tailscale também não abre janela: ele fica num ícone perto do relógio.
- No atalho do LEIA_NODE (`tailscale.exe funnel 3000`), qualquer erro fechava a janela antes de dar para ler.

**Agora (`node\link-publico.bat`):**
- A janela **nunca fecha sozinha**. Ela confere em 4 passos:
  1. se o Tailscale está instalado;
  2. em que porta o painel está e se ele está aberto;
  3. se o Tailscale está ligado e com a conta. Se não estiver, tenta ligar e mostra o link de login;
  4. liga o Funnel e mostra o link `https://….ts.net`.
- Se algo faltar, ela diz o que fazer e espera uma tecla.
- O atalho sem `.bat` do LEIA_NODE agora usa `cmd /k`, que deixa a janela aberta.
- Nenhuma mudança nos painéis: só o `link-publico.bat` e o passo a passo (`node\LEIA_NODE.md`, seção 5).

**Atualizar (Node.js):** extraia o `JT_DASHMASTER_V4_17_1_NODE.zip` em `C:\` (Substituir) e dê dois cliques em
`C:\dashmaster\node\link-publico.bat`. O painel do Apps Script não muda.

## V4.17 — Deslacre da linha troncal e da linha secundária no painel principal

**Pedido (arquivos "deslacre da troncal" e "DASHBOARD DE DESLACRE"):** "No dashboard principal colocar o dash de deslacre
troncal e secundária."

O menu do painel principal ganha **dois painéis**, um embaixo do outro:
- **Deslacre (linha secundária)**: o painel da V4.4, que estava retirado desde a V4.12.3, de volta. Os dias já baixados continuam lá.
- **Deslacre (linha troncal)**: novo, com as mesmas contas, cartões, gráficos, filtros e tabela.

**De onde vêm os dados da troncal:**
- **Lista de IDs (DBGX…):** Transporte > Análise de dados > Dados de monitoramento > **Consulta de Viagens**
  (`tmsShipment/page`), com os filtros da captura:
  - PDD de chegada = **SP GRU (30001)**;
  - Status = **Concluído**.

  A consulta pega 2 dias antes e 1 depois, porque viagem longa sai antes e às vezes chega adiantada. O dia de cada ID sai do horário do deslacre.
- **Bipe de deslacre:** coluna **"Horário de deslacração do veículo"** (`actualUnlockTime`). Vazia = **ID sem bipe de deslacre**.
- **Bipe de recebimento:** nos **Registros de carga e descarga** do ID (`trackingDeatil/loading/scan/list`), a **"Data final"**
  do Bipe de descarregamento **na SP GRU**. Não contam o carregamento na origem (tipo 1) nem uma descarga em outra base no caminho.
- **Tempo de cada ID:** Data final − horário do deslacre, em minutos (com mais de um descarregamento, vale a **mediana**).
- **Dia e turno:** pelo horário do deslacre. O ID sem deslacre usa a chegada do veículo, que é o turno que deveria ter dado o bipe.

**O que o painel mostra (troncal e secundária, como os PDFs pedem):**
- **Cartões:**
  - IDs sem bipe de deslacre;
  - tempo mediano do deslacre até o bipe de recebimento;
  - ID com o maior tempo mediano;
  - IDs de viagem;
  - um cartão por turno (T1, T2, T3) com os IDs sem deslacre, o tempo mediano e o **ID de maior mediana** do turno.
- **Gráficos:**
  - turnos com maior falta de bipe de deslacre;
  - evolução por dia;
  - tempo mediano por turno;
  - os 10 IDs que mais demoraram;
  - PDD de saída que mais mandou;
  - PDD de saída dos IDs sem deslacre.
- **Filtros:** Número do ID · Nome da viagem · PDD de saída · Turno.
- **Tabela "Informações gerais":** uma linha por ID, com o **tempo mediano de cada ID**.
- Os dois também aparecem nos **Resultados** e no relatório PDF/Excel.

**Atualização e cota:**
- Os dois atualizam sozinhos junto com os outros painéis (às 6h e às 8h). O botão **Atualizar** consulta na hora.
- Os Registros de carga e descarga só são consultados de novo para IDs novos ou ainda descarregando.
- Os dois painéis entram sozinhos na fila. Não precisa mexer em `REATIVAR_PAINEIS`. Quem tinha `unseal` nela pode apagar ou deixar.
- O painel dos fluxos (Recebimento e Expedição) não muda.

| Simulação da conta Gmail (painel principal, 7 dias de histórico) | Sem os Deslacres | Com os dois |
|---|---|---|
| Uso por dia, depois do histórico | 5,5 min | **6,6 min** (de 90) |
| Consultas ao JMS por dia | 401 | **464** (de 20 mil) |
| Dia do histórico | 34,0 min | 36,1 min |
| Execuções barradas pela cota | 0 | **0** |

**Se der erro:** no editor do Apps Script, rode **`diagnosticarDeslacreTroncal`** (troncal) ou **`diagnosticarDeslacre`**
(secundária). Cada um testa a lista e os registros de até 5 IDs, sem mostrar placa, motorista nem o número do ID.

Os cabeçalhos de rota da Consulta de Viagens não aparecem na captura. O painel tenta primeiro sem eles e, se o JMS recusar,
testa sozinho o nome da tela (`monitoringSearch`). Para forçar um valor, use as Propriedades do script
`JMS_ROUTENAME_UNSEAL_TRUNK` / `JMS_ROUTENAMELIST_UNSEAL_TRUNK`.

**Não foi possível conferir no JMS real:** se a Consulta de Viagens aceita 100 IDs por página (a tela pede 20). Se mandar
menos, o painel pede as outras páginas com o mesmo tamanho e nenhum ID fica de fora.

**Atualizar:**
- **Apps Script:** troque todos os arquivos pelos do ZIP `JT_DASHMASTER_V4_17_PRINCIPAL.zip` e faça Implantar → Gerenciar
  implantações → ✏️ → Nova versão. Não precisa rodar nenhuma função: os dias dos dois painéis entram na fila sozinhos.
- **Node.js:** feche a janela preta do painel, extraia o ZIP `JT_DASHMASTER_V4_17_NODE.zip` em `C:\` (Substituir) e abra o
  atalho DashMaster.

## V4.16 — Expedição SC → DC: rotas pela próxima parada e esteiras

**Pedido (arquivo "ALTERAÇÕES"):** no painel **Expedição SC → DC**, o gráfico "Rotas com mais ofensores" pela coluna
**Próxima parada** e as rotas pelas tabelas de 24/10, chamando de **"Esteira (número)"** no lugar da doca.

- O gráfico **Rotas com mais ofensores (próxima parada)** conta as remessas pela próxima parada (antes: rota do veículo de chegada).
- Gráfico novo **Esteiras com mais ofensores**, filtros **Próxima parada** e **Esteira** e as colunas **Próxima parada** e
  **Esteira** na tabela (e no relatório).
- Esteira = linha de desvio do DWS das tabelas de 24/10: troncal (esteiras 7, 4, 2 e 3) e Last Mile (esteiras 6 e 5). As duas
  tabelas repetem os números de doca, por isso o painel mostra a esteira. Ex.: S-MGUE-SP → Esteira 6; DC S-MOO 02-SP →
  Esteira 5; RJ SJM → Esteira 7; DC TBT-SP → Esteira 2. Próxima parada fora das tabelas = SEM ESTEIRA.
- Vale para todo o histórico do SC → DC, sem baixar nada de novo (a próxima parada já está gravada). Tabela em
  `ESTEIRA_TABLE_2026_10_24_` no Config.gs.
- Os outros painéis (Envio Errado, SC → SC, Falta de Bipagem na Expedição) continuam com as docas da tabela de 11/10.

**Atualizar:** Node.js — feche a janela preta do painel, extraia o ZIP `JT_DASHMASTER_V4_16_NODE.zip` em `C:\` (Substituir) e
abra o atalho DashMaster. Apps Script — troque `Config.gs` e `Core.gs` (ou todos os arquivos) e faça Implantar → Gerenciar
implantações → ✏️ → Nova versão.

## V4.15.2 — Versão Node.js sem Recebimento e Expedição

**Pedido:** tirar os painéis **Recebimento: fluxo operacional** e **Expedição: fluxo operacional** do painel no Node.js.

- O ZIP `JT_DASHMASTER_V4_15_2_NODE.zip` já vem sem os dois (como o painel principal do Google): não aparecem no menu nem
  nos Resultados e não entram na fila do JMS. Os outros painéis não mudam.
- Os dias já baixados deles ficam guardados em `node\dados` (nada é apagado).
- Para trazer de volta: Configurações (`http://localhost:3000/config`) → Propriedades → `PAINEIS_FORA` = `nenhum`.
- Instalar: feche a janela preta do painel, extraia o ZIP em `C:\` (Substituir) e abra o atalho DashMaster.
- Apps Script: nada muda (o pacote principal já era sem os fluxos).

## V4.15.1 — Cota do Google em português: sem o aviso vermelho de "Falha de rede"

**O que aparecia:** "Erro de sincronização: Falha de rede ao consultar o JMS: Serviço chamado muitas vezes no mesmo dia: urlfetch."

**Causa:** a cota diária de consultas externas do Google (UrlFetch) acabou. O painel já sabia tratar a cota (pausa e aviso no topo),
mas só reconhecia a mensagem em inglês ("Service invoked too many times"). Com a conta Google em português, a cota virava
"falha de rede": sem pausa, a fila tentava de novo a cada hora e o painel mostrava o erro vermelho.

**Agora:**
- A mensagem em português (e em espanhol) é reconhecida como cota: a fila pausa, o dia não ganha erro e o aviso do topo diz
  que a cota acabou e que volta sozinho no dia seguinte. Erros antigos gravados com essa mensagem também somem.
- Quando o Google recusa por cota, o contador de hoje vai para o limite e a fila espera o dia seguinte (antes, tentava de novo).

**Por que a cota acaba:** ela é da **conta Google** (20 mil consultas por dia no Gmail, 100 mil no Workspace) e soma **todos os
projetos do Apps Script dessa conta**: o painel principal, o projeto dos fluxos (se estiver na mesma conta), a Pesquisa no
Rastreamento e o JMS Segmentos. O painel conta só as consultas dele (`diagnosticoCompleto` mostra quantas). Para não faltar:
deixe a Pesquisa e o JMS Segmentos (que consultam milhares de remessas) em **outra conta Google**. Se a conta for Gmail, não use
`COTA_GOOGLE = workspace` nas Propriedades do script.

**Atualizar:** troque `Config.gs`, `Utils.gs` e `JmsApi.gs` (ou todos os arquivos) e faça Implantar → Gerenciar implantações →
✏️ → Nova versão.

## Painel no Netlify — sem instalar nada no computador (a partir da V4.15)

Para quem não pode instalar programas (notebook da empresa travado): a **tela** do painel fica num site grátis do Netlify e
os **dados** continuam vindo deste projeto do Apps Script (a busca do JMS e os gatilhos não mudam). Tudo pelo navegador.

1. Neste projeto do Apps Script: **Arquivo +** → **Script** → nome **Api** → cole o arquivo **`Api.gs`** → Salvar.
2. **Configurações do projeto → Propriedades do script:** crie **`SENHA_PAINEL`** com a senha da equipe (recomendado; sem ela,
   quem tiver o link abre o painel).
3. **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Quem pode acessar: Qualquer pessoa → Implantar.**
   Copie a URL do App da Web (termina em `/exec`).
4. No ZIP **`JT_DASHMASTER_V4_15_NETLIFY.zip`**, pasta `dashmaster-netlify`: abra **`link-apps-script.txt`** no Bloco de Notas,
   cole a URL depois de `principal =` e salve.
5. Crie uma conta grátis em **app.netlify.com**, abra **app.netlify.com/drop** e arraste a pasta `dashmaster-netlify`.
   O link `https://….netlify.app` é o painel (pede a senha uma vez em cada navegador).

Como funciona: a página (`index.html`) é o mesmo Index/Client/Styles/Mascot, já montado. O `google.script.run` virou um pedido ao
link `/exec` (`doPost` do `Api.gs`), que só responde as funções que a página usa e confere a `SENHA_PAINEL`. O projeto dos fluxos
(Recebimento e Expedição em outro Apps Script): repita 1 a 3 nele, cole o link em `fluxos =` e abra `/fluxos.html`.
Gerar a pasta de novo: `node tools/gerar_paineis.js`. Testes: `node tests/test_netlify.js`.

## V4.15 — Todos os IDs de viagem localizados; "NÃO TEM ID" só para quem realmente não tem
**Pedido:** o painel não puxava todos os IDs de viagem. Gráficos e filtros mostravam "Sem informação" no lugar dos IDs. Puxar e localizar todos os IDs, e colocar **NÃO TEM ID** só nas remessas que realmente não têm.

### Análise: onde o ID se perdia
1. **Dois carregamentos na base, um sem número:** o painel pegava o mais perto do horário, mesmo sem o número do pedido. Agora vale o carregamento **que tem o número**.
2. **Nome da base com outra grafia** ("SP GRU", "SP-GRU", "SPGRU"): agora é a mesma base. Se a base aparecer no JMS com outro nome e outro código, vale o carregamento **para a próxima parada da lista** feito no **horário de expedição** (até 20 min de diferença). O carregamento de outra base nunca entra.
3. **O JMS devolvia a remessa com outro número** (pedido filho pelo pedido-mãe, letras minúsculas): a resposta era ignorada. Agora, numa consulta de uma remessa, vale a única remessa devolvida com bipes.
4. **Remessas abandonadas:** respostas vazias e erros antigos tinham marcado remessas como "sem bipe". Agora **todos os dias** do SC→DC voltam para a fila uma vez, não só os últimos 31.
5. **"Sem informação" misturava duas coisas:** remessa ainda não consultada e remessa sem ID de verdade. Agora são separadas.

### O que aparece no painel
| Situação | Tabela e filtro | Gráfico e cartão de ofensor |
|---|---|---|
| ID achado no Rastreamento do pacote | o ID | o ID |
| Consultada e sem o bipe "Encomenda carregada" com o número do pedido na base | **NÃO TEM ID** | fica de fora (não é um ID) |
| Ainda não consultada | **AGUARDANDO CONSULTA** | fica de fora |

- "NÃO TEM ID" só vale depois da resposta final do JMS: remessa expedida há 12 h ou mais, ou dia de 2 dias atrás ou mais. Antes disso, a remessa é consultada de novo, porque o bipe pode ainda não ter aparecido.
- O título do gráfico e o selo mostram as três contas: **com ID · NÃO TEM ID · aguardando consulta**.
- Vale para o SC→DC e para a Expedição.

### Diagnóstico remessa por remessa
Rode `diagnosticarViagensSCDC()` (Node.js: Configurações → Executar função; Apps Script: no editor). Para o último dia fechado, ou para a data que você passar, ele:
- mostra quantas remessas têm ID, quantas estão como NÃO TEM ID e quantas aguardam;
- consulta **uma por uma** até 12 remessas sem ID e diz o motivo de cada uma: resposta vazia do JMS, sem "Encomenda carregada" na base (e em quais bases ela foi carregada), ou carregada sem o número do pedido;
- avisa se a nossa base aparece no JMS com outro nome (aí é só ajustar `JMS_CENTER_NAME`).

Número de remessa não aparece no texto.

### Como instalar
- **Apps Script:** troque `Config.gs`, `Core.gs`, `Expedicao.gs`, `Triggers.gs` e `Client.html`. Depois **Implantar → Gerenciar implantações → ✏️ → Nova versão**. Os dias entram na fila sozinhos na próxima execução.
- **Node.js:** extraia o ZIP por cima e reinicie o `iniciar`.

**Testes:** 660 verificações do servidor e 60 do Node.js. Entre elas:
- as regras novas do bipe;
- remessa devolvida com outro número;
- "NÃO TEM ID" na tabela e no filtro, e fora do gráfico e do cartão;
- a migração de um dia de 40 dias atrás;
- o diagnóstico.

No navegador (Node.js, dados fictícios), o filtro mostra os IDs e "NÃO TEM ID", sem nenhum "Sem informação".

## V4.14.1 — ID de viagem de saída na tabela do SC→DC
**Pedido:** no painel principal, a coluna "ID viagem de saída" da tabela do SC→DC continuava vazia.

### Por que ficava vazia
- Com muitas consultas ao mesmo tempo, o JMS às vezes **recusa** ou **responde vazio** (diz "concluído", mas sem nenhum bipe). É o mesmo que aparecia no app Pesquisa no Rastreamento.
- A V4.14 tratava essa resposta vazia como "remessa sem o bipe Encomenda carregada". Depois de 3 vezes, a remessa não era mais consultada, e o ID ficava vazio na tabela, no gráfico e no filtro.

### O que mudou
- Resposta vazia ou recusada **não conta mais** como "sem bipe". Toda remessa da lista foi bipada na base, então resposta sem nenhum bipe é falha do JMS.
- Essas remessas são **conferidas de novo no fim, devagar** (5 consultas ao mesmo tempo). Se vierem vazias de novo, ficam para a próxima execução. Só contam como "sem bipe" depois de 5 execuções seguidas vazias.
- As consultas começam com **10 ao mesmo tempo** (como o app Pesquisa) e sobem até 30 enquanto o JMS responde tudo. Quando aparecem muitas respostas vazias ou recusas, o ritmo cai pela metade.
- **Uma vez, na primeira execução:** os dias com remessas sem ID voltam para a fila, sem as marcas falsas de "sem bipe". São os últimos 31 dias do SC→DC e os dias com detalhe da Expedição.

### Como instalar
- **Apps Script:** troque `Config.gs`, `Expedicao.gs` e `Triggers.gs`. Depois **Implantar → Gerenciar implantações → ✏️ → Nova versão**.
- **Node.js:** extraia o ZIP por cima e reinicie o `iniciar`.
- Depois de instalar, o selo **"IDs de viagem de saída: X de Y remessas"** mostra o andamento. Para um dia específico, o botão **Atualizar** consulta na hora.

**Testes:** 652 verificações do servidor e 60 do Node.js. Entre elas:
- JMS que responde vazio quando passa de 6 consultas ao mesmo tempo: todos os IDs saem e nenhuma remessa é marcada "sem bipe" à toa. Na V4.14, o mesmo teste deixava 1.086 remessas sem ID.
- O painel do SC→DC no navegador (Node.js, com o JMS falso respondendo vazio em 84 de 378 consultas) mostra o ID de viagem de saída na tabela.

## V4.14 — SC→DC e Expedição: IDs de viagem de saída aparecem
**Pedido:** no filtro de IDs de viagem do SC→DC quase tudo aparecia como "Sem informação". Seguir as instruções do PDF da Expedição SC→DC: em Indicadores de Negócios > Prazo > Taxa de expedição no prazo SC→HUB, abrir cada remessa de "Qtd expedidos fora do prazo" no Rastreamento do pacote e pegar o número do pedido da linha "A encomenda expressa está [SP GRU] sendo enviada, para…" (Tipo de bipagem "Encomenda carregada", J&T Tracking Code 50). Esse é o **ID de viagem de saída**, que fica no lugar do ID de chegada nos cartões, gráficos e tabela.

### Por que não aparecia
- A regra para achar o ID já era a do PDF. O problema era a **velocidade**.
- O painel mandava 100 remessas por consulta, 4 consultas de cada vez. Só que o JMS devolve **uma remessa por consulta**, como na própria tela dele.
- Então saíam umas 4 remessas por rodada, e a fila nunca terminava. Quando o JMS devolvia uma remessa que não era a primeira da lista, as outras ainda eram marcadas como "sem bipe" e não eram consultadas de novo.

### O que mudou
- **Uma remessa por consulta, 30 consultas ao mesmo tempo.** Quando o JMS não dá conta (muitas falhas na mesma rodada), o ritmo cai pela metade e as remessas que falharam voltam para a fila. Quando tudo dá certo, o ritmo volta a subir, até 30.
- **Dias sem todos os IDs voltam para a fila uma vez:** os últimos 31 dias do SC→DC e os dias com detalhe da Expedição. As marcas antigas de "sem bipe" são apagadas.
- O lote antigo que o painel tinha aprendido (mais de 1 por consulta) também é apagado.

### Quanto demora
- **Node.js:** sem limite do Google. Umas 50 mil remessas levam poucos minutos, conforme o JMS responde.
- **Apps Script (conta Gmail):** o Google libera cerca de **20 mil consultas por dia** para todos os painéis juntos, e cada remessa é uma consulta. Muitas remessas terminam em alguns dias. Os dias mais recentes vêm primeiro.
- No painel, o selo **"IDs de viagem de saída: X de Y remessas"** mostra o andamento.

### Como instalar
- **Apps Script:** troque `Config.gs`, `Expedicao.gs` e `Triggers.gs` pelos do pacote. Depois **Implantar → Gerenciar implantações → ✏️ → Nova versão**. A fila dos IDs começa sozinha na próxima execução.
- **Node.js:** extraia o ZIP por cima e reinicie o `iniciar`.

### Propriedades (opcionais)
| Propriedade | Para quê |
|---|---|
| `EXPEDICAO_IDS_PARALELO` | Consultas ao mesmo tempo no Rastreamento do pacote (padrão **30**, máximo 50). Diminua se o JMS reclamar. |
| `EXPEDICAO_IDS_LOTE` | Remessas por consulta (padrão **1**, como o JMS responde). Não precisa mexer. |

**Testes:** 647 verificações do servidor e 60 do Node.js (JMS simulado, com remessas fictícias). Entre elas:
- JMS que devolve uma remessa por consulta;
- JMS ocupado, que recusa quem passa de 6 consultas ao mesmo tempo;
- a migração dos dias sem ID.

## V4.13.1 — Pesquisa no Rastreamento sai do painel
**Pedido:** a Pesquisa no Rastreamento é um app de pesquisa e fica separada do dashboard.

- O painel volta a ter só os indicadores (o mesmo da V4.12.6).
- A pesquisa agora é um **app separado**, na pasta `pesquisa/` (veja `pesquisa/LEIA_PESQUISA.md`), com link próprio. Ele também traz as fotos das linhas para dentro da planilha.

### Como instalar
- **Apps Script:** troque `Config.gs`, `Core.gs`, `JmsApi.gs`, `Code.gs`, `Client.html` e `Styles.html` pelos do pacote. Se você instalou a V4.13, apague do editor os arquivos `Rastreio`, `PesquisaRastreio` e `Planilha` (⋮ ao lado do nome → Excluir). Depois **Implantar → Gerenciar implantações → ✏️ → Nova versão**.
- **Node.js:** extraia o ZIP por cima e reinicie o `iniciar`. Pode apagar `Rastreio.gs`, `PesquisaRastreio.html` e `Planilha.html` da pasta `C:\dashmaster` se estiverem lá.

## V4.12.6 — Envio Errado e Falta de Bipagem na Expedição: segmento pela fórmula do WPS
**Pedido:** modificar os gráficos do Envio Errado e da Falta de Bipagem na Expedição, seguindo a fórmula do WPS enviada, e tirar dois gráficos da Falta de Bipagem na Expedição.

### Os gráficos de segmento seguem a fórmula do WPS
- **Envio Errado:** "Primeiro segmento afetado / 受影响一段码".
- **Falta de Bipagem na Expedição:** "Segmentos ofensores (1º segmento) / 高频一段码".

A fórmula é aplicada ao **código de três segmentos** da remessa (por exemplo `GRU,378-00,020`), na mesma ordem do WPS:

| Código começa com | Resultado |
|---|---|
| (vazio) | vazio |
| `GRU,` | pelo 2º segmento: 378-00/01/02/03/05/06 → **DC SSZ-SP** · 402-00/01/03/05/06/07 → **DC TBT-SP** · 404-00/03/09/10/11/12 → **MOOCA** · 381-00 a 05, 381-11/13/14/15, 404-01/02/04 a 08, 378-04, 402-02/04 → **DC GRU** · 381-06/07/12 → **SP BRE** · outro → **REVISAR GRU** |
| `SP,` | **SP BRE** |
| `SBN,` | com `375-` → **SBN**; sem → **REVISAR SBN** |
| `MOO,` | 430-00 a 430-08 → **MOOCA**; outro → **REVISAR MOO** |
| outro | pelo texto antes da 1ª vírgula: GO → GO GYN · SC/SC1 → SC BNU · RS/RS1 → RS NSR · CE → CE FOR · RJ/RJ1_/VDC → RJ SJM · SE/AL → SE AJU · PR/PR1/CAC → PR SJS · PE/BYE/DC-BYE → PE JGS · BA/SBA/SNS → BA FEC · MG/MG1/CHV → MG CGE · PA → PA ANA · AC, AM, BAU, BVB, CDG, JDF, LDB, MIA, MRB, RO, SJP, SOD, SP1, STM, TO, VCP, XAP, BJE, MA, PPB, NAT → SP BRE · MS → MS CGR · MT/JPN → MT CGB · PI/IMP → THE · ES → ES SRR · NE/NE1 → SP RBP · DF → DF BSB · nenhum → **REVISAR SEGMENTO** |

Como no WPS, maiúsculas e minúsculas não fazem diferença, e um código fora do padrão aparece como "REVISAR …" no gráfico.

### Retirado da Falta de Bipagem na Expedição
- O gráfico **"Top 4 segmentos por turno / 各班次前4一段码"**.
- O painel **"Turno + rota de carregamento + doca / 班次、装车线路与码头"**.

### Dias já baixados
- **Envio Errado:** guardava só o 1º segmento ("GRU"). Os **últimos 31 dias são baixados de novo uma vez** (só a lista, poucas consultas), para guardar o código completo. Até lá, os dias antigos usam o 1º segmento; "GRU" sozinho aparece como "REVISAR SEGMENTO".
- **Falta de Bipagem na Expedição:** já guardava o 1º + 2º segmento (V4.8). Vale para os dias antigos sem baixar nada.

**Como instalar (Google):** troque `Config.gs`, `Core.gs`, `Analytics.gs`, `Storage.gs`, `Triggers.gs` e `Client.html` e publique uma **Nova versão**. Não precisa rodar nenhuma função.

## V4.12.5 — Expedição SC → DC: IDs de viagem de saída de volta
**Pedido:** "Não está aparecendo os IDs de Viagens de saída das remessas" (Expedição SC → DC, dia 19/10).

### Por que a coluna ficava vazia
- O ID de saída vem do **Rastreamento do pacote**: a linha "Encomenda carregada" da SP GRU. Essa linha só existe **depois** que a remessa sai da base.
- O SC → DC lista justamente as remessas expedidas **com atraso**, e a lista do dia é baixada enquanto a janela (14h → 13:59) ainda está aberta.
- O painel consultava a remessa **antes** de ela sair da base. Sem a linha de carregamento, contava uma falha. **Com 2 falhas, desistia da remessa para sempre**, mesmo depois da expedição. No Node.js (de hora em hora), isso acontecia em 2 horas.
- No Google, as remessas expedidas depois da busca das 15h não eram consultadas de novo.

Simulando o dia hora a hora, só 48 de 286 remessas expedidas ficavam com ID. Agora ficam as 286.

### O que mudou
- Remessa **sem horário de expedição** na lista, ou consultada **até 1 h depois da expedição**: não conta como falha, é consultada de novo mais tarde.
- A mesma remessa é consultada de novo no máximo a cada 90 min, até 3 falhas (antes 2).
- **Remessas sem ID dos últimos 3 dias voltam para a fila sozinhas:** de hora em hora no Node.js; no Google, nos horários da agenda (6h, 8h, 15h, 17h). Só essas remessas são consultadas: poucas consultas.
- **Migração (uma vez):** os dias dos últimos 31 com remessas sem ID são consultados de novo, inclusive as remessas abandonadas antes.
- **Selo novo** acima dos filtros do SC → DC: **"IDs de viagem de saída: X de Y remessas"**. Amarelo = ainda buscando; verde = todas consultadas (sem ID = sem o bipe "Encomenda carregada" na base).
- O botão **Atualizar** continua consultando na hora.

**Como instalar:**
- **Google:** troque `Config.gs`, `Storage.gs`, `Expedicao.gs`, `Triggers.gs` e `Client.html` e publique uma **Nova versão**.
- **Node.js:** feche as janelas do painel, extraia o `JT_DASHMASTER_V4_12_5_NODE.zip` por cima de `C:\` e abra o atalho de novo. Os dados em `node\dados` ficam.
- Nos dois, os IDs que faltavam aparecem sozinhos em até 1 hora. Para não esperar, abra o SC → DC e clique em **Atualizar**.

## V4.12.4 — Versão Node.js: tela Configurações corrigida e atualização de hora em hora
**Pedido:** instalar o painel no próprio computador, sem cota, sem permissão de administrador, atualizando a cada 1 hora.

- **Tela Configurações (Node.js) corrigida.** Um erro no código da página deixava todos os botões sem efeito: Salvar e testar a conexão, Salvar data, Baixar histórico, Propriedades e Executar função. Agora funcionam.
- **De hora em hora já na instalação:** a instalação nova vem com `ATUALIZACAO_MIN` = 60 e `DETAIL_REFRESH_HOURS` = 1. Taxas, cartões, gráficos e tabelas de hoje são atualizados por volta do minuto 5 de cada hora.
- **Sem administrador:** o `LEIA_NODE.md` explica como usar o `node.exe` sem instalar, um atalho no lugar dos `.bat` e o link do Tailscale por atalho.
- **Apps Script:** nada muda (só o número da versão).

**Como instalar (Node.js):** feche a janela do painel, extraia o `JT_DASHMASTER_V4_12_4_NODE.zip` por cima da pasta (os dados em `node\dados` ficam) e abra o painel de novo.

## V4.12.3 — Expedição SC → SC e SC → DC com valores; Deslacre retirado
**Pedido:** "Não está mostrando os valores de Expedição SC/SC e SC/DC. Quero que tire o gráfico de Deslacre."

### Por que SC → SC e SC → DC ficavam sem valores
- O dia desses dois painéis vai das **14h às 13:59 do dia seguinte**. O dia 19/10, por exemplo, só fecha às 14h de 20/10. Antes disso, o JMS não tem o número.
- Ao trocar de painel, a data do painel anterior era mantida. Abrindo o Envio Errado em 19/10 de manhã e indo para o SC → SC, o painel mostrava 19/10, um dia ainda aberto no JMS: **"Taxa oficial indisponível"** e cartões vazios.
- Depois das 14h, o dia que acabou de fechar só era baixado no dia seguinte, às 6h.

### O que mudou
- **Ao trocar de painel:** o SC → SC e o SC → DC abrem no último dia fechado com taxa (no exemplo, 18/10). Um período de 7 dias continua com 7 dias, terminando nesse dia. Isso vale para todos os painéis: nenhum abre depois do último dia que ele tem.
- **Agenda:** SC → SC e SC → DC também às **15h e 17h**, logo depois que o dia fecha às 14h. O número final de ontem aparece à tarde, sem esperar o dia seguinte.
- **Dia ainda aberto escolhido na mão:** o cartão explica: "O dia 19/10 deste painel vai das 14h de 19/10 às 13:59 de 20/10: o JMS só tem o número depois das 14h de 20/10. Último dia com taxa: 18/10."

| Painel | Atualiza sozinho |
|---|---|
| Envio Errado, Triagem Errada, Falta de Bipagem (Recebimento e Expedição), Avaria | às 6h e às 8h |
| **SC → SC e SC → DC** | às 6h e às 8h, e **às 15h e às 17h** |

Para mudar os horários da tarde: Propriedade do script **`HORAS_ATUALIZACAO_SC`** (padrão `15,17`; exemplo: `16`).

### Deslacre retirado
- O painel **Deslacre (linha secundária)** saiu do menu, dos Resultados e da fila (não gasta cota). Foi feito como o Fluxo de Lotes na V4.7.
- Os dados antigos continuam na planilha.
- Para trazer de volta: Propriedade do script **`REATIVAR_PAINEIS`** = `unseal` (com o Fluxo de Lotes também: `lot_flow,unseal`).
- **V4.17:** o Deslacre voltou ao painel principal, junto com o da linha troncal (sem precisar de `REATIVAR_PAINEIS`).

### Como instalar
- **Google:** troque os `.gs` e `.html` pelos do ZIP V4.12.3 e publique uma **Nova versão**. Não precisa rodar nenhuma função.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_12_3_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_12_3_NODE.zip && sudo systemctl restart dashmaster`.

## V4.12.2 — Segmento sempre "GRU,391-05" e o processo das sacas como na tela
**Pedido:** "Em vez de aparecer GRU,391-05, que é a junção de duas colunas… também a questão dos sem informações, você não fez o processo. Segue à risca."

### O que estava errado na V4.12.1
- **"GRU" sozinho:** enquanto um dia não era baixado de novo, o painel mostrava só o 1º segmento. Isso foi tirado.
- **O processo não rodava:** o botão Atualizar só baixava as listas quando a taxa do dia mudava. A rebaixa dos dias e a Consulta das bipagens ficavam paradas na fila. Com a cota em economia, os dias mais antigos também esperavam.

### Segmento
- O segmento é **sempre a junção das duas colunas**: primeiro segmento de pedido JMS + código do 2º segmento, com vírgula (**GRU,391-05**).
- Faltando uma das duas colunas, a remessa fica sem segmento (fora do cartão e do gráfico). Nunca aparece só "GRU".
- O 2º segmento é procurado em qualquer campo da lista do JMS: "391-05", "GRU391-05", "GRU,391-05,020" ou dentro de um objeto. Datas e CEP não confundem.
- Dias baixados antes desta versão são baixados de novo:
  - automaticamente, ao abrir a Triagem Errada;
  - no botão Atualizar;
  - na fila, para os últimos 31 dias.

### Sacas, operador e Unidade de Empacotamento sem informação (como no PDF)
1. Pega as remessas da Triagem sem **Número da Saca** ou sem **Operador do Bipe de Envio no Carregamento**.
2. Consulta essas remessas em **Operação > Consulta do pacote > Consulta das bipagens (tempo real)**, com os filtros da tela:
   - **Tipo de bipagem: Encomenda inserida em lote**;
   - **Base de escaneamento: SP GRU**.
3. Se tiver mais de um bipe, pega **o primeiro**.
4. **Número do lote** → Número da Saca. **Digitalizador** → Operador.
5. **Base de escaneamento sem informação = SP GRU**. **Unidade de Empacotamento sem informação = SP GRU**.

Se o JMS não aceitar o filtro de tipo, a consulta pega todos os tipos e o painel aplica o mesmo filtro.

Isso roda **ao abrir a Triagem Errada** e no **Atualizar**, na hora. Também roda na fila (6h e 8h), mesmo com a cota em economia (a Triagem é leve).

### Selos acima dos filtros
| Selo | O que diz |
|---|---|
| **Sacas pela Consulta das bipagens: X de Y · ainda sem saca: Z** | Das Y remessas que vieram sem saca/operador, X foram completadas. Z = sem o bipe "Encomenda inserida em lote" na SP GRU (não existe saca para pegar). |
| **Segmento: N dia(s) sendo baixados de novo do JMS** | Dias de antes da junção; somem sozinhos. |
| **Segmento (1º e 2º): X de Y remessas** | Remessas com a junção. |
| **Segmento: o JMS não mandou o 2º segmento** | Só aparece se nenhuma remessa trouxer o 2º segmento. |

### Como instalar
- **Google:** troque os `.gs` e `.html` pelos do ZIP V4.12.2 e publique uma **Nova versão**. Abra a Triagem Errada: o painel completa o período sozinho (leva alguns minutos; aparece um aviso).
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_12_2_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_12_2_NODE.zip && sudo systemctl restart dashmaster`.

## V4.12.1 — Correção: segmento e sacas/lotes que não apareciam
**Pedido:** "Não apareceu os dados do segmento e nem arrumou as questões das sacas/lotes."

### O que estava errado
1. **Sacas/lotes:** quando a Consulta das bipagens dava erro no JMS (recusa, gateway fora do ar, página grande demais), o painel contava o erro como "remessa sem bipe". Depois de 2 erros, a remessa era abandonada e nunca mais consultada. Por isso as sacas continuavam vazias.
2. **Segmento:**
   - o painel só procurava o 2º segmento em alguns nomes de campo do JMS; com outro nome, ele não aparecia;
   - os dias baixados antes da V4.12 não tinham o segmento, e o painel ficava vazio até a rebaixa terminar.

### O que mudou
- **Consulta das bipagens:**
  - erro do JMS não conta mais como "sem bipe": a remessa continua na fila e é consultada de novo;
  - as remessas abandonadas por erro antes desta versão são consultadas de novo, sozinhas;
  - se o JMS recusar páginas de 100, a consulta passa a usar 20 por página (o tamanho da tela);
  - aceita o tipo "Encomenda inserida em lote" também em chinês (建包扫描) e a base escrita "SP GRU | 30001".
- **Segmento:**
  - o 2º segmento é achado pelo formato ("391-18" ou "SP,391-18,020") em qualquer campo da lista do JMS;
  - dias antigos mostram o 1º segmento ("SP") até serem baixados de novo.
- **Uma vez, na primeira execução:** a lista da Triagem Errada dos últimos 31 dias é baixada de novo e a Consulta das bipagens é refeita.

### O painel mostra a situação
Acima dos filtros da Triagem Errada há selos novos:

| Selo | O que diz |
|---|---|
| **Sacas pela Consulta das bipagens: X de Y · ainda sem saca: Z** | Das Y remessas que vieram sem saca, X foram completadas. Passe o mouse para ver quantas estão sem operador, quantas não têm o bipe "Encomenda inserida em lote" na SP GRU e quantos dias estão na fila. |
| **Consulta das bipagens com erro: …** | O erro que o JMS devolveu (só aparece se houver erro). |
| **Segmento (1º e 2º): X de Y remessas com o 2º segmento** | Quantas remessas já têm o 2º segmento. |

Remessa **sem** o bipe "Encomenda inserida em lote" na SP GRU continua sem saca: não existe saca para pegar (regra do PDF).

### Se ainda faltar
Mande um print desses selos. Se aparecer o selo de erro, ou o segmento continuar sem o 2º, rode `diagnosticoCompleto` e `diagnosticarBipagensTriagem` e mande o resultado (sem AuthToken e sem Cookie).

### Como instalar
- **Google:** troque os `.gs` e `.html` pelos do ZIP V4.12.1 e publique uma **Nova versão**. Se já tem a V4.12, mudaram `Config.gs`, `Core.gs`, `Analytics.gs`, `Code.gs`, `Storage.gs`, `Triggers.gs`, `Expedicao.gs` e `Client.html`. Não precisa rodar nenhuma função.
- A fila refaz os 31 dias sozinha em seguida. Para ver mais rápido, abra a Triagem Errada e aperte **Atualizar**.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_12_1_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_12_1_NODE.zip && sudo systemctl restart dashmaster`.

## V4.12 — Triagem Errada: segmento mais ofensor e tabela de docas do print
**Pedido (PDF "Novas alterações na Triagem Errada"):**
- um cartão com o segmento mais ofensor, no formato "SP,391-18";
- tirar os gráficos "Turno + rota de carregamento + doca" e "Docas por turno" e pôr os segmentos no lugar;
- mudanças na tabela de rotas;
- seguir as regras do PDF "Triagem errada" (dados sem informação).

*A V4.11 foi a do Sorter, que virou um painel separado. Por isso esta versão é a V4.12.*

### Segmento "SP,391-18"
O painel junta o **primeiro segmento de pedido JMS** com o **código do 2º segmento do pedido**, separados por vírgula: SP + 391-18 = **SP,391-18**.

- **Cartão "Segmento mais ofensor":** o segmento com mais erros, quantas remessas e a participação.
- **Painel "Segmentos mais ofensores"** (no lugar dos dois retirados):
  - os 15 segmentos com mais erros, do maior para o menor;
  - quantidade e porcentagem sobre o total de erros;
  - embaixo: Total geral, Maior segmento ofensor e Menor segmento do gráfico.
- **Coluna "Segmento (1º e 2º)"** na tabela de remessas e no relatório.
- Remessa sem o 2º segmento aparece só com o 1º (ex.: "GRU").

### Gráficos retirados (só na Triagem Errada)
- "Turno + rota de carregamento + doca"
- "Docas por turno"

"Distribuição geral por docas" e as tabelas de docas continuam. O Envio Errado não mudou.

### Tabela de docas: igual ao print de 11/10
Conferi o print linha por linha. O que mudou:

| Código | Antes (V4.10) | Agora (print) |
|---|---|---|
| **JPN** | MT CGB · DOCA 42 | **SP BRE · DOCAS 21/22** |
| **IMP** | BA FEC · DOCA 18 | **THE · DOCA 41** |

- **SBN 375-00 a 375-09** (DOCA 08) e **MOO 430-00 a 430-06** (DOCA 23) agora estão escritos como no print. Eles já caíam nessas docas.
- O resto do print já estava igual no painel.
- **MCZ** não aparece no print das docas. Ele continua no **BA FEC (DOCA 18)**, como no print das rotas. Se for outra doca, me avise.
- Vale a partir de 11/10. Os dias anteriores não mudam. A doca é calculada na leitura, então não precisa baixar nada de novo.

### Dados sem informação (PDF "Triagem errada")
Esse PDF é o mesmo da V4.4. Conferi cada regra no painel:

| Regra do PDF | No painel |
|---|---|
| Remessa sem Número da Saca ou sem Operador do Bipe de Envio no Carregamento → Consulta das bipagens (tempo real) | consulta automática, pelas remessas |
| Tipo de bipagem: só "Encomenda inserida em lote" | ✓ |
| Base de escaneamento: SP GRU | ✓ |
| Mais de um bipe → pegar sempre o primeiro | ✓ o bipe mais antigo |
| Número do lote → Número da Saca | ✓ |
| Digitalizador → Operador (login) | ✓ |
| Unidade de Empacotamento sem informação → SP GRU | ✓ |

### Dias já baixados
- Os dias baixados antes não guardavam o 2º segmento.
- Na primeira execução, a fila baixa de novo a lista da Triagem Errada dos **últimos 31 dias**. Isso acontece uma vez só.
- O que a Consulta das bipagens já achou continua.
- Dias mais antigos que 31 dias ficam sem o segmento.

### Para conferir
O nome do campo do 2º segmento no JMS não estava nas capturas. O painel procura:
- nos campos próprios do 2º segmento (`orderSecondCode` e parecidos);
- no código de três segmentos (`terminalDispatchCode`).

Rode `diagnosticoCompleto`: a linha **"Segmento (1º e 2º…)"** mostra de que campo o 2º segmento veio. Se ela disser "o 2º segmento NÃO veio", me mande essa linha e o aviso do SYNC_LOG (ele lista os campos recebidos).

### Como instalar
- **Google:** troque todos os `.gs` e `.html` pelos do ZIP V4.12 (painel principal) e publique uma **Nova versão**. Não precisa rodar nenhuma função. O painel dos fluxos não precisa mudar.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_12_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_12_NODE.zip && sudo systemctl restart dashmaster`.

## V4.10 — Rotas que faltavam (print "Código de alocação de carga das rotas do SC GRU")
**Pedido:** ver as modificações novas e conferir nos prints se falta alguma rota.

Conferi as 23 linhas do print das rotas (tronco e distribuição) contra o painel, código por código e parada por parada. Os que faltavam ou caíam na doca errada estão nas tabelas abaixo. Agora todos caem na linha e na doca certas, e o teste confere cada linha do print.

### O que foi acrescentado
| Linha do print | O que faltava no painel | Agora vai para |
|---|---|---|
| SC GRU-DC SSZ | SP 378-00, 378-01, 378-02, 378-03 | DC SSZ-SP · DOCA 14 |
| SC GRU-DC TBT | SP 421-00, SP 402-01, 402-03, 402-05 | DC TBT-SP · DOCA 14 |
| SC GRU-DC MOOCA2 | SP 350-00, 364-00, 365-00, 381-12, 398-00, 404-00, 430-01, 435-00 e a parada "DC MOOCA2" | MOO · DOCA 23 |
| SC GRU-DC GRU | SP 381-07 | DC GRU · DOCA 44 |
| SC GRU-BRE | BRE 381-06, 381-07, 381-12 (ex.: "BRE - SP,381-06") | DC JND 02-SP · DOCAS 21/22 |
| SC GRU-BRE | parada "MGF-PR" (ia para o PR SJS) | SP BRE · DOCAS 21/22 |
| SC GRU-FEC | MCZ e a parada "DC MCZ-AL" (estavam no SE AJU) | BA FEC · DOCA 18 |

Antes, os códigos SP desses DCs caíam no SP BRE (docas 21/22) só pelo "SP".

### Onde os dois prints não batem: usei o das rotas
| Código | Print das docas (11/10) | Print das rotas (usado) |
|---|---|---|
| **JPN** (DC JPN) | SP BRE, docas 21/22 | linha SC GRU-CGB: **MT CGB, doca 42** |
| **IMP** (DC IMP-MA) | doca 41, com PI | linha SC GRU-FEC: **BA FEC, doca 18** |

**Confira esses dois.** Se valer o print das docas, me avise: é uma linha no `Config.gs`.

*V4.12: o print completo das docas de 11/10 confirmou JPN no SP BRE (docas 21/22) e IMP no THE (doca 41). O painel segue o print das docas.*

### Outras melhorias
- **Paradas da linha:** cada linha agora tem os nomes de parada do print, por exemplo "BA VDC", "DC CAC", "DC BYE-PB", "DC SNS-PE", "DC SLZ-MA" e "DC MAO-AM". Isso vale para o Envio Errado, a Triagem Errada e o SC → SC.
- **"DC" sozinho não escolhe mais doca:** uma parada desconhecida como "DC XYZ" fica "SEM DOCA" com o nome dela. Antes, ia para o PE JGS por causa do código "DC".

### Quais dias mudam
- As mudanças entram na tabela de **11/10**, e os dias desde 11/10 já aparecem com as docas novas.
- De 04/10 a 10/10 e antes de 04/10 nada muda.
- A doca é calculada na leitura: não precisa baixar nada de novo.

A tabela da seção V4.8 abaixo mostra o print das docas. Com esta versão, valem também as linhas acima.

### Como instalar
- **Google:** troque os `.gs` e `.html` pelos do ZIP V4.10 e publique uma **Nova versão**. Mudaram só `Config.gs` e `Core.gs`. Não precisa rodar nenhuma função.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_10_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_10_NODE.zip && sudo systemctl restart dashmaster`.

## V4.9 — Triagem Errada: dia com mais erros de triagem
**Pedido:** um cartão e um gráfico com o dia que teve mais casos de erro de triagem. O dia sai da **data da coluna "Horário do bipe de expedição"**.

### O que aparece
- **Cartão "Dia com mais erros de triagem"**, ao lado do "Base ofensora ofensor".
  - Mostra a data, por exemplo **08/10/2026**, e quantas remessas tiveram erro nesse dia, com a participação no período.
  - Exemplo: "129 remessas · 15,0% participação".
- **Gráfico "Dias com mais erros de triagem (data do bipe de expedição)"**, logo depois da "Participação por turno".
  - Uma coluna por dia, do dia com mais erros para o com menos. Mostra até 10 dias.
  - Embaixo, os quadros "Dia com mais erros" e "Dia com menos erros".
  - O botão **Tabela** mostra os mesmos números em lista.

### Como o dia é contado
- Vale a **data do bipe de expedição** de cada remessa, e não o dia do indicador.
  - Exemplo: uma remessa do indicador de 12/10 bipada na expedição em 11/10 às 23h conta no dia **11/10**.
- O período da tela continua sendo o do indicador, por exemplo "7 dias". Por isso:
  - com **um dia** escolhido, aparecem só as datas de bipe das remessas daquele dia;
  - os dias da ponta do período podem aparecer com menos remessas.
- **Filtros** (turno, base, doca…) valem também para o cartão e o gráfico.
- Remessa sem horário de bipe de expedição não entra no gráfico.
- Os dias **já baixados também mostram**: a data é calculada na hora, a partir do horário que já está salvo. Não precisa baixar nada de novo.
- No relatório em Excel, o gráfico entra com as datas em DD/MM/AAAA.

### Como instalar
- **Google:** troque todos os `.gs` e `.html` pelos do ZIP V4.9 e publique uma **Nova versão**. Não precisa rodar nenhuma função.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_9_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_9_NODE.zip && sudo systemctl restart dashmaster`.

## V4.8 — Docas e rotas novas (tabela de 04/10, atualizada em 11/10)
**Pedido:** atualizar as rotas e as docas pela tabela nova, que também tem rotas novas, no Envio Errado, na Triagem Errada (com as docas dos DCs novos) e na Falta de Bipagem na Expedição. As partes apagadas do print de 11/10 foram completadas pelo print de 04/10.

### Tabela de docas por data
O painel guarda as tabelas com a data de início e usa, em cada dia, a tabela que valia naquele dia:

| Dias | Tabela |
|---|---|
| até 03/10 | a antiga (DOCA 05 a 22) |
| 04/10 a 10/10 | print de 04/10 |
| a partir de 11/10 | print de 11/10 |

Assim os dias antigos não mudam de doca.

**Tabela de 11/10 (a que vale hoje):**
| Linha | Doca | Rota de carregamento | Códigos |
|---|---|---|---|
| 7 | DOCA 05 | GO GYN | GO |
| 7 | DOCA 06 | SC BNU | SC, SC1 |
| 7 | DOCA 07 | RS NSR | RS, RS1 |
| 7 | DOCA 08 | SBN | SBN |
| 7 | DOCA 09 | CE FOR | CE |
| 7 | DOCA 10 | RJ SJM | RJ, RJ1, VDC |
| 4 | DOCA 14 | DC SSZ-SP | GRU 378-00, 378-01, 378-02, 378-03 |
| 4 | DOCA 14 | DC TBT-SP | GRU 402-00, 402-01, 402-03, 402-05 |
| 4 | DOCA 15 | SE AJU | SE, AL, MCZ |
| 4 | DOCA 16 | PR SJS | PR, PR1, CAC |
| 4 | DOCA 17 | PE JGS | PE, DC, BYE |
| 4 | DOCA 18 | BA FEC | BA, SBA, SNS |
| 4 | DOCA 19 | MG CGE | MG, MG1, CHV |
| 4 | DOCA 20 | PA ANA | PA |
| 2 | DOCA 21/22 | SP BRE | AC, AM, BAU, BVB, CDG, JDF, LDB, MIA, MRB, RO, SJP, SOD, SP, SP1, STM, TO, VCP, XAP, BJE, MA, PPB, JPN, NAT e "BRE - …" |
| 2 | DOCA 21/22 | DC JND 02-SP | GRU 381-06, 381-07, 381-12 e SP 395-05, 395-06, 395-07 |
| 2 | DOCA 23 | MOO | MOO e GRU 404-00, 404-03, 404-09, 404-10 |
| 3 | DOCA 44 | DC GRU | GRU, GRU 381-…, 404-…, 378-04, 402-02, 402-04 e SP 381-…, 405-00 |
| 3 | DOCA 43 | MS CGR | MS |
| 3 | DOCA 42 | MT CGB | MT |
| 3 | DOCA 41 | THE | PI, IMP |
| 3 | DOCA 40 | ES SRR | ES |
| 3 | DOCA 39 | SP RBP | NE, NE1 |
| 3 | DOCA 38 | DF BSB | DF |

**O que mudou de 04/10 para 11/10:**
- ES SRR passou da DOCA 08 para a DOCA 40, e SBN da DOCA 40 para a DOCA 08;
- GRU 378-00 saiu do MOO (DOCA 23) e foi para o DC SSZ-SP (DOCA 14);
- rota nova DC JND 02-SP nas docas 21/22.

### Como a doca é encontrada
- **Pelo código com o 2º trecho:** os DCs novos dependem do 2º trecho do código, por exemplo "GRU 378-01" vai para o DC SSZ-SP (DOCA 14) e "GRU 404-00" vai para o MOO (DOCA 23). Por isso a Falta de Bipagem na Expedição agora guarda os dois primeiros trechos do código.
- **Pelo nome da base:** no Envio Errado e na Triagem Errada, a doca sai do nome da base, por exemplo "DC SSZ-SP", "F ITQ-SP" ou "DC BAU-SP".
- **Código que não está na tabela:** aparece só o código e a doca fica "SEM DOCA".

### O que mudou em cada painel
- **Falta de Bipagem na Expedição:**
  - docas pela tabela nova;
  - a coluna e os gráficos de destino agora se chamam **"Rota de carregamento"**, por exemplo "DC SSZ-SP - DOCA 14";
  - o gráfico "Top 6 rotas de carregamento mais ofensoras por turno".
- **Triagem Errada (novo):**
  - doca pela **base destino** (para onde a remessa foi triada);
  - filtro **Doca**;
  - colunas "Rota de carregamento" e "Doca" na tabela;
  - gráficos de docas: por doca, por turno e rota + doca por turno;
  - tabelas "Docas mais afetadas" e "Turno × docas mais ofensoras".
- **Envio Errado:** docas pela tabela nova (próxima parada).
- **Expedição SC → SC:** usa a mesma tabela.

### Para conferir (o que eu supus pelos prints)
1. **MCZ** ficou no SE AJU (DOCA 15).
2. **"DC—BYE"** foi lido como os códigos DC e BYE, no PE JGS (DOCA 17).
3. **GRU com um 2º trecho que não está na tabela** cai no DC GRU (DOCA 44).
4. As **docas 21 e 22** têm a mesma lista: aparecem juntas como "DOCA 21/22".
5. Na Triagem Errada, a doca é a da **base destino**.

Se algo estiver diferente, me avise.

### Como mudar a tabela no futuro
A tabela fica no **`Config.gs`**, em `DOCK_TABLE_2026_10_04_` e `DOCK_TABLE_2026_10_11_`. Para uma tabela nova:
1. crie outra lista no mesmo formato;
2. acrescente uma linha `{from: 'AAAA-MM-DD', entries: …}` em `DOCKS_EXPEDICAO.versions`.

Os dias anteriores continuam com a tabela antiga.

### Como instalar
- **Google:** troque todos os `.gs` e `.html` pelos do ZIP V4.8 (nos dois projetos) e publique uma **Nova versão**.
  - Não precisa rodar nenhuma função.
  - Na primeira execução, a fila baixa de novo a lista da Falta de Bipagem na Expedição desde 04/10, para guardar o 2º trecho do código. Isso acontece uma vez só.
- **Node.js / Oracle:** envie o `JT_DASHMASTER_V4_8_NODE.zip` e rode `unzip -o JT_DASHMASTER_V4_8_NODE.zip && sudo systemctl restart dashmaster` (passo 9 do `node/ORACLE_CLOUD.md`).

## V4.7 — Fluxo de Lotes retirado e botão Atualizar para todos os indicadores de uma vez
**Pedido:** retirar o Fluxo de Lotes e atualizar de uma vez os dados de todos os indicadores.

### Fluxo de Lotes retirado
- Sai do menu, dos Resultados, da agenda e da fila. Não consulta mais o JMS nem gasta cota.
- Os dados antigos continuam na planilha.
- **Para trazer de volta:** Propriedade do script `REATIVAR_PAINEIS` = `lot_flow`.
- **V4.18:** de volta no painel principal, como **Criação de Lotes** (sem precisar de `REATIVAR_PAINEIS`).
- **Simulação da conta Gmail, painel principal:** **5,2 min por dia** (V4.6: 9 min) e 240 consultas por dia, de 20 mil. Das 9h às 23h, só a foto da Sem Movimentação a cada 2 h.

### Botão Atualizar: todos os indicadores de uma vez
Antes, o botão atualizava só o painel aberto. Agora um clique atualiza **todos os painéis do projeto**, em duas etapas. As mensagens no canto da tela mostram cada uma:
1. **Taxas e cartões de todos os painéis:** os resumos são pedidos ao JMS em paralelo, em até 1,5 min. O menu lateral e o painel aberto já mostram os números novos. Mensagem: "Taxas e cartões atualizados: 9 de 9 painéis".
2. **Listas, gráficos e tabelas de todos os painéis:** inclui os IDs de viagem de saída do SC → DC, o lote e o login da Triagem e a lista da Sem Movimentação. O painel aberto vem primeiro. Leva até 4,5 min, e o painel recarrega no fim.

**Dias atualizados em cada painel:**
- os mesmos da agenda das 6h e 8h: o último dia fechado, a janela de ontem do SC → SC e do SC → DC, e os dias anteriores ainda sem o número final;
- a foto de agora da Sem Movimentação;
- no painel aberto, também o período que está na tela, por exemplo "7 dias".

**Limites:**
- O que não couber no tempo fica na fila e termina em alguns minutos. Aparece a mensagem "Parte da lista ainda está baixando".
- Clicar de novo logo em seguida não consulta outra vez (espera de 1,5 min).
- Painel dos fluxos (Recebimento e Expedição): as taxas e os cartões vêm na hora; as listas, que são pesadas, continuam pela fila.

A agenda da V4.6 continua igual: painéis do dia às 6h e 8h, Sem Movimentação a cada 2 h, e nada fora disso além do botão.

### Versão Node.js na Oracle Cloud (grátis, sem os limites do Google)
- **Pacote novo `JT_DASHMASTER_V4_7_NODE.zip`:** todos os painéis num servidor só, inclusive Recebimento e Expedição, e a pasta `node`.
- **Passo a passo:** `node/ORACLE_CLOUD.md` — criar a conta e o servidor, entrar pelo PowerShell, instalar, criar o link da equipe, fazer cópia de segurança e atualizar para versões novas.
- **`node/instalar-oracle.sh`:** acerta o fuso, instala o Node.js 22, cria o serviço que liga sozinho e pede o AuthToken, a data inicial e o modo (agenda das 6h e 8h ou contínuo). Depois põe o histórico na fila. Pode rodar de novo sem perder dados.
- **`node/link-publico.sh`:** cria o link https fixo da equipe (Tailscale Funnel), com senha opcional. A tela Configurações nunca abre por ele; ela abre pelo túnel SSH.

**Como instalar:** troque todos os `.gs` e `.html` pelos do ZIP V4.7 (nos dois projetos) e publique uma **Nova versão**. Não precisa rodar nenhuma função.

## V4.6 — Agenda de atualização (6h e 8h), IDs de viagem de saída do SC → DC e um pouco mais de cota
**Pedido:**
- Não atualizar os indicadores a todo momento. Avaria, Falta de Bipagem (Recebimento e Expedição), Envio Errado, Triagem Errada, Expedição SC → SC e SC → DC atualizam **às 6h e às 8h**.
- Sem Movimentação **a cada 2 horas**; Fluxo de Lotes (sacas criadas) **a cada 3 horas**.
- Fora disso, só quando apertar o botão **Atualizar**.
- O limite de cota pode aumentar um pouco.
- SC → DC: mostrar os IDs de viagem de saída, puxados como no material enviado.

### Agenda (modo diário, o padrão)
| Painel | Atualiza sozinho |
|---|---|
| Envio Errado, Triagem Errada, Falta de Bipagem (Recebimento e Expedição), Avaria, SC → SC, SC → DC, Deslacre | **às 6h e às 8h** |
| Sem Movimentação | **a cada 2 h** (0h, 2h, 4h … 22h) |
| Fluxo de Lotes | **a cada 3 h** (0h, 3h, 6h … 21h) |
| Recebimento e Expedição: fluxo operacional (painel dos fluxos) | às 6h e às 8h |

- **Em cada horário (6h e 8h):**
  - o último dia fechado é baixado de novo: taxa e cartões, e a lista (gráficos e tabela) se mudou;
  - às 8h, ele confere o que o JMS ainda fechou depois das 6h;
  - os dias anteriores que ainda não têm o número final também entram.
- **SC → SC e SC → DC:** a janela deles vai das 14h às 13:59 do dia seguinte. Às 6h e 8h entram:
  - o último dia fechado (anteontem);
  - a janela de ontem, ainda em andamento até as 13:59 de hoje. Ela fica com o número final às 6h do dia seguinte.

  O painel continua abrindo no último dia fechado.
- **Fora dos horários nada é consultado sozinho.** Só o botão **Atualizar**.
- **Horário perdido** (fila parada pela cota, token vencido, gatilho atrasado): roda uma vez, na primeira execução depois.
- **Gatilho das 7h** (`auditYesterday`): não consulta mais nada no modo diário. A conferência dos dias esquecidos e a autocorreção da fila passaram para o horário das 6h.
- **Etiqueta embaixo dos filtros:** mostra a agenda do painel aberto ("Atualiza às 06h e 08h", "Atualiza a cada 2 h", "Atualiza a cada 3 h").

### Botão Atualizar: tudo na hora
Antes, o botão trazia só a taxa; a lista (gráficos, tabela) e os IDs de viagem esperavam a fila, 5 minutos ou mais. Agora ele traz na hora:
- a taxa;
- a lista do dia;
- os IDs de viagem de saída do SC → DC;
- o lote e o login da Triagem Errada (Consulta das bipagens).

Recebimento e Expedição (painel dos fluxos) continuam com a lista pela fila, porque são pesados.

### SC → DC: IDs de viagem de saída
A consulta é a do material: **Rastreamento do pacote** (`podTracking/inner/query/keywordList`, `trackingTypeEnum: WAYBILL`), remessa por remessa da lista "Qtd expedidos fora do prazo". Vale a linha "A encomenda expressa está [SP GRU] sendo enviada, para […]", com J&T Tracking Code 50 e tipo "Encomenda carregada". O ID é o "número do pedido" (`remark2`).

**Por que os IDs não apareciam:**
- **A consulta ia para o fim da fila.** Num projeto novo, com o histórico na fila, ela só rodava depois das listas e compactações de todos os dias.
- **Perto do limite de consultas do Google (80%), ela parava de vez.**

**O que mudou:**
- Os IDs vêm logo depois da lista do mesmo dia.
- Continuam perto do limite de consultas. São poucas: só as remessas fora do prazo, 100 por consulta.
- A linha também é reconhecida pelo tipo "Encomenda carregada" e pela descrição da etapa, se o código vier diferente. O ID também é lido do "número do pedido [ … ]" da descrição, se faltar o `remark2`.
- **Uma vez, ao instalar:** os últimos 31 dias com remessas sem ID entram de novo na fila. As remessas que antes vieram sem a linha de carregamento também são consultadas de novo.
- O botão Atualizar no SC → DC consulta na hora as remessas ainda sem ID.

**Para conferir no JMS real:** rode `diagnosticarViagensSCDC`. Ele mostra, para algumas remessas do dia, o ID de chegada → o ID de saída achado, sem o número das remessas.

### Cota
- **Economia:** a partir de **90%** das consultas do dia (antes 80%).
- **Parada:** em **97%** (antes 95%).
- **IDs de viagem e Consulta das bipagens:** dos dias recentes, continuam também na economia.

**Simulação da conta Gmail** (90 min/dia de gatilhos, 20 mil consultas/dia, volumes reais do SP GRU):

| | V4.5 (uma vez por dia) | **V4.6 (agenda)** |
|---|---|---|
| Painel principal, uso por dia | 4,5 min · 230 consultas | **9 min · 311 consultas** |
| Painel principal, dia do histórico | 65,6 min | **68,2 min** |
| Painel dos fluxos, uso por dia | 41 min / 30 min | **41 min / 30 min** (igual) |
| SC → DC, IDs de viagem de saída | só depois de toda a fila | **todos os dias completos** |

No painel principal, as consultas do último dia simulado ficaram concentradas às **6h** (188), **8h** (11) e nos horários da Sem Movimentação e dos Lotes. Das 9h às 23h, nenhum painel do dia foi consultado.

### Propriedades do script (opcionais)
| Propriedade | Para que serve |
|---|---|
| `HORAS_ATUALIZACAO` | Horários dos painéis do dia. Padrão `6,8`; exemplo: `5,7,9` |
| `HORAS_ATUALIZACAO_SC` | **V4.12.3:** horários da tarde do SC → SC e SC → DC (o dia deles fecha às 14h). Padrão `15,17` |
| `SEM_MOVIMENTACAO_HORAS` | Intervalo da Sem Movimentação, em horas (padrão `2`) |
| `LOTES_HORAS` | Intervalo do Fluxo de Lotes, em horas (padrão `3`) |
| `MODO_ATUALIZACAO` = `continuo` | Volta à coleta contínua (hoje a cada 30 min, revalidação de hora em hora) |

`HORA_ATUALIZACAO` (V4.5) não vale mais: use `HORAS_ATUALIZACAO`.

**Como instalar:** troque todos os `.gs` e `.html` pelos do ZIP V4.6 (nos dois projetos) e publique uma **Nova versão**. Não precisa rodar nenhuma função.

## V4.5 — Atualização diária: cada dia é baixado uma vez e fica salvo
**Pedido:** não atualizar o tempo todo. Baixar uma vez, deixar salvo e, quando virar o dia, baixar só o dia novo.

**Como funciona agora (modo diário, o padrão):**
- **Cada dia fechado é baixado uma vez:** a taxa, os cartões e a lista (gráficos e tabela). Depois fica salvo e **nunca é consultado de novo**.
- **O dia novo entra sozinho depois que fecha:**
  - todos os painéis: **a partir das 7h** do dia seguinte;
  - SC → SC e SC → DC: **a partir das 14h**, porque a janela deles vai das 14h às 13:59 do dia seguinte.
- **Não tem mais:**
  - atualização de hoje a cada 30 min;
  - revalidação de hora em hora dos últimos 3 dias;
  - foto da Sem Movimentação a cada 5 min (agora é uma foto por dia, às 7h).
- **Hoje:** os números do dia em andamento só aparecem pelo botão **Atualizar** do painel, quando você quiser.
- **Se a fila ficar parada** (cota, token vencido): os dias que não foram baixados entram sozinhos quando ela voltar. O painel confere os 7 últimos dias fechados.
- Um dia que tinha sido baixado **antes** de fechar (versões anteriores, ou o Atualizar no meio do dia) é baixado de novo **uma vez**, depois que fecha, para ficar com o número final.
- O painel mostra a etiqueta **"Atualização diária · 07h"** embaixo dos filtros.

**Economia (simulação da conta Gmail, 90 min/dia de gatilhos, 20 mil consultas/dia):**

| | V4.4.2 (contínuo) | **V4.5 (diário)** |
|---|---|---|
| Painel principal, uso por dia | 49 min · 1.344 consultas | **4,5 min · 230 consultas** |
| Painel principal, dia do histórico | 74,5 min | **31,9 min** |
| Painel dos fluxos, uso por dia | 76 min · 10.393 consultas | **41 min · 5.301 consultas** |
| Painel dos fluxos, dia do histórico | 142 execuções barradas pela cota, 9 tarefas pendentes | **nenhuma barrada, fila vazia** |

**Propriedades do script (opcionais):**

| Propriedade | Para que serve |
|---|---|
| `HORA_ATUALIZACAO` | Hora em que o dia de ontem é baixado (0 a 23; padrão `7`). **V4.6:** trocada por `HORAS_ATUALIZACAO` (padrão 6h e 8h) |
| `MODO_ATUALIZACAO` = `continuo` | Volta ao comportamento antigo: hoje a cada 30 min e os 3 últimos dias revalidados de hora em hora |

A versão Node.js continua com a coleta contínua, porque lá não existe cota.

**Como instalar:** troque todos os `.gs` e `.html` pelos do ZIP V4.5 (nos dois projetos) e publique uma **Nova versão**. Não precisa rodar nenhuma função.

## V4.4.2 — Cota de consultas do Google: sem o aviso vermelho e com economia antes de acabar
**O problema:** o Google limita as consultas externas (UrlFetch) **por conta**: 20 mil por dia na conta Gmail e 100 mil no Workspace. A fila consultava até a cota acabar. Depois disso:
- o resto do dia ficava sem atualização nenhuma, nem os números de hoje;
- o painel mostrava em vermelho "Erro: Cota diária de consultas externas do Google (UrlFetch) esgotada", como se fosse um erro do dia.

**O que mudou:**
- **Sem o aviso vermelho.** Cota do Google não é erro do dia, então não é mais gravada nem mostrada assim, incluindo as gravações antigas. Quando a cota acaba, aparece só o aviso amarelo no topo, que diz que a importação volta sozinha e a hora da nova tentativa (de hora em hora).
- **Economia antes de acabar.** Cada consulta é contada no dia. Com **80%** da cota usada, a fila só atualiza **hoje e ontem**:
  - continuam os resumos (cartões e menu lateral) e as listas desses dias;
  - ficam para o dia seguinte o histórico, a Consulta das bipagens, os IDs de viagem e o detalhe pesado do Recebimento e da Expedição.
  
  Com **95%**, a fila espera o dia seguinte. O painel mostra um aviso amarelo com o uso do dia, por exemplo "16.800 de 20.000 consultas usadas hoje".
- **Propriedade opcional `COTA_URLFETCH_DIA`:** troca o limite. Exemplo: `15000`, para guardar mais folga para o botão Atualizar.
- **Versão Node.js:** sem mudança, porque lá não existe cota do Google.

**Lembrete:** a cota é **por conta Google**. O painel dos fluxos (Recebimento e Expedição) precisa ficar em **outra conta**. Na mesma conta, os dois painéis dividem as mesmas 20 mil consultas.

**Como instalar:** troque todos os `.gs` e `.html` pelos do ZIP V4.4.2 (nos dois projetos) e publique uma **Nova versão**. O aviso vermelho some na hora (Ctrl+F5 no painel).

## V4.4.1 — Propriedades do script voltam a ser editáveis (troca do AuthToken)
**O problema:** o painel guardava o controle interno nas mesmas **Propriedades do script** onde ficam o AuthToken e as configurações. Esse controle inclui progresso de download, planos, fila, migrações e limites aprendidos do JMS. Com o tempo passou de 50 propriedades, e o editor do Apps Script avisa que passou do limite e não deixa mais editar, nem trocar o `JMS_AUTHTOKEN`. No painel principal piorava: o progresso do Recebimento e da Expedição, que saíram desse painel, nunca era apagado.

**A correção:**
- O controle interno passa para as **Propriedades do usuário** do projeto. Elas não aparecem em Configurações do projeto e têm cota própria.
- Nas **Propriedades do script** ficam só as configurações (`JMS_AUTHTOKEN`, `JMS_AUTH_MODE`, `DATA_START_DATE`, `PAINEIS`…) e os IDs da planilha e das pastas.
- As propriedades antigas que não servem mais são apagadas:
  - progresso e planos de painel desligado no projeto;
  - dias que já saíram da janela de detalhe;
  - controle diário de dias passados.
- Isso roda sozinho no começo da fila (uma vez por dia). Também pode ser rodado à mão pela função **`organizarPropriedades`**.

**O que fazer (nos dois projetos: principal e fluxos):**
1. Troque o conteúdo de todos os `.gs` e `.html` pelos do ZIP V4.4.1 e publique uma **Nova versão**.
2. No editor, escolha a função **`organizarPropriedades`** e clique em ▶ **Executar**.
   - Se pedir autorização, autorize.
   - O Registro de execução mostra quantas propriedades saíram e os **nomes** das que ficaram, nunca os valores.
3. Abra **Configurações do projeto → Propriedades do script**. A lista fica curta e editável. Troque o **`JMS_AUTHTOKEN`** e salve. A fila volta sozinha.

**Importante:**
- Rode `organizarPropriedades`, `setupProject` e as outras funções com a **mesma conta Google dona do projeto**, a que publica o app da Web e criou os gatilhos. O controle interno fica nas propriedades dessa conta.
- Não precisa recriar as propriedades nem os gatilhos.

## V4.4 — Triagem errada sem informação completada e novo painel Deslacre
**Como instalar:** use o ZIP **JT_DASHMASTER_V4_4_PRINCIPAL.zip** no projeto que você já usa.
1. Troque o conteúdo de **todos** os `.gs` e `.html` pelos do ZIP. Não tem arquivo novo para criar.
2. Clique em Implantar → Gerenciar implantações → ✏️ → **Nova versão**.

O painel dos fluxos (**JT_DASHMASTER_V4_4_FLUXOS.zip**) recebe o mesmo código, mas não mostra a Triagem nem o Deslacre. Atualize-o também, para os dois ficarem na mesma versão.

### Triagem errada: Número da Saca e Operador sem informação
Algumas remessas vêm do JMS sem **Número da Saca**, sem **Unidade de Empacotamento** e sem **Operador do Bipe de Envio no Carregamento**. Agora o painel completa essas informações sozinho, como no PDF:
1. Pega as remessas da Triagem que estão **sem lote ou sem login**.
2. Consulta essas remessas em **Operação > Consulta do pacote > Consulta das bipagens (tempo real)** (`scanRecordQuery/listPage`), com o mesmo payload da captura.
3. Fica só com os bipes de **Tipo de bipagem = "Encomenda inserida em lote"** e **Base de escaneamento = SP GRU**. Se tiver mais de um bipe, vale **o primeiro** (o mais antigo).
4. Preenche só o que está vazio:
   - **Número do lote** → coluna **Número do lote** (Número da Saca), no gráfico "Lotes ofensores" e no filtro;
   - **Digitalizador** → **Login**.
5. **Unidade de Empacotamento** sem informação continua como **SP GRU**, a mesma regra de antes.

**Como funciona por trás:**
- A consulta é uma tarefa nova na fila e roda depois que a lista do dia é baixada.
- O que foi achado fica guardado por dia. Quando a lista do dia é baixada de novo, o lote e o login voltam sem consultar outra vez.
- Remessa que não tem o bipe "Encomenda inserida em lote" na SP GRU continua sem informação. Ela é consultada no máximo 2 vezes.
- Os dias da Triagem que já estavam baixados entram na fila sozinhos, uma vez, do mais novo para o mais antigo.
- Custo: cada remessa tem uns 20 bipes, então cada consulta de 100 linhas cobre cerca de 5 remessas. São poucas dezenas de consultas por dia.
- Se o JMS recusar a consulta, a Triagem continua igual (taxa, gráficos e tabela), com um aviso no LOG. No editor do Apps Script, rode **`diagnosticarBipagensTriagem`** para ver o motivo.

### Novo painel: Deslacre (linha secundária)
Aparece no menu como **"Deslacre (linha secundária)"**, no painel principal.

**De onde vêm os dados:**
- **Lista de IDs:** Transporte > Transporte de linha secundária > Gestão de viagens de linha secundária > **Consulta de Viagens Secundárias** (`tmsBranchTrackingDetail/page`). Os filtros são os da tela:
  - PDD de chegada = **SP GRU (30001)**;
  - Status = **Concluído**.
  
  A consulta pega as saídas da véspera e do dia, para incluir a viagem que sai à noite e chega de madrugada.
- **Bipe de deslacre:** coluna **"Horário de deslacração do veículo"**. Vazia = **ID sem bipe de deslacre**.
- **Bipe de recebimento:** em cada ID, **Registros de carga e descarga** → Bipe de descarregamento da SP GRU → coluna **"Data final"** (`loading/scan/list?shipmentNo=…`).
- **Tempo de cada ID:** Data final − horário do deslacre, em minutos. Se o ID tiver mais de um registro de descarregamento, vale a **mediana** deles. ID com deslacre mas sem registro de descarga fica sem tempo.
- **Dia e turno:** pelo horário do deslacre ("vamos medir pela data dessa coluna"). O ID **sem** deslacre usa o horário de chegada do veículo, que é o turno que deveria ter dado o bipe.

**Cartões:**
- **IDs sem bipe de deslacre**, com o % dos IDs do dia e o dia anterior.
- **Tempo mediano: deslacre → bipe de recebimento**, com o dia anterior.
- **ID com maior tempo mediano**, com o tempo, a viagem e o PDD de saída.
- **IDs de viagem**: quantos chegaram, com e sem deslacre.
- **Um cartão por turno (T1, T2, T3)**. Cada um mostra:
  - quantos IDs ficaram sem deslacre;
  - o tempo mediano do turno;
  - o ID de **maior mediana** do turno.

**Gráficos:**
- Turnos com maior falta de bipe de deslacre (T1, T2 e T3 sempre aparecem).
- Evolução: falta de bipe de deslacre dia a dia (destaca o dia com mais falta).
- Tempo mediano do deslacre até o bipe de recebimento por turno.
- Os 10 IDs que mais demoraram do deslacre ao bipe de recebimento.
- PDD de saída que mais mandou.
- PDD de saída dos IDs sem bipe de deslacre.

**Filtros:** Número do ID · Nome da viagem · PDD de saída · Turno.

**Tabela "Informações gerais":** uma linha por ID de viagem. Colunas:
- data, Número do ID, Nome da viagem, PDD de saída, Turno;
- se teve bipe de deslacre;
- Tempo real de chegada, Horário de deslacração do veículo, Bipe de recebimento (Data final);
- **Tempo mediano** de cada ID;
- placa e transportadora.

**Também:**
- Nos **Resultados**, o Deslacre aparece com o % de IDs sem deslacre por dia (sem meta) e a quantidade.
- Relatório PDF/Excel: o mesmo de sempre, com a tabela do Deslacre.
- **Atualização:** a lista de hoje e de ontem é refeita de hora em hora (na conta Gmail, a cada 3 h). Os Registros de carga e descarga só são consultados de novo para os IDs novos, os sem Data final ou os que ainda estão descarregando. São cerca de 45 IDs por dia, então cerca de 50 consultas por dia.
- **Se der erro:** no editor do Apps Script, rode **`diagnosticarDeslacre`**. Ele testa a lista e os registros de até 5 IDs, sem mostrar placa nem motorista. Se o JMS recusar os cabeçalhos de rota, mande a URL e o "Payload" da tela (sem AuthToken e sem Cookie) e preencha `JMS_ROUTENAME_UNSEAL`.

### Cota do Google (simulação da conta Gmail, painel principal, 7 dias de histórico)
| | V4.3 | V4.4 |
|---|---|---|
| Uso por dia, depois do histórico | 40,8 min | **48,8 min** (Triagem +0,8 · Deslacre +7) |
| Dia do histórico | 61,8 min | 74,2 min |
| Execuções barradas pela cota | 0 | **0** |
| Fila no fim | vazia | **vazia** |

O Deslacre gasta como os outros painéis:
- o resumo de hoje e de ontem é atualizado o dia todo (cerca de 4 min/dia);
- a lista e os Registros, a cada 3 h (cerca de 2 min/dia).

Continua sobrando quase metade da cota da conta Gmail.

### SC → DC
O PDF "Fazer alterações no dashboard de Expedição SC → DC _2" é **o mesmo arquivo** da V4.1 (ID de viagem de saída pelo Rastreamento do pacote), que já está no painel. Não teve mudança nova no SC → DC.

## V4.3 — Dois pacotes prontos: painel principal e painel dos fluxos
Agora vêm **dois ZIPs, cada um já configurado**. Não precisa preencher `PAINEIS` / `PAINEIS_FORA` para separar.

| Pacote | O que mostra | Onde instalar |
|---|---|---|
| **JT_DASHMASTER_V4_3_PRINCIPAL.zip** | Todos os painéis, menos Recebimento e Expedição (fluxo operacional) | No projeto do Apps Script que você já usa (o link não muda) |
| **JT_DASHMASTER_V4_3_FLUXOS.zip** | Só Recebimento e Expedição (fluxo operacional), com o nome "Fluxo operacional" | Num projeto novo, em **outra conta Google** (cota própria) |

**Como instalar:** cada ZIP tem um `LEIA_ESTE_PAINEL.md` com o passo a passo daquele painel.

**O que muda entre os pacotes:**
- Os dois têm os mesmos arquivos `.gs` e `.html`.
- Só uma linha do `Config.gs` muda (`PACOTE_PAINEIS_`), e é ela que diz qual painel é qual.
- As Propriedades do script `PAINEIS`, `PAINEIS_FORA` e `NOME_PAINEL` continuam funcionando e, se preenchidas, valem mais que o pacote.

**Para quem mexe no código:**
- O repositório continua com um código só, com todos os painéis.
- Os dois pacotes saem de `node tools/gerar_paineis.js`, que grava em `dist/`.

## V4.2 — Painel separado para os fluxos (Recebimento e Expedição)
Os dois fluxos operacionais são os painéis mais pesados: cerca de 550 mil remessas por dia no Recebimento e 117 mil na Expedição. Agora o mesmo código pode virar **dois painéis**: o principal, sem os fluxos, e um painel só dos fluxos. Isso é configurado por uma propriedade do script, sem copiar código diferente.

| Propriedade do script | Para que serve |
|---|---|
| `PAINEIS_FORA` = `arrival_flow,send_flow` | **No painel principal:** mostra e baixa todos os painéis, menos os fluxos |
| `PAINEIS` = `arrival_flow,send_flow` | **No painel dos fluxos:** mostra e baixa só os dois fluxos |
| `NOME_PAINEL` (opcional) | Nome que aparece embaixo do logo e na aba do navegador (ex.: `Fluxo operacional`) |

Um painel desligado sai do menu e dos Resultados, não entra na fila e não gasta cota. Se o nome estiver errado, o painel mostra todos os painéis, então nunca abre vazio.

**Importante:** a cota diária do Google é **por conta Google**, não por projeto. Dois projetos na **mesma conta** dividem os mesmos 90 min/dia. Para ganhar cota, o painel dos fluxos precisa ficar em **outra conta Google** (por exemplo, um segundo Gmail).

**Resultado na simulação da conta Gmail** (90 min/dia, volumes reais do SP GRU):

| | Tudo num projeto só | Principal sem os fluxos | Painel só dos fluxos (outra conta) |
|---|---|---|---|
| Uso por dia (depois do histórico) | 87,6 min (sem folga) | **40,8 min** (metade livre) | 75,7 min |
| Dia do histórico | 90,3 min, 247 execuções barradas pela cota | 61,8 min, **nenhuma barrada** | 91,8 min, 142 barradas (só no 1º dia) |
| Fila no fim | 10 pendentes | **vazia** | 9 pendentes (histórico da Expedição) |
| IDs de viagem da Expedição (dia inteiro) | 15.600 de 117.618 | — | **117.618 de 117.618** |

No painel só dos fluxos, os tetos diários passam a ser Recebimento **40 min** e Expedição **45 min** (antes, 35 e 20 min, divididos com os outros painéis). `RECEBIMENTO_MIN_POR_DIA` e `EXPEDICAO_MIN_POR_DIA` continuam mandando, se estiverem preenchidas. O histórico da Expedição é pesado e, na conta Gmail, avança cerca de 1 dia por dia. Os dias recentes ficam completos.

**Como montar o painel dos fluxos (uma vez):**
1. Entre com **outra conta Google** e crie um projeto novo em script.google.com.
2. Copie para ele **todos os arquivos** do ZIP: os mesmos `.gs` e `.html` e o `appsscript.json`. Para ver o `appsscript.json` no editor, ative "Mostrar arquivo de manifesto" em Configurações do projeto.
3. Em Configurações do projeto → Propriedades do script, coloque:
   - as mesmas credenciais do principal: `JMS_AUTHTOKEN`, `JMS_AUTH_MODE` e as outras que você usa;
   - `DATA_START_DATE`;
   - `PAINEIS` = `arrival_flow,send_flow`;
   - `NOME_PAINEL` = `Fluxo operacional`, se quiser.
4. Execute `setupProject`. Ele cria a planilha do banco e os gatilhos nessa conta.
5. Execute `startFullHistory`.
6. Clique em Implantar → Nova implantação → App da Web. O link que aparece é o **link do painel dos fluxos**.

**No painel principal:** em Propriedades do script, coloque `PAINEIS_FORA` = `arrival_flow,send_flow` e publique uma Nova versão. Os fluxos saem do menu e a fila deles para. Os dados antigos ficam na planilha, mas não são mais usados.

**Lembretes:**
- Quando o AuthToken do JMS vencer, troque nos **dois** projetos.
- A abertura das páginas fica parecida. O ganho está na fila: os dados do principal ficam em dia, sem parar pela cota, e os fluxos ganham cota própria.

## V4.1 — Expedição SC → DC: ID de viagem de SAÍDA (Rastreamento do pacote)
**Antes:** o ID de viagem vinha da coluna "ID Viagem Veículo de Chegada" da tabela secundária. **Agora:** o painel consulta **remessa por remessa** no **Rastreamento do pacote**, como no PDF:
- Vale a linha **"A encomenda expressa está [SP GRU] sendo enviada, para […]"**, com **J&T Tracking Code 50** e tipo **"Encomenda carregada"**.
- O ID é o **"número do pedido"** dessa linha, o **ID da viagem de saída**.
- O bipe de chegada (ID de chegada) e o carregamento em outra base (ex.: DC GRU-SP enviando adiante) **não** contam.
- Se houver mais de um carregamento na SP GRU, vale o da próxima parada da remessa e mais perto do horário de expedição.

**O que mudou no SC → DC:**
- **Cartão:** "ID VIAGEM DE SAÍDA OFENSOR", o ID com mais remessas fora do prazo, somando todas.
- **Gráfico:** "IDs de viagem de saída mais ofensores", com a soma por ID. "Sem informação" fica de fora. Embaixo do título aparece quantas remessas já foram consultadas no Rastreamento.
- **Tabela:** a coluna "ID viagem veículo de chegada" virou **"ID viagem de saída"**.
- **Filtro:** "ID viagem de saída".

**Como funciona a coleta:**
- **Quando consulta:** depois que a lista do dia ("Qtd expedidos fora do prazo") é baixada, a fila consulta só as remessas ainda não consultadas. São até 100 remessas por consulta, várias consultas ao mesmo tempo.
- **Dias já baixados:** entram na fila sozinhos, uma vez. Até a consulta de cada dia, a coluna fica vazia. O ID de chegada antigo nunca aparece como se fosse de saída.
- **Se o JMS recusar só o Rastreamento:** pausa só essa consulta. A taxa, a lista e os cartões do SC → DC continuam.

**Cota do Google (Apps Script):** na simulação da conta Gmail (90 min/dia), a consulta dos IDs de saída custa **cerca de 1 min por dia** a mais. São poucas consultas, porque só as remessas fora do prazo entram e vão 100 por consulta. Nenhuma execução passou de 6 min e todos os indicadores ficaram completos.

**Para conferir no JMS real:** rode **`diagnosticarViagensSCDC`** em Configurações → Executar função (Node.js) ou no editor (Apps Script). Ele mostra, para algumas remessas do dia, o ID de chegada antigo → o ID de saída achado, sem o número das remessas.

**Instalação:** atualize todos os arquivos do ZIP. No Apps Script, publique uma Nova versão. No Node.js, troque os arquivos e reinicie o servidor.

## V4.0 — Versão Node.js: o mesmo painel, sem o limite do Google
- **Nova opção: rodar o painel num computador da base, com Node.js**, em vez do Google Apps Script. Os arquivos do painel são os mesmos.
- **Acaba o limite do Google:** não há mais 90 min/dia de gatilhos, 20 mil consultas/dia nem 6 min por execução. A fila do JMS roda a cada 1 minuto, o dia inteiro.
- **O painel fica igual** (cartões, gráficos, Maomao, tema escuro, PT-BR/中文, relatórios) e responde mais rápido.
- **O AuthToken, o histórico e os diagnósticos ficam na tela Configurações** (`http://localhost:3000/config`). Ela substitui as Propriedades do script e o botão ▶ Executar do editor.
- **Conferido em teste com um JMS simulado pela rede:** os números do painel no Node.js são **iguais** aos da simulação do Apps Script em seis indicadores.
- **Link público, como o do Google:** com o Tailscale Funnel (grátis), o `node/link-publico.bat` cria um link `https://…ts.net` fixo que abre de qualquer lugar. A tela Configurações nunca abre por esse link.
- **Passo a passo:** `node/LEIA_NODE.md`. Para começar, instale o Node.js LTS, dê dois cliques em `node/iniciar.bat` e abra `http://localhost:3000/config`.

**Quem continua no Google:** nada muda. Atualizar o Apps Script com estes arquivos é opcional (a única diferença é o número da versão).

## V3.40 — Maomao animado quadro a quadro (o corpo mexe, a imagem não balança)
- O Maomao virou uma **animação de verdade, quadro a quadro** (como um GIF), feita a partir das duas imagens enviadas. A imagem inteira não balança mais.
- **Na meta, Maomao dança:** dá pulinhos, soca o ar com um braço de cada vez, chuta a perna e mexe a cabeça e as orelhas no ritmo.
- **Fora da meta, Maomao chora:** soluça, balança a cabeça, as orelhas murcham, as mãos tremem no peito e as lágrimas escorrem.
- O fundo é transparente e fica bom nos temas claro e escuro.
- Quem ativou "reduzir movimento" no sistema vê o Maomao parado (o primeiro quadro).
- As animações ficam dentro do `Mascot.html`, sem link externo, então funcionam no Apps Script sem liberar nada.

**Instalação:** atualize o `Mascot.html`, o `Styles.html` e o `Config.gs` (ou todos os arquivos do ZIP) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Recarregue com Ctrl+F5.

## V3.39 — Tema escuro como padrão (topo escuro também)
- O painel **abre no tema escuro**. Quem preferir o claro clica no ☀️, e essa escolha fica guardada no navegador.
- O topo (título, botões e datas) fica escuro, e o botão **Aplicar** fica vermelho no escuro (antes, branco).
- A página já nasce escura, sem piscar em branco ao abrir.

**Instalação:** atualize todos os arquivos do ZIP e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Recarregue com Ctrl+F5.

## V3.38 — Avaria em ppm, Maomao novo (dançando/chorando) acima dos cartões, letras maiores e tema escuro
**Avaria em ppm:** a taxa da Avaria aparece em **ppm**, o número do JMS por milhão (ex.: **189,72 ppm**). A meta aparece como **≤ 90,00 ppm** e a variação em ppm. Vale para o painel, o menu lateral, os Resultados e os relatórios. A conta não muda.

**Maomao novo**
- Usa as **duas imagens que você mandou**, com o fundo removido para funcionar no tema claro e no escuro.
- As imagens chegaram **paradas** (1 quadro; o chat converteu os GIFs), então o movimento é feito pelo painel:
  - **na meta:** Maomao **dançando**, pulando, girando e balançando, com notas ♪ e estrelas;
  - **fora da meta:** Maomao **chorando**, soluçando, com lágrimas caindo e gotas;
  - **sem taxa oficial:** parado e cinza.
- Para usar os GIFs originais, troque o `src` das imagens em `Mascot.html` (instruções no próprio arquivo).
- O quadro do Maomao ficou **em cima dos cartões**, com **letras maiores**: título 30 px, texto 17 px e meta 40 px.

**Tema escuro:** botão 🌙/☀️ no topo, ao lado de PT-BR/中文. Fundo grafite com o vermelho da J&T; o cartão principal, os botões e os cabeçalhos das tabelas continuam vermelhos. Gráficos, rótulos e cores dos turnos se ajustam ao tema. A escolha fica guardada no navegador de cada pessoa. *(V3.39: o padrão passou a ser o tema escuro.)*

**Instalação:** atualize todos os arquivos do ZIP. O `Mascot.html` mudou: troque o conteúdo inteiro. Publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão) e recarregue com Ctrl+F5.

**Testes:** 454 verificações, mais o painel no navegador em tema claro e escuro, em português, em chinês e na largura de celular.

## V3.37 — Sem Movimentação: Tempo real sempre a foto de AGORA, só da linha mais nova
**O que os seus prints mostraram (06/10, v3.36.0):** o cartão vermelho dizia "consultado em **05/10/2026, 23:35**" e "Linha mais nova do JMS: **—** · 04/10/2026 22:59:55", com total **14.781**. O menu lateral mostrava 8.392 (a foto de hoje).

**As causas**
1. **Data herdada:** ao abrir a Sem Movimentação vindo de outro painel, ela herdava a data dele (ontem). No Tempo real a data fica escondida, então o painel mostrava a foto de **ontem** como se fosse a de agora, e a busca automática não rodava.
2. **Foto somada:** essa foto de ontem tinha sido gravada pela versão antiga (V3.28), que **somava todas as linhas** da tabela. Por isso o tipo "—" e os 14.781: eram os dados gerais.

**Agora**
- **Sempre hoje:** o Tempo real é sempre hoje, no painel e no servidor, venha de onde vier.
- **Sem fotos somadas:** fotos somadas da versão antiga nunca mais aparecem.
- **Só linhas com tipo:** a linha escolhida é a do maior "Horário da última operação" **com tipo de bipe**. Uma linha de total (soma de tudo, sem tipo) nunca é escolhida. O tipo é reconhecido pelo código (中心到件) ou pelo nome da tela (Chegadas ao centro).
- **Sem lista de tudo:** se a linha mais nova tiver um tipo que o painel não conhece, nenhuma lista é baixada (antes, baixava as listas de todos os tipos juntos), e o painel mostra o motivo.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Depois recarregue o painel com Ctrl+F5.

**Testes:** 454 verificações, incluindo: painel aberto vindo de outro (mostra hoje), foto somada da versão antiga ignorada, linha de total nunca escolhida e linha sem tipo sem lista de tudo.

## V3.36 — Sem Movimentação: só a linha MAIS NOVA da tabela do JMS
**O pedido (print com as 4 linhas: 08:37:11, 08:37:13, 08:57:27 e 08:59:50):** usar só a linha atual, a de **08:59:50**, e ignorar as mais antigas.

**O que estava errado**
- **Escolha da linha:** desde a V3.34, o painel escolhia a linha com o horário "mais próximo do relógio do Brasil". Se o horário do JMS está adiantado (outro fuso), todas as linhas ficam "no futuro" e a mais próxima do relógio é a **mais antiga**.
- **Data da linha:** se a linha do tempo real vinha com uma data diferente da de hoje, a consulta inteira era descartada e o painel ficava com a foto antiga.

**Agora**
- **Uma linha só:** vale a linha com o **maior "Horário da última operação"** (a mais nova), em qualquer fuso. As outras são ignoradas: cartões, gráficos, filtros e a lista de pedidos vêm só dessa linha. Só um horário absurdo (mais de 1 dia à frente) fica de fora, como dado inválido.
- **Sem descartar a tabela:** no Tempo real, a tabela do JMS vale sempre como a de agora, mesmo que a linha traga outra data.
- **Cartão vermelho:** "Linha mais nova do JMS: tipo · horário (das N linhas da tabela; as mais antigas são ignoradas)".

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 451 verificações, incluindo as 4 linhas do seu print (fica a de 08:59:50), o JMS com horário de outro fuso e a linha com a data de ontem.

## V3.35 — Avaria: a taxa é sempre a do JMS (o painel não calcula)
**O pedido:** seguir o JMS. A taxa de cada opção (Todos, Pedido principal, Pedido secundário) tem que ser o **总破损率** da tabela do JMS, nunca uma conta do painel.

**O que mudou**
- **Taxa:** sempre um número que o JMS devolve. Com "Pedido principal/secundário", o JMS manda dois campos de taxa: um com a Qtd processada de Todos (por isso aparecia a taxa de Todos) e outro com a da opção, que é o 总破损率 da tela. O painel usa o campo do JMS que é a taxa da linha da opção. Se nenhum for, usa o `breakageRateTotal` do JMS.
- **O que saiu da V3.33:** a conta própria e a correção na leitura.
- **Taxas antigas das opções:** as gravadas até a V3.34 não valem mais e são consultadas de novo no JMS (fila, uma vez). Enquanto isso:
  - ao escolher "Pedido principal" ou "Pedido secundário", o painel consulta **na hora** no JMS os dias abertos e o dia anterior;
  - o botão **Atualizar** também consulta a taxa de cada opção (antes, só Todos).
- **Filtro:** "Pedidos principais/filhos" sempre tem **Pedido principal** e **Pedido secundário**, como o JMS, mesmo com 0 avarias numa delas.
- **Cartão da taxa do dia:** mostra a linha do JMS, para conferir com a tela: **Qtd processada · 总破损票数 · 总破损率** da opção escolhida.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 448 verificações, incluindo: tela de 06/10 (Todos 189,72; principal 190,51, pelo campo do JMS); nenhum campo bate (taxa = breakageRateTotal do JMS, sem conta); taxa antiga não vale e é consultada na hora; Atualizar consulta as opções.

## V3.34 — Sem Movimentação em Tempo real: UMA linha só, a mais próxima de agora, buscada na hora
**O pedido:** no Tempo real, só **uma linha** da tabela do JMS, a do **Horário da última operação mais próximo de agora**. Essa tabela muda a cada bipe (o horário anda quando o pedido é encontrado). Nada de todas as linhas juntas nem de dias anteriores.

**O que estava errado**
- O painel mostrava a linha gravada pela sincronização, que podia ter até 1 hora. No JMS, a linha mais recente já era outra.
- Apareciam outras linhas: a "Tabela do JMS" com todos os tipos de bipe (V3.32), a "Dados gerais" com 14 dias, o gráfico de 30 dias e o "Dia anterior" nos cartões.
- Quando a linha mais recente trocava de tipo, a lista de pedidos da linha anterior continuava aparecendo até a nova chegar.

**Agora, no Tempo real**
- **Busca na hora:** ao abrir o painel (se a linha gravada tem mais de 5 min), no botão **Atualizar** e **a cada 5 min** com a aba aberta, o painel consulta o JMS:
  1. a tabela com os 6 tipos de bipe;
  2. fica com a linha do horário mais próximo de agora;
  3. mostra os cartões dessa linha na hora;
  4. em seguida, baixa a lista "Total de pedidos sem movimentação" dessa linha.
- **Uma linha em tudo:** cartões, gráficos, filtros, turnos e a tabela de pedidos vêm só dessa linha e da lista dela. Pedidos de outro tipo nunca entram. Se a linha mudou e a lista nova ainda não chegou, a lista antiga sai do painel.
- No fim do painel, **"Linha do JMS usada no painel"** mostra só essa linha. Saíram a tabela com todas as linhas, a "Dados gerais" de vários dias, o gráfico de 30 dias, a minicurva e o "Dia anterior".
- O cartão vermelho diz **"Tempo real"**, a hora da consulta e a linha usada (tipo e horário).
- A linha é escolhida pelo horário lido como data e hora, mesmo com outra grafia (ex.: `2026/10/5 7:59`). Um horário inválido no futuro não ganha da linha certa.

**Cota:** essas buscas são feitas pela página e **não gastam a cota diária dos gatilhos**. No ciclo de 5 min, a lista só é baixada de novo quando a linha muda de tipo ou a gravada tem 30 min ou mais. Isso economiza as consultas externas do Google (UrlFetch). Ao abrir e no Atualizar, a lista é baixada sempre que a linha mudou.

**Histórico:** continua com a Data de início e final. A tabela do fim mostra só a linha usada do dia mostrado, e a "Dados gerais" mostra uma linha por dia do período.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 445 verificações, incluindo: a linha mais próxima de agora; resumo antes da lista; lista da linha anterior escondida quando a linha muda; lista com vários tipos filtrada no painel e no relatório.

## V3.33 — Avaria: taxa do "Pedido principal" igual à tela do JMS
**O que você viu:** no JMS, Todos = **189,72** e Pedido principal = **190,51**, com os mesmos 67 avariados. Muda só a **Qtd processada**: a do principal não tem os ~1,5 mil do secundário. No painel, com "Pedido principal", aparecia a taxa de Todos.

**Causa:** o JMS manda dois campos de taxa (`breakageRateTotal` e `breakageRate`). O painel usava sempre o primeiro. Com "Pedido principal", um deles vem calculado com a Qtd processada de **Todos**: 67 ÷ ~353,2 mil = 189,72, o número de Todos. A tela mostra a taxa da **própria linha**: 67 ÷ ~351,7 mil = 190,51.

**Agora**
- A taxa de cada opção é a da própria linha: **总破损票数 ÷ Qtd processada × 1.000.000**. Vale o campo do JMS que bate com essa conta; se nenhum bater, a própria conta, que é o número da tela. Em Todos nada muda (os dois campos são iguais e batem com a conta). *(V3.35: a conta própria e a correção na leitura saíram — a taxa é sempre um campo do JMS.)*
- As taxas do Pedido principal já gravadas pelas versões anteriores são **corrigidas na leitura**, sem consultar o JMS de novo. O painel mostra o número certo logo depois de publicar.
- `diagnosticarAvaria()` mostra, para Todos e para cada opção: os dois campos de taxa do JMS, a conta da linha e a taxa que o painel usa.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 440 verificações, incluindo os números da tela de 06/10 (Todos 189,72; principal 190,51; secundário 0).

## V3.32 — Sem Movimentação: Fonte de dados (Tempo real ou Histórico com as datas)
Feito a partir da captura que você mandou com **Fonte de dados = Histórico**: o mesmo `trajectory_monitor_total`, com `modleType: "history"`, `startDate: "AAAA-MM-DD 00:00:00"` e `endDate: "AAAA-MM-DD 23:59:59"`. O JMS devolve uma linha por **dia (dateTime)** e por tipo de bipe.

**Na barra do painel Sem Movimentação** aparece **Fonte de dados**, como na tela do JMS:
- **Tempo real (padrão):** igual à V3.31. Não tem data (o JMS mostra a situação de agora). Cartões, gráficos e filtros vêm só da linha com o **Horário da última operação** mais recente.
- **Histórico:** aparecem **Data de início** e **Data final** (atalhos Hoje, Dia anterior, 7 dias e 30 dias; até 31 dias). Ao clicar em **Aplicar**:
  1. Uma consulta ao JMS traz o período inteiro, mais o dia anterior ao início (para a comparação "Dia anterior").
  2. Em cada dia vale a **linha do horário mais recente**, como no tempo real. No exemplo da captura (06/10), é **Chegadas ao centro, 05/10 07:59:20 → 1.423 pedidos** (+14 dias = 2 → taxa 0,14%).
  3. **Cartões, gráficos da lista e filtros** mostram o **dia mais recente do período** que tem linha no JMS. O cartão vermelho diz qual dia e qual linha.
  4. O gráfico **Histórico diário** e a tabela **Dados gerais** mostram o período escolhido.
  5. Em seguida, o painel baixa a **lista** do "Total de pedidos sem movimentação" dessa linha, com os mesmos parâmetros do Histórico.
- Trocar de painel volta para Tempo real.

**Tabela do JMS (nova, no fim do painel, nos dois modos):** as linhas da tela do JMS (uma por tipo de bipe e por dia), com a linha usada nos cartões em destaque. Dá para conferir com a tela qual linha o painel pegou.

**A lista do Histórico só aparece se tiver exatamente o total da linha.** A sua captura trouxe só o resumo, sem a lista. O painel pede a lista com os parâmetros do Histórico (`modleType: "history"` e as mesmas datas). Se o JMS devolver outro total (por exemplo, a lista do tempo real), a lista é **recusada**: o painel mostra os cartões do resumo e o motivo, com os dois números. Nesse caso, mande o **Payload do `trajectory_monitor_detail`** com Fonte de dados = Histórico (clique no número de "Total de pedidos sem movimentação"), sem o AuthToken e o Cookie.

**Cota do Google:** o Histórico é consultado **só pelo painel**, quando você escolhe Histórico e as datas. Os gatilhos (fila, sincronização de hora em hora, autocorreção) nunca consultam o Histórico, então a cota diária dos gatilhos (90 min na conta Gmail) continua igual à V3.31.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 437 verificações (payloads iguais à captura, linha mais recente da captura, uma consulta por período, lista conferida, lista com outro total recusada, nada do Histórico nos gatilhos), mais o painel no navegador em português, chinês e na largura de celular.

## V3.31 — Sem Movimentação em tempo real: tudo da linha mais recente
Conforme o PDF "novas informações pra sem movimentação":

**Filtros da tela** (já iam na consulta, iguais à captura): Unidade de Análise **Sorting Center** (`groupType: "center"`), Regional responsável **SPE** (370000), Unidade responsável **SP GRU | 30001**, Tipo de produto vazio, Fonte de dados **Tempo real** (`modleType: "modern"`) e os 6 tipos da última operação.

**Tempo real (padrão): só a linha do horário mais recente.** Antes, os cartões mostravam o total de cada tipo de bipe e a soma da tabela, ou seja, números de todas as linhas. Agora **cartões, gráficos e filtros vêm só da linha com o horário da última operação mais recente**:
- **cartão vermelho:** o Total de pedidos sem movimentação da linha, com o tipo e o horário dela;
- **cartões:** as colunas da linha. "Sem mov. há mais de 1, 2, 3, 4, 5, 6, 7, 10, 14 e 30 dias" e as **Taxas de sem mov 14+ e 30+ dias** (mesma conta do JMS: dias ÷ total);
- **turnos, "com mais", gráficos, filtros e tabela:** a lista do Total dessa linha;
- o gráfico "Tipo de bipe" não usa mais os totais das outras linhas.

**Histórico (Fonte de dados = Histórico, com Data inicial e final):** entrou na V3.32, depois da captura.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 424 verificações.

## V3.30 — Sem Movimentação: os dados aparecem ao abrir o painel, sem depender da fila
**Como o painel pega o número (o passo a passo que você descreveu, igual desde a V3.29):**
1. Consulta a tabela da tela com o filtro **Tipo da última operação** = Bipe de expedição, Bipe de pacote problemático, Chegadas ao centro, Encomenda inserida em lote, Entrada no galpão de pacote não expedido e Encomenda retirada do lote (`trajectory_monitor_total`).
2. Olha a coluna **Horário da última operação** e fica com a **linha mais recente**.
3. Dessa linha, pega o **Total de pedidos sem movimentação** e abre a lista desse número (`trajectory_monitor_detail`, `queryType: 2`), que é a tabela de onde saem os filtros, os cartões, os gráficos e a tabela do painel.

**Por que continuava sem valores.** Tudo isso só rodava na **fila dos gatilhos** do Google. Na conta Gmail os gatilhos têm 90 min por dia. Quando a fila tem trabalho acumulado (histórico e reconsultas das versões anteriores), esses 90 min acabam e o Google bloqueia todos os gatilhos até a meia-noite. A Sem Movimentação só tem "hoje", então ficava vazia o dia inteiro. Na simulação da conta Gmail, no dia da instalação nenhum painel atualizava entre 6h e 22h.

**Agora**
- **Ao abrir o painel sem a foto de hoje**, ele busca sozinho no JMS os passos 1 a 3: resumo e lista. Faz isso uma vez por dia em cada aba aberta.
- **O botão Atualizar** faz o mesmo na hora (antes, a lista ficava esperando a fila).
- Essas buscas são feitas pela página. Elas **não gastam a cota diária dos gatilhos**, então funcionam mesmo com a fila parada.
- Na fila, os trabalhos da Sem Movimentação vêm **antes** dos outros (são poucas consultas).

**Cota do Google (conta Gmail, `node tests/simulacao_cotas.js consumer 14 4`):** igual à V3.29: do 3º dia em diante, **88,9 min por dia de 90**, nenhuma execução bloqueada. A busca feita ao abrir o painel e pelo Atualizar não entra nessa conta.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Depois abra o painel Sem Movimentação: a busca leva alguns segundos (mensagem "Buscando no JMS a foto de agora").

**Testes:** 423 verificações, incluindo abrir o painel sem a foto de hoje e com a fila parada (navegador).

## V3.29 — Sem Movimentação: a linha do horário mais recente, painel com dados desde a instalação
**O que você viu (diagnóstico de 05/10):**
- o JMS respondeu certo: 4 linhas na tabela, e a lista de cada tipo bateu com o resumo ✓;
- o painel estava vazio por três motivos:
  1. ele abria em **ontem**, e a 1ª foto só chegava na sincronização de hora em hora;
  2. o botão **Atualizar** consultava o JMS com a data aberta no painel. A foto de 05/10 foi gravada como **04/10**, e a lista desse dia nunca era baixada;
  3. o número era a **soma das 4 linhas** (16.192), e não a linha do horário mais recente, como você pediu.

**Agora**
- **O número do painel é a linha com o "Horário da última operação" mais recente** da tabela do JMS (a mais próxima de agora). Exemplo do seu diagnóstico: Bipe de expedição, 04/10 16:27:41 → **6.227**. A consulta continua com os 6 tipos no filtro: Bipe de expedição, Bipe de pacote problemático, Chegadas ao centro, Encomenda inserida em lote, Entrada no galpão de pacote não expedido e Encomenda retirada do lote.
- O cartão vermelho diz qual linha é: "Linha do JMS com o horário mais recente: Bipe de expedição · 04/10/2026 16:27:41".
- **A lista baixada é só a dessa linha.** Saem dela os filtros, os cartões "com mais", os turnos, os gráficos e a tabela. Se a linha mais recente mudar de tipo, a lista nova é baixada na mesma atualização.
- Os **cartões de cada tipo de bipe** continuam com o total de cada linha da tabela, com a participação sobre a soma da tabela.
- O painel **abre em hoje**. Sem foto de hoje ainda, o cartão avisa que ela entra na próxima execução da fila (até 5 min); o botão Atualizar busca na hora.
- O **Atualizar** consulta sempre hoje. A foto gravada com a data errada pela V3.28 deixa de valer sozinha.
- **A 1ª foto do dia** (instalação e virada do dia) entra na fila na próxima execução, sem esperar a sincronização de hora em hora.
- A lista ficou menor (~20 a 60 consultas, em vez de ~170). Ela é baixada de hora em hora no Workspace e **a cada 2 h na conta Gmail** (antes: 6 h).
- `diagnosticarSemMovimentacao()` marca a linha usada ("← painel (horário mais recente)") e a lista que o painel baixa. Ele mostra só as fotos que existem.

**Cota do Google (conta Gmail, `node tests/simulacao_cotas.js consumer 14 5`):** do 3º dia em diante, **88,9 min por dia de 90**, nenhuma execução bloqueada (V3.28: 89,6 min). A Sem Movimentação gasta ~1 min por dia (resumo 0,6 + lista 0,4).

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão).

**Testes:** 422 verificações.

## V3.28 — Novo painel: Sem Movimentação (断更)
Painel novo no menu lateral, com o mesmo padrão dos outros, montado a partir do PDF "sem movimentação". O número vem da tela do JMS **Indicadores de Negócios > Monitoramento de movimentação em tempo real (novo)**, com os 6 tipos da última operação escolhidos:
- Bipe de expedição (发件扫描);
- Bipe de pacote problemático (问题件扫描);
- Chegadas ao centro (中心到件);
- Encomenda inserida em lote (建包扫描);
- Entrada no galpão de pacote não expedido (留仓件入仓, como no payload);
- Encomenda retirada do lote (拆包扫描).

**De onde vem cada número**
- **Resumo** (`trajectory_monitor_total`), com o payload igual à captura. É uma linha por tipo de bipe, com o "Total de pedidos sem movimentação" e os dias sem movimentação (1, 2… 7, 10, 14, 30).
  - O cartão vermelho **"Pedidos sem movimentação"** era a soma das linhas (V3.29: a linha do horário mais recente).
  - Os 6 cartões de "Último bipe" são o total de cada linha. O tipo que o JMS não mostra fica 0.
  - O cartão vermelho também mostra o **horário da última operação mais recente** da tabela (no exemplo do PDF, 04/10/2026 14:59:54).
- **Lista** (`trajectory_monitor_detail`): o número vermelho "Total de pedidos sem movimentação" de cada tipo (`queryType: 2`), pela nossa base como Unidade responsável, com o payload igual à captura. Dela saem os filtros, os cartões "com mais", os gráficos e a tabela.

**Filtros** (o pedido do PDF)
- **Tipo de bipagem:** coluna Tipo da última operação.
- **Login:** coluna Operador do bipe mais recente.
- **Turno:** coluna Horário da última operação.
- **Aging:** coluna Aging, com os valores trocados como pedido ("Exceed 4 days with no track" → **4**).
- **Problemáticos:** coluna Nome de pacote problemático.
- **Número do ID:** coluna Número do ID.

**Cartões**
- Pedidos sem movimentação e cada tipo de bipe.
- Turnos T1/T2/T3 (quantidade e participação).
- Número do ID, Base Remetente, Aging e Problemático **com mais pedidos**. Pedido sem problemático não entra nesse cartão.

**Gráficos**
- Evolução diária.
- Número do ID com mais pedidos.
- Turnos.
- Nome da Base Remetente.
- **Aging** (em ordem de dias; sem filtro, os números oficiais da tabela do JMS).
- Tipo de bipe (sem filtro, oficiais).
- Login.
- Base (Nome da base mais recente).
- Problemáticos.

**Tabela:** todas as colunas da lista do JMS.

**Foto do momento.** O JMS não recebe data nesta tela: ele devolve a situação de agora. Por isso:
- só **hoje** é consultado. O resumo é consultado **de hora em hora**, porque a tela do JMS é atualizada de hora em hora ("Estatísticas de dados Tempo");
- a lista é baixada de hora em hora no Workspace e a cada 6 h na conta Gmail. Ela tem ~17 mil pedidos (~170 consultas);
- cada dia passado fica com a **última foto** daquele dia. A "Evolução diária" e o "Dia anterior" saem dessas fotos e começam a contar na instalação;
- o painel mostra **um dia por vez** (atalhos "Hoje" e "Dia anterior"). Somar fotos de dias diferentes contaria o mesmo pedido várias vezes, e por isso o painel não entra nos **Resultados**.

**Não foi possível conferir no JMS real (rode `diagnosticarSemMovimentacao()` depois de instalar):**
- **cabeçalho de rota:** o Routename da tela não aparece na captura. O painel usa o nome da página (`TrackRealTimeMonitoringNew`) e, se o JMS recusar, testa as variantes sozinho;
- **tamanho de página:** se a lista aceita 100 por página (a tela usa 20). Se recusar, o painel aprende o limite sozinho.

O diagnóstico mostra cada tipo de bipe no resumo, a lista de cada tipo × o resumo e o painel × o JMS de agora (✓ / ✗). Não mostra número de remessa, nome de operador nem credencial.

**Cota do Google (conta Gmail, `node tests/simulacao_cotas.js consumer 14 3`, 3º dia):** do 4º dia em diante, **89,6 min por dia de 90**, nenhuma execução bloqueada. Nos 3 primeiros dias, a fila da instalação usa a cota inteira. A Sem Movimentação gasta ~1,8 min por dia (resumo 0,6 + lista 1,2). A margem ficou pequena: se o registro mostrar execuções bloqueadas pela cota, grave a propriedade `ATUALIZACAO_MIN` = `60` (o resumo de hoje dos outros painéis passa a ser consultado de hora em hora).

**Avaria, conta Gmail:** hoje, as taxas de "Pedido principal" e "Pedido secundário" passam a ser consultadas de novo no máximo de hora em hora. Todos continua a cada 30 min. Isso abre espaço na cota para o painel novo.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo; `diagnosticarSemMovimentacao` está no `Code`) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Os gatilhos continuam os mesmos, e o painel começa a consultar o JMS na próxima atualização.

**Testes:** 419 verificações. O JMS simulado usa pedidos, operadores, IDs e bases fictícios.

## V3.27 — Avaria: "Pedido principal" com o código da tela do JMS
**O que estava errado.** Para pedir ao JMS a taxa de "Pedido principal" ou "Pedido secundário", o painel precisa mandar o código da opção no campo `mainSubCode`. Esse código não estava nas capturas, então o painel testava os números **1, 2, 0 e 3**. A captura da tela de 03/10 mostra que o JMS usa **texto**: `mainSubCode: "MAIN"` para "Pedido principal". Nenhum número testado era o da tela, por isso a taxa das opções nunca vinha do JMS.

**Agora**
- **Pedido principal:** o painel manda exatamente o payload da tela (`mainSubCode: "MAIN"`, base 30001, `organizationType` 3, `dateType` 1). A taxa é o 总破损率 do JMS desde a primeira atualização, sem descoberta. Com os números da tela de 03/10: 23 avarias ÷ 435.804 de Qtd processada = **52,78**.
- **Pedido secundário:** o código não apareceu na captura. O painel testa `"SUB"`, `"CHILD"`, `"SON"`, `"SECONDARY"` e `"SUBORDER"` e fica com o primeiro que o JMS responde como a opção: com Qtd processada ou avarias, diferente de Todos e diferente do principal. Código que o JMS não conhece (volta vazio, recusado ou igual a Todos) nunca é aceito.
  - Enquanto o código não for achado, o cartão mostra **"—"** com o motivo e o painel tenta de novo a cada 6 h. Nunca uma estimativa, nunca a taxa de Todos.
  - Para resolver na hora: capture o Payload do `getBreakageRateData` com **"Pedido secundário"** e grave a propriedade `JMS_ORDERKIND_DAMAGE` = `{"param":"mainSubCode","main":"MAIN","sub":"<código>"}`.
- **Códigos numéricos** gravados por versões antigas são apagados. As taxas das opções gravadas com eles não valem mais.
- **Cota:** as opções só são consultadas de novo quando o número de Todos do dia muda.
- `diagnosticarAvaria('AAAA-MM-DD')` testa `"MAIN"` e cada código do secundário, ao lado do que o painel gravou.

**Na instalação:** todos os dias da Avaria são consultados de novo no JMS (Todos, principal e, quando achado, secundário), uma vez.

**Cota do Google (conta Gmail, `node tests/simulacao_cotas.js consumer 14 3`, 3º dia):** **87,6 min por dia de 90**, nenhuma execução bloqueada (V3.26: 85,6 min). A Avaria passa de ~2 para ~6 min por dia: cada atualização em que Todos mudou consulta também o principal, o secundário e a lista do secundário. Hoje continua sendo atualizado a cada 30 min em todos os painéis.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Os gatilhos continuam os mesmos.

**Testes:** 411 verificações, com os números da tela do JMS de 03/10 (Pedido principal: 23 ÷ 435.804 = 52,78).

## V3.26 — Fluxo de Lotes: número igual ao JMS
**De onde vem o número.** O cartão vermelho **"Quantidade de sacas criadas"** é a coluna **"Total de pacotes construídos"** da tela do JMS (Estatística de Criação Recorrente de Eco Bag → Resumo → Sumário por dia), campo `packageSum` do `sdploopbagBuildbagCount`. O painel não faz conta: mostra o número como o JMS manda.

**Por que ficava diferente do JMS:** na conta Gmail, para economizar cota, o Fluxo de Lotes tinha um horário próprio (V3.23):
- **ontem** era consultado só **uma vez, às 3h da manhã**;
- **hoje**, a cada 3 h.

O cartão abre em **ontem**. Se o relatório do JMS (bigdata) ainda mudava depois das 3h, o painel ficava o dia inteiro com o número antigo.

**Agora**
- O Fluxo de Lotes segue o mesmo horário dos outros painéis:
  - **hoje** a cada 30 min (Gmail) / 15 min (Workspace);
  - **ontem** de hora em hora;
  - **anteontem** a cada 6 h na conta Gmail (antes: 3 h; o dia já está fechado). Esse tempo paga o Fluxo de Lotes de hora em hora dentro dos 90 min/dia.
- O cartão mostra **quando o número foi consultado no JMS** ("Número do JMS consultado em 05/10/2026, 14:30"), para comparar com a tela do JMS sabendo de que hora é o número. Vale também para o Recebimento e a Expedição.
- O `diagnosticarLotes('AAAA-MM-DD')` mostra o número que o painel tem (e a hora da consulta) ao lado do **JMS de agora** (✓ igual / ✗ diferente).
- O botão **Atualizar** consulta o JMS na hora.

**Ao comparar com o JMS**, confira:
- **a data:** o título do cartão mostra o dia; o número do **menu lateral** é o de **hoje até agora**;
- **o período:** em vários dias, o cartão soma os dias;
- **os filtros da tela do JMS:** tudo em "Todos" (Tipo de entrada e saída, Tipo de ensacamento, Origem da Criação) e "Sumário por dia".

**Cota do Google (conta Gmail, `node tests/simulacao_cotas.js consumer 14 3`, 3º dia):** **85,6 min por dia de 90**, nenhuma execução bloqueada (V3.25: 85,4 min). O resumo dos Lotes de hoje é atualizado a cada **30 min** (antes: 3 h; 32 vezes entre 6h e 22h) e o de ontem de hora em hora. O Fluxo de Lotes gasta ~3 min por dia.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Os gatilhos continuam os mesmos.

**Testes:** 405 verificações.

## V3.25 — Avaria: só a taxa do JMS (nunca um valor criado pelo painel)
**O que estava errado.** Escolhendo "Pedido principal" ou "Pedido secundário", o painel podia mostrar uma taxa que o JMS não mostra:
- **Taxa "estimada":** enquanto o painel não sabia o código que o JMS usa para a opção, ele calculava avarias da opção ÷ volume de **Todos**. Com os números da tela de 01/10, isso dava **581,28** no lugar de **658,07**. O JMS divide pela Qtd processada **da própria opção** (328 ÷ 498.429 × 1.000.000 = 658,07).
- **Taxa de Todos com a opção no filtro:** sem a taxa da opção para o dia, o cartão mostrava a de Todos.
- **Códigos trocados:** o painel decidia quem era o principal pelo sufixo "-001" das remessas. Quando isso enganava, "Pedido principal" mostrava outro número (ex.: 355,12).
- **"Sem suporte" para sempre:** se num dia o JMS não respondesse aos códigos testados, o painel nunca mais tentava.
- **Conversão de escala:** uma regra da V3.11.3, que corrigia taxas antigas na leitura, podia multiplicar um 总破损率 por 10.000.

**Agora**
- **Um dia:** a taxa é exatamente o **总破损率** do JMS, para Todos, para o Pedido principal e para o Pedido secundário. As avarias do dia são o **总破损票数** da mesma opção. Nenhuma conta por cima.
- **Vários dias:** Σ 总破损票数 ÷ Σ Qtd processada × 1.000.000 da opção escolhida, como a linha **合计** do JMS.
- **Sem a taxa do JMS para a opção:** o cartão mostra **"—"** e o motivo (ainda descobrindo o código · consulta na próxima atualização · o JMS não respondeu). Nunca uma estimativa, nunca a taxa de Todos.
- **Pedido principal = a opção com a maior "Qtd processada"**, como na tela (01/10: principal 498.429, secundário 65.847). O sufixo das remessas não decide mais.
- A descoberta dos códigos tenta **de hora em hora** até aprender (antes: a cada 6 h). "Sem suporte" é refeito **a cada 24 h**.
- **Na instalação:** todos os dias da Avaria são consultados de novo no JMS (Todos e cada opção), uma vez. Taxas estimadas gravadas por versões antigas deixam de valer. Taxas gravadas pela versão atual nunca são convertidas.
- A **parte de cada turno** ("Por turno: T1 + T2 + T3 = taxa do dia") continua, como você pediu na V3.18. Ela só divide a taxa do JMS entre os turnos e a soma fecha com ela.

**Nova função `diagnosticarAvaria()`.** Rode no editor (▶ Executar) e copie o texto do registro de execução (não mostra AuthToken, Cookie nem remessa). Para o dia, ela mostra lado a lado:
- o que o JMS devolve para **Todos** (Qtd processada, 总破损票数, 总破损率, "Taxa de Avaria");
- o que o JMS devolve para **cada código** de "Pedidos principais/filhos" (`mainSubCode` = 1, 2, 0, 3), com a marca de qual o painel usa como principal e secundário;
- o que o painel **gravou** para Todos, principal e secundário.

Compare com a tela do JMS no mesmo dia, escolhendo "Pedido principal" e "Pedido secundário". Use `diagnosticarAvaria('2026-10-01')` para um dia específico.

**Se o diagnóstico não mostrar o 658,07 em nenhum código:** o JMS usa outro parâmetro para a opção. Abra a tela, F12 → Rede, escolha "Pedido principal", clique em Consulta e mande o **Payload** do `getBreakageRateData` (sem AuthToken e sem Cookie). Com ele, cadastro o parâmetro certo (ou você cria a propriedade `JMS_ORDERKIND_DAMAGE` = `{"param":"<nome>","main":<valor>,"sub":<valor>}`).

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão**. A reconsulta da Avaria entra na fila sozinha.

**Testes:** 403 verificações, com os números da tela do JMS de 01/10 (principal 328 ÷ 498.429 = 658,07; secundário 177 avarias = 2.688,05).

## V3.24 — Resultados em quantidade e atualização mais rápida
**Resultados: Recebimento, Expedição e Fluxo de Lotes em quantidade.** Nesses três painéis, o gráfico, a etiqueta de cada ponto e a tabela mostram a **quantidade** (não mais a %), somada em cada período (dia, semana, mês, trimestre):
- Recebimento: **Recebido** (Total de pedidos que chegaram);
- Expedição: **Total que está saindo no dia**;
- Fluxo de Lotes: **Quantidade de sacas criadas**.

O número grande à direita é o do último período (com a média por dia, em semana/mês/trimestre). Com um turno escolhido (T1/T2/T3), as colunas mostram a quantidade do turno em cada período, e a tabela mostra também o total do período e a participação do turno (os mesmos turnos dos cartões T1/T2/T3 do painel). Os outros painéis continuam com a taxa.

**Atualização dos dados mais rápida**
- **Painel aberto:** a cada **2 min** o painel pergunta ao servidor se há dado novo (uma consulta leve, sem ler a planilha) e só recarrega quando o período que está na tela mudou — sem perder os filtros nem a página da tabela. Também confere ao voltar para a aba. Antes, recarregava tudo a cada 30 min, mesmo sem nada novo. A fila, os avisos e os números do menu lateral também se atualizam.
- **Resumo de hoje (cartões e taxa) mais vezes:** a cada **15 min** no Google Workspace e a cada **30 min** na conta Gmail (antes: de hora em hora). A propriedade `ATUALIZACAO_MIN` muda (5 a 60; `60` = só de hora em hora).
- **Resumos em paralelo:** os resumos da fila são pedidos ao JMS de uma vez (até 6 por rajada) em vez de um por um. O resumo da Falta de Bipagem (igual para o Recebimento e a Expedição) é consultado uma vez só. O botão **Atualizar** também consulta os dias do período de uma vez.
- **Conta Gmail:** anteontem (já fechado em todos os painéis) é consultado a cada 3 h em vez de toda hora (V3.26: a cada 6 h). Esse tempo e o dos resumos em paralelo pagam o resumo de hoje a cada 30 min, dentro dos 90 min/dia do Google.
- **Google Workspace:** o download pesado agora tem teto diário — Recebimento **90 min**, Expedição **150 min** (`RECEBIMENTO_MIN_POR_DIA` / `EXPEDICAO_MIN_POR_DIA` mudam; `0` = sem teto). Sem teto, a Expedição usava as 6 h do Google no começo do dia e **todos os painéis ficavam sem atualizar até a meia-noite**.
- **Expedição (as duas contas):** os IDs de viagem do dia em que o painel abre (ontem) passam na frente da reatualização dos dias antigos e da lista de hoje (na conta Gmail, a lista de hoje fica para quando sobrar tempo no teto de 20 min; os cartões e turnos de hoje vêm do resumo, a cada 30 min).

**Simulação com o volume real do SP GRU** (`node tests/simulacao_cotas.js`, 3º dia depois da instalação; 06h–22h):

| | V3.23 | V3.24 |
|---|---|---|
| Painel aberto mostra o dado novo | até 30 min depois | até 2 min depois |
| Conta Gmail: resumo de hoje (cartões, taxa, turnos) | de hora em hora | a cada 30 min |
| Conta Gmail: tempo de gatilhos por dia (limite 90 min) | 86,5 min | 85,4 min, nenhuma execução pulada |
| Conta Gmail: IDs de viagem consultados (3 dias anteriores) | ~81 mil remessas | ~210 mil remessas |
| Google Workspace: resumo de hoje | 1 vez entre 6h e 22h (as 6 h do Google acabavam de madrugada) | a cada 15 min |
| Google Workspace: tempo de gatilhos por dia (limite 360 min) | 364 min, 223 execuções bloqueadas | 255 min, nenhuma bloqueada |
| Google Workspace: detalhe e IDs de viagem (7 dias) | completos | completos |

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo) e publique uma **Nova versão** (Implantar → Gerenciar implantações → ✏️ → Nova versão). Os gatilhos continuam os mesmos.

**Propriedades novas (opcionais)**
| Propriedade | Para quê |
|---|---|
| `ATUALIZACAO_MIN` | Minutos entre as atualizações do resumo de hoje (padrão: Workspace 15, Gmail 30; `60` = só de hora em hora) |
| `JMS_PARALELO_RESUMO` | Resumos pedidos ao JMS por rajada (padrão 6, máximo 10) |

**Não foi possível conferir no JMS real:** se o JMS aceita 6 resumos de uma vez sem recusar. Se recusar, cada resumo é consultado sozinho, como antes, e nada se perde. Para diminuir, use `JMS_PARALELO_RESUMO`.

**Testes:** 393 verificações.

## V3.23 — Novo painel: Fluxo de Lotes / 建包流程 · filtro "IDs Viagem" na Expedição
Mostra as **sacas criadas no dia**, ecológicas e normais, com as porcentagens de cada uma, como pedido no documento "DASHBOARD: FLUXO DE LOTES". Tela do JMS: **Estatística de Criação Recorrente de Eco Bag** (resumo "Sumário por dia" da unidade SC; o número vermelho da coluna **Total de pacotes construídos** abre a lista).

**Cartões**
- **Quantidade de sacas criadas** (cartão vermelho): coluna "Total de pacotes construídos", com o dia anterior.
- **Quantidade de sacas ecológicas**: coluna "Número do saco ecológico" · **Quantidade de sacas não ecológicas**: coluna "Número de sacas não ecológicas".
- **Taxa de criação de sacas ecológicas**: coluna "Taxa de uso de Saca Ecológica" · **Taxa de criação de sacas não ecológicas**: o restante (100% − taxa ecológica).
- **Quantidade de pacotes dentro das sacas**: coluna "Número total de conteúdo do pacote".
- **Quantidade de pacotes na ecológica**: coluna "Total de pacotes dentro do Saca Ecológica", com o percentual da coluna "Percentual de volume de Saca Ecológica".
- **Quantidade de pacotes na não ecológica**: o restante (Número total de conteúdo do pacote − Total de pacotes dentro do Saca Ecológica), com o restante do percentual.
- **Chegada** e **Partida**: contadas na lista "Total de pacotes construídos", coluna "Tipo de entrada e saída": 进港 = Chegada, 出港 = Partida.
- **T1 / T2 / T3**: sacas criadas em cada turno pelo "Tempo de ensacamento", a porcentagem de cada turno e, em cada turno, as ecológicas e as não ecológicas.
- Variação das taxas em **pontos percentuais** (p.p.); num período de vários dias, a taxa é a conta dos números somados (ex.: ecológicas ÷ criadas), como o JMS calcula.

**Gráficos:** pizza **Turnos** · colunas **Sacas ecológicas / não ecológicas** (sem filtro: os números oficiais da tabela principal) · **Entradas / partidas** · **Lotes/sacas com mais quantidade de pacotes** (soma de "Quantidade de itens na embalagem" por "Número da saca") · **Não ecológicas** e **Ecológicas** (os lotes com mais pacotes de cada tipo).

**Filtros:** Turnos · Lotes (número da saca) · Entrada/Saída (Chegada/Partida) · Sacas (Ecológicas/Não ecológicas). Todos os cartões, gráficos e a tabela seguem os filtros; com filtro, os cartões mostram o número filtrado e o oficial do JMS embaixo.

**Tabela "Geral":** a lista do número vermelho "Total de pacotes construídos", com as colunas da tela: data, número da saca, tipo de entrada e saída, tipo de ensacamento, origem da criação, chip nº, saca (ecológica ou não), quantidade de itens na embalagem, tempo de ensacamento, turno e destino de desembalagem. "Dados gerais" (embaixo) traz os números do resumo de cada dia.

**Como os dados são buscados**
- **Resumo** (`sdploopbagBuildbagCount`): payload igual à captura (`totalType: "center"`, `queryType: "days"`, dia inteiro). Se o JMS mandar mais de uma base, vale a linha da nossa (`proxySiteCode` = `JMS_CENTER_CODE`).
- **Lista** (`sdploopbagBuildbagDetail`, `detailType: "packageSum"`): payload igual à captura (base SP GRU, agente SPE), **no máximo 100 linhas por página**. ~906 sacas por dia = ~10 consultas. Todos os dias do histórico têm a lista.
- **Atualização:** no Google Workspace, resumo e lista **de hora em hora**. Na conta Gmail (o Google dá 90 min/dia de gatilhos para todos os painéis e eles já usam quase tudo), o dia de hoje **a cada 3 h** e os dois dias anteriores **uma vez por dia** (às 3h) — assim o Fluxo de Lotes gasta ~1,2 min por dia. **V3.26:** o Fluxo de Lotes segue o horário dos outros painéis (veja a seção V3.26).
- **Cota do Google na conta Gmail** (`node tests/simulacao_cotas.js consumer 14 3`, volume real): do 3º dia depois da instalação em diante, 86,5 min por dia de 90 (V3.22: 85,2), nenhuma execução pulada. No 2º dia, enquanto o histórico dos painéis termina de baixar, o limite pode ser atingido no fim da noite (simulação: as últimas ~3 h sem sincronizar nesse dia); no dia seguinte volta ao normal sozinho. No Google Workspace, sem efeito.
- Ecológica ou não vem do campo **Saca** da própria lista (`isLoopPag` Y/N): uma lista só, sem baixar as listas das outras colunas.
- É uma tarefa **leve**: não entra no teto diário do Recebimento/Expedição (conta Gmail).
- **Proteção:** se a lista vier com sacas de outra base (o JMS ignorando o filtro da base) ou muito maior que o resumo num dia fechado, **nada é gravado** e o painel mostra o erro.

**Expedição: fluxo operacional — filtro novo "IDs Viagem":** escolha um ou mais IDs de viagem; cartões, gráficos, tabelas e o relatório seguem o filtro (também nos períodos grandes, com os totais calculados no servidor). "Sem informação" = remessas ainda sem ID de viagem.

**Instalação:** atualize todos os arquivos do ZIP (não há arquivo novo; `diagnosticarLotes` está no `Code`). Depois, Implantar → Gerenciar implantações → ✏️ → **Nova versão**. O histórico do Fluxo de Lotes entra na fila sozinho.

**Propriedades novas (opcionais)**
| Propriedade | Para quê |
|---|---|
| `JMS_ROUTENAME_LOTS` / `JMS_ROUTENAMELIST_LOTS` | Cabeçalhos de rota da tela (padrão: nenhum; a captura não mostra) |
| `JMS_ROUTENAME_NOMOVE` / `JMS_ROUTENAMELIST_NOMOVE` | Sem Movimentação (V3.28): cabeçalhos de rota da tela (padrão: `TrackRealTimeMonitoringNew`; a captura não mostra) |
| `JMS_ROUTENAME_UNSEAL` / `JMS_ROUTENAMELIST_UNSEAL` | Deslacre da linha secundária (V4.4): cabeçalhos de rota (padrão: nenhum) |
| `JMS_ROUTENAME_UNSEAL_TRUNK` / `JMS_ROUTENAMELIST_UNSEAL_TRUNK` | Deslacre da linha troncal (V4.17): cabeçalhos de rota (padrão: nenhum; se o JMS recusar, `monitoringSearch`) |

**Não foi possível conferir no JMS real (rode `diagnosticarLotes()` depois de instalar):**
- o **Routename** da tela (não aparece na captura). Se o JMS recusar, o painel testa as variantes sozinho;
- se as ecológicas contadas pelo campo `isLoopPag` da lista **batem** com a coluna "Número do saco ecológico" do resumo — o diagnóstico baixa a lista inteira do dia e mostra as duas contas lado a lado (✓ ou ✗);
- na captura, a lista aberta na tela mostra **"Total 758"**, mas a resposta JSON da mesma lista e o resumo mostram **906** (a imagem parece ser de outro momento do dia). O painel usa a lista como o JMS entregar; o diagnóstico mostra lista × resumo.

**Testes:** 381 verificações (o JMS simulado usa sacas e destinos fictícios).

## V3.22 — Novo painel: Expedição: fluxo operacional / 发件运营流程
Mostra a quantidade que **saiu no dia**, rota por rota, como pedido no documento "DASHBOARD DE EXPEDIÇÃO: FLUXO OPERACIONAL". Tela do JMS: Operação > Monitoramento de dados > **Monitoramento de tipagem de expedição (novo)** (`/crisbiIndex/SendOutMonitor`).

**Cartões**
- **Total que está saindo no dia** (cartão vermelho): soma da coluna "Número total de remessas" da tabela principal do JMS, com o dia anterior.
- **Quantidade que ainda não chegou no destino**: soma da coluna "Número de encomendas não chegadas na próxima parada".
- **Não entregue**: soma da coluna "Não entregue".
- **T1 / T2 / T3**: quantidade que cada turno mandou, pelo **Horário de expedição** da lista de cada rota (o número vermelho de cada próxima parada), somando todas as rotas.
- **Login que mais mandou**, **Rota que mais enviou** e **Intervalo que teve mais envio**, com a quantidade e a participação.

**Gráficos de coluna:** Rotas mais enviados (todas as rotas, da que mais mandou para a que menos mandou) · Rotas que ainda não chegou · Não entregues · Intervalos de horários que teve mais entregas · Logins que mais mandou · IDs de viagem (o ID que mais enviou). **Pizza:** Turno.

**Filtros:** Rotas (próxima parada) · Intervalo de horários · Turno. Todos os cartões, gráficos e tabelas seguem os filtros. Com filtro, os cartões mostram o número filtrado e o oficial do JMS embaixo.

**Tabelas:** **Enviados**, **Não entregues** e **Em trânsito** — as listas de TODAS as rotas juntas, como se cada número vermelho fosse aberto. Colunas: data, número de pedido JMS, horário de expedição, turno, próxima parada, login, ID de viagem e situação. Num período de um dia, as tabelas têm todas as remessas; em vários dias, as 2.000 primeiras de cada situação.

**Como os dados são buscados**
- **Resumo** (`sendbyday_total`, de hora em hora): uma linha por rota. Payload igual à captura (`scansitecode` 30001, dia inteiro). Os cartões somam as colunas; cada rota fica guardada.
- **Detalhe** (`sendbyday_detail`): o número vermelho de **cada rota** (`nextstation` = código da próxima parada; `detailType` = coluna), no máximo **100 linhas por página**, como na tela.
  - Baixado por rota **e por horário de turno** (00–06h, 06–14h, 14–22h, 22–24h). A página 1 de cada horário já dá a quantidade de cada turno: os cartões T1/T2/T3 e a pizza aparecem **antes** do download terminar e são atualizados de hora em hora.
  - Cada remessa é gravada **uma vez**, com a situação dela (não chegou ao destino · chegou, não entregue · entregue). "Em trânsito" e "Não entregues" são as remessas nessas situações.
  - Uma lista com o mesmo total da rota (ex.: nenhuma remessa da rota chegou ainda) **não é baixada**: todas as remessas da rota estão nela. Lista zerada também não. Isso corta a maior parte das consultas.
  - Os **gráficos de rotas** e o cartão "Rota que mais enviou" usam o número **oficial** de cada rota (tabela principal) quando não há filtro de turno/intervalo: certos desde a primeira hora.
  - **Dia fechado**: "Enviados" não muda mais, mas a situação muda (as remessas chegam e são entregues). A cada 12 h só as listas de situação são baixadas de novo e a situação de cada remessa é recalculada, sem baixar as ~1.200 páginas de "Enviados".
  - Hoje: detalhe completo a cada 6 h; na conta Gmail, a cada 12 h (os cartões, os gráficos de rotas e os turnos continuam de hora em hora).
- **ID de viagem** (Rastreamento do pacote, `podTracking/inner/query/keywordList`): depois do detalhe do dia, cada remessa enviada é consultada (até 100 por consulta). O ID é o **número do pedido** do bipe **"Encomenda carregada"** feito na nossa base (SP GRU) para a próxima parada da rota — a linha marcada no documento. Se o JMS aceitar menos remessas por consulta, o painel aprende o limite sozinho (registrado no LOG). O subtítulo do gráfico mostra quantas remessas já foram consultadas.
- O campo "Escrevente" da tela do JMS aparece "—", mas a resposta do JMS traz o login (`scanuser`), como indicado no documento: é ele que aparece em "Login".

**Volume e cota do Google** (SP GRU, ~117 mil remessas por dia em 15 rotas)
Simulação (`node tests/simulacao_cotas.js`, volume da captura de 04/10):

| | Google Workspace | Conta Gmail |
|---|---|---|
| Detalhe dos últimos dias | 7 dias, todos completos | 3 dias, completos (teto de 20 min/dia da Expedição) |
| IDs de viagem | todas as remessas | ~40–55% das remessas de cada dia nos primeiros dias (amostra espalhada pelo dia; o subtítulo do gráfico mostra quantas) |
| Consultas ao JMS (todos os painéis) | — | ~6,7 mil por dia (limite do Google: 20 mil) |
| Abrir o painel (1 dia) | ~2 s · 9 MB (todas as remessas no navegador) | igual |
| Abrir o painel (3 dias) | ~3 s · 0,4 MB (totais calculados no servidor) | igual |

Na conta Gmail, `EXPEDICAO_MIN_POR_DIA` = 30 consulta mais IDs por dia, mas sobra menos tempo para os outros painéis (o Google dá 90 min/dia para todos).

**Instalação:** além de atualizar os arquivos, **crie o arquivo de Script `Expedicao`** (+ → Script) e cole o conteúdo. Depois, Implantar → Gerenciar implantações → ✏️ → **Nova versão**. O histórico do resumo entra na fila sozinho; o detalhe vem dos últimos dias.

**Propriedades novas (todas opcionais)**
| Propriedade | Para quê |
|---|---|
| `EXPEDICAO_MIN_POR_DIA` | Teto diário da Expedição em minutos (conta Gmail: 20; Google Workspace: sem teto; `0` = sem teto) |
| `DETAIL_DAYS_SEND_FLOW` | Dias com detalhe (conta Gmail: 3; Workspace: 7) |
| `EXPEDICAO_IDS_LOTE` | Remessas por consulta no Rastreamento do pacote (V4.14: padrão 1, como o JMS responde) |
| `EXPEDICAO_IDS_PARALELO` | Consultas de rastreamento ao mesmo tempo (V4.14: padrão 30, máximo 50; o ritmo se ajusta sozinho) |
| `JMS_ROUTENAME_SEND` / `JMS_ROUTENAMELIST_SEND` | Cabeçalhos de rota da tela (padrão Routename `SendOutMonitor`) |
| `JMS_ROUTENAME_TRACKING` / `JMS_ROUTENAMELIST_TRACKING` | Cabeçalhos do Rastreamento do pacote (padrão: nenhum) |

**Não foi possível conferir no JMS real (rode `diagnosticarExpedicao()` depois de instalar):**
- o **Routernamelist** da tela (não aparece na captura). Se o JMS recusar, o painel testa as variantes sozinho;
- os **cabeçalhos de rota do Rastreamento do pacote** e **quantas remessas o keywordList aceita por consulta** (a tela consulta uma por vez);
- se a lista de cada rota **respeita o horário** (`startTime`/`endTime`). O painel testa sozinho; se não respeitar, cada rota é baixada inteira e os turnos saem do detalhe baixado.

**Testes:** 360 verificações (o JMS simulado usa rotas e remessas fictícias).

## V3.21 — Recebimento: turnos certos, cartão do recebido e cartão grande "Deve chegar"
**Turnos (cartões T1/T2/T3 e pizza "O que deve chegar")**
- **O problema:** na V3.19/3.20, eles mostravam T1 = 0, T2 = 0 e T3 = 100%. O **resumo** do Recebimento no JMS é **diário**: consultado por horário, devolve o dia inteiro na janela que começa à 00h. A soma batia com o dia, por isso a conferência deixou passar.
- **Agora os turnos vêm da LISTA do JMS** ("Chegou" e "Deve chegar") consultada em cada horário de turno: T1 06h–14h, T2 14h–22h, T3 22h–06h.
  - A lista separa por horário. São 10 consultas, só a 1ª página.
  - Os valores aparecem na hora, sem esperar o download inteiro.
  - Quando o detalhe do dia termina, valem os turnos do detalhe.
- **Conferência nova:** além de fechar com o dia, nenhum horário sozinho pode ter o dia inteiro. Se tiver (lista diária), aquela lista desliga e os turnos vêm do detalhe baixado. A mesma conferência vale para as fatias do download.
- Os números errados gravados antes não são mais lidos. Na instalação, os dias recentes consultam os turnos pela lista.

**Cartões**
- **Cartão vermelho = quantidade RECEBIDA no dia** ("Total de pedidos que chegaram"), com o dia anterior e o minigráfico.
- **Cartão grande "Deve chegar no dia"** ao lado: a quantidade total de pedidos, as encomendas que não chegaram (% do previsto) e o dia anterior.
- O menu lateral continua mostrando o que deve chegar hoje.

**Gráficos:** excluído "Turno que recebeu mais" (os cartões T1/T2/T3 já mostram o recebido por turno).

**Testes:** 333 verificações.

## V3.20.1 — Avaria: taxa de "Pedido principal/secundário" = coluna 总破损率 do JMS
**O que estava errado:** com "Pedido principal" ou "Pedido secundário", o painel não mostrava a taxa da tabela principal do JMS. Na tela de 01/10: principal = **658,07** (328 avarias ÷ 498.429 × 1.000.000); secundário = **2.688,05** (177 avarias).

**Causas:**
- O JMS manda duas taxas: `breakageRate` (a coluna "Taxa…", no fim da tabela) e `breakageRateTotal` (a coluna **总破损率**). Com "Todos" elas são iguais; com uma opção, não. O painel lia a primeira.
- O mesmo valia para a quantidade (总破损票数 = `breakageNumberTotal`) e para o valor (总破损金额 = `breakageAmountTotal`).
- A descoberta dos códigos das opções dependia do sufixo "-001" nas remessas. Sem ele (ou com a lista do JMS ignorando a opção), o "secundário" não era identificado e a taxa dele ficava **estimada**.

**Correções:**
- Taxa, quantidade e valor de cada opção = **总破损率, 总破损票数 e 总破损金额** do JMS, como na tabela principal da tela. "Todos" não muda: lá as colunas são iguais.
- **Descoberta dos códigos:**
  - Os dois códigos que o JMS aceita são as duas opções; o **principal é o de maior "Qtd processada"**.
  - Roda também na atualização do resumo, no máximo a cada 6 h, sem esperar o detalhe.
- **Códigos gravados trocados** por versão anterior são corrigidos sozinhos.
- **Na instalação:** "sem suporte" é refeito e todos os dias da Avaria consultam de novo a taxa de cada opção (uma vez).

**Testes:** 332 verificações.

## V3.20 — Recebimento: dados aparecem mais cedo
**O que define a demora:** o Recebimento tem ~1 milhão de remessas por dia nas 4 listas (só o "Chegou" teve 689.688 em 01/10). Elas são baixadas página a página do JMS. Pesam três coisas:
- quantos registros o JMS entrega por página (1.000 ou 100 — o `diagnosticarRecebimento()` mostra);
- quantas consultas vão juntas;
- a cota de execução do Google (conta Gmail: 90 min/dia para todos os painéis; o Recebimento usa até 35).

**O que mudou:**
- **8 consultas em paralelo no Recebimento** (antes 4). Se o JMS recusar consultas da rajada, volta sozinho para 4 até o dia seguinte (registrado no LOG). `JMS_PARALLEL` continua mandando.
- **Partes do dia baixadas espalhadas** (0h, 12h, 6h, 18h, 3h…), não mais das 00h em diante. Com parte da lista baixada, gráficos e tabelas já mostram uma **prévia do dia todo**, não só da madrugada. Aviso no subtítulo: "prévia: 30% desta lista baixada, espalhada pelo dia todo".
- Download que já estava pela metade continua na ordem antiga, sem perder o que foi baixado.

**Simulação (conta Gmail, volume do SP GRU), a partir da instalação:**

| JMS | Listas pequenas e "Deve chegar" | "Chegou" |
|---|---|---|
| 1.000 por página | ~5 min (ontem completo) | ~5 min; os 4 últimos dias em ~20 min |
| 100 por página | ~15 min (antes ~25) | 94% no 1º dia (antes 59%) |

**Para ficar ainda mais rápido** (decisão sua):
- `RECEBIMENTO_MIN_POR_DIA` maior que 35. Numa conta Gmail, os outros painéis podem parar no fim do dia.
- Rodar o projeto numa conta **Google Workspace** (6 h/dia de execução, sem teto para o Recebimento).

**Testes:** 328 verificações.

## V3.19.1 — Recebimento: cartões T1/T2/T3 sem esperar a lista "Chegou"
**O que aparecia:** cartões T1/T2/T3 com "—" e a mensagem "na fila deste dia: as listas menores vêm antes".
- Os cartões contam a lista **"Chegou"**, a maior (689.688 remessas em 01/10), que é baixada por último.
- Eles deveriam vir do resumo do JMS por horário, mas não vinham, por dois motivos:
  1. Bastava **um** número do resumo não fechar por horário (ex.: "Deve chegar", que o JMS pode contar por outro horário) para o recurso desligar **inteiro**, inclusive para o "Chegou".
  2. Os dias anteriores só ganhavam os turnos quando o resumo deles era atualizado de novo.

**Correções:**
- **Cada número é conferido sozinho.** O que não fecha por horário num dia já fechado desliga só ele (propriedade `JMS_SUMMARY_SHIFTS_OFF_ARRIVAL`). Os outros continuam, e os cartões do "Chegou" funcionam.
- **Na instalação**, os dias da janela do Recebimento ganham a consulta por horário uma vez, sem esperar.
- O cartão sem número agora diz de onde ele vai vir:
  - "os turnos pelo resumo chegam na próxima atualização (de hora em hora)"; ou
  - "o JMS não separa o Chegou por horário: os turnos vêm da lista, baixada por último".
- `diagnosticarRecebimento()` mostra a conferência por horário de **cada** lista (✓ ou ✗) e se os cartões funcionam sem o detalhe.

**Testes:** 323 verificações.

## V3.19 — Recebimento: valores nos gráficos, tabelas e cartões
**Sintoma:** no Recebimento, os gráficos de IDs de viagem, "Bases que enviaram", as pizzas de turno, as três tabelas e os cartões T1/T2/T3 ficavam em "Sem dados no período".
Todos eles dependem do **detalhe** (a lista remessa a remessa, ~500 mil remessas por dia em 4 listas), que ainda não tinha chegado.

**O que a simulação com o volume real do SP GRU mostrou (conta Gmail):**
- Com o JMS entregando 100 por página, o Recebimento **gastava sozinho os 90 min diários de gatilho** até as 11h. Daí até a meia-noite, **nenhum painel** atualizava.
- As listas grandes ("Deve chegar" e "Chegou") vinham antes das pequenas, então as tabelas demoravam mais.
- A fila começava pelo dia de hoje, mas o painel abre em **ontem**.
- Um erro numa página jogava fora tudo o que a execução já tinha baixado.
- Se o JMS entregasse bem menos registros que o informado, o dia era refeito do zero para sempre.
- Cada execução refazia o plano do dia: ~80 consultas e ~20 s a mais.

**Correções:**
- **Cartões T1/T2/T3 e pizzas de turno sem esperar o detalhe.**
  - O resumo do JMS é consultado também por horário: T1 06–14h, T2 14–22h, T3 22–06h. São 4 consultas por atualização do resumo.
  - Assim que o detalhe do dia está completo, volta a valer o turno pelo horário de descarregamento.
  - Se a soma dos horários não fechar com o dia (o JMS ignorando a hora), o recurso desliga sozinho para aquele número (V3.19.1). Ele avisa no LOG e não mostra número errado.
- **Ordem do download:**
  1. as listas pequenas (sem bipe anterior e sem bipe nesta base): as tabelas e os IDs sem bipe aparecem em minutos;
  2. depois "Deve chegar";
  3. por último "Chegou".
  - Entre os dias, primeiro **ontem** (o dia em que o painel abre), depois hoje.
- **Teto diário do Recebimento numa conta Gmail: 35 min.** Os outros painéis nunca mais ficam parados.
  - Conta Google Workspace: sem teto.
  - A propriedade `RECEBIMENTO_MIN_POR_DIA` muda o teto (0 = sem teto). `COTA_GOOGLE` (`gmail`/`workspace`) força o tipo de conta.
- **Erro no meio do download:** o que já foi baixado fica gravado e aparece no painel (selo PARCIAL). A nova tentativa continua da parte seguinte.
- **JMS entregando menos que o informado** (paginação limitada): grava o que veio. O dia fica "contagem diferente" e é baixado de novo mais tarde.
- **Dia já fechado retomando:** usa o plano gravado. Antes confere o total de cada lista (4 consultas); se mudou, refaz o plano.

**O painel diz o motivo quando falta detalhe:**
- Quadro **"Download do detalhe"** acima dos gráficos, com cada dia incompleto e a barra de cada lista (ex.: "Deve chegar 100% · Chegou 50%").
- No lugar de "Sem dados no período", gráficos, tabelas e cartões dizem a situação daquele dia e daquela lista:
  - "na fila (n tarefas antes)";
  - "baixando: 40% desta lista, atualizado às 09:40";
  - "erro no download: …";
  - "limite diário do Recebimento atingido, continua amanhã";
  - "o JMS não entregou a lista …".

**Nova função `diagnosticarRecebimento()`** (rode no editor do Apps Script e copie o texto do registro de execução; não mostra AuthToken nem Cookie). Ela mostra:
- o resumo do dia e o resumo por horário (se os turnos sem detalhe funcionam no seu JMS);
- para **cada uma das 4 listas**:
  - o endereço usado;
  - o total da lista × o número do resumo (✓ ou ✗);
  - o tamanho de página aceito e quantas consultas por dia;
  - se o JMS respeita a hora (fatias) e a paginação longa;
  - os campos que chegam;
- a situação do download dos últimos dias, a fila, o teto diário e os últimos avisos do LOG.

**Simulação com o volume real do SP GRU** (7 dias de histórico + 2 dias de operação, `node tests/simulacao_cotas.js`):

| Cenário | Gatilho no 2º dia | Outros 7 painéis | Recebimento |
|---|---|---|---|
| Gmail, JMS com 1.000 por página | ~77 min de 90 | completos | 8 de 8 dias completos |
| Gmail, JMS com 100 por página | ~80 min de 90, nenhuma execução bloqueada | completos | listas pequenas e "Deve chegar" completas; "Chegou" ~metade por dia (teto de 35 min) |
| Google Workspace | ~74 min de 360 | completos | 8 de 8 dias completos |

- Se o `diagnosticarRecebimento()` mostrar "página de 100" numa conta Gmail, o "Chegou" (gráfico "IDs que já recebemos" e a tabela "recebido por nós") fica parcial. Os cartões e as pizzas de turno continuam completos, porque vêm do resumo por horário.
- Para ter tudo completo: conta Google Workspace, ou `RECEBIMENTO_MIN_POR_DIA` maior. Com teto maior, os outros painéis podem parar no fim do dia.

**Testes:** 321 verificações (15 novas para o Recebimento), contra o JMS simulado.

## V3.18 — Avaria: "Pedidos principais/filhos" igual ao JMS e parte de cada turno na taxa
**Avaria: escolhendo "Pedido principal" ou "Pedido secundário"**
- **Taxa** = coluna **总破损率** do JMS para a opção escolhida, mesmo quando o JMS mostra **0**.
  - Exemplo da tela de 01/10 com "Pedido principal": 328 avarias, "Qtd processada" 0, 总破损率 0. O painel mostra o mesmo.
- **Quantidade de avarias** = 总破损票数 da opção (no exemplo, 328).
- **Gráficos, cartões em R$, cartões de turno e tabela** mostram só as remessas da opção. Quais remessas são de cada opção vem da **lista do próprio JMS** com a opção escolhida, não mais só do sufixo "-001".
- Com outros filtros, a quantidade passa a ser a das remessas filtradas, como nos outros painéis.

**Por que antes não trocava:**
- A descoberta do código de cada opção (`mainSubCode`) achava que o JMS tinha ignorado o filtro quando a quantidade com a opção era igual à de Todos — o caso da tela de 01/10.
- Ela também dependia do sufixo "-001" nas remessas.
- Quando falhava, gravava "sem suporte" para sempre e a taxa ficava estimada.

**Agora:**
- O filtro "valeu" quando muda a quantidade, a **Qtd processada** ou o **valor**.
- Quem é filho sai da lista do JMS com o código.
- Dá para aprender uma opção de cada vez.
- O "sem suporte" gravado pela versão antiga é refeito sozinho, na próxima vez que o detalhe da Avaria for baixado.
- Se mesmo assim não descobrir, cadastre `JMS_ORDERKIND_DAMAGE` = `{"param":"mainSubCode","main":<código>,"sub":<código>}`, com os códigos do payload do getBreakageRateData capturado com a opção escolhida.

**Parte de cada turno na taxa do dia (todos os indicadores com filtro de Turno)**
- No **cartão da taxa**: "Por turno: T1 0,20% + T2 0,05% + T3 0,25% = 0,50%".
  - As remessas sem turno entram como parte própria, para a soma fechar com a taxa do dia. Na Avaria são as registradas em outras bases ("OUTRAS BASES").
  - Nos indicadores "no prazo" (SC → SC) aparece a parte de cada turno no **fora do prazo**.
- Em **cada cartão T1/T2/T3**: "Parte na taxa do dia: 0,20%".
- **Escolhendo um turno no filtro**, a taxa do cartão vira a parte do turno, como na V3.15.
- Com "Pedido principal/secundário", tudo usa a taxa da opção.

## V3.17 — Recebimento: gráficos separados, listas novas e três tabelas
**Menu lateral:** o Recebimento mostra a **quantidade que deve chegar hoje**, em vez da porcentagem.

**Sem o quadro da meta** (Maomao "Meta não definida") e sem "Meta não definida" no cabeçalho do Recebimento.

**Cartões**
- **Cartão principal**: quantidade que deve chegar, com as encomendas que não chegaram e o dia anterior (como na V3.16).
- **Um cartão por subcoluna**, com os nomes novos e sem as etiquetas vermelhas da coluna principal:
  - Encomendas que não chegou;
  - Total de pedidos que chegaram;
  - Sem bipar expedição na etapa anterior;
  - Não realizamos bipe de expedição;
  - Que não foram registrados no Sistema.
- "Não há armazém de saída nesse local" saiu dos cartões e fica só na tabela **Dados gerais**.
- **Cartões T1 / T2 / T3** = quantidade **recebida** no turno, a participação em % e a variação contra o dia anterior.
- **Filtro de turno** (e os filtros de viagem):
  - os cartões que têm a lista remessa a remessa (chegou, sem bipe anterior, não bipamos) passam a mostrar o número com o filtro e o dia anterior desse turno;
  - os que o JMS não separa por turno (não chegadas, não registrados) continuam com o número do dia todo e um aviso.

**Turnos**
- **"Turno que recebeu mais"**: pela coluna **Horário descarregamento veículo de chegada** da lista "Total de pedidos que chegaram". Na API é o `sendTime` dessa lista, o único horário que ela traz.
- **"O que deve chegar"** (pizza): pelo **Horário de expedição** na base de origem, da lista "Quantidade total de pedidos".

**Gráficos separados** (no padrão dos outros painéis, cada um com Gráfico/Tabela e os três cartões de resumo):
1. Deve chegar (linha, evolução diária)
2. O que deve chegar (pizza por turno)
3. Encomendas não chegadas
4. Chegou
5. Turno que recebeu mais (pizza)
6. Sem bipar expedição na etapa anterior
7. IDs de viagens que não tiveram bipe de expedição no anterior
8. Não realizamos bipe de expedição
9. IDs de viagens que vamos receber
10. Bases que enviaram
11. IDs que já recebemos

Saíram os gráficos de DC destino, base destino, última parada e digitalizador, e a evolução do % não chegou.

**Filtros**: Turno, IDs de viagem que devem chegar, IDs de viagem que chegou, Bases que enviaram, IDs sem bipe de expedição no anterior.
- **Cada filtro vale só na lista dele.** Por exemplo, escolher uma viagem em "IDs de viagem que devem chegar" filtra os gráficos de "Deve chegar" e não esvazia os de "Chegou".

**Tabelas**, nesta ordem, com os "Dados gerais" por último:
1. Total que não tiveram o bipe de expedição anterior (todas as informações, remessa a remessa);
2. Total que foi recebido por nós;
3. Total de quantos nós não demos bipe de expedição (remessa a remessa).

**Duas listas novas no download**: o detalhe de "Sem bipar expedição na etapa anterior" (`detailType` = `uploadNoSendNum`) e de "Sem bipagem de expedição nesta base" (`noSendNum`).
- São pequenas (~20 a 40 mil remessas por dia, contra ~500 mil das outras duas).
- O `detailType` delas não estava nas capturas; segui o padrão das outras duas (o nome do número no resumo). **Se o JMS recusar**, o dia fecha normalmente com as duas listas grandes, os gráficos e as tabelas dessas listas ficam vazios, e o motivo fica na aba de log como "Lista ... não baixada". Nesse caso, me mande o **payload** do clique nesses números.
- **Ao atualizar**, os últimos 7 dias do Recebimento baixam de novo **uma vez**, sozinhos, no formato novo.

## V3.16 — Recebimento por quantidade e por turno
**Cartões do Recebimento: fluxo operacional (no lugar da taxa):**
- **Cartão principal = quantidade que deve chegar** (Deve chegar · Quantidade total de pedidos, número oficial do JMS).
  - Embaixo: as **não chegadas**, com a porcentagem do previsto.
  - Depois, o **dia anterior** dos dois números, com a variação. A minilinha mostra a quantidade dos últimos 14 dias.
  - **Com filtros** (DC, base, turno…): o número grande vira a quantidade do detalhe com o filtro, e o oficial do dia fica embaixo. Com filtro de turno aparece em cima a participação do turno (ex.: "33,7% do Deve chegar · T1").
- **Um cartão para cada subcoluna**, com o dia anterior, a variação e a parte do total da coluna:
  - *Deve chegar*: encomendas não chegadas;
  - *Chegou*: total que chegou, sem bipar expedição na etapa anterior, sem bipagem de expedição nesta base, baixas não realizadas e não há armazém de saída.
- Em períodos com mais de um dia, os números são somados. A variação só aparece quando o período anterior tem a mesma quantidade de dias com dados.
- O **% não chegou** continua na evolução diária, nos Resultados e no relatório.

**Turnos no Recebimento (pelo horário de cada remessa, coluna `sendTime`):** T1 06h–14h, T2 14h–22h, T3 22h–06h.
- **Filtro de Turno** nos filtros do painel.
- **Pizzas** "Deve chegar · Turno" e "Chegou · Turno".
- **Cartões T1 / T2 / T3**:
  - número grande = quantidade que **chegou** no turno (ou a coluna escolhida no filtro de coluna principal);
  - embaixo, a quantidade que **deve chegar** no turno e a participação de cada uma.
  - Com o filtro de turno, os outros dois turnos ficam apagados.
- **Na tabela**, a coluna Turno.
- **Ao atualizar**, os dias do Recebimento já baixados (últimos 7) baixam de novo **uma vez**, sozinhos, para ganhar o turno. Enquanto isso, os cartões de turno mostram "sem detalhe".
- **Volume**: na simulação com o volume real, o turno quase não aumentou as linhas gravadas (149.527 → 149.877 combinações por dia), porque cada viagem chega numa faixa de horário.

**"Feito por Caike Oliveira"** também aparece na **tela de abertura** e no aviso **"Carregando…"** que surge ao trocar de painel, de período ou de filtro.

**Correção:** com filtro de turno, os cartões dos turnos não escolhidos agora ficam apagados de verdade (desde a V3.15 a animação de entrada desfazia o efeito).

## V3.15 — Taxa por turno, recebimento do dia no Recebimento e ajustes no SC → SC
**Filtro de turno muda a taxa (todos os indicadores com turno).** Escolhendo um turno (ex.: T1):
- O cartão da taxa passa a mostrar a **parte do turno na taxa do dia**: taxa do dia × participação do turno nas ocorrências.
  - Exemplo: taxa do dia 0,15% e o T1 com 40% das ocorrências → **0,06%**.
  - T1 + T2 + T3 somam a taxa do dia. É a mesma regra da página Resultados.
- **Em cima da taxa** aparece a participação do turno (ex.: "40,0% de participação do T1"). Logo abaixo vem a **taxa do dia (todos os turnos)**, para comparar.
- **Dia anterior** e **variação** usam a mesma regra para o mesmo turno. O dia anterior vem do resumo por turno que o sistema já grava.
- A **evolução diária** ganha uma linha "Parte do T1". A minilinha do cartão acompanha o número do turno.
- Os cartões **T1 / T2 / T3** continuam com a participação real de cada turno, com o turno escolhido destacado. Antes, o turno filtrado aparecia com 100% e os outros com 0.
- A **meta continua avaliada na taxa do dia**: a parte de um turno é sempre menor que a do dia, então o selo mostra "… · taxa do dia".
- **SC → SC e SC → DC** (taxa "no prazo"): a parte do turno é a do **fora do prazo**, igual aos Resultados.
  - Exemplo: no prazo 90,10%, ou seja, 9,90% fora; com o T1 tendo 35,9% dos atrasos → **3,55% fora do prazo vindos do T1**.
  - No SC → DC valem os filtros **Turno do recebimento** e **Turno da expedição**. O dia anterior desses turnos só aparece quando o dia está carregado no período, porque o resumo por turno guarda só o turno principal.
- **Avaria**: com "Pedido principal" ou "Pedido secundário" escolhido, a taxa é a **oficial do JMS para essa opção** (como na V3.13). Com um turno também, vale a parte do turno nas avarias dessa opção.
  - O dia anterior por turno só aparece quando o dia está carregado no período, porque o resumo por turno não separa as opções.
- O relatório PDF/Excel segue a mesma regra.

**Recebimento: fluxo operacional:** o cartão da taxa mostra o **Recebimento do dia** (Chegou · Total de pedidos que chegaram) e o **valor do dia anterior**, com a variação.

**Expedição SC → SC:**
- O painel "Turno + próxima parada + doca" passou a se chamar **"Horário de saída do Motorista / 司机发车时间"**. O turno vem do horário de saída do motorista.
- O gráfico **"Docas por turno / 各班次码头分布"** saiu.

**Crédito:** "Feito por Caike Oliveira" no menu lateral e no rodapé do painel.

**Correções no Recebimento (download do detalhe), vistas na simulação com o JMS entregando 100 por página:**
- O detalhe só começa quando sobram **2,5 min** na execução. Antes, ele começava no fim de execuções já ocupadas por outros painéis, só replanejava as fatias e parava sem avançar. Agora espera a próxima execução (5 min depois).
- **Hoje** o detalhe não é mais comparado com o resumo de horas antes: o dia cresce entre as duas consultas, e isso dava o erro falso "payload do detalhe sem filtro". Dias fechados continuam sendo conferidos.
- **Simulação com o volume real do SP GRU** (`node tests/simulacao_cotas.js`; `ARRIVAL_CAP=100` limita só o Recebimento):

  | Cenário | Tempo de execução por dia | Outros 7 painéis | Recebimento |
  |---|---|---|---|
  | Recebimento com 1.000 por página, Workspace | ~63 min | completos | 7 dias de detalhe |
  | Recebimento com 100 por página, Workspace | ~125 min | completos | últimos 3 dias de detalhe |
  | Recebimento com 100 por página, Gmail | usa os 90 min do dia | completos | últimos 3 dias de detalhe |

  - Em nenhum cenário uma execução passou de 6 min.
  - Se o JMS limitar o Recebimento a 100 por página, prefira uma conta **Google Workspace**.

## V3.14 — Novo painel: Recebimento: fluxo operacional / 到件运营流程
Dados da tela do JMS **Operação > Monitoramento de dados > Monitoramento de tipagem de recebimento (novo)** (`/app/crisbiIndex/ArriveMonitor`).
São duas colunas principais, como na tela:
- **Deve chegar**: Quantidade total de pedidos · Número total de encomendas não chegadas.
- **Chegou**: Total de pedidos que chegaram · Sem bipar expedição na etapa anterior · Sem bipagem de expedição nesta base · Baixas não realizadas · Não há armazém de saída.

**O que o painel mostra:**
- **Taxa do dia = % não chegou** (encomendas não chegadas ÷ quantidade total de pedidos de "Deve chegar"). Por enquanto **sem meta** — se houver uma, é só informar.
- **Dados gerais / 总体数据**: tabela com os 7 números de cada dia, igual à primeira tabela do JMS.
- **Um gráfico para cada subcoluna**, separado em "Deve chegar" e "Chegou":
  - mostra os **14 dias** até a data escolhida (coluna vermelha = dia escolhido), para comparar;
  - traz a variação contra o dia anterior, a média, o maior e o menor.
- **9 gráficos de barras** (10 maiores, contando a quantidade):
  - *Deve chegar*: DC destino, Base destino, ID de viagem e Estação de remessa;
  - *Chegou*: DC destino, Base destino, ID de viagem, Última parada e Digitalizador.
- **Filtros**:
  - **Coluna principal** (Deve chegar / Chegou), que mostra só os gráficos da coluna escolhida;
  - um filtro para cada campo que tem gráfico.
- **Tabela**: as combinações (DC, base, viagem, estação, parada, digitalizador) com a **Quantidade** de remessas.

**Volume (SP GRU: ~173 mil + ~333 mil remessas por dia) — como foi resolvido:**
- **Gravação agrupada.** As remessas iguais em todos os campos dos gráficos viram uma linha com a quantidade. Na simulação com o volume real, ficaram ~150 mil linhas por dia.
- **Detalhe só dos últimos 7 dias.**
  - Os dias mais antigos ficam só com os números do resumo, que continuam na evolução e nos "Dados gerais" de todos os dias.
  - Para mudar a quantidade de dias, use a propriedade `DETAIL_DAYS_ARRIVAL_FLOW`. Cuidado: cada dia são ~570 consultas ao JMS.
- **Hoje.** O resumo é atualizado de hora em hora. O detalhe é baixado de novo no máximo **a cada 6 h**.
- **Sem atrasar os outros painéis.** O detalhe do Recebimento é sempre o último da fila.
- **JMS limitado a 100 por página.** A captura usava `size: 100`. Se o JMS recusar páginas de 1.000, o sistema aprende o limite sozinho, mas cada dia passa a custar ~5.700 consultas em vez de ~570. Nesse caso:
  - o detalhe fica com os **últimos 3 dias**;
  - hoje é rebaixado no máximo **a cada 12 h**.
  - A propriedade `DETAIL_DAYS_ARRIVAL_FLOW`, se preenchida, continua mandando.
- **Download em partes.**
  - Cada lote baixado já é somado e descartado, para não estourar a memória.
  - Se o tempo de uma execução acabar, o que foi baixado fica gravado por faixa de horário e a próxima execução continua de onde parou. Isso vale também para o dia de hoje, cujo total cresce durante o download.
- **Período grande no painel.** Uma semana tem ~1 milhão de combinações, que não cabem no navegador. Nesse caso o painel passa sozinho para **"Totais por campo"** (aparece o selo):
  - os gráficos e as listas dos filtros usam os totais de cada campo, calculados no servidor;
  - cada filtro é aplicado no servidor e leva alguns segundos;
  - a tabela mostra as **2.000 maiores combinações**.
  - Os números são os mesmos do cálculo completo (conferido nos testes). O limite pode ser ajustado na propriedade `GROUPED_CLIENT_ROWS`, que vale 60000 por padrão.

**O que não estava nas capturas (e o sistema resolve sozinho):**
1. **Endereço do detalhe** (a lista que abre ao clicar num número). O sistema tenta `.../bigdataReport/detail/arrivalbyday_detail` e variações. Se o JMS responder 404, ele procura o endereço certo e grava na propriedade `JMS_ENDPOINT_ARRIVAL_FLOW_DETAIL`.
   - Se nada funcionar: abra o DevTools (F12 → Rede), clique num número da tela e copie a **URL** da requisição para essa propriedade.
2. **Cabeçalhos de rota.**
   - O `Routename` usado é `ArriveMonitor`, tirado do link da tela.
   - O `Routernamelist` não apareceu na captura. Se o JMS recusar, o sistema tenta variações sozinho.
   - Se ainda assim falhar, copie o cabeçalho `routernamelist` de uma requisição da tela para a propriedade `JMS_ROUTENAMELIST_ARRIVAL`.

**Ao atualizar:** o histórico do novo painel entra sozinho na fila. Os dias desde `DATA_START_DATE` recebem só o resumo; os 7 últimos dias recebem também o detalhe.

## V3.13 — Avaria: filtro "Pedidos principais/filhos"
Novo filtro na Avaria, igual ao da tela do JMS: **Todos / Pedido principal / Pedido secundário**.
- **Pedido secundário (filho)** = volume de uma remessa com vários volumes, ou seja, remessa com sufixo "-001", "-002"…
- Escolhendo **uma** opção:
  - a **taxa do dia** e a **quantidade de avarias** passam a ser as do JMS para essa opção. O JMS muda também o volume (Qtd processada), como na tela;
  - a evolução diária e o mini-gráfico usam a mesma taxa;
  - gráficos, cartões em R$ e tabela mostram só as remessas da opção;
  - o cartão da taxa mostra a opção (ex.: "Taxa do dia · Pedido principal").
- "Todos", ou as duas opções marcadas, = a taxa de sempre. Vale também no relatório PDF/Excel.

**Como o painel sabe o código de cada opção:**
- A resposta do JMS traz o campo `mainSubCode` (vazio em "Todos"): é o parâmetro do filtro. O código de cada opção não estava na captura.
- O sistema **descobre sozinho**, num dia que tenha pedidos principais e filhos:
  - consulta o resumo com `mainSubCode` = 1, 2, 0 e 3;
  - vê qual código devolve a quantidade de pedidos principais e qual devolve a de filhos (contados nas remessas do dia);
  - grava o resultado na propriedade `JMS_ORDERKIND_DAMAGE`.
- A partir daí, cada dia consulta a taxa oficial das duas opções (2 consultas a mais por dia).
- **Se o JMS não responder a esses códigos**, a taxa de cada opção fica **estimada** (avarias da opção ÷ volume total), com o aviso no cartão. Para corrigir:
  1. capture no DevTools o payload do `getBreakageRateData` com "Pedido principal" escolhido;
  2. cadastre a propriedade `JMS_ORDERKIND_DAMAGE` = `{"param":"mainSubCode","main":<código>,"sub":<código>}`.
- O `diagnosticoCompleto()` mostra a linha *"Pedidos principais/filhos: …"* com os códigos descobertos ou o que falta.
- **Ao atualizar:** os dias da Avaria já baixados são baixados de novo uma vez, sozinhos, para ganhar a taxa de cada opção.

## V3.12.1 — Envio Errado: doca pela Próxima Parada
- No Envio Errado, a doca agora sai da coluna **Próxima Parada**: o destino para onde a saca foi enviada errada. Assim os gráficos mostram em que doca estão colocando mais sacas erradas.
  - A regra é a mesma do SC → SC: "BA FEC" → **DOCA 19**, "SP BRE" → **DOCA 22**, "MG CGE" → **DOCA 09**.
- O 3º gráfico virou *Turno + próxima parada + doca*. No relatório, a tabela dinâmica é doca × próxima parada.
- A próxima parada já é gravada: o histórico inteiro ganha docas na hora. O novo download do Envio Errado previsto na V3.12 não é mais necessário e foi retirado.

## V3.12 — Docas na Expedição SC → SC e no Envio Errado
Os dois painéis ganharam o **filtro DOCA** e os **3 gráficos de docas**, no padrão da Falta de Bipagem na Expedição:
- *Distribuição geral por docas*;
- *Docas por turno*;
- *Turno + … + doca*.

No relatório (PDF/Excel), as docas saem em tabelas dinâmicas. Na tabela de remessas entra a coluna **Doca**. A distribuição das docas é a mesma tabela (`DOCKS_EXPEDICAO`, Config.gs):

| Doca | Segmentos |
|---|---|
| 22 | BRE |
| 21 | BRE 2 = AC, AM, BAU, BJE, BVB, CDG, JDF, LDB, SOD, SP, SP1, STM, TO, VCP, XAP, DC, NAT, MA, MIA, MRB, PA, RO, SJP |
| 20 | MS |
| 19 | SE, BA, PI, AL, CE, SBA, IMP, MCZ, SNS, FEC |
| 18 | PR, PR1 |
| 17 | RS, RS1 |
| 16 | DF |
| 15 | PE, BYE |
| 14 | GRU |
| 10 | VDC, RJ, ES |
| 09 | CHV, MG, MG1 |
| 08 | SC, SC1 |
| 07 | GO |
| 06 | MT |
| 05 | NE, NE1 |

**Expedição SC → SC: doca pela "Próxima parada do veículo"**, no formato "UF + código da base":
- vale primeiro o código da base: "BA FEC" → FEC → **DOCA 19**; "SP BRE" → BRE → **DOCA 22**; "SP BAU" → BRE 2 → **DOCA 21**; "SP GRU" → **DOCA 14**;
- se o código não estiver na lista, vale a UF: "MG CGE" → MG → **DOCA 09**; "DF BSB" → **DOCA 16**; "RJ SJM" → **DOCA 10**;
- próxima parada fora da lista = **SEM DOCA**;
- o 3º gráfico é *Turno + próxima parada + doca* (ex.: "PE JGS - Doca 15");
- a coluna já está gravada: o histórico inteiro ganha docas na hora, sem baixar nada.

**Envio Errado:** na V3.12 a doca saía do 1º segmento do pedido. Desde a V3.12.1 ela sai da Próxima Parada (veja acima).

**Para incluir um segmento ou trocar uma doca:** edite só a tabela `DOCKS_EXPEDICAO` em Config.gs. Vale para os 3 indicadores e para todo o histórico. O `diagnosticoCompleto()` mostra exemplos de "próxima parada → destino → doca" e a lista do que ficou SEM DOCA.

## V3.11.4 — Avaria: outros dias, local da avaria, filtro de produto e "OUTRAS BASES"
- **Outros dias da Avaria não apareciam.** A regra da V3.11.2 considerava que um indicador já tinha histórico se tivesse algum dia com mais de 3 dias. A Avaria, instalada havia alguns dias só com a revalidação de hora em hora, caía nessa regra e o histórico nunca era baixado.
  - Agora a regra compara com os dias que os **outros indicadores** têm. Os dias que faltam na Avaria entram na fila sozinhos, uma vez (propriedade `HISTORY_FILL_<INDICADOR>`).
  - Essa verificação roda a cada 5 min, mesmo com a fila parada. Antes ela esperava a sincronização de hora em hora.
  - **Para baixar tudo na hora:** no editor do Apps Script, escolha `baixarHistoricoAvaria` e clique em ▶ Executar (não precisa de parâmetro). Ela enfileira o histórico inteiro da Avaria (`DATA_START_DATE` até ontem) e já processa o que der; o resto a fila termina a cada 5 min.
- **Novo gráfico "Local que ocorre mais Avaria / 破损发生最多的环节"**, com as colunas "O dano ocorre no local do nome principal" e "…secundário" da tabela 1:
  - as colunas são o local secundário (ex.: Transporte (Caminhão), Operação (colaborador)), agrupadas pelo local principal nas faixas embaixo (ex.: Recebimento, Triagem), no mesmo padrão do "Docas por turno";
  - cada coluna mostra a quantidade e o (% do total); os cartões embaixo mostram o total geral e o total de cada local principal com o anel de participação;
  - no relatório (PDF/Excel) o mesmo agrupamento vira tabela dinâmica; na tabela de remessas entram as colunas Local principal e Local secundário.
  - Os dias já baixados não tinham esses campos: o detalhe da Avaria é baixado de novo uma vez, sozinho (poucas páginas por dia).
- **Filtro "Especificação do produto"** na Avaria (junto com Turno, Estação de registro e Intervalo).
- **"OUTRAS BASES"** no lugar de "Sem informação" na Avaria: avaria sem registro na Consulta de Pacote Problemático é de outra base. Vale para turno, estação de registro, quem registrou, intervalo e data do registro — no painel, nos filtros e no relatório.

## V3.11.3 — Taxa da Avaria igual à tela do JMS
- A taxa da Avaria agora é **o mesmo número da coluna "Taxa de Avaria" do JMS** (ex.: 292,78), mostrado com "%". Vale para painel, evolução, Resultados, relatório e barra lateral.
  - Na V3.11.1 e na V3.11.2 esse número aparecia dividido por 10.000 (0,029%).
- **Meta ≤ 90**, na mesma escala: 292,78 fica **fora da meta**, 85 fica na meta.
- **Contas iguais às do JMS:**
  - a taxa de vários dias (semana, mês, período) = Σ avarias ÷ Σ volume × 1.000.000;
  - a taxa de cada turno nos Resultados = avarias do turno ÷ volume total do dia × 1.000.000. T1 + T2 + T3 = taxa do dia.
- As taxas gravadas pela V3.11.1/V3.11.2 voltam sozinhas para a escala do JMS na leitura, conferidas com avarias ÷ volume do mesmo dia. Não precisa baixar nada de novo.

## V3.11.2 — Avaria não chegava: histórico, rota e tabela 2
**Por que a Avaria não aparecia:**
- **O histórico de um indicador novo nunca entrava na fila.** O `startFullHistory` roda uma vez só, na instalação. Numa planilha que já existia, a Avaria só recebia os 3 últimos dias, pela sincronização de hora em hora.
  - Agora, na 1ª execução da fila, todo indicador sem histórico recebe os dias de `DATA_START_DATE` até ontem (resumo + detalhe, mais recentes primeiro).
  - Acontece uma vez por indicador (propriedade `HISTORY_QUEUED_<INDICADOR>`). Os indicadores que já tinham histórico não baixam nada a mais.
- **O cabeçalho de rota da Avaria (`Routernamelist`) não foi capturado ao vivo.** Se o JMS recusar:
  - o sistema tenta sozinho, uma vez, as variantes (só `Routename`, e sem cabeçalho de rota);
  - a que funcionar fica gravada em `JMS_ROUTE_AUTO_DAMAGE` e vale para todas as consultas;
  - token vencido não dispara essas tentativas;
  - se você cadastrar `JMS_ROUTENAME_DAMAGE` / `JMS_ROUTENAMELIST_DAMAGE` (captura do DevTools), elas mandam e nada é trocado.
- **Tabela 2 recusada derrubava a Avaria inteira.** Se a Consulta de Pacote Problemático for recusada (rota, permissão, regra do JMS):
  - a tabela 1 é gravada mesmo assim: taxa, cliente, produto, tipo, conteúdo e valor aparecem;
  - turno, estação e quem registrou ficam "Sem informação";
  - o aviso vai para o SYNC_LOG e para o `diagnosticoCompleto`;
  - depois de corrigir, rode `reimportarDetalhes('damage', 'AAAA-MM-DD', 'AAAA-MM-DD')`.
  - Queda de rede, erro 5xx e cota continuam repetindo a tarefa mais tarde, como antes.
- A tabela 2 agora é consultada como na tela do JMS: com a remessa como veio na tabela 1 (`…-003`) e também com a remessa-mãe.
- **Ao atualizar:** a pausa da Avaria (se a V3.11 foi recusada) é removida e as tarefas com erro dela voltam para a fila, uma vez.

**Se ainda não aparecer em ~30 min:**
1. Rode `diagnosticoCompleto()`.
2. Me mande as linhas do bloco **■ Avaria (damage)**: resumo, detalhe, "Consulta de Pacote Problemático" e "Cabeçalho de rota". Elas não têm senha nem token.

## V3.11.1 — Avaria em porcentagem, com meta (a escala foi trocada na V3.11.3)
- **Taxa da Avaria em %**, como nos outros indicadores:
  - o JMS manda a taxa por milhão (292,78) e o painel converte: 292,78 ÷ 10.000 = **0,029%**;
  - por ser pequena, a taxa aparece com **3 casas** (0,029%). Nos Resultados por turno, abaixo de 0,01%, aparecem 4 casas (0,0074%);
  - vale para cartões, evolução, Resultados, relatório e barra lateral;
  - as taxas que a V3.11 gravou por milhão são convertidas na leitura. Não precisa baixar nada de novo.
- **Meta da Avaria: abaixo de 90%**, como informado. Ela aparece:
  - no painel da Avaria: título, cartão da taxa, Maomao e evolução;
  - em Resultados: título do cartão, coluna Meta e situação de cada período.
- **Gráficos com meta muito longe dos dados:** se a linha da meta achataria o gráfico (ex.: meta 90% com taxa de 0,03%), ela não é desenhada. A legenda mostra "Meta ≤ 90% · fora da escala do gráfico" e os pontos continuam verdes/vermelhos pela meta.
- **Para mudar a meta:** `Config.gs` → `damage` → `goal: {value: 90, ...}`. O valor é em %: 0,03% se escreve `0.03`.

## V3.11 — Novo indicador: Avaria / 破损
A Avaria entrou como 7º indicador no menu, no mesmo padrão dos outros (gráficos, filtros, cartões, tabela, Resultados, relatório PDF/Excel e Maomao).

**De onde vêm os dados (duas telas do JMS, unidas pelo número da remessa):**
1. **Relatório de Taxa de Avaria** (Qualidade de serviço › Gerenciamento de relatórios):
   - `getBreakageRateData` dá a **taxa oficial do dia**: avarias (`breakageTicketNumber`) ÷ remessas operadas (`operaNumber`);
   - `detailBreakageRateData` dá a **tabela 1**: remessa, tipo secundário, nome do cliente, conteúdo do pacote, especificação do produto e valor da arbitragem. O JMS aceita no máximo **100 linhas por página**, e o painel respeita esse limite.
2. **Consulta de Pacote Problemático** (`registrationPage`, tabela 2): o painel envia as remessas da tabela 1 em lotes de 100 e traz a **estação de registro**, a **data do registro** e **quem registrou**.
   - Quando a remessa tem mais de um registro, vale o registro de **Avaria (破损问题件)**. Entre esses, o da própria base (SP GRU) tem preferência e, depois, o **mais antigo**.
   - Um registro de outro tipo (ex.: "Pedidos salvados / 作废件") só entra quando não há nenhum de avaria e o tipo de 2º nível dele fala de avaria (ex.: "embalagem avariada").
   - Remessas filhas (`…-001`) contam como a remessa principal.
   - Remessa sem registro na tabela 2 aparece como "Sem informação" no turno, na estação e em quem registrou.

**Taxa e meta:** na V3.11 a taxa saía por milhão (292,78 ppm) e sem meta. Desde a V3.11.1 ela sai em % e com meta (veja acima).
- Sem valor de meta (`value: null`), o painel mostra **"Meta não definida"**: não há "na meta" ou "fora da meta", e o Maomao fica neutro.

**Painel da Avaria:**
- **Filtros:** Turno, Estação de registro e Intervalo de horas.
- **Cartões:**
  - taxa do dia/período, avarias, dia anterior e variação;
  - **T1, T2 e T3**: quantidade de avarias pelo horário do registro;
  - **Valor total de perda**: soma do valor da arbitragem, em R$;
  - **Remessa mais cara**: o maior valor da arbitragem, com a remessa e o cliente.
  - Os dois cartões em R$ seguem os filtros.
- **Gráficos**, todos no padrão das colunas vermelhas com cartões embaixo:
  - **Turno que registrou a avaria** (rosca);
  - **Clientes com mais avarias**;
  - **Especificação do produto**;
  - **Tipo secundário (tipo de bipe)**;
  - **Estação de registro** (quem fez o bipe de avaria);
  - **Quem registrou mais avarias**;
  - **Datas de registro mais ofensoras**;
  - **Intervalo de horas do registro** (Ranking/24 h).
  - O turno, as datas e os intervalos usam a **data do registro** (tabela 2), como pedido.
- **Tabela de remessas:** data estatística, remessa, tipo secundário, cliente, conteúdo, produto, valor da arbitragem (R$), estação, data do registro, turno e quem registrou.
- Os textos do JMS que vêm em dois idiomas ("Prod. interno extraviado embal.avariada 内件遗失外包装破损") aparecem só no idioma escolhido.

**Primeira vez:** depois de publicar a nova versão, o histórico da Avaria é baixado sozinho a partir de `DATA_START_DATE`. Isso só passou a valer de verdade para planilhas que já existiam na V3.11.2. Para conferir antes, rode **`diagnosticoCompleto()`**. A Avaria aparece com a linha *"Consulta de Pacote Problemático: X de Y avarias da 1ª página com registro"*.

**Se o JMS recusar a Avaria (Routename):**
- O `Routename` da tela de Avaria segue a regra das outras telas (`damageRate`, `服务质量>报表管理>破损率报表`), mas não foi capturado ao vivo.
- Se o `diagnosticoCompleto` mostrar recusa de rota na Avaria:
  1. abra a tela Relatório de Taxa de Avaria com o DevTools (Network);
  2. copie `routename` e `routernamelist` de `getBreakageRateData`;
  3. grave as propriedades `JMS_ROUTENAME_DAMAGE` e `JMS_ROUTENAMELIST_DAMAGE`.
- Na Consulta de Pacote Problemático, os valores capturados (`problemPieceQuery`) já estão no código. A rota dela é `PROBLEM_PIECE`.

**Outros ajustes:**
- Na evolução diária, os rótulos que ficariam uns sobre os outros (celular, muitos dias) são escondidos. O maior, o menor e o último continuam sempre visíveis.

## V3.10.2 — Correções na evolução, etiquetas nos Resultados e "Sem informação" da Triagem Errada
- **Evolução diária:**
  - os cartões *Dias na meta*, *Maior taxa* e *Menor taxa* usavam só o período selecionado (no "Último dia" era 1 dia), por isso maior e menor saíam iguais e aparecia "1/1" dia na meta;
  - agora eles usam **todos os dias mostrados no gráfico** e indicam o intervalo de datas;
  - o eixo da taxa não mostra mais valores negativos (o "-1%").
- **Resultados:** cada ponto (ou coluna, na visão por turno) mostra a **taxa em cima e, embaixo dela, a quantidade de erros do dia** (ou da semana/mês).
  - Quando não cabem todas as etiquetas, aparecem uma sim e outra não, sempre com a maior, a menor e a última.
  - Os cartões de Resultados ocupam a largura toda.
- **Triagem Errada:** o JMS manda a base ofensora (`baggingNetworkName`) vazia quando a própria base é a responsável. Esse "Sem informação" agora é somado ao **SP GRU** (nome da base em `JMS_CENTER_NAME`).
  - Vale para gráficos, filtros, cartões, tabela e relatório.
  - Também vale para o histórico, sem baixar nada de novo (regra `fillEmpty` em `Config.gs`).

## V3.10.1 — Rosca de turnos e taxa (%) nos Resultados
- **Participação por turno** voltou ao formato de **rosca**, com o total de remessas no meio e o % em cada fatia. Continuam a legenda ao lado e os cartões embaixo; o relatório também usa rosca.
- **Resultados por turno (T1, T2, T3) agora usam a taxa em %**, e não mais a quantidade de erros:
  - **Taxa do turno** = remessas com erro no turno ÷ volume total do dia (a base oficial do JMS). O JMS não publica volume por turno. Por isso a conta usa o volume total, e **T1 + T2 + T3 = taxa de erros do dia**.
  - Nos indicadores de prazo (SC → SC, SC → DC), é a taxa **fora do prazo** do turno.
  - O número grande do cartão mostra a taxa do turno no período. As colunas mostram a taxa de cada dia, semana ou mês.
  - A tabela traz Taxa, Erros do turno, Volume total, % dos erros e dias.
  - Taxas abaixo de 0,1% aparecem com 3 casas decimais.
- "Todos os turnos" continua com a taxa oficial do JMS e a meta.

## V3.10 — Todos os gráficos no padrão das docas + gráfico de pizza
Todos os gráficos de todos os indicadores seguem o padrão dos gráficos de docas da V3.9:
- **Cada gráfico ocupa a largura toda**, com o título em "PT / 中文" (o chinês em vermelho).
- **Colunas vermelhas em degradê**, com a quantidade e o (% do total) em cima de cada coluna.
- **Cartões embaixo de cada gráfico:**
  - *Total geral*;
  - *Maior* (ex.: "Maior login");
  - *Menor*, quando o gráfico mostra todas as categorias. Nos gráficos "top 10", este cartão vira *Top 10 somados*, com a quantidade e o % do total.
- **Participação por turno virou gráfico de pizza** (em todos os indicadores; no SC → DC, os dois de turno):
  - fatias com as cores fixas de cada turno, e a quantidade e o (%) dentro da fatia;
  - legenda ao lado, com horário, quantidade, % e barrinha;
  - cartões *Total geral*, *Maior turno* e *Menor turno*.
- **"Top 4 segmentos por turno"** (Expedição) agora segue o padrão "Docas por turno":
  - os 4 maiores de cada turno, com faixas T1/T2/T3 e cor pela posição;
  - cartões com o total de cada turno.
- **Evolução diária:** ganhou os cartões *Dias na meta*, *Maior taxa* e *Menor taxa* do período.
- **Tela Resultados:** título no mesmo padrão. Nas barras por turno aparecem a quantidade e o (%).
- **Relatório PDF/Excel:** o gráfico de turno também virou pizza.
- **Mantido:**
  - o botão Gráfico/Tabela de cada gráfico;
  - Ranking/24 h nos intervalos;
  - os filtros.

  Nomes longos (logins, clientes) quebram em até 3 linhas embaixo da coluna; o nome completo aparece ao passar o mouse. No celular, os gráficos rolam para o lado.

## V3.9 — Docas só em gráficos (padrão do modelo) e Maomao animado
**Falta de Bipagem na Expedição — docas:**
- As **tabelas** de docas saíram do painel, junto com os dois gráficos de docas da V3.8. No lugar entraram **3 gráficos**, no padrão das imagens enviadas:
  1. **Distribuição geral por docas / 码头总体分布:** todas as docas, da maior para a menor, com quantidade e (% do total) em cada barra. Embaixo, os cartões *Total geral*, *Maior doca* e *Menor doca*.
  2. **Docas por turno / 各班次码头分布:** as 5 docas mais ofensoras de cada turno (T1, T2, T3), com faixas de turno embaixo e cores pela posição (vermelho, rosa, laranja, amarelo, cinza). Embaixo, o *Total geral* e o total de cada turno com o anel de participação.
  3. **Turno + segmento + doca / 班次、分段与码头:** os 5 destinos mais ofensores de cada turno, com a doca de cada um ("BRE 2 / Doca 21"). Embaixo, *Total geral*, *Maior combinação* e *Menor combinação*.
- Nos gráficos 2 e 3, o percentual é sobre o total mostrado no gráfico, como no modelo.
- Os gráficos seguem o filtro de docas e os demais filtros. No celular, rolam para o lado.
- O **relatório (PDF/Excel)** continua com as tabelas no formato de tabela dinâmica.
- **Docas conferidas com a lista do usuário:**

  | Doca | Segmentos |
  |---|---|
  | DOCA 22 | BRE |
  | DOCA 21 | AC, AM, BAU, BJE, BVB, CDG, JDF, LDB, SOD, SP, SP1, STM, TO, VCP, XAP, DC, NAT, MA, MIA, MRB, PA, RO, SJP (BRE 2) |
  | DOCA 20 | MS |
  | DOCA 19 | SE, BA, PI, AL, CE, SBA, IMP, MCZ, SNS, FEC |
  | DOCA 18 | PR, PR1 |
  | DOCA 17 | RS, RS1 |
  | DOCA 16 | DF |
  | DOCA 15 | PE, BYE |
  | DOCA 14 | GRU |
  | DOCA 10 | VDC, RJ, ES |
  | DOCA 09 | CHV, MG, MG1 |
  | DOCA 08 | SC, SC1 |
  | DOCA 07 | GO |
  | DOCA 06 | MT |
  | DOCA 05 | NE, NE1 |

  MS (DOCA 20) e FEC (DOCA 19) não vieram na lista da mensagem, mas foram mantidos: estão na fórmula da planilha e nos gráficos-modelo.

**Maomao animado:**
- Agora é uma **animação quadro a quadro** (WebP animado, o formato moderno de GIF), feita a partir dos desenhos enviados:
  - **na meta**, ele dança: acena com o sabre, balança a cabeça e as orelhas, chuta e pula;
  - **fora da meta**, pisa forte, golpeia com a espada e treme de raiva.
- O corpo se mexe dentro da própria imagem. A imagem inteira não gira mais.
- Quem ativou "reduzir movimento" no sistema vê o Maomao parado.
- **Para usar o GIF original:** o chat converte GIFs colados como imagem em figura parada. Envie o arquivo `.gif` dentro de um `.zip` e ele entra no lugar desta animação.

## V3.8.2 — Docas corrigidas (segmentos do BRE 2)
- **O problema:** o JMS manda os segmentos do BRE 2 **sem** o "BRE - " que aparece na planilha. Chega "SP,381-01,020" ou "BAU 484-00,200", e não "BRE - SP". Por isso:
  - quase metade das remessas (todo o BRE 2) caía em **SEM DOCA**, que virava a "doca mais ofensora";
  - a DOCA 21 sumia dos gráficos e das tabelas;
  - quando o código vinha com espaço, **tudo** caía em SEM DOCA.
- **A correção:** os segmentos que pertencem ao **BRE 2** (DOCA 21) agora estão listados em `DOCKS_EXPEDICAO.destinationGroups` (`Config.gs`): AC, AM, BAU, BJE, BVB, CDG, JDF, LDB, SOD, SP, SP1, STM, TO, VCP, XAP, DC, NAT, MA, MIA, MRB, PA, RO, SJP.
- **Qualquer formato do código dá o mesmo resultado:** "SP,381-01,020", "SP 381-01,020", "SP-381-01", "sp", "主:SP" e "BRE - SP" viram BRE 2 → DOCA 21. "BRE" sozinho continua BRE → DOCA 22.
- **Conferido:** com os dados da planilha de 22/09, as três tabelas dinâmicas batem **número a número** em todos esses formatos (teste automático).
- **Não precisa baixar nada de novo.** Destino e doca são calculados na hora de mostrar, então a correção vale na hora para todo o histórico.
- **`diagnosticoCompleto` mostra as docas da Expedição:**
  - como o código de três segmentos chega do JMS, com exemplos reais (`"SP,381-01,020" → BRE 2 → DOCA 21`);
  - a divisão por doca;
  - a lista de segmentos que ficaram **SEM DOCA**.

  Se aparecer em SEM DOCA um segmento que tem doca, inclua-o em `DOCKS_EXPEDICAO` (em `map`, ou na lista do BRE 2).

## V3.8.1 — Sem espaços vazios e novo Maomao
- **Sem buracos na grade.** O último cartão ou gráfico de cada linha estica até a borda.
  - **SC→SC e SC→DC** (que não têm os cartões de turno) ficavam com espaços em branco nos cartões do topo e ao lado do último gráfico.
  - Quando o número de gráficos é ímpar, o último ocupa a linha inteira.
  - Os demais indicadores continuam com o mesmo visual.
- **Maomao novo** (desenhos enviados pelo usuário):
  - **dançando** com estrelinhas quando o indicador está **na meta**;
  - **bravo**, tremendo com 💢, quando está **fora da meta**;
  - parado e cinza quando ainda não há taxa.

  As imagens recebidas eram estáticas, por isso a animação é feita em CSS. Quem ativou "reduzir movimento" no sistema vê o Maomao parado.

## V3.8 — Docas na Falta de Bipagem na Expedição
> Na V3.9, as tabelas e os dois gráficos de docas desta versão foram trocados pelos 3 gráficos descritos acima. O filtro "Doca" e as colunas Destino/Doca continuam.

Tudo o que já existia continua igual. Foram **acrescentados**:
- **Filtro "Doca"** (depois dos filtros atuais).
- **Gráfico "Docas mais ofensoras"** e **gráfico "Turno × docas mais ofensoras (top 3 por turno)"**, no fim da grade de gráficos. Os dois têm também a opção **Tabela**.
- **Três tabelas no formato das tabelas dinâmicas** da planilha "Falta Expedição" (aba Planilha2), com subtotal por grupo e total geral:
  - *Docas mais afetadas* (doca → destinos);
  - *Turno × docas mais ofensoras* (top 3 por turno);
  - *Top 6 destinos mais ofensores por turno*.

  Nas tabelas de top N, empates entram e o percentual é sobre o total exibido, igual ao Excel.
- **Colunas "Destino" e "Doca"** na tabela de remessas, no CSV e no relatório (PDF/Excel, que também traz as três tabelas).

**Regra (a mesma da planilha):**
- **DESTINO** = código do 1º segmento do código de três segmentos. A exceção são os segmentos do BRE 2 (lista acima, ou "BRE - xxx"), que viram **BRE 2**. Veja a V3.8.2.
- **DOCA** = tabela `DOCKS_EXPEDICAO` em `Config.gs`: BRE→22, BRE 2→21, MS→20, SE/BA/PI/AL/CE/SBA/IMP/MCZ/SNS/FEC→19, PR/PR1→18, RS/RS1→17, DF→16, PE/BYE→15, GRU→14, VDC/RJ/ES→10, CHV/MG/MG1→09, SC/SC1→08, GO→07, MT→06, NE/NE1→05.
- O que não está na tabela vira **SEM DOCA**.
- Se as docas mudarem, edite só essa tabela: a doca é calculada na hora de mostrar, então a mudança vale na hora para todo o histórico.
- O **turno** é o mesmo da planilha (horário do bipe de descarga: T1 06–14h, T2 14–22h, T3 22–06h).
- Conferido: com os dados da planilha de 22/09, as três tabelas batem **número a número** (teste automático).

**Histórico:** as versões anteriores guardavam o 1º segmento cortado ("BRE - SP" virava "BRE"), e sem o texto completo não dá para separar BRE (DOCA 22) de BRE 2 (DOCA 21). Por isso, na primeira execução da V3.8, o histórico da Expedição é **baixado de novo automaticamente**, do mais recente para o mais antigo (cerca de 10 consultas por dia de histórico). Até cada dia chegar, a doca desse dia aparece como "Sem informação" e fica fora do gráfico de docas; o resto do painel não muda.

## V3.7.2 (fila que não andava — 2º diagnóstico no JMS real)
- **Autocorreção diária (7h).** Dias esquecidos voltam sozinhos para a fila:
  - detalhe incompleto sem tarefa ativa;
  - resumo com erro;
  - dia marcado "novo download agendado" que saiu da janela horária;
  - dia sem arquivo diário.

  Tarefas com erro voltam 12 h depois da última tentativa. As que já se resolveram por outro caminho são fechadas, e "com erro" passa a mostrar só problemas reais.
- **Dias antigos com centenas de páginas de 100** (baixados por versões anteriores) agora são **baixados de novo** no formato atual (~1 min). Antes, juntar esses arquivos passava do tempo de uma execução, recomeçava do zero na seguinte e gastava a cota para sempre.
- **O `diagnosticoCompleto` detalha mais:**
  - a fila por situação: pronta, esperando a taxa do dia, pausada;
  - as tarefas com erro agrupadas por causa;
  - a lista dos dias com detalhe incompleto e o motivo de cada um.
- Para atualizar: substitua os arquivos e crie uma **Nova versão** da implantação. A autocorreção roda sozinha na primeira execução.

## V3.7.1 (ajustes a partir do diagnosticoCompleto no JMS real)
- **Menos memória em dias grandes.** O SC→SC tem ~73 mil remessas/dia; o download agora é guardado em formato colunar (pico ~3× menor).
- **Erros antigos somem do painel.** Mensagens gravadas por versões anteriores em dias que já estão completos (ex.: "Faltam os cabeçalhos de rota…") são limpas uma vez; o histórico continua no SYNC_LOG.
- **HTTP 401/403 isolado ganha uma nova tentativa** antes de pausar. A pausa é escalonada (15 min → 1 h → 3 h → 6 h).
- **O `diagnosticoCompleto` ficou mais informativo:**
  - mostra quando cada erro foi registrado e o tempo de resposta do JMS;
  - dá uma estimativa de quando a fila termina;
  - separa campos "vazios no JMS" de "não encontrados".
- **Filtros sem informação são escondidos.** Um filtro em que o JMS manda o campo sempre vazio (ex.: próxima parada na Falta de Bipagem na Expedição) não aparece.
- Para atualizar da V3.7.0: substitua os arquivos e crie uma **Nova versão** da implantação. A limpeza roda sozinha.

## O que mudou na V3.7: dados que não chegavam, gráficos vazios, "fica carregando e dá erro"

O diagnóstico completo, com evidências e números de antes e depois, está em **`DIAGNOSTICO.md`**. Em resumo:

1. **Sincronização até 10× mais leve.** O detalhe é pedido com 1000 registros por página (antes 100), e o dia inteiro vira **um único arquivo** (antes: 1 arquivo no Drive + 1 linha na planilha por página). A V3.6 estourava a cota diária de gatilhos do Google (90 min no Gmail, 6 h no Workspace) e a importação parava no meio do dia.
2. **O dia corrente não entra mais em ciclo de erro.** Pequenas diferenças de contagem durante o download são aceitas. O detalhe de hoje/ontem é rebaixado no máximo a cada 3 h; a taxa continua de hora em hora, e o botão **Atualizar** rebaixa na hora.
3. **Token vencido é reconhecido** (HTTP 200 com código de erro, redirecionamento ou página HTML de login). A rota pausa sem gastar tentativas (15 min, depois 1 h, 3 h e 6 h), o painel mostra um aviso com o que fazer e **a importação recomeça sozinha quando o token é trocado**. A cota do Google esgotada também pausa (1 h) em vez de gerar erros.
4. **Até 150 mil remessas por consulta** (antes 50 mil: SC→SC com 7 dias mostrava só 1 dia). Se o limite cortar dias, o painel diz isso claramente.
5. **O painel abre no último dia fechado**, porque o dia corrente ainda está incompleto no JMS. Há um atalho novo, **"Hoje"**.
6. **Robô mais resistente a mudanças do JMS:**
   - aprende sozinho o tamanho máximo de página;
   - baixa dias grandes em **fatias de horário** (sem paginação profunda);
   - lê campos ignorando maiúsculas/`_`;
   - avisa quando um campo vem sempre vazio;
   - dá erro claro (com os campos recebidos) se faltar o campo da remessa.
7. **Mensagens de erro corretas.** Antes, qualquer número com "401"/"403" virava "autenticação recusada", e o erro do JMS dizia "ver excerto abaixo" sem mostrar nada. Agora aparecem o código e a mensagem do JMS.
8. **Nova ferramenta `diagnosticoCompleto()`:** testa resumo, detalhe, tamanho de página e mapeamento de campos de todos os indicadores em 1 minuto.

### Atualizar da V3.6 para a V3.7
1. Substitua **todos** os arquivos (`.gs` e `.html`) pelo conteúdo desta versão (mesmo procedimento da Instalação, passo 2).
2. No editor, execute **`atualizarParaV37`** uma vez. Ele recomeça no formato novo os downloads que estavam pela metade, reabre os jobs com erro e processa a fila na hora. Se você esquecer, isso roda sozinho na próxima execução da fila.
3. Execute **`diagnosticoCompleto`** e leia o Registro de execução. Ele mostra, por indicador, se o JMS respondeu, o tamanho de página aceito e se algum campo não foi encontrado.
4. **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar.** Sem isso, o link continua na versão antiga.

### Novas propriedades do script (todas opcionais)
| Propriedade | Para que serve |
|---|---|
| `JMS_PAGE_SIZE` | Força um tamanho de página no detalhe (ex.: `100`). Sem ela, o robô usa 1000 e aprende o limite do JMS sozinho. |
| `JMS_PAGE_SIZE_<ROTA>` | Limite **aprendido** por rota (criado automaticamente). Apague para o robô testar de novo. |
| `JMS_DETAIL_MAX_OFFSET` | Acima de quantos registros o dia é baixado em fatias de horário (padrão `10000`; `0` desliga). |
| `JMS_NO_SLICE_<ROTA>` | Criada automaticamente se o JMS ignorar a hora no filtro (fatias desligadas naquela rota). |
| `JMS_PARALLEL` | Páginas baixadas em paralelo (padrão `4`, máximo `8`). |
| `DETAIL_REFRESH_HOURS` | Intervalo mínimo para rebaixar o detalhe de hoje/ontem (padrão `3`). |
| `ATUALIZACAO_MIN` | (V3.24) Minutos entre as atualizações do resumo de hoje (padrão: Workspace `15`, Gmail `30`; `60` = só de hora em hora). |
| `JMS_PARALELO_RESUMO` | (V3.24) Resumos pedidos ao JMS por rajada (padrão `6`, máximo `10`). |
| `DASHBOARD_MAX_ROWS` | Remessas por consulta no painel (padrão `150000` no Apps Script e `500000` no Node.js, até 1 milhão). Diminua se computadores fracos ficarem lentos. |

## O que mudou na V3 (histórico)

**Visual e uso**
- Filtros em **lista suspensa com os dados** (multi-seleção com caixas de marcação e a quantidade de remessas ao lado de cada valor). Não há mais campo de pesquisa nos filtros.
- Filtros aplicados **na hora** (sem ir ao servidor): cartões, gráficos e tabelas recalculam instantaneamente. Os filtros ativos aparecem como etiquetas removíveis.
- Atalhos de período: Último dia, 7 dias, 30 dias, Mês atual, Tudo.
- **Maomao** anima conforme a meta (na V3.8.1: dança quando está na meta, fica bravo quando está fora e fica parado e cinza quando ainda não há taxa). Quem ativou "reduzir movimento" no sistema vê o Maomao sem animação.
- Cartão de **Taxa** em destaque, com minigráfico dos últimos 14 dias; Variação verde quando na meta e vermelha fora da meta.
- **Evolução diária** com pontos verdes/vermelhos e linha da meta (mínimo de 30 dias de contexto, ou histórico completo).
- **Intervalos ofensores** em ranking (como no modelo) ou em 24 h; rótulos "02h - 03h" em duas linhas.
- Tabela **Segmentos ofensores** (Envio Errado): 1º segmento · destino correto · próxima parada · contagem · % do total.
- Tabela de remessas com ordenação por coluna, paginação e botão **CSV** instantâneo.
- **Resultados**: diário, semanal (Sem 38), mensal e trimestral, com **filtro de indicador e filtro de turno**.
- Todo gráfico tem a opção **Tabela**. Se a rede bloquear a biblioteca de gráficos, o painel mostra tabelas automaticamente.
- Tradução completa para 中文, inclusive valores do JMS (ex.: tipos de erro bilíngues da Triagem).
- Funciona no celular (menu lateral recolhível e filtros como painel inferior).
- **SC → SC**: sem cartões de turno; cartões próprios de **Horário ideal de expedição** e **Hora de partida**. **SC → DC**: sem cartões de turno e sem o gráfico de intervalos ofensores (esses dois indicadores já têm os dois gráficos de turno — recebimento e expedição — então o cartão de turno único não fazia sentido para eles).

**Bugs corrigidos**
1. **Triagem Errada nunca carregava:** o JMS devolve `wrongRate2` / `wrongType12Count` / `sendCount`, mas o código procurava `wrongRate`. Toda consulta falhava com "Taxa oficial ausente".
2. **Triagem:** faltavam `timeType:"sign"` (resumo e detalhe) e `detailType:"wrongType12Count"` (detalhe); o detalhe usava `transferCenterAgentCode` em vez de `transferAgentCode`.
3. **Envio Errado:** o detalhe ia sem `isWrong:"Y"` e sem `proxyAreaCode`. Assim o JMS devolve **todas** as remessas processadas (≈590 mil/dia), não os erros. O resumo também ia sem `countryId`.
4. **Cabeçalho `Routernamelist`** era enviado com caracteres chineses crus. Cabeçalho HTTP só aceita ASCII: agora ele vai codificado, igual à captura do navegador (`%E7%BB%8F…`). `Routename` também foi configurado por rota.
5. **Os detalhes nunca eram processados:** o Sheets converte "2026-09-19" em Date, e a fila comparava a data crua com a chave de texto. Pelo mesmo motivo, o botão "Atualizar" não reprocessava nada.
6. **Painel em branco quando havia erro na fila:** o `google.script.run` devolve `null` se a resposta contém um Date (o erro do último job levava um Date). Agora toda resposta é convertida em texto JSON.
7. O filtro de turno comparava com os três turnos ao mesmo tempo (recebimento/expedição) e trazia remessas de outro turno.
8. **1º segmento:** "BAU 484-00,200" virava "BAU 484-00" (só separava por vírgula).
9. A Taxa mostrava o último dia enquanto "Erros atuais" somava o período inteiro. Agora, com vários dias, aparece a **taxa do período** (Σ erros ÷ Σ base oficial) e a comparação é com o período anterior.
10. O idioma sumia no celular, e havia textos fixos em português no modo chinês.
11. Barras de uma única série com várias cores sem significado. Agora são todas vermelhas, e as cores ficam reservadas aos turnos.
12. **Desempenho:** cada abertura do painel lia as abas inteiras 8+ vezes e 1 arquivo por página de detalhe. Agora há cache por execução, índice de linhas e **arquivo único por dia** (compactação), além de download de páginas em paralelo.
13. O "Atualizar" colocava os jobs no fim da fila histórica. Agora ele consulta **na hora** as taxas do período escolhido (até 25 s) e põe os detalhes na fila. Há proteção contra cliques repetidos.
14. Uma trava impede que um detalhe muito maior que o resumo seja gravado (evita importar dados errados).
15. O relatório agora deduplica as remessas como o painel e usa exatamente a mesma regra de cálculo (Core.gs). O PDF fica limitado a 1.500 linhas; o Excel traz todas.
16. **Diagnóstico de erro de sincronização:** quando o detalhe vinha **zerado** mas o resumo tinha erros, o painel mostrava a mesma mensagem amigável do caso "detalhe maior que o resumo" (diagnóstico invertido, confunde a investigação). Agora tem mensagem própria. Erros sem categoria conhecida (antes viravam um texto genérico e opaco) agora mostram um trecho da mensagem real — sem segredos — direto no selo, e o hover do selo de erro passou a mostrar o texto completo (antes só a data).
17. **Routename/Routernamelist "chutados" para 4 dos 5 indicadores:** só Envio Errado tinha a captura real do DevTools; Triagem Errada, Falta de Bipagem (Recebimento/Expedição), SC→SC e SC→DC usavam um nome de tela plausível, mas não capturado — o **resumo** aceitava mesmo assim, então passava despercebido, mas o **detalhe** (gráficos/filtros/tabela) recusava. Além disso, o Routename da Triagem Errada estava incompleto (faltava o sufixo `|biIndex`). Os 5 agora usam o valor real capturado ao vivo no DevTools.

## Arquivos

| No Apps Script | Tipo | Conteúdo |
|---|---|---|
| `Index` | HTML | Estrutura da página (equivale ao *index.html*) |
| `Styles` | HTML | Todo o CSS (equivale ao *style.css*) |
| `Client` | HTML | Todo o JavaScript da tela (equivale ao *script.js*) |
| `Mascot` | HTML | Imagens do Maomao (sem alteração) |
| `Core` | Script (.gs) | **NOVO**: regras de filtros, cartões e gráficos (usado no servidor E no navegador) |
| `Config` · `Utils` · `JmsApi` · `Storage` · `Analytics` · `Report` · `Triggers` · `Code` | Script (.gs) | Servidor |
| `Expedicao` | Script (.gs) | **NOVO (V3.22)**: Expedição — download por rota, turnos por horário e IDs de viagem |
| `appsscript.json` | Manifesto | Fuso, permissões e Web App |

## Instalação (passo a passo)

> Faça uma cópia do projeto atual antes (Arquivo → Fazer uma cópia). **Não apague** a planilha-banco nem as pastas do Drive.

1. Abra o projeto em **script.google.com**.
2. Para cada arquivo da tabela acima, **substitua todo o conteúdo** pelo do ZIP. Crie `Core` e `Expedicao` como novos arquivos de Script (+ → Script), se ainda não existirem. Os nomes precisam ser idênticos.
3. **Apague arquivos duplicados**, como `JmsApi (1)`. Dois arquivos com a mesma função quebram o projeto.
4. Em *Configurações do projeto*, marque "Mostrar arquivo de manifesto" e cole o `appsscript.json`.
5. Em *Configurações do projeto → Propriedades do script*, confira:
   - `JMS_AUTHTOKEN` (e, se a TI exigir, `JMS_COOKIE` / `JMS_AUTHORIZATION` com `JMS_AUTH_MODE`)
   - `DATA_START_DATE` = primeiro dia do histórico (ex.: `2026-07-01`)
   - Mantenha `DB_SPREADSHEET_ID`, `DATA_FOLDER_ID` e `REPORT_FOLDER_ID` se já existirem.
6. Execute no editor, nesta ordem (selecione a função e clique ▶ Executar):
   1. `setupProject` — cria/abre o banco e os gatilhos (na 1ª vez, autorize).
   2. `atualizarParaV3` — **só se você já usava a V2**: reconsulta a Triagem, reimporta detalhes do Envio Errado baixados sem filtro e compacta os dias.
   3. `diagnosticarConexaoJms` — faz 1 consulta por indicador e mostra no Registro o HTTP de cada rota (sem expor credenciais).
   4. `startFullHistory` — coloca todo o histórico na fila (a importação segue sozinha a cada 5 min).
7. **Implantar → Nova implantação → Tipo: App da Web**
   - *Executar como:* **Eu** (obrigatório: as credenciais do JMS são suas)
   - *Quem pode acessar:* "Qualquer pessoa com Conta do Google" (recomendado, porque a tabela mostra nomes de operadores) ou "Qualquer pessoa" (sem login).
   - Copie o link `/exec` e compartilhe.
8. Para **atualizar** um link já publicado: **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar**. Sem isso, o link continua na versão antiga.

### Links úteis
- `…/exec?lang=zh` abre em chinês · `…/exec?lang=pt` em português
- `…/exec?ind=sorting_error` abre direto em um indicador (`wrong_send`, `sorting_error`, `missing_receipt`, `missing_dispatch`, `sc_sc`, `sc_dc`, `damage`, `arrival_flow`, `send_flow`, `lot_flow`)
- `…/exec?view=results` abre em Resultados

## O erro que aparece no painel não bate com nada deste código? Confirme a versão implantada

O **App da Web do Apps Script trava o código no momento da implantação**. Editar/colar os arquivos no editor (ou até salvar com Ctrl+S) **não muda** o que o link `/exec` está servindo — só o passo 8 da Instalação (Implantar → Gerenciar implantações → ✏️ → Versão: **Nova versão** → Implantar) atualiza o link. Se esse passo for esquecido depois de uma atualização, o painel continua rodando código antigo indefinidamente, mesmo com o editor mostrando os arquivos novos — e qualquer correção "desaparece" sem aviso.

Como confirmar rapidamente:
- O rodapé/menu lateral do painel mostra a versão (ex.: `v3.1.0`). Compare com `VERSION` em `Config.gs` deste pacote — se o número não bate, o link ainda está na implantação antiga.
- Se o texto de um erro no painel não existir em nenhum arquivo `.gs` deste pacote (busque literalmente o trecho da mensagem nos arquivos), é o mesmo sintoma: o código exibido no editor não é o que está publicado, ou algo foi editado à parte por outra pessoa/TI depois da última atualização.

O que fazer: repita o passo 8 (Nova versão) e recarregue o painel com o link `/exec` (não uma aba antiga em cache).

## A "Taxa" aparece mas os gráficos/filtros/tabelas ficam vazios ("Sem dados no período")

Normal nas primeiras horas de uso, ou sinal de um problema no detalhe. São **duas sincronizações separadas**:
1. **Resumo** (job `SUMMARY`): busca só a taxa oficial do dia. Alimenta o cartão de Taxa. Badge verde "Taxas: X/Y dias".
2. **Detalhe** (job `DETAIL_INIT`, só começa **depois** do resumo completo): baixa remessa por remessa. Alimenta gráficos, filtros, tabela e cartões de erro. Badge laranja "Detalhes parciais" enquanto não termina.

Se o badge vermelho "Erro: ..." aparecer, passe o mouse sobre ele: desde esta versão o texto completo do erro fica no tooltip (antes só a data aparecia ali). O texto integral também fica em duas abas da planilha-banco (aberta por `DB_SPREADSHEET_ID`):
- **DAY_STATUS**, coluna `error`, na linha do indicador/data.
- **SYNC_LOG**, últimas linhas com `severity = ERROR`.

O que fazer:
- Espere o próximo ciclo da fila (a cada 5 min) ou rode `retomarImportacao` para tentar de novo na hora.
- Para testar o endpoint de **detalhe** de UM indicador na hora, sem esperar a fila nem gravar nada: rode `diagnosticarDetalheJms('wrong_send')` (troque o indicador) e veja o resultado no Registro de execução. Ele mostra HTTP, cabeçalhos de rota enviados e o total de registros — ou o erro exato, no mesmo texto amigável que o painel mostraria.
- Se o erro persistir, copie o texto da coluna `error`/`SYNC_LOG` (ou do resultado de `diagnosticarDetalheJms`) e ajuste o payload/endpoint do detalhe daquele indicador em `JmsApi.gs` (`buildPayload_`) — o problema quase sempre é um parâmetro do **detalhe** divergente do **resumo** (o resumo já validado não usa o mesmo payload).
- Se o erro mencionar `Routename`/`Routernamelist` ausente/incorreto: desde esta versão os 5 indicadores já usam o **valor real capturado no DevTools** de cada tela do JMS (antes só Envio Errado tinha captura real; os outros usavam um nome de tela "chutado" que o resumo aceitava mas o detalhe rejeitava). Se ainda assim algum indicador específico continuar recusando, é porque a captura mudou no JMS ou é diferente na sua instalação — capture de novo em Network do DevTools naquela tela e configure `JMS_ROUTENAME_<ROTA>`/`JMS_ROUTENAMELIST_<ROTA>` (ROTA = WRONG_SEND, SORTING_ERROR, MISSING_SCAN, SC_SC, SC_DC, DAMAGE, PROBLEM_PIECE) nas Propriedades do script — isso sobrepõe o valor padrão sem precisar editar código. Rode `diagnosticarDetalheJms('<indicador>')` para confirmar.

## Se aparecer o aviso amarelo "Sincronização pausada" (V3.7)

- **"o JMS recusou a credencial":** o AuthToken venceu, o que acontece de tempos em tempos. Entre no JMS pelo navegador, copie o novo `AuthToken` (DevTools → Network → qualquer requisição → Request Headers) e atualize `JMS_AUTHTOKEN` em *Configurações do projeto → Propriedades do script*. **Não precisa fazer mais nada:** a importação recomeça sozinha em até 5 minutos. Se quiser na hora, rode `retomarImportacao`.
- **"cota diária do Google atingida":** o Google limita o uso diário do Apps Script. A importação recomeça sozinha (tentativa a cada 1 h). Os dados já sincronizados continuam no painel.

## Se aparecer HTTP 401 / 403

O JMS recusou a credencial naquela rota. O painel mostra o erro no selo vermelho, sem inventar taxa.
- Rode `diagnosticarConexaoJms` para ver quais rotas respondem 200 e quais respondem 401.
- Cada rota envia `Routename` com o nome da tela do JMS: ErrorSendRate, ErrorRateStandard|biIndex, BuildSideLeakageNewNew, OutboundTransshipmentNew, TimelinessRatio, damageRate (Avaria) e problemPieceQuery (Consulta de Pacote Problemático). Para alterar, crie a propriedade `JMS_ROUTENAME_<ROTA>` (ROTA = WRONG_SEND, SORTING_ERROR, MISSING_SCAN, SC_SC, SC_DC, DAMAGE, PROBLEM_PIECE, ARRIVAL, SEND, TRACKING, LOTS); use `NONE` para não enviar. O mesmo vale para `JMS_ROUTENAMELIST_<ROTA>`.
- Se continuar em 401, peça à TI um método autorizado de integração a partir dos servidores do Google.

## Manutenção
- `reimportarDetalhes('wrong_send','2026-09-01','2026-09-20')` baixa de novo os detalhes de um período.
- `retomarImportacao` reabre os jobs com erro depois de corrigir a autenticação.
- **`diagnosticoCompleto()`** (V3.7): o ponto de partida quando algo não bate. Mostra o resumo, o detalhe, o tamanho de página, os campos não encontrados e o banco dos últimos 7 dias de cada indicador. Use `diagnosticoCompleto('2026-09-20')` para um dia específico.
- **`diagnosticarRecebimento()`** (V3.19): só o Recebimento. Testa as 4 listas no JMS (total × resumo, página, horário, paginação, campos), o resumo por horário (turnos) e mostra o download dos últimos dias, a fila, o teto diário e os últimos avisos. Use `diagnosticarRecebimento('2026-10-01')` para um dia específico.
- **`diagnosticarExpedicao()`** (V3.22): só a Expedição. Testa no JMS o resumo (rotas e as três colunas), a lista de uma rota (página de 100 e campos), se a lista separa por horário (turnos), as listas "Em trânsito" e "Não entregues" e o Rastreamento do pacote de 1 remessa (bipe "Encomenda carregada" e o ID de viagem). Mostra também o download dos últimos dias, os IDs já consultados e os avisos. Não mostra número de remessa nem nomes. Use `diagnosticarExpedicao('2026-10-03')` para um dia específico.
- **`diagnosticarLotes()`** (V3.23): só o Fluxo de Lotes. Testa no JMS o resumo do dia, a lista "Total de pacotes construídos" (total × resumo, página de 100, campos) e baixa a lista inteira do dia para conferir as contas do painel com o resumo: ecológicas pelo campo `isLoopPag` × "Número do saco ecológico", pacotes somados × "Número total de conteúdo do pacote", Chegada/Partida e turnos. Mostra também o download dos últimos dias e os avisos. Não mostra número de saca. Use `diagnosticarLotes('2026-10-04')` para um dia específico. Desde a V3.26 mostra também o número do cartão (e quando foi consultado) ao lado do JMS de agora (✓ igual / ✗ diferente).
- **`diagnosticarSemMovimentacao()`** (V3.28): só a Sem Movimentação. Consulta agora o resumo (cada tipo de bipe com o total e os dias sem movimentação), a lista de cada tipo × o resumo e o painel × o JMS (✓ / ✗). Não mostra número de remessa, nome de operador nem credencial.
- **`diagnosticarAvaria()`** (V3.25): só a Avaria. Mostra o que o JMS devolve para Todos e para cada código de "Pedidos principais/filhos" (V3.27: `"MAIN"` da tela e os testados para o secundário) ao lado do que o painel gravou, para comparar com a tela do JMS. Não mostra número de remessa. Use `diagnosticarAvaria('2026-10-01')` para um dia específico.
- `diagnosticarDashboard` mostra o estado do banco, da fila, dos gatilhos e o último erro de cada indicador.
- `diagnosticarDetalheJms('sc_sc')` testa o endpoint de **detalhe** de um indicador na hora (não grava nada); use para achar por que gráficos/filtros ficam vazios mesmo com a Taxa ok.
- `diagnosticarTodosOsErros()` — diagnóstico completo: lista **todos** os dias com erro no período (não só o mais recente de cada indicador, como `diagnosticarDashboard`), agrupados pela causa **técnica bruta** (o texto real gravado no SYNC_LOG, sem passar pela versão amigável do painel, que resume/oculta detalhes como "Campos recebidos"). Use `diagnosticarTodosOsErros('2026-08-01','2026-08-31')` para um período específico. É o ponto de partida quando existe mais de um erro diferente acontecendo ao mesmo tempo.

## Testes (opcional, para desenvolvedores)
Com Node.js 18+ instalado:
- `node tests/test_backend.js` executa **454 verificações** do servidor contra um JMS simulado, que responde como as capturas dos PDFs. Ele também simula os problemas vistos em produção: página cortada ou recusada, limite de paginação, token vencido com HTTP 200, página HTML de login, cota esgotada, campos com outra grafia e dia mudando durante o download.
- `node tests/simulacao_cotas.js consumer 14 2` simula 2 dias de gatilhos com os volumes reais do SP GRU e as cotas do Google (`consumer` = Gmail, `workspace` = Google Workspace). Mostra o tempo de execução, as consultas ao JMS e os arquivos criados por dia.

Esses testes não acessam o JMS real.
