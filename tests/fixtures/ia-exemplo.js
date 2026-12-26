// Resposta de IA escrita à mão para os arquivos de app/exemplo. Serve de fixture aos testes
// de ponta a ponta; não é saída de um modelo. Os ids (A1.b5, A2.b2...) são os que extract.js produz.

export const historia = {
  title: 'Desempenho de compras em 2025',
  subtitle: 'Relatório da área de Compras para a diretoria',
  structure: 'report',
  gaps: ['Os arquivos não dizem quanto custa executar o plano.'],
  slides: [
    { id: 's1', type: 'cover', title: 'Desempenho de compras em 2025', refs: ['A1.b1', 'A1.b2'] },
    { id: 's2', type: 'summary', title: 'Compras gastou menos que o previsto; o atraso ficou em dois fornecedores', refs: ['A1.b4', 'A1.b5'], proof: 'números do ano e pedido à diretoria' },
    { id: 's3', type: 'chart', title: 'O gasto ficou abaixo do previsto todo mês desde abril', kicker: 'Gasto', refs: ['A2.b2', 'A1.b7'], proof: 'linha mensal, realizado contra previsto' },
    { id: 's4', type: 'kpi', title: 'A renegociação de contratos explica a maior parte da diferença', kicker: 'Gasto', refs: ['A1.b7', 'A1.b8'], proof: 'composição dos R$ 604 mil' },
    { id: 's5', type: 'chart', title: 'As entregas no prazo subiram de 80,6% para 92,2% em doze meses', kicker: 'Pontualidade', refs: ['A2.b2', 'A1.b11', 'A1.b12'], proof: 'linha mensal da pontualidade' },
    { id: 's6', type: 'chart', title: 'Rota Clara e Lago Norte atrasam bem mais que os outros seis', kicker: 'Fornecedores', refs: ['A2.b5', 'A1.b5'], proof: 'barras de pontualidade por fornecedor' },
    { id: 's7', type: 'table', title: 'Os mesmos dois fornecedores têm os prazos médios mais longos', kicker: 'Fornecedores', refs: ['A2.b5'], proof: 'tabela ordenada por prazo médio' },
    { id: 's8', type: 'comparison', title: 'O plano muda um contrato e abre cotação para o outro', kicker: 'Plano', refs: ['A1.b15', 'A1.b21', 'A2.b5'], proof: 'os dois fornecedores lado a lado' },
    { id: 's9', type: 'process', title: 'As três ações do plano terminam até o fim de abril', kicker: 'Plano', refs: ['A1.b21'], proof: 'datas e responsáveis' },
    { id: 's10', type: 'blocks', title: 'Dois riscos de matéria-prima continuam abertos em 2026', kicker: 'Riscos', refs: ['A1.b17', 'A1.b18'], proof: 'concentração e reajuste' },
    { id: 's11', type: 'closing', title: 'Aprovar o plano ataca o atraso onde ele está', refs: ['A1.b5', 'A1.b20', 'A1.b22'], proof: 'conclusões e decisão pedida' },
  ],
};

const grafico = {
  s3: { kind: 'line', tableRef: 'A2.b2', category: 'Mês', series: ['Realizado (R$ mil)', 'Previsto (R$ mil)'], highlight: 'Realizado (R$ mil)', forecastSeries: ['Previsto (R$ mil)'] },
  s5: { kind: 'line', tableRef: 'A2.b2', category: 'Mês', series: ['Entregas no prazo (%)'] },
  s6: { kind: 'bar', tableRef: 'A2.b5', category: 'Fornecedor', series: ['Entregas no prazo (%)'], sort: 'asc', highlight: 'Transportes Rota Clara' },
};

export const corpos = {
  read: [
    { id: 's2', type: 'summary', refs: ['A1.b4', 'A1.b5', 'A1.b22'], notes: '', bullets: [
      'O gasto do ano foi de R$ 17.696 mil, 3,3% abaixo dos R$ 18.300 mil previstos.',
      'O prazo médio de entrega caiu de 48 dias em janeiro para 42 dias em dezembro.',
      'Dois fornecedores respondem por 38,5% dos pedidos atrasados e recebem só 18,3% dos pedidos.',
      'Compras pede à diretoria a aprovação de um plano para esses dois contratos em 29/01/2026.'] },
    { id: 's3', type: 'chart', refs: ['A2.b2', 'A1.b7'], chart: grafico.s3, takeaway: 'No primeiro trimestre o gasto passou do previsto em R$ 65 mil, por compras de aço antes do reajuste. No ano, ficou R$ 604 mil abaixo.', notes: '' },
    { id: 's4', type: 'kpi', refs: ['A1.b7', 'A1.b8'], notes: '', kpis: [
      { value: 'R$ 604 mil', label: 'Gasto abaixo do previsto', context: 'diferença acumulada em 2025' },
      { value: 'R$ 548 mil', label: 'Renegociação de contratos', context: '91% da diferença' },
      { value: 'R$ 56 mil', label: 'Volume comprado menor', context: '9% da diferença' }],
    calc: [{ text: '91%', expr: '548/604*100', note: 'parte da renegociação' }, { text: '9%', expr: '56/604*100', note: 'parte do volume' }] },
    { id: 's5', type: 'chart', refs: ['A2.b2', 'A1.b11', 'A1.b12'], chart: grafico.s5, takeaway: 'Três mudanças entre março e junho puxaram a melhora: previsão de demanda enviada todo dia 5, data confirmada em até 2 dias úteis e reunião quinzenal com matéria-prima.', notes: 'No ano, 1.071 de 1.240 pedidos chegaram no prazo (86,4%).' },
    { id: 's6', type: 'chart', refs: ['A2.b5', 'A1.b5'], chart: grafico.s6, takeaway: 'Transportes Rota Clara e Químicos Lago Norte respondem juntos por 38,5% dos pedidos atrasados.', notes: '' },
    { id: 's7', type: 'table', refs: ['A2.b5'], table: { tableRef: 'A2.b5', columns: ['Fornecedor', 'Categoria', 'Gasto (R$ mil)', 'Pedidos', 'Entregas no prazo (%)', 'Prazo médio (dias)'], sortBy: 'Prazo médio (dias)', sort: 'desc', highlight: 'Transportes Rota Clara' }, takeaway: 'Rota Clara leva 66 dias e Lago Norte, 61. O terceiro da lista leva 49.', notes: '' },
    { id: 's8', type: 'comparison', refs: ['A1.b15', 'A1.b21', 'A2.b5'], notes: '', columns: [
      { title: 'Transportes Rota Clara', items: ['71,2% dos pedidos no prazo', 'Gasto de R$ 1.930 mil em 2025', 'Incluir multa por atraso e meta mensal de pontualidade no contrato', 'Compras conduz, até 28/02/2026'] },
      { title: 'Químicos Lago Norte', items: ['71,6% dos pedidos no prazo', 'Gasto de R$ 1.390 mil em 2025', 'Cotar um segundo fornecedor de insumos químicos', 'Suprimentos conduz, até 31/03/2026'] }] },
    { id: 's9', type: 'process', refs: ['A1.b21'], notes: '', steps: [
      { label: '28/02/2026', text: 'Compras inclui multa por atraso e meta mensal no contrato da Rota Clara.' },
      { label: '31/03/2026', text: 'Suprimentos cota um segundo fornecedor de insumos químicos.' },
      { label: '30/04/2026', text: 'Engenharia homologa um segundo fornecedor de chapas grossas.' }] },
    { id: 's10', type: 'blocks', refs: ['A1.b17', 'A1.b18'], notes: '', blocks: [
      { label: 'Concentração', text: 'Uma parada de Aços Horizonte interrompe a linha principal. Não há segundo fornecedor homologado para chapas grossas, e o estoque cobre 18 dias de produção.' },
      { label: 'Reajuste', text: 'Os contratos de matéria-prima vencem em 30/06/2026. O índice de correção ainda não foi negociado.' }] },
    { id: 's11', type: 'closing', refs: ['A1.b5', 'A1.b20', 'A1.b22'], notes: '', bullets: [
      'O gasto está sob controle: 3,3% abaixo do previsto no ano.',
      'O atraso que resta tem endereço: dois contratos concentram 38,5% dele.',
      'A meta do plano é ter 90% dos pedidos desses contratos no prazo até dezembro de 2026.'],
    nextStep: 'Aprovar o plano na reunião de diretoria de 29/01/2026.' },
  ],
  live: [
    { id: 's2', type: 'summary', refs: ['A1.b4', 'A1.b5'], bullets: ['Gasto 3,3% abaixo do previsto', 'Prazo médio: de 48 para 42 dias', 'Dois fornecedores: 38,5% dos atrasos'], notes: 'O ano fechou bem no gasto: R$ 17.696 mil, contra R$ 18.300 mil previstos. O prazo médio também melhorou. O que sobra de atraso está em dois contratos, e é sobre eles que venho pedir uma decisão.' },
    { id: 's3', type: 'chart', refs: ['A2.b2', 'A1.b7'], chart: grafico.s3, takeaway: 'R$ 604 mil abaixo no ano', notes: 'Olhem a distância entre as linhas a partir de abril. No primeiro trimestre passamos R$ 65 mil do previsto, porque compramos aço antes do reajuste. Depois disso, nenhum mês estourou.' },
    { id: 's4', type: 'kpi', refs: ['A1.b7', 'A1.b8'], kpis: [{ value: 'R$ 548 mil', label: 'Renegociação', context: '' }, { value: 'R$ 56 mil', label: 'Volume menor', context: '' }], notes: 'Dos R$ 604 mil de diferença, quase tudo veio de contrato renegociado. Só uma parte pequena veio de comprar menos.' },
    { id: 's5', type: 'chart', refs: ['A2.b2', 'A1.b12'], chart: grafico.s5, takeaway: 'Três mudanças entre março e junho', notes: 'A melhora veio de três mudanças de rotina: mandamos a previsão de demanda todo dia 5, o fornecedor confirma a data em até 2 dias úteis e a reunião com matéria-prima virou quinzenal.' },
    { id: 's6', type: 'chart', refs: ['A2.b5', 'A1.b5'], chart: grafico.s6, takeaway: 'Dois fornecedores, 38,5% dos atrasos', notes: 'As duas primeiras barras são o problema. Rota Clara entrega 71,2% no prazo e Lago Norte, 71,6%. Os outros ficam perto de 90%.' },
    { id: 's7', type: 'table', refs: ['A2.b5'], table: { tableRef: 'A2.b5', columns: ['Fornecedor', 'Pedidos', 'Prazo médio (dias)'], sortBy: 'Prazo médio (dias)', sort: 'desc', top: 5, highlight: 'Transportes Rota Clara' }, notes: 'Quem atrasa mais também tem o prazo mais longo. A lista mostra os cinco prazos mais longos; o restante está na planilha.' },
    { id: 's8', type: 'comparison', refs: ['A1.b21'], columns: [{ title: 'Rota Clara', items: ['Multa por atraso', 'Meta mensal no contrato'] }, { title: 'Lago Norte', items: ['Segundo fornecedor', 'Cotação até março'] }], notes: 'São remédios diferentes. No frete, mexemos no contrato que já existe. Nos insumos químicos, abrimos cotação para não depender de um só.' },
    { id: 's9', type: 'process', refs: ['A1.b21'], steps: [{ label: '28/02/2026', text: 'Contrato da Rota Clara' }, { label: '31/03/2026', text: 'Cotação de químicos' }, { label: '30/04/2026', text: 'Chapas grossas' }], notes: 'Compras responde pela primeira, Suprimentos pela segunda e Engenharia pela terceira, que homologa outro fornecedor de chapas grossas.' },
    { id: 's10', type: 'blocks', refs: ['A1.b17', 'A1.b18'], blocks: [{ label: 'Concentração', text: 'Sem Aços Horizonte, o estoque cobre 18 dias' }, { label: 'Reajuste', text: 'Contratos vencem em 30/06/2026' }], notes: 'O estoque atual cobre 18 dias de produção e ainda não temos segundo fornecedor de chapas grossas. E o índice de correção dos contratos ainda não foi negociado.' },
    { id: 's11', type: 'closing', refs: ['A1.b5', 'A1.b20', 'A1.b22'], bullets: ['Gasto sob controle', 'Atraso em dois contratos', 'Meta: 90% no prazo até dezembro de 2026'], nextStep: 'Aprovar o plano em 29/01/2026', notes: 'Peço a aprovação hoje. Com ela, Compras começa pelo contrato da Rota Clara, a primeira data do cronograma.' },
  ],
};
