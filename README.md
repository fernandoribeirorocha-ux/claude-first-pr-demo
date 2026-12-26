# Apresentador

Transforma um ou mais arquivos (Word, PDF, Excel, CSV, PowerPoint, Markdown ou texto) em uma apresentação `.pptx` que continua editável no PowerPoint: gráficos nativos com planilha, tabelas nativas, texto em parágrafos.

O caminho é este:

1. Junte os arquivos. A tela mostra o que foi lido de cada um e o que não deu para ler.
2. Escolha o uso: **Documento**, para quem vai ler sozinho, ou **Ao vivo**, para projetar e falar. Diga quem vai ver, o objetivo, o tema e, se quiser, o número de slides.
3. Revise o roteiro, que é a sequência de títulos. Cada título afirma uma coisa. Edite, reordene, inclua ou exclua antes de os slides existirem.
4. Ajuste os slides ao lado da prévia, por campos ou pedindo à IA. O painel Qualidade lista o que impede a exportação e o que vale revisar; o painel Origem mostra de que trecho saiu cada slide.
5. Exporte. Se restar algum bloqueio, "Exportar mesmo assim" lista o que ficou aberto e deixa a decisão com você.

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
- O histórico de desfazer não sobrevive à recarga.
- A conferência automática não substitui abrir o arquivo no PowerPoint antes de usá-lo.

## Documentação

- [docs/PADRAO.md](docs/PADRAO.md): as regras de apresentação aplicadas, com limiares, fontes e peso da evidência.
- [docs/ARQUITETURA.md](docs/ARQUITETURA.md): módulos, tipos e fluxo.
- [app/vendor/LICENCAS.md](app/vendor/LICENCAS.md): bibliotecas incluídas e licenças.
