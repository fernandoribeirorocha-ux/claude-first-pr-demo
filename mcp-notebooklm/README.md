# MCP do NotebookLM

Liga o Claude ao NotebookLM (que o Google passou a chamar de Gemini Notebook) para gerar apresentações: você aponta os arquivos, o NotebookLM faz os slides e o `.pptx` e o `.pdf` caem na sua pasta Downloads.

O botão **Gerar no NotebookLM** do Apresentador usa este mesmo servidor e dispensa a instalação abaixo, que serve para pedir slides em conversa com o Claude.

## Instalar, uma vez

Roda no seu computador, porque precisa do seu login do Google. Pelo celular ou pelo claude.ai no navegador, sozinho, não funciona.

1. Instale o [uv](https://docs.astral.sh/uv/getting-started/installation/).
2. Entre na conta do Google. Abre uma janela do navegador:

   ```
   uvx --from "notebooklm-py[browser]==0.8.7" notebooklm login --browser chrome
   ```

   Usa o Chrome instalado no computador. Para o Edge, troque `chrome` por `msedge`.

3. Ligue ao **Claude Desktop**:

   ```
   uv run https://raw.githubusercontent.com/fernandoribeirorocha-ux/claude-first-pr-demo/claude/fervent-archimedes-8apfi9/mcp-notebooklm/instalar.py
   ```

   Baixa o servidor para `~/.notebooklm-slides`, confere o login e acrescenta o MCP à configuração, com cópia da anterior. Depois feche o Claude por completo e abra de novo.

   No **Claude Code**, use o servidor já baixado:

   ```
   claude mcp add --scope user notebooklm-slides -- uv run --script ~/.notebooklm-slides/servidor.py
   ```

## Usar

> Gere no NotebookLM uma apresentação com `C:/aulas/luto.docx`, para falar por cima, curta, para alunos do primeiro semestre.

| Ferramenta | O que faz |
|---|---|
| `gerar_apresentacao` | Cria o caderno, envia arquivos, links ou texto e pede os slides |
| `acompanhar_apresentacao` | Espera e baixa o `.pptx` e o `.pdf` |
| `refazer_slide` | Refaz um slide a partir de um pedido |
| `listar_cadernos` | Mostra os cadernos e confere o login |

Aceita `.pdf`, `.docx`, `.pptx`, `.txt`, `.md`, `.csv` e `.epub`. Planilha do Excel precisa ser salva em `.csv`.

## O que saber antes

- **Não é oficial.** Usa a biblioteca [notebooklm-py](https://github.com/teng-lin/notebooklm-py), que fala com endereços internos do Google. Pode parar de funcionar quando o Google mudar algo.
- **O login fica no computador**, em `~/.notebooklm`, e dá acesso à sua conta. Não copie essa pasta para ninguém.
- **Os arquivos vão para o Google.** Documento de cliente só com autorização.
- O MCP não apaga cadernos nem sobrescreve arquivos.

## Testar

```
uv run --with notebooklm-py==0.8.7 --with fastmcp==4.1.2 teste_servidor.py
```

Os testes usam um NotebookLM simulado. A geração com uma conta real ainda não foi testada.
