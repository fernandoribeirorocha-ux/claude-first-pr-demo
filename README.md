# Apresentador

Transforma um ou mais arquivos (Word, PDF, Excel, CSV, PowerPoint, Markdown ou texto) em uma apresentação `.pptx` que continua editável no PowerPoint: gráficos nativos com planilha, tabelas nativas, texto em parágrafos.

O caminho é este:

1. Junte os arquivos. A tela mostra o que foi lido de cada um e o que não deu para ler.
2. Escolha o uso: **Documento**, para quem vai ler sozinho, ou **Ao vivo**, para projetar e falar. Diga quem vai ver, o objetivo, o tema e, se quiser, o número de slides.
3. Revise o roteiro, que é a sequência de títulos. Cada título afirma uma coisa. Edite, reordene, inclua ou exclua antes de os slides existirem.
4. Ajuste os slides ao lado da prévia, por campos ou pedindo à IA. O painel Qualidade lista o que impede a exportação e o que vale revisar; o painel Origem mostra de que trecho saiu cada slide.
5. Exporte. Se restar algum bloqueio, "Exportar mesmo assim" lista o que ficou aberto e deixa a decisão com você.

## As figuras

Com **Figuras: Com figuras** (o padrão), cada ideia ganha um desenho escolhido pelo assunto, e o slide ganha a forma que explica a relação entre as ideias: lista com figuras, cartões, trilha, degraus, ciclo, mapa de ideias, funil, pirâmide (do topo à base ou da base ao topo), antes e depois, linha do tempo, iceberg, espinha de peixe, conjuntos, matriz de quatro quadrantes, árvore, raias, "é ou não é", círculos um dentro do outro, régua entre dois extremos, ponte (de hoje ao objetivo), engrenagens, balança e decisão (pergunta e caminhos). Quando a frase traz números que se comparam ("caiu de 48 dias para 42 dias", "38,5% dos atrasos, embora recebam só 18,3% dos pedidos"), eles viram barras ao lado dela; só entram números escritos na frase e na mesma unidade. No painel Editar, **Ver as figuras com este texto** mostra o slide em cada figura, e um clique troca. Um percentual que é parte de um todo ("71% dos pedidos") ganha cem pontos, com 71 acesos. A forma vem do pedido da IA ou das palavras do título; sem indício, o app usa trilha, cartões, mapa ou lista. Pirâmide só sai sozinha quando a lista deixa claro por qual ponta começa.

- **Raias** mostram quem faz cada passo e contam as passagens entre áreas. Saem de uma tabela com etapa e responsável, ou do campo *Quem faz* no painel Editar. O app nunca inventa responsável.
- **É ou não é** põe lado a lado o conceito, um exemplo e um caso parecido que não se enquadra, com o critério que decide.
- **A conta** abre um indicador passo a passo ("48 − 42 = 6", "6 ÷ 48 = 12,5%") quando os números estão nos arquivos e a aritmética fecha.

No painel Editar, **Figura** troca a forma e o desenho de cada ideia (116 desenhos). Se o texto não couber na forma pedida, o app usa outra e avisa: diagrama pede frases curtas. No `.pptx`, os desenhos são formas nativas, com cor e tamanho editáveis.

## O filme

O botão **Ver o filme**, na tela dos slides, transforma a apresentação num filme: a câmera viaja entre os slides, cada ideia entra no tempo de ser lida e a luz acompanha o que está sendo dito.

- **Estilo.** *Quadro* tem papel claro, letra de mão e um lápis que desenha as figuras, para ensinar. *Lousa* é o mesmo em giz sobre quadro escuro, para sala com pouca luz. *Cinema* tem fundo escuro, feixe de luz, poeira e números que contam até o valor. *Sóbrio* usa o tema dos slides, sem efeito de luz.
- **Uma ideia por vez.** Fora do *Sóbrio*, a ideia já lida perde um pouco de luz enquanto a seguinte aparece; no fim do slide, todas voltam.
- **Modo aula.** Ligado em *Quadro* e *Lousa*, e disponível nos outros. O gráfico entra em três tempos: primeiro os eixos, com uma frase que diz como ler; depois os dados; por fim o ponto que prova o título. A cada bloco, uma figura já vista volta com uma peça faltando e cinco segundos para lembrar (até três pausas, em apresentações com seis slides de conteúdo ou mais). Para levar as pausas ao .pptx, marque *Incluir pausas para lembrar*: são dois slides por pausa, a pergunta e a resposta.
- **Corte.** *Completo* mostra tudo. *Trailer* fica com o título e a prova de cada slide.
- **Eu conduzo.** Sem trilha e sem relógio: cada clique, espaço ou seta traz a próxima ideia, e a imagem segue viva enquanto você fala. A tecla `f` abre a tela cheia.
- **Trilha.** Composta na hora a partir dos tempos do filme, com silêncio antes da conclusão. Não há gravação de terceiros.
- **Gravar vídeo.** Gera um `.mp4` em 1080p ou 720p dentro do navegador, sem enviar nada. Exige Chrome ou Edge recentes. O som sai em AAC quando o navegador oferece; senão sai em Opus, que pode ficar mudo no PowerPoint e no QuickTime, e a tela avisa.

**Gerar no NotebookLM** manda o material à sua conta Google e traz o `.pptx` e o `.pdf` para a pasta Downloads. Como o login do Google está no computador, o botão só trabalha no Apresentador instalado como app: abra a página no Claude do computador e clique no botão, que oferece a instalação. Na primeira vez o app pede licença para rodar programas e, se faltar, abre o Chrome para o login. Precisa do [uv](https://docs.astral.sh/uv/). Vão os arquivos originais; planilhas, e arquivos de uma visita anterior, vão como texto.

Cada slide aceita uma **imagem ou vídeo de fundo** (painel Editar). Ela aparece no filme e vai dentro do `.pptx`, sob um véu calculado para manter o contraste do texto. Vídeo toca no PowerPoint se for MP4; os outros formatos entram como imagem parada.

O `.pptx` pode sair com **animação**: entre slides (esmaecer, empurrar, varrer) ou por clique, uma ideia de cada vez, com até quatro cliques por slide (esmaecer, desenhar a figura, subir, crescer, revelar). **Ver animação**, abaixo do slide, começa o filme naquele slide. Impresso ou em PDF, o slide sai completo.

## Rodar no computador

É preciso ter Python 3. Não há etapa de build nem dependência para instalar.

```
npm start
```

Abra `http://localhost:8080`. Os módulos não carregam se o `index.html` for aberto direto do disco.

Nesse modo não há IA embutida. Há duas saídas: **Fazer rascunho sem IA**, que copia trechos dos arquivos, na ordem deles, para você editar, ou **Usar outro chat**, que copia o pedido e recebe de volta o JSON da resposta, uma vez para o roteiro e outra para o conteúdo dos slides.

Os testes usam Node 20 ou mais novo e o Playwright com Chromium instalado na máquina:

```
npm test
sh tests/imagens.sh   # opcional: converte os slides gerados em imagens (LibreOffice e pdftoppm)
```

Os arquivos gerados ficam em `tests/out/`.

## No claude.ai

Publicada como artefato, a página usa a IA da conta de quem a abre (`sample`) e entrega o arquivo pelo recurso de download (`downloads`). Os dois precisam ser declarados na publicação. A IA só é chamada por clique, e a primeira chamada pede autorização.

## O que sai da máquina

A leitura dos arquivos, a montagem dos slides e o `.pptx` acontecem no navegador. O conteúdo dos arquivos só é enviado quando você gera ou ajusta com a IA, ou quando cola o pedido em outro chat. A página busca as fontes da interface no Google Fonts; sem rede, usa as do sistema.

O trabalho fica guardado neste navegador (IndexedDB) e volta ao recarregar. Não passa para outro aparelho. "Começar de novo" apaga tudo.

## Limites

- PDF digitalizado, sem texto, não é lido; a página avisa. Não há reconhecimento de imagem.
- Imagens dos arquivos de origem não entram nos slides.
- Os valores de gráficos e tabelas ligados a um arquivo não são editados na tela. Corrija o arquivo e gere de novo, ou edite no PowerPoint depois de exportar.
- Um número que você digitar e que não esteja nos arquivos aparece como bloqueio, porque não tem origem. Você pode exportar mesmo assim.
- O rascunho sem IA não interpreta o texto. Título e corpo são frases do arquivo, inteiras e na ordem dele, ou o título da seção como o autor escreveu; só as tabelas ganham frase nova, e ela é uma conta. Título que é só um assunto sai com aviso para você reescrever. Para títulos escritos a partir do conteúdo, use a IA.
- O contraste sobre um vídeo de fundo é calculado em quatro instantes dele. Se a luz mudar muito fora desses pontos, confira o texto no filme.
- Vídeo de fundo tem limite de 80 MB, e o arquivo exportado cresce na mesma medida.
- O histórico de desfazer não sobrevive à recarga.
- A conferência automática não substitui abrir o arquivo no PowerPoint antes de usá-lo.

## Documentação

- [docs/PADRAO.md](docs/PADRAO.md): as regras de apresentação aplicadas, com limiares, fontes e peso da evidência.
- [docs/ARQUITETURA.md](docs/ARQUITETURA.md): módulos, tipos e fluxo.
- [app/vendor/LICENCAS.md](app/vendor/LICENCAS.md): bibliotecas incluídas e licenças.
