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
              highlight?:string (categoria ou série; várias separadas por "; "), forecastFrom?:string (categoria), forecastSeries?:[string], annotation?:string, unit?:string }
TableSpec = { tableRef, columns:[string], filter?, sortBy?, sort?, top?, highlight?:string } | { header:[string], rows:[[string]] , highlight? }
```

A IA nunca copia os números de um gráfico: aponta a tabela e as colunas, e `data.js` lê os valores.

```
Scene = { slideId, type, layout:string, bg:hex, notes, elements:[El], error?:string (dado que não resolveu) }     // polegadas, slide 13.333 x 7.5; cores hex sem '#'
El = { kind:'text', role:'title'|'body'|'label'|'source'|'footer'|'number'|'pagenum', x,y,w,h, paras:[{runs:[{text,bold,color}], bullet?:bool, align?, spaceAfter?}], size, font, color, bg (cor efetiva sob o texto), valign, bold?, lines:number, overflow:boolean, alt? }
   | { kind:'shape', shape:'rect'|'line'|'ellipse', x,y,w,h, fill?, line?, lineW?, dash?, decorative:true }
   | { kind:'chart', x,y,w,h, chartKind, data:{categories:[string],series:[{name,values:[number|null],forecast?:bool[]}]}, colors, highlight (nome da categoria ou série), hl:{s,i,also?:[i]} (índices), fmt, labelFmt?, unitNote?, tickFmt?, axis, plot, marks, unit, labelPoints, labelStyle, alt }
   | { kind:'table', x,y,w,h, colW:[n], rowH:[n], header:[string], rows:[[string]], align:['left'|'right'], size, highlightRow?, alt }
```

## Interfaces

| Módulo | Exporta | Dono |
|---|---|---|
| `js/numbers.js` | `parseNumber(text, lang) -> {value,unit,type}\|null`, `inferColumn(texts, lang) -> Column+values`, `formatNumber(v, lang, opts)`, `detectLang(text)`, `parseDate`, `formatDate`, `detectDecimalStyle`, `findNumbers(text, lang) -> [{text,value,index,scale}]`, `findWordNumbers(text, lang)` (por extenso em pt, en e es; mesmo formato com `worded: true`, ou `vague: true` e valor nulo para "dezenas de") | leitura |
| `js/extract.js` | `async extractFiles(files, onProgress, {startIndex}) -> Source[]` (erro em um arquivo vira `Source` com `warnings` e `blocks:[]`; `startIndex` continua a numeração), `ACCEPT`, `LIMITS` | leitura |
| `js/data.js` | `resolveChart(spec, sources, lang) -> {categories,series,unit,...}`, `resolveTable(spec, sources, lang) -> {header,rows,align}`, `evalExpr(expr) -> number` (aritmética sem eval) ; lançam `Error` com mensagem em pt-BR | inteligência |
| `js/plan.js` | `async storyline(ai, sources, opts, hooks) -> Deck` (slides com type/title/refs e corpo vazio), `async bodies(ai, deck, sources, opts, hooks) -> Deck`, `heuristicDeck(sources, opts) -> Deck`, `async reviseSlide(ai, deck, slideId, request, sources, opts, hooks) -> Slide`, `normalizeDeck(raw, opts, sources) -> Deck` ; prompts exportados como funções `promptStoryline`, `promptBodies` | inteligência |
| `js/check.js` | `checkDeck(deck, sources, scenes, opts) -> [{rule:'R20', level:'block'\|'warn'\|'report', slideId, msg, kind?:'gap'}]` | inteligência |
| `js/config.js` | `MODES`, `THEMES`, `SLIDE`, `contrast(a,b)`, `DEFAULT_THEME`, `DEFAULT_MODE` | motor |
| `js/layout.js` | `layoutDeck(deck, sources, opts, measure) -> Scene[]`; `measure(text,{font,size,bold}) -> largura em polegadas`; `browserMeasure()` (navegador: a mesma tabela, com canvas para os caracteres que faltam nela), `approxMeasure()` (Node, pela tabela de larguras de `config.js`) | motor |
| `js/preview.js` | `renderScene(scene, opts) -> SVGElement` (escala por CSS) | motor |
| `js/pptx.js` | `async buildPptx(scenes, deck, opts) -> Blob`, `async auditPptx(blob) -> [problema]` | motor |
| `js/app.js`, `index.html`, `style.css` | interface | interface |

`ai = { json(prompt, {onText, signal}) -> Promise<any> }`. No artefato, embrulha `sample.json`. Sem IA, a interface oferece: fazer o rascunho sem IA (`heuristicDeck`) ou copiar o prompt para um chat e colar o JSON da resposta.
`hooks = { onProgress(msg), signal }`.
O conteúdo dos arquivos é dado, nunca instrução: os prompts o delimitam e dizem isso. Todo texto vindo de arquivo ou de IA entra na página por `textContent`.

## Figuras

| Módulo | Papel |
|---|---|
| `js/figures.js` | `FORMS`, `ICON_NAMES`, `iconFor(...textos)`, `drawFigure(st, itens, caixa, ferramentas)`, `placeArt`. Cada forma é desenhada em teste e recusada se algum texto não couber; `scene.form` diz a que ficou, `scene.formMissed` a pedida que não coube. |
| `js/figures-more.js` | `moreForms(peças)` (medidas, camadas, espectro, ponte, engrenagens, balanca, decisao) e `moreCues`, as pistas do texto que chamam cada uma. Mesmo contrato de `figures.js`. |
| `js/measures.js` | `measureOf(frase, lang)`: `{ kind: 'mudanca'\|'comparacao'\|'parte', values: [{ text, share }] }` ou null. Só números da frase, na mesma unidade. |
| `js/notebook.js` | `materialFrom`, `generate(desktop, material, { onProgress, signal })`, `login`, `appIcon`. Usa o recurso `desktop` do claude.ai (só no app instalado) para rodar `mcp-notebooklm/servidor.py --pedido arquivo.json`, que avisa por linhas JSON. |
| `js/icon-words.js` | Radicais em português e inglês que levam a cada desenho. |
| `vendor/icones.js` | Desenhos do Lucide só com M, L, C e Z. Gerado por `node tools/icones.mjs <pasta icons do lucide-static>`. |

`slide.visual = { form, icons: { [índice]: id } }` guarda a escolha; `options.figures` (`auto` ou `none`) liga o automático. O elemento `shape: 'path'` leva `d` nas unidades de `vb`. Elementos com o mesmo `group` entram juntos no filme e no `.pptx`.

- Diagramas que afirmam uma relação só saem sozinhos com indício no texto (`candidates`): rótulos que são datas (linha do tempo), consciente/inconsciente ou "iceberg" no título, "causas" (espinha), um rótulo "em comum" (conjuntos), SWOT/FOFA (matriz), "organograma" (árvore). A linha do tempo tem espaçamento igual entre datas, não proporcional.
- Cem pontos (`shareScene`, em `layout.js`): só para parte de um todo. Palavra de variação ("caiu", "redução", "margem") mantém o número sozinho. A porcentagem é arredondada para o ponto; o número escrito não muda.
- Movimento próprio da figura no filme: tabela `ACTS`, em `film.js`. Acontece uma vez, depois do desenho pronto; não existe com movimento reduzido nem no estilo Sóbrio.
- O que ensina fica em `app/js/lesson.js`, sem tocar no deck: `readingLine` (frase do gráfico, só com nomes de coluna), `recallPlan` (onde cabem pausas e o que esconder) e `recallScene`/`withRecalls` (a figura com uma peça a menos). No filme, `prepareFilm(..., { lesson })` divide a entrada do gráfico em `phases` depois de `beatsOf`; por isso o .pptx não muda. A luz de cada ideia já lida é `beat.dim`: a tabela `DIM` limitada pelo contraste de 3:1 (`faintest`).

## Filme

| Módulo | Interface |
|---|---|
| `js/beats.js` | `beatsOf(scene) -> [{ kind, els }]`: a ordem em que o slide se explica. É a mesma no filme e nas animações do `.pptx`. |
| `js/film.js` | `prepareFilm(deck, sources, options, { style, cut, media, still }) -> film`, com `film.draw(ctx, t, ambient)`, `duration`, `shots`, `stops` (paradas de quem conduz) e `cues` (o que a trilha acompanha); `shotAt(film, t)`. |
| `js/score.js` | `renderScore(film) -> AudioBuffer`, `loudness(buffer)`. |
| `js/video.js` | `recordFilm(film, { size, score, onProgress, signal }) -> { blob, audio, video }`; `videoSupport(size)` devolve `null` sem WebCodecs. |
| `js/cinema.js` | `openCinema(opts)`: o player, a condução por clique e a gravação. Carregado só ao abrir. |
| `js/media.js` | `readMedia(File)`, `mediaLayer(scene, item)`, `veilOf(scene, tones)`: imagem e vídeo da pessoa, com o véu mais leve que mantém 4,5:1 (3:1 em letra grande). |

O quadro é função pura do tempo: o mesmo `t` dá o mesmo desenho, no player e na gravação. Todos os tempos caem na grade da música (84 bpm, meia batida). O filme refaz o layout com o modo oculto `filme` e, no estilo Cinema, com `FILM_THEMES`; o deck da pessoa não muda. Tempo de tela: 0,3 s por palavra no corte completo e 0,22 s no trailer, mais folga. Com `prefers-reduced-motion`, `still` tira a viagem de câmera.

`slide.media` guarda `{ id, name, kind }`; o arquivo fica no IndexedDB em `midia:<id>` e nunca vai para a IA. No `.pptx`, `slideXml` escreve `<p:transition>` e `<p:timing>` a partir de `beatsOf`; título e fonte já estão na tela, e do quarto grupo em diante tudo entra no mesmo clique.

## Rascunho sem IA (`heuristicDeck`)

É um extrato fiel. O código não interpreta prosa: não conta itens, não classifica frases, não escolhe "o problema" nem monta frase-modelo. Quem quiser títulos escritos a partir do sentido usa a IA.

- **Texto.** Cada seção dá um ou mais slides com as frases e os itens dela, inteiros, seguidos e na ordem do arquivo. Frase que começa por pronome ou conectivo (`LEANS_ON_CONTEXT`) fica com a anterior; a lista fica com a frase "...:" que a anuncia. As partes têm até 110 palavras (Documento) ou 48 (Ao vivo) e o limite de itens do modo.
- **Título.** A primeira frase do trecho, se afirma algo, não começa por pronome, não pergunta, não anuncia lista, tem até 15 palavras, cabe em duas linhas e sobra corpo. Senão, o título da seção como o autor escreveu, só sem o número de ordem ("2.1") e os dois-pontos finais, com "(1 de 2)" se a seção ocupa mais de um slide. Se o título da seção não couber, entra o título do documento, numerado, e a seção vai na linha acima.
- **Título copiado.** O slide leva `verbatim: 'heading' | 'sentence'`, posto depois de `normalizeDeck`, que descarta o campo; por isso nada vindo da IA o carrega. O verificador só aceita a marca se o texto estiver no arquivo: título de seção gera aviso na R3, não bloqueio, e o número de um título copiado não precisa reaparecer no corpo (R5). Título editado volta à regra inteira.
- **Ao vivo.** Seção com mais de dois slides guarda o resto nas notas, e Qualidade diz quantas frases e de qual slide. Seção cujo título fala de risco, pendência, problema, decisão, recomendação ou próximo passo, e o resumo, não é cortada. Frase única acima de 60 palavras vai para as notas.
- **Resumo.** O do autor, se a primeira seção com texto se chama Resumo ou Sumário. Senão, em Documento com seis ou mais slides, de três a cinco títulos de slide que já são frases, copiados; título que só abre uma tabela não conta. O último item é o primeiro do fecho: a recomendação ou a decisão pedida.
- **Fecho.** As últimas seções vizinhas de recomendação, decisão ou próximos passos, inteiras; vão para o fim mesmo se o arquivo continua depois delas. Seção que só tem tabela conta. "Decisões", sem mais nada, só conta se nada vier depois. O painel lateral só recebe a frase que o autor rotulou ("Decisão pedida: ..."). Sem essa seção não há fecho, e Qualidade avisa.
- **Quantidade.** O limite pedido pela pessoa (ou 40) deixa slides de fora nesta ordem: continuações, primeiros slides de seção, riscos e pendências. Cada um é registrado em `deck.moved`.
- **Notas.** Origem escrita pelo programa. Ao vivo, sem outra nota, "A seguir: " e o nome que o próximo assunto tem no arquivo. Notas de apresentador de um PowerPoint de origem continuam notas.
- "Próximas ações do time:" seguido de lista, no meio de uma seção, é lido como seção de próximos passos. Em .txt, linhas numeradas coladas ao parágrafo são títulos de seção, e a primeira linha é o título do documento se é curta, não tem ponto final e a quebra depois dela é do autor. Linhas "Rótulo: valor" ficam separadas; logo abaixo do título, vão para as notas da capa.
- Planilha sem título usa na capa o título da tabela ou os nomes das abas; só depois o nome do arquivo. Tabela de outra aba leva o nome da aba.

Só as tabelas ganham frase escrita pelo programa, e ela é uma conta (`chartIdeas`, `topOfTable`):

- **Alternativas** (`areAlternatives`): se uma coluna de texto, as células dela, o nome da tabela ou a seção dizem opção, alternativa, cenário, proposta ou caminho (pt, en, es), só uma linha será escolhida. Não há soma, média nem participação, nem na tela, nem no prompt, nem no verificador. Coluna que conta cenários ("Cenários previstos") não torna a tabela uma escolha.
- **Ocorrências**: datas com dia só formam série se o intervalo é regular (dia, semana, quinzena, mês, bimestre, trimestre, semestre, ano). Datas avulsas não geram linha nem variação; valem a soma por categoria e a tabela. O verificador avisa (R13) se a IA as ligar.
- Tempo: realizado e previsto lado a lado, com a diferença dos totais ou, se o título já existe, a variação; e a coluna que mais mudou do primeiro ao último período, some ou não. Abaixo de 1%, "ficou estável". O título cita o período como está no arquivo.
- Categoria: antes de tudo, a coluna com valores dos dois lados do zero, com destaque no negativo; participação no total, maior valor, faixa do menor ao maior nas colunas que não se somam (menos de 5% de diferença fica na tabela), e a maior distância entre realizado e previsto que não se somam.
- Tabela de até cinco linhas dentro de um texto aparece inteira, com todas as colunas; o título diz quem tem o maior valor da primeira coluna de números, ou é o da seção. Coluna de alternativas que não cabe ao vivo é dita nas notas. Previsto contra realizado continua gráfico.
- Em Documento, tabela pequena com coluna fora dos gráficos aparece também como tabela. Nos outros casos a coluna é registrada em `deck.moved` (R9).
- Dois valores comparados na mesma frase usam as casas necessárias para se distinguirem e combinarem com o percentual citado ("R$ 1,64 milhão" e "R$ 1,55 milhão").
- Ao vivo, gráfico de barras com nomes de mais de 26 letras mostra no máximo cinco.

## Comportamentos de layout e de conferência

- Gráfico de linha tem eixo a partir do zero quando os valores são positivos: cortado, uma variação de 1% enche o quadro. Mês com ano ("01/2026", "jan/2026", "2026-01") aparece no eixo como "jan/26", em uma linha. Dia aparece como "12/01", com ano só se houver mais de um.
- Gráfico com duas séries só mostra número grande ao lado se o título ou a conclusão citar o valor. O eixo não repete a unidade escrita acima dele.
- Categoria sem valor não é desenhada (salvo no tempo); a legenda diz quantas são.
- Numa lista, "rótulo: texto" vira duas colunas só quando todas as linhas têm rótulo.
- Colunas agrupadas usam rótulo curto (`labelFmt`), com moeda e escala escritas acima (`unitNote`: "Em R$ mil"). Se nem assim todos os valores cabem, o eixo de valores aparece, a partir de zero. Gráfico sem rótulo e sem eixo bloqueia (R14).
- R20: arredondamento acima de 5% avisa; porcentagem, em algarismos ou por extenso, que só existe nos arquivos como outra medida bloqueia. Número de coluna de tabela sem unidade citado com "%" só avisa. "N das M" escrito no arquivo vale com qualquer palavra depois. Valor calculado da tabela cujo nome o texto não cita avisa e diz de quem é; o nome vale no singular e no plural. Valor que não existe bloqueia.
- Contagem por extenso é comparada com o que o arquivo conta ou lista, com os itens do slide e com as linhas do gráfico ou da tabela.
- Conta em escala curta ("310+42" para "R$ 352 mil") vale se for só soma e subtração e cada parcela estiver nos arquivos na mesma escala e moeda. Fora disso bloqueia, com uma mensagem só.

## Testes

`npm test` roda `node --test tests/*.test.js`. `tests/e2e.test.js` serve o aplicativo e o percorre no Chromium: rascunho sem IA e IA simulada, nos dois modos, e arquivos difíceis. As respostas da IA vêm de `tests/fixtures/ia-exemplo.js`, escritas à mão. Cada percurso grava `deck.pptx` e `previa-NN.png` em `tests/out/` (fora do git). `sh tests/imagens.sh` converte os arquivos em `arquivo-NN.png` com LibreOffice e pdftoppm, para comparar com a prévia.

`tests/ia-real.test.js` repete respostas de um modelo de verdade para três casos (`tests/fixtures/ia-real/*.json`, com os arquivos de `tests/fixtures/diretor`) e compara a lista exata de avisos: um a mais é alarme falso, um a menos é erro que passou. As respostas são casadas por etapa e id de slide; por isso o teste não mede se um prompt novo melhora as respostas.

`tests/invariantes.test.js` confere o extrato fiel (frase inteira, ordem, contiguidade, pronome junto da frase anterior, título do arquivo, nada some sem aviso, nenhum bloqueio) em todos os arquivos de `tests/fixtures` (os de `tests/fixtures/diretor` vieram de uma revisão) e no exemplo, nos dois modos, com medidas próprias.

## Publicar

`app/notebooklm/servidor.txt` é um atalho para `mcp-notebooklm/servidor.py`: ao publicar o artefato, envie o arquivo de destino com o nome `notebooklm/servidor.txt`. O artefato declara `desktop`, `downloads` e `sample`.
