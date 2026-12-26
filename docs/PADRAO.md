# Padrão de apresentações

Este documento fixa o que o aplicativo faz quando transforma arquivos em um .pptx, e por quê. Cada regra traz o limiar que o software aplica, a fonte e o peso da evidência. Onde o número é escolha nossa, está dito.

## A decisão

Todo slide de conteúdo afirma uma coisa no título, em frase completa, e usa o corpo para prová-la, de preferência com gráfico, tabela ou diagrama. A história é escrita antes dos slides, como uma sequência de títulos que se lê sozinha. A densidade depende de um modo escolhido na entrada: **Documento**, para quem lê sem apresentador, ou **Ao vivo**, para quem projeta e fala. Nenhum número chega ao slide sem origem rastreável no arquivo recebido.

O padrão de partida é o modo Documento, porque a entrada é um arquivo e o resultado costuma circular por e-mail antes de ser projetado, se for. Essa é uma aposta de produto, sem estudo por trás. O modo aparece como primeira escolha na tela.

### Como se chegou aqui

Quatro pesquisas independentes cobriram ciência da aprendizagem, prática de consultoria, vídeos de especialistas e engenharia de arquivos .pptx. Elas concordam em três pontos: título que afirma, um assunto por slide, explicação fora do slide quando há alguém falando. Divergem em fundo, tamanho de letra, quantidade de texto e existência do título, e essas divergências estão resolvidas adiante.

O peso foi dado nesta ordem: meta-análise, experimento, norma técnica ou teste reproduzível de software, prática de especialista, alegação de fornecedor. O grau de leitura também contou. Quase nenhum artigo científico foi lido inteiro: a base são resumos (abstracts), e os efeitos medidos são de aprendizagem em estudantes, não de decisão em diretoria. O padrão apoia-se neles como a melhor evidência disponível, com essa distância declarada.

### Conferência das alegações que sustentam o padrão

| Alegação | O que a conferência mostrou | Efeito no padrão |
|---|---|---|
| Título em frase melhora a retenção da mensagem | Confirmada no resumo: 79% contra 69% de acerto. A frase venceu com significância em 7 das 15 perguntas e perdeu em 2. As turmas também tinham os slides como anotação de estudo. No estudo seguinte de Wolfe, com 48 e 52 participantes, a vantagem foi só uma tendência não significativa. | Mantida como regra central, sem promessa de ganho percentual |
| Slide carregado abafa a fala | Confirmada no resumo de Wecker: 209 universitários; o efeito vem de atenção mal distribuída e desaparece com slides concisos. O resumo não diz quantas palavras são "conciso". | Mantida; os limites de palavras são nossos |
| Destacar o essencial e aproximar rótulo e objeto ajuda | Confirmada nos resumos de Noetel (29 revisões, 1.189 estudos) e Alpizar (d = 0,38). | Mantida |
| Contraste de 4,5:1 e 3:1, sem arredondar | Confirmada na página do W3C. | Mantida |
| A biblioteca pptxgenjs 4.0.1 gera defeitos silenciosos, e o SheetJS 0.18.5 lê mal o número brasileiro | Reproduzida em teste próprio: `1.234,56` virou 1,23456; `03/04/2025` virou 4 de março; o ajuste automático de texto saiu vazio; o pacote citou um slide mestre inexistente. | Mantida e transformada em bloqueio de exportação |

Duas alegações foram rebaixadas. Alley conta em vídeo que a compreensão foi de 59% com slides de asserção e 42% com slides comuns, e que os equívocos caíram cerca de dez vezes; tentei reler a transcrição e não consegui, e trata-se do autor falando do próprio método. O número não entra no aplicativo. A regra dos três segundos, de Nancy Duarte, fica como heurística de composição, porque nenhum estudo de validação foi encontrado.

## Conflitos e como foram resolvidos

**Muito texto ou pouco.** Winston e Phillips combatem o slide denso; a consultoria vive dele. Descrevem usos diferentes. Winston diz que temos um só processador de linguagem, ocupado em ler ou em ouvir, e isso só pesa quando alguém fala. Wecker mediu esse custo. Sem orador, o texto precisa bastar. Daí os dois modos, com limites próprios. Um arquivo único que sirva igualmente aos dois usos é o "slideument" criticado por Garr Reynolds.

**Título grande, pequeno ou nenhum.** Winston tira o título porque o orador o diz. Phillips quer que o maior elemento seja o mais importante, que raramente é o título. Alley e Rusche exigem a frase. Fica a frase, pois é o que tem experimento a favor e o que permite ler a história só pelos títulos. O argumento de Phillips entra pelo outro lado: o número, gráfico ou diagrama que prova a frase ocupa mais área e mais peso visual do que ela.

**Fundo escuro ou claro.** Phillips prefere escuro para que o orador se destaque; Winston quer a sala acesa. Procurei evidência fora dos relatórios. Segundo o PubMed, Dobres, Chahine e Reimer (2017) mediram o tempo necessário para ler uma palavra de relance: o pior resultado foi texto claro sobre fundo escuro em ambiente escuro, e com luz forte todas as condições foram bem ([DOI](https://doi.org/10.1016/j.apergo.2016.11.001)). O estudo é de telas, não de projetores. Fundo claro é o padrão nos dois modos. O escuro existe como tema de palco, escolhido pelo usuário, e pode aparecer em capa e divisórias.

**Seis objetos ou o slide denso de consultoria.** O teto de seis é de Phillips, em palestra. Cowan sustenta algo próximo de quatro blocos na memória de trabalho, mas num slide os itens continuam visíveis, então a transposição é inferência. Ao vivo, até quatro itens. Em Documento, até seis blocos rotulados, com o detalhe organizado dentro deles. Passar disso gera aviso e proposta de divisão, porque Katt e colegas não encontraram apoio para limites de linhas.

**Tamanho da letra.** Winston considera 35 pt já pequeno; Rusche trabalha com 16 pt. Não achamos mínimo experimental sólido, e a legibilidade depende da tela e da distância. Os pisos de R16 são um acordo entre especialistas, abaixo do que Winston pediria.

**Repetir na tela o que se fala.** A proibição total é forte demais. A meta-análise de Adesope e Nesbit, cujo resumo conferi, encontrou fala com texto melhor do que fala sozinha, e termos-chave extraídos da fala melhores do que a transcrição literal. O slide ao vivo mostra os termos; as notas guardam as frases.

**"Obrigado" no fim.** Winston e Alley, separadamente, chamam isso de desperdício do slide que fica mais tempo na tela. No Brasil a cortesia é comum. O último slide traz conclusões e a decisão pedida; o agradecimento é opção desligada.

## Regras

Níveis de evidência: **M** meta-análise; **E** experimento; **N** norma técnica; **S** teste reproduzível de software ou leitura do código-fonte; **P** prática de especialista; **V** alegação de fornecedor; **C** convenção nossa. Dois níveis juntos indicam que o princípio tem um e o número tem outro.

### História e mensagem

| Regra | Limiar | Razão | Fonte e nível |
|---|---|---|---|
| **R1. Dois modos.** O usuário escolhe Documento ou Ao vivo; todos os limites dependem disso. | Padrão: Documento. O modo fica gravado nas propriedades do arquivo. | A quantidade certa de texto depende de haver alguém explicando. | [Knaflic](https://www.storytellingwithdata.com/blog/2020/8/12/how-many-words-should-i-put-on-my-slides), [Winston](https://www.youtube.com/watch?v=Unzc731iCUY). P; padrão inicial C |
| **R2. Títulos antes dos slides.** Gera-se a lista de títulos, o usuário a vê e edita, e só então os corpos são montados. | Lidos em sequência, os títulos formam um argumento sem repetição nem salto. | O defeito de estrutura aparece quando ainda é barato corrigir. | [Knaflic, lógica horizontal](https://www.storytellingwithdata.com/blog/2013/12/horizontal-logic), [Rusche](https://www.youtube.com/watch?v=MbwFt8wWilU). P |
| **R3. Título que afirma.** Frase com sujeito, verbo conjugado e conclusão, sustentada pela fonte. | 100% dos slides de conteúdo. Isentos: capa, agenda, divisória, referências e índice de anexo. No rascunho sem IA, título de seção copiado do arquivo avisa em vez de bloquear. | É a regra de slide mais bem testada que encontramos. "Resultados" não diz nada; "O prazo médio de compra caiu 12%" pode ser contestado. | [Alley](https://consensus.app/papers/details/w:ddf81ea0-d879-4f9c-bff3-6c7f297581ea/?utm_source=claude_desktop), [Garner e Alley](https://consensus.app/papers/details/w:c19e8e95-c1d0-4a2c-88b8-d0dc084ba329/?utm_source=claude_desktop); contraponto em [Wolfe](https://consensus.app/papers/details/w:7c14280d-5633-4444-a647-9a515b59a49e/?utm_source=claude_desktop). E |
| **R4. Título curto.** Se não couber, reescreve-se. | Alvo de até 15 palavras; máximo de 2 linhas medidas na largura real. | Duas linhas obrigam a escolher uma afirmação. | [Slideworks](https://slideworks.io/resources/how-to-write-action-titles-like-mckinsey). V |
| **R5. Uma mensagem, provada no corpo.** | Uma afirmação por título. Todo número do título aparece no corpo, salvo se o título é uma frase copiada do arquivo no rascunho sem IA. Lista de tópicos só quando o conteúdo é de fato uma lista. | O erro mais grave da geração automática é o título confiante que o corpo não sustenta. | [Knaflic, lógica vertical](https://www.storytellingwithdata.com/blog/2013/12/vertical-logic), [Garner e Alley](https://consensus.app/papers/details/w:c19e8e95-c1d0-4a2c-88b8-d0dc084ba329/?utm_source=claude_desktop). P, com apoio E |
| **R6. Abertura e fecho com função.** | O motivo para se importar aparece até o segundo slide. Agenda só com 2 a 4 partes. Em Documento com 8 ou mais slides, sumário executivo de 3 a 5 frases logo após a capa. O último slide traz até 3 conclusões e o próximo passo que a fonte contiver; se só repete as linhas de uma tabela já mostrada, avisa. | Quem lê um slide só deve sair com a resposta. O fecho fica exposto durante as perguntas. | [Winston](https://www.youtube.com/watch?v=Unzc731iCUY), [Alley](https://www.youtube.com/watch?v=qc2COAZD1nk), [Umbrex](https://umbrex.com/resources/the-consulting-career-guide/storylining-and-deck-structure/). P; gatilho de 8 slides C |

### Densidade e atenção

| Regra | Limiar | Razão | Fonte e nível |
|---|---|---|---|
| **R7. Palavras no corpo.** Título, rodapé e rótulos de gráfico não contam. | Ao vivo: alvo 20, aviso acima de 40, divisão obrigatória acima de 60. Documento: alvo até 100, aviso acima de 150; quem manda é o encaixe medido (R21). | O slide concentra a atenção à custa da fala. | [Wecker](https://consensus.app/papers/details/w:52fb9062-f7bb-41ae-b268-331ca96b2202/?utm_source=claude_desktop). E no princípio. O alvo de 20 vem de [Brock](https://consensus.app/papers/details/w:bc367c02-aacd-4f7c-8949-225ab3b49c00/?utm_source=claude_desktop), correlação com 10 docentes; os demais são C |
| **R8. Agrupar.** | Ao vivo: até 4 itens. Documento: até 6 blocos rotulados. Um nível de tópicos, dois no máximo em Documento. Conclusão ao lado do gráfico com até 2 frases. Acima disso, aviso e proposta de divisão. | Poucos blocos cabem na memória de trabalho quando não se combinam. Hierarquia funda esconde o importante. | [Cowan](https://doi.org/10.1017/s0140525x01003922), [Phillips](https://www.youtube.com/watch?v=Iwpi1Lm6dFo). P; aplicação a slides C |
| **R9. Notas com função.** Ao vivo, a explicação vai para as notas; nos dois modos, as notas registram arquivo e página, aba ou célula. | Ao vivo: 100% dos slides de conteúdo com notas; aviso se o corpo repetir as notas. Aviso se a tela, ou a nota ao vivo, falar do arquivo com a plateia ("o material não informa"). Conteúdo cortado vai para nota ou anexo e é relatado. | Termos-chave na tela superam a transcrição literal da fala. | [Adesope e Nesbit](https://consensus.app/papers/details/w:78752813-706d-4f5a-83e0-0cedeee38c3c/?utm_source=claude_desktop). M |
| **R10. Rótulo junto do que nomeia.** | Rótulo direto em vez de legenda com até 4 séries. Gráfico e explicação no mesmo slide. | Contiguidade está entre os maiores benefícios do desenho multimídia, e desenho pesa mais em aulas, onde o ritmo não é do ouvinte. | [Noetel](https://consensus.app/papers/details/w:417099fa-96af-43ff-9bbc-3515893de32c/?utm_source=claude_desktop). M; corte de 4 séries C |
| **R11. Um destaque.** O elemento que prova o título recebe a cor de ênfase; o resto fica neutro. | 1 elemento ou 1 série por slide, sempre com rótulo ou negrito além da cor. | Sinalizar melhora o aprendizado, em média com d = 0,38. | [Alpizar](https://consensus.app/papers/details/w:e99d2937-1135-4be9-b0a5-0a5c64d49526/?utm_source=claude_desktop). M; "um só" é C |
| **R12. Sem enfeite.** Foto de banco, clip-art e ícone ornamental ficam fora dos slides de conteúdo. | Zero imagem sem relação com título ou corpo. Atmosfera só em capa e divisória. | O detalhe interessante e irrelevante prejudica um pouco o aprendizado (g = -0,16). | [Wu](https://consensus.app/papers/details/w:9c84ef74-6a8a-4aea-8c38-b12cf68edfad/?utm_source=claude_desktop), [Noetel](https://consensus.app/papers/details/w:417099fa-96af-43ff-9bbc-3515893de32c/?utm_source=claude_desktop). M, efeito pequeno |

### Dados

| Regra | Limiar | Razão | Fonte e nível |
|---|---|---|---|
| **R13. Forma do gráfico.** Barra ordenada para categorias, linha para tempo. Barra horizontal quando o nome é longo. | Eixo de barras começa em zero. Nunca 3D, radar ou bolha. Pizza só para partes de um todo com até 4 fatias rotuladas. Até 8 categorias, e o excedente vira "Outros" ou anexo; série temporal não tem esse teto, mas rotula só os pontos que importam. | Mais marcas pioram a leitura em qualquer canal visual, e a quantidade pesa muito mais que o canal. | [McColeman](https://consensus.app/papers/details/w:374c4239-1426-4ea5-8874-c478d02dcdad/?utm_source=claude_desktop), [Knaflic](https://www.youtube.com/watch?v=7TiX-tTSRVU). E para 4 contra 8 marcas; o restante P e C |
| **R14. Gráfico limpo.** | Sem borda; grade ausente ou cinza-clara; sem casa decimal inútil; sem texto girado; unidade escrita; rótulos nos pontos que importam. | O padrão do Office acrescenta marcas que competem com o dado. | [Knaflic](https://www.youtube.com/watch?v=7TiX-tTSRVU). P |
| **R15. Realizado e previsto são distintos.** | Previsto, orçado ou meta em tracejado ou tom claro, com rótulo. Data de corte incerta gera pergunta ao usuário. | Quem monta sabe onde começa o futuro; quem lê não sabe. | [Knaflic](https://www.youtube.com/watch?v=7TiX-tTSRVU). P |

Tabela fica quando o valor exato importa. Números vão à direita, com linhas finas e cabeçalho repetido na continuação. Ao vivo, até 5 linhas e 4 colunas; em Documento, até 10 linhas e 6 colunas, e o que sobra vai para o anexo. Esses tetos são nossos.

### Forma

| Regra | Limiar | Razão | Fonte e nível |
|---|---|---|---|
| **R16. Tamanho mínimo.** Quando não cabe, corta-se ou divide-se; não se encolhe além do piso. | Ao vivo: título 32 pt (piso 28), corpo 28 (piso 24), rótulo e tabela 20 (piso 18). Documento: título 24 (piso 22), corpo 16 (piso 14), tabela e rótulo 12. Fonte e rodapé: 10 a 12. | Tratar excesso como problema de conteúdo impede que o ajuste automático produza letra miúda. | [Winston](https://www.youtube.com/watch?v=Unzc731iCUY), [Rusche](https://www.youtube.com/watch?v=MbwFt8wWilU), [SKILL.md da Anthropic](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md) para 14 e 10 pt. P; os pisos ao vivo são C |
| **R17. Fontes comuns.** | Calibri ou Arial no corpo; Cambria opcional no título; no máximo 2 famílias. Aptos nunca é padrão. | Fonte ausente é trocada na máquina de quem recebe e muda as quebras de linha. | [SKILL.md](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md). P |
| **R18. Fundo claro e contraste calculado.** | Texto 4,5:1; texto grande (18 pt, ou 14 pt negrito) 3:1; partes do gráfico 3:1. Sem arredondar. Alvo interno de 7:1 no corpo. | O limiar é exato e automatizável; a margem compensa projetor fraco. | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). N. Fundo: [Dobres](https://doi.org/10.1016/j.apergo.2016.11.001). E. Alvo de 7:1 C |
| **R19. Grade única.** | 16:9; margem de 0,5 polegada ou mais; bordas alinhadas às do título; colunas e espaços iguais; itens recorrentes na mesma ordem. | O alinhamento distingue o slide profissional e pode ser verificado por geometria. | [Rusche](https://www.youtube.com/watch?v=MbwFt8wWilU), [SKILL.md](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md). P |

### Verdade e arquivo

| Regra | Limiar | Razão | Fonte e nível |
|---|---|---|---|
| **R20. Nada sem origem.** Todo número (em algarismos ou por extenso), data, nome e citação aponta para um trecho do arquivo ou para uma fórmula registrada sobre ele. | 100% rastreado; o que não casa bloqueia a exportação até ser corrigido ou removido. Linha "Fonte:" em slide com dado. Exceções que só avisam, porque o reconhecimento é aproximado: nome próprio que não aparece no arquivo, proporção em palavra ("metade", "dobro", "triplicou"), quantidade vaga ("dezenas de"), contagem por extenso possível, mas não comprovada, pessoa com tarefa e prazo que nenhum trecho junta, e o mesmo nome com dois números em slides diferentes. "Menos da metade" e "mais da metade" seguem a porcentagem registrada em conta. Seção sem conteúdo é omitida e listada como lacuna. | A Deloitte devolveu parte de um contrato de AU$ 440 mil após citações inventadas em relatório feito com apoio de IA. | [The Register](https://www.theregister.com/2025/10/06/deloitte_ai_report_australia/). P; o procedimento é C |
| **R21. Encaixe medido.** O texto é medido com a fonte real antes de exportar. | Folga de 10%. Zero caixa transbordando ou fora do slide. | O "encolher" da biblioteca grava uma instrução vazia, e o texto abre no tamanho cheio. | [Código do PptxGenJS 4.0.1](https://registry.npmjs.org/pptxgenjs/-/pptxgenjs-4.0.1.tgz). S |
| **R22. Leitura brasileira.** CSV entra como texto, e o tipo é inferido por coluna. | `1.234,56` = 1234,56; `03/04/2025` = 3 de abril. UTF-8 estrito e, se falhar, windows-1252. Coluna ambígua é mostrada ao usuário. | A leitura padrão erra por fator de mil sem avisar. | [SheetJS 0.18.5](https://www.npmjs.com/package/xlsx), teste refeito aqui. S |
| **R23. Estrutura do documento preservada.** | DOCX por HTML, com títulos e tabelas. PDF reconstruído por linhas e colunas; tabela só com alinhamento em 3 ou mais linhas; página quase sem texto gera aviso de digitalização. | Colunas entrelaçadas fabricam afirmações falsas. | [mammoth](https://github.com/mwilliamson/mammoth.js), [pdf.js](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz). S; limiares C |
| **R24. PowerPoint de verdade.** | Gráfico nativo com planilha, tabela nativa, parágrafo inteiro numa caixa, layouts e cores de tema. Identificadores únicos, nenhuma peça citada que não exista, todo XML válido. | Quem recebe vai editar. Um pedido de "reparo" na abertura destrói a confiança. | [SKILL.md](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md), [issue 1444](https://github.com/gitbrent/PptxGenJS/issues/1444). S para os defeitos; a reação do PowerPoint não foi testada |
| **R25. Acessível e no idioma certo.** | Título único em marcador de título; ordem de leitura com título primeiro; texto alternativo em gráfico, imagem e tabela; `lang` do idioma de entrada em cada trecho e célula. | Leitor de tela navega pelo título, e a biblioteca marca tudo como inglês. | [Microsoft](https://support.microsoft.com/office/make-your-powerpoint-presentations-accessible-to-people-with-disabilities-6f7772b2-2f33-4bd2-8ca7-dae3b2b3ef25), [issue 1544](https://github.com/gitbrent/PptxGenJS/issues/1544). P e S |

## Estruturas de história

A estrutura acompanha o propósito. Relatório ou decisão segue Minto: resposta, situação, complicação, três a cinco achados, recomendação, riscos e próximos passos ([think-cell](https://www.think-cell.com/en/resources/content-hub/using-the-pyramid-principle-to-build-better-powerpoint-presentations)). Proposta ou mudança segue o contraste de [Duarte](https://www.youtube.com/watch?v=1nYFpuc2Umk) entre o que é e o que poderia ser, até o pedido de ação. Pitch segue a ordem da [Sequoia](https://fenix.tecnico.ulisboa.pt/downloadFile/1126518382322406/Sequoia%20Capital_pitchdecktemplate.pdf). Nenhuma delas tem prova de resultado: são formas consagradas. Se a fonte não recomenda nada, a mensagem principal é um achado, e o aplicativo não inventa a recomendação.

## Alegações populares rejeitadas

"Lembramos 10% do que lemos, 20% do que ouvimos, 30% do que vemos" é falso. Segundo o PubMed, Schneider e colegas (2019) escrevem que os percentuais não podem estar certos e que a ordem não tem apoio empírico; o experimento deles também a contradiz ([DOI](https://doi.org/10.1080/09658211.2018.1502784)). Se a frase vier no arquivo do usuário, ela é mantida, atribuída a ele e sinalizada.

A regra 7x7, com as variantes 6x6 e 5x5, não tem base. [Katt e colegas](https://consensus.app/papers/details/w:fe86c7ef-5e6e-4b49-ad4b-482b83a02c78/?utm_source=claude_desktop) testaram 5 contra 10 tópicos e não confirmaram os limites recomendados. Isso não absolve o slide cheio; apenas retira do 7x7 o selo de ciência. Usar o "número mágico sete" de Miller como justificativa piora o argumento: Cowan observa que aquele sete era estimativa grosseira e recurso retórico.

"90% se perde em 30 segundos" e "500% de melhora" circulam em palestra sem citação. "32% mais retenção" para slides de asserção não foi verificado. "O PowerPoint causou o acidente do Columbia" exagera: a análise de Tufte sobre um slide da NASA consta do relatório de investigação, e o próprio ensaio é polêmica contestada por Farkas. Os efeitos muito grandes dos primeiros estudos de Mayer também não servem de promessa, porque a meta-análise de [Cromley](https://consensus.app/papers/details/w:b307dcd3-7859-4359-86b4-254133ef257f/?utm_source=claude_desktop) sobre a obra dele achou g = 0,37 no conjunto.

## O que continua em aberto

Não há aqui estudo com executivos brasileiros, nem medida de decisão, nem mínimo experimental de fonte para projeção. Nenhum arquivo foi aberto no PowerPoint real durante a pesquisa; a primeira versão do aplicativo precisa passar por essa prova. Os limites marcados C devem mudar assim que houver uso para observar.

## Fontes e grau de leitura

"Resumo" é o abstract do artigo. "Trecho" é resultado de busca, sem acesso à página. "Conferida" indica nova leitura nesta edição.

| Fonte | Leitura |
|---|---|
| [Alley, títulos em frase](https://consensus.app/papers/details/w:ddf81ea0-d879-4f9c-bff3-6c7f297581ea/?utm_source=claude_desktop) | Resumo, conferida |
| [Garner e Alley, asserção-evidência](https://consensus.app/papers/details/w:c19e8e95-c1d0-4a2c-88b8-d0dc084ba329/?utm_source=claude_desktop) | Resumo, conferida |
| [Wolfe, evidência visual de qualidade](https://consensus.app/papers/details/w:7c14280d-5633-4444-a647-9a515b59a49e/?utm_source=claude_desktop) | Resumo, conferida |
| [Wecker, supressão da fala](https://consensus.app/papers/details/w:52fb9062-f7bb-41ae-b268-331ca96b2202/?utm_source=claude_desktop) | Resumo, conferida |
| [Noetel, revisão de meta-análises](https://consensus.app/papers/details/w:417099fa-96af-43ff-9bbc-3515893de32c/?utm_source=claude_desktop) | Resumo, conferida |
| [Alpizar, sinalização](https://consensus.app/papers/details/w:e99d2937-1135-4be9-b0a5-0a5c64d49526/?utm_source=claude_desktop) | Resumo, conferida |
| [Adesope e Nesbit, redundância verbal](https://consensus.app/papers/details/w:78752813-706d-4f5a-83e0-0cedeee38c3c/?utm_source=claude_desktop) | Resumo, conferida |
| [Cromley, meta-análise da obra de Mayer](https://consensus.app/papers/details/w:b307dcd3-7859-4359-86b4-254133ef257f/?utm_source=claude_desktop) | Resumo, conferida |
| [Dobres, polaridade e luz ambiente](https://doi.org/10.1016/j.apergo.2016.11.001) | Resumo no PubMed, acrescentada nesta edição |
| [Schneider, 10/20/30%](https://doi.org/10.1080/09658211.2018.1502784) | Resumo no PubMed, conferida |
| [Wu, detalhes sedutores](https://consensus.app/papers/details/w:9c84ef74-6a8a-4aea-8c38-b12cf68edfad/?utm_source=claude_desktop) | Resumo de congresso |
| [McColeman, canais visuais](https://consensus.app/papers/details/w:374c4239-1426-4ea5-8874-c478d02dcdad/?utm_source=claude_desktop) | Resumo |
| [Brock, densidade e eficácia](https://consensus.app/papers/details/w:bc367c02-aacd-4f7c-8949-225ab3b49c00/?utm_source=claude_desktop) | Resumo |
| [Cowan, quatro blocos](https://doi.org/10.1017/s0140525x01003922) | Resumo no PubMed |
| [Katt, número de tópicos](https://consensus.app/papers/details/w:fe86c7ef-5e6e-4b49-ad4b-482b83a02c78/?utm_source=claude_desktop) | Extrato longo, sem a seção de resultados |
| [W3C, contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) | Página obtida por ferramenta de leitura, conferida |
| [PptxGenJS 4.0.1](https://registry.npmjs.org/pptxgenjs/-/pptxgenjs-4.0.1.tgz) e [SheetJS 0.18.5](https://www.npmjs.com/package/xlsx) | Função relevante lida; comportamento testado de novo |
| [SKILL.md da Anthropic](https://github.com/anthropics/skills/blob/main/skills/pptx/SKILL.md) | Íntegra na pesquisa; passagens usadas conferidas |
| [Issue 1444](https://github.com/gitbrent/PptxGenJS/issues/1444) e [issue 1544](https://github.com/gitbrent/PptxGenJS/issues/1544) | Texto da issue, sem comentários; reproduzidos o mestre inexistente e o inglês como idioma padrão |
| [mammoth](https://github.com/mwilliamson/mammoth.js) e [pdf.js 6.5.438](https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.5.438.tgz) | README e definições de tipos |
| [Winston, How to Speak](https://www.youtube.com/watch?v=Unzc731iCUY) | Transcrição |
| [Alley, iBiology](https://www.youtube.com/watch?v=qc2COAZD1nk) | Transcrição na pesquisa; a releitura falhou |
| [Knaflic, before & after](https://www.youtube.com/watch?v=7TiX-tTSRVU) | Transcrição |
| [Rusche, Firm Learning](https://www.youtube.com/watch?v=MbwFt8wWilU) | Transcrição |
| [Duarte, TEDxEast](https://www.youtube.com/watch?v=1nYFpuc2Umk) | Transcrição |
| [Phillips, TEDxStockholmSalon](https://www.youtube.com/watch?v=Iwpi1Lm6dFo) | Transcrição fornecida ao pesquisador |
| Knaflic: [lógica horizontal](https://www.storytellingwithdata.com/blog/2013/12/horizontal-logic), [vertical](https://www.storytellingwithdata.com/blog/2013/12/vertical-logic), [quantas palavras](https://www.storytellingwithdata.com/blog/2020/8/12/how-many-words-should-i-put-on-my-slides) | Trecho |
| [Slideworks](https://slideworks.io/resources/how-to-write-action-titles-like-mckinsey), [Umbrex](https://umbrex.com/resources/the-consulting-career-guide/storylining-and-deck-structure/), [think-cell sobre Minto](https://www.think-cell.com/en/resources/content-hub/using-the-pyramid-principle-to-build-better-powerpoint-presentations) | Trecho |
| [Duarte, Glance Test](https://www.duarte.com/resources/guides-tools/the-glance-test/), [Fowler sobre o slideument](https://martinfowler.com/bliki/Slideument.html), [Farkas sobre Tufte](https://faculty.washington.edu/farkas/dfpubs/Farkas-Toward%20A%20Better%20Understanding%20of%20PowerPoint.pdf) | Trecho |
| [Sequoia, cópia do Técnico Lisboa](https://fenix.tecnico.ulisboa.pt/downloadFile/1126518382322406/Sequoia%20Capital_pitchdecktemplate.pdf), [Microsoft, acessibilidade](https://support.microsoft.com/office/make-your-powerpoint-presentations-accessible-to-people-with-disabilities-6f7772b2-2f33-4bd2-8ca7-dae3b2b3ef25), [The Register](https://www.theregister.com/2025/10/06/deloitte_ai_report_australia/) | Trecho |
