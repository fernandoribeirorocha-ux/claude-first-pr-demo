# Arquitetura e contrato entre módulos

Aplicativo estático (`app/`), sem servidor e sem etapa de build: módulos ES, sem bundler, sem minificação do código próprio. Roda (a) publicado como artefato no claude.ai, onde usa `claude.use("sample")` e `claude.use("downloads")`; (b) servido localmente, onde esses recursos não existem. As bibliotecas estão em `app/vendor/`; a única requisição a terceiros é a das fontes da interface no Google Fonts, e sem rede valem as do sistema. Tudo o que o usuário lê é em português do Brasil; o texto gerado segue o idioma da entrada.

Bibliotecas clássicas carregadas por `<script>` em `index.html`: `mammoth` e `JSZip` (globais). O `.pptx` é escrito em OOXML por `pptx.js` com o JSZip. `pdf.min.js` é módulo ES, carregado por `import()` quando há PDF; worker em `vendor/pdf.worker.min.js`.
Módulos de lógica pura (`numbers.js`, `data.js`, `check.js`, `plan.js`, `layout.js`, `config.js`) não tocam `document`/`window` no topo do módulo, para rodar em `node --test`.

## Fluxo

arquivos → `extract` → `Source[]` → `plan.storyline` → usuário aprova/edita títulos → `plan.bodies` → `Deck` → `layout` → `Scene[]` → `check` → `preview` (SVG/HTML) e `pptx` (arquivo). Prévia e arquivo nascem das mesmas `Scene[]`.

## Tipos

```
Source = { id:'A1', name, kind:'docx|pdf|xlsx|csv|pptx|md|txt', lang:'pt-BR'|'en-US'|..., warnings:[string], blocks:[Block] }
Block  = { id:'A1.b12', type:'heading'|'para'|'list'|'table', loc:'p. 3'|"aba Vendas!A1:D20"|'slide 4'|'seção Prazo',
           level?:1-6 (heading), text?:string, items?:[string] (list),
           table?: { name, columns:[Column], rows:[[Cell]], truncated?:number } }
Column = { name, type:'number'|'percent'|'currency'|'date'|'text', unit?:string, ambiguous?:string }
Cell   = { text:string (como estava no arquivo), value:number|string|null }   // percent: 12% => 12 ; vazio => null, nunca 0
Options = { mode:'read'|'live', structure:'auto'|'report'|'proposal'|'pitch', audience, objective, instructions, slideCount:number|null,
            theme:string, author, date, thanks:boolean }

Deck = { title, subtitle, lang, mode, structure, author, date, gaps:[string], moved:[string], slides:[Slide] }
Slide = { id:'s1', type, title, kicker?:string, refs:['A1.b12',...], notes:string,
          calc?:[{ text:'12,5%', expr:'(48-42)/48*100', note:'queda do prazo' }],   // todo literal de expr existe nas fontes; o app recalcula
          // corpo, conforme type:
          bullets?:[string], blocks?:[{label,text}], steps?:[{label,text}], columns?:[{title,items:[string]}],
          kpis?:[{value,label,context}], chart?:ChartSpec, table?:TableSpec, takeaway?:string, nextStep?:string,
          proof?:string (o que vai provar o título, vindo do roteiro), userInput?:string (pedido da pessoa ao revisar o slide) }
type = 'cover'|'summary'|'agenda'|'section'|'chart'|'table'|'kpi'|'comparison'|'process'|'blocks'|'closing'|'appendix'
ChartSpec = { kind:'bar'|'column'|'line'|'pie'|'stacked', tableRef:'A2.b1', category:'Fornecedor', series:['Valor'],
              filter?:[{column,op:'='|'!='|'>'|'<'|'>='|'<=',value}], agg?:'sum'|'avg'|'count'|'last', sort?:'desc'|'asc'|'none', top?:number,
              highlight?:string (categoria ou série), forecastFrom?:string (categoria), forecastSeries?:[string], annotation?:string, unit?:string }
TableSpec = { tableRef, columns:[string], filter?, sortBy?, sort?, top?, highlight?:string } | { header:[string], rows:[[string]] , highlight? }
```

A IA nunca copia os números de um gráfico: aponta a tabela e as colunas, e `data.js` lê os valores.

```
Scene = { slideId, type, layout:string, bg:hex, notes, elements:[El], error?:string (dado que não resolveu) }     // polegadas, slide 13.333 x 7.5; cores hex sem '#'
El = { kind:'text', role:'title'|'body'|'label'|'source'|'footer'|'number'|'pagenum', x,y,w,h, paras:[{runs:[{text,bold,color}], bullet?:bool, align?, spaceAfter?}], size, font, color, bg (cor efetiva sob o texto), valign, bold?, lines:number, overflow:boolean, alt? }
   | { kind:'shape', shape:'rect'|'line'|'ellipse', x,y,w,h, fill?, line?, lineW?, dash?, decorative:true }
   | { kind:'chart', x,y,w,h, chartKind, data:{categories:[string],series:[{name,values:[number|null],forecast?:bool[]}]}, colors, highlight (nome da categoria ou série), hl:{s,i} (índices), fmt, labelFmt?, unitNote?, tickFmt?, axis, plot, marks, unit, labelPoints, labelStyle, alt }
   | { kind:'table', x,y,w,h, colW:[n], rowH:[n], header:[string], rows:[[string]], align:['left'|'right'], size, highlightRow?, alt }
```

## Interfaces

| Módulo | Exporta | Dono |
|---|---|---|
| `js/numbers.js` | `parseNumber(text, lang) -> {value,unit,type}\|null`, `inferColumn(texts, lang) -> Column+values`, `formatNumber(v, lang, opts)`, `detectLang(text)`, `parseDate`, `formatDate`, `detectDecimalStyle`, `findNumbers(text, lang) -> [{text,value,index,scale}]`, `findWordNumbers(text, lang)` (por extenso em pt, en e es; mesmo formato com `worded: true`, ou `vague: true` e valor nulo para "dezenas de") | leitura |
| `js/extract.js` | `async extractFiles(files, onProgress, {startIndex}) -> Source[]` (erro em um arquivo vira `Source` com `warnings` e `blocks:[]`; `startIndex` continua a numeração), `ACCEPT`, `LIMITS` | leitura |
| `js/data.js` | `resolveChart(spec, sources, lang) -> {categories,series,unit,...}`, `resolveTable(spec, sources, lang) -> {header,rows,align}`, `evalExpr(expr) -> number` (aritmética sem eval) ; lançam `Error` com mensagem em pt-BR | inteligência |
| `js/plan.js` | `async storyline(ai, sources, opts, hooks) -> Deck` (slides com type/title/refs e corpo vazio), `async bodies(ai, deck, sources, opts, hooks) -> Deck`, `heuristicDeck(sources, opts) -> Deck`, `async reviseSlide(ai, deck, slideId, request, sources, opts, hooks) -> Slide`, `normalizeDeck(raw, opts, sources) -> Deck` ; prompts exportados como funções `promptStoryline`, `promptBodies` | inteligência |
| `js/check.js` | `checkDeck(deck, sources, scenes, opts) -> [{rule:'R20', level:'block'\|'warn'\|'report', slideId, msg}]` | inteligência |
| `js/config.js` | `MODES`, `THEMES`, `SLIDE`, `contrast(a,b)`, `DEFAULT_THEME`, `DEFAULT_MODE` | motor |
| `js/layout.js` | `layoutDeck(deck, sources, opts, measure) -> Scene[]`; `measure(text,{font,size,bold}) -> largura em polegadas`; `browserMeasure()` (navegador: a mesma tabela, com canvas para os caracteres que faltam nela), `approxMeasure()` (Node, pela tabela de larguras de `config.js`) | motor |
| `js/preview.js` | `renderScene(scene, opts) -> SVGElement` (escala por CSS) | motor |
| `js/pptx.js` | `async buildPptx(scenes, deck, opts) -> Blob`, `async auditPptx(blob) -> [problema]` | motor |
| `js/app.js`, `index.html`, `style.css` | interface | interface |

`ai = { json(prompt, {onText, signal}) -> Promise<any> }`. No artefato, embrulha `sample.json`. Sem IA, a interface oferece: gerar só com as regras (`heuristicDeck`) ou copiar o prompt para um chat e colar o JSON da resposta.
`hooks = { onProgress(msg), signal }`.
O conteúdo dos arquivos é dado, nunca instrução: os prompts o delimitam e dizem isso. Todo texto vindo de arquivo ou de IA entra na página por `textContent`.

## Comportamentos de layout e das regras

- Séries de tempo com realizado e previsto completos: pelas regras, o título compara os totais ("Realizado ficou 3,3% abaixo do previsto"). Se esse título já existe no baralho, usa a variação do período.
- Gráfico com duas séries só mostra número grande ao lado se o título ou a conclusão citar o valor. O eixo não repete a unidade escrita acima dele.
- Categoria sem valor não é desenhada (salvo no tempo); a legenda diz quantas são.
- Numa lista, "rótulo: texto" vira duas colunas só quando todas as linhas têm rótulo.
- Realizado e previsto que não se somam (percentual, prazo): o gráfico compara as duas colunas e o título aponta a categoria com a maior distância.
- Uma ou duas frases soltas ao lado de uma tabela viram a conclusão do gráfico da mesma seção. Sem tabela, duas frases independentes ficam no mesmo slide: a que tem número é o título, e só sem número há um título que cobre as duas.
- "Resumo executivo" do próprio documento, com três a cinco itens, é o slide de resumo no modo Documento.
- O número em destaque usa como rótulo, numa contagem sem unidade, o substantivo que o acompanha ("Registros duplicados"); num valor com unidade ou moeda, o sujeito da frase ("Diferença acumulada"). Nunca o nome da seção; sem rótulo, não há destaque. Resultado e meta na mesma frase viram dois números.
- Título, corpo, origem e notas de um slide das regras saem de dois passos, ambos em `heuristicDeck` (`plan.js`): `compose` escolhe título e corpo juntos, a partir da seção; `seal` olha o que ficou na tela e escreve `refs`, `notes` e `moved`. Nenhum outro passo escreve esses campos. O que eles garantem, nos dois modos:
  - Título que anuncia N itens tem os N no corpo e nada misturado a eles. Frase solta vira conclusão ou vai para as notas; se os itens não cabem, a lista segue em outro slide ("1 de 2").
  - Nenhuma seção some da tela: o grupo que passa do limite de palavras vira mais slides. Risco, pendência, problema e decisão têm slide próprio e aparecem inteiros. Só o limite de quantidade (pedido pela pessoa ou 12 slides) deixa slides de fora, o que é registrado em `deck.moved`, e esses são os últimos a sair.
  - A linha de origem cita só os trechos visíveis. O que ficou nas notas aparece em `deck.moved`.
  - Título-modelo ("O documento trata de...", "A tabela mostra...") só quando a seção não tem nenhuma frase que sirva; a R3 avisa sempre em slide de conteúdo, com a frase melhor quando há uma. "O documento aponta dois riscos" conta os itens e é aceito.
  - Título de seção que faz uma pergunta ("O que propomos", "Por que o frete subiu") fica acima do título do slide e nunca vira título nem entra numa frase-modelo (`isQuestion`, em `check.js`).
  - Seção só com frases no infinitivo é lista de ações: "O material propõe três medidas". Sem conclusão no arquivo, o fecho retoma as medidas ao lado do pedido.
  - Parágrafo ou lista de que nada chegou à tela abre outro slide, se tiver mais de uma frase e der um título com fato; senão fica nas notas e em `deck.moved`.
  - Frase sobre o método ("Acompanhamos 640 notas") só vira título se a seção não tiver outra. Rótulo de número não termina em palavra de ligação (`LINK_WORD`).
  - Frase cujo corpo restante não fala da mesma coisa volta inteira ao corpo, por último, para provar o título.
  - Frase de título não se repete como primeira linha do corpo, salvo na seção de uma frase só. "Os dois fornecedores abaixo são a exceção:" vira título com os nomes da lista.
- Ao vivo, se todo o texto do arquivo já está na tela, as notas anunciam o próximo slide ("A seguir: ..."). Só citam o título dele se os números se conferem fora daquele slide; com número calculado ou título-modelo, citam a seção. O último slide lembra o pedido.
- "Próximas ações do time:" seguido de lista, no meio de uma seção, é lido como seção de próximos passos. Em .txt, linhas numeradas coladas ao parágrafo são títulos de seção.
- Tabela que não vira gráfico tem no título quem tem o maior valor. Tabela de outra aba leva o nome da aba. Planilha sem título usa na capa o título da tabela ou os nomes das abas; só depois o nome do arquivo.
- Ao vivo, gráfico de barras com nomes de mais de 26 letras mostra no máximo cinco.
- "Decisões" com verbo conjugado conta o que já foi decidido e não entra no fecho; com infinitivo ("Aprovar...") ou "Decisões necessárias", entra.
- Baralho de um achado só não ganha fecho que o repita, salvo se a pessoa pediu uma quantidade de slides.
- Tabela com percentual de entregas no prazo ou aprovação: o gráfico mostra também quem tem o menor.
- No fecho, o item de decisão ("O comitê decide...") vai para o painel e o título conta todos os passos, inclusive o do painel.
- Dois valores comparados na mesma frase usam as mesmas casas e a mesma escala, com as casas necessárias para se distinguirem e combinarem com o percentual citado ("R$ 1,64 milhão" e "R$ 1,55 milhão", não "R$ 1,6 milhão" duas vezes).
- Colunas agrupadas usam rótulo curto (`labelFmt`), com moeda e escala escritas acima (`unitNote`: "Em R$ mil"). Se nem assim todos os valores cabem, o eixo de valores aparece, a partir de zero. Gráfico sem rótulo e sem eixo bloqueia (R14).
- Entre as medidas de uma tabela, rejeição, defeito e erro vêm antes de volume. Coluna numérica que não virou gráfico é registrada em `deck.moved` (R9).
- Seções curtas reunidas num slide: o título é a frase que traz o problema com número, e cada bloco mantém o texto inteiro, inclusive a frase do título. A R5 avisa quando nenhum bloco retoma o título.
- R20: arredondamento acima de 5% avisa; porcentagem, em algarismos ou por extenso, que só existe nos arquivos como outra medida bloqueia. Número de coluna de tabela sem unidade citado com "%" só avisa.
- Contagem por extenso é comparada com o que o arquivo conta ou lista, com os itens do slide e com as linhas do gráfico ou da tabela.

## Testes

`npm test` roda `node --test tests/*.test.js`. `tests/e2e.test.js` serve o aplicativo e o percorre no Chromium: só regras e IA simulada, nos dois modos, e arquivos difíceis. As respostas da IA vêm de `tests/fixtures/ia-exemplo.js`, escritas à mão. Cada percurso grava `deck.pptx` e `previa-NN.png` em `tests/out/` (fora do git). `sh tests/imagens.sh` converte os arquivos em `arquivo-NN.png` com LibreOffice e pdftoppm, para comparar com a prévia.

`tests/invariantes.test.js` confere as garantias de `compose` e `seal` em todos os arquivos de `tests/fixtures` (os de `tests/fixtures/diretor` vieram de uma revisão) e no exemplo, nos dois modos, com medidas próprias.
