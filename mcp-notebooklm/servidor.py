# /// script
# requires-python = ">=3.10"
# dependencies = ["notebooklm-py[browser]==0.8.7", "fastmcp==4.1.2"]
# ///
"""MCP que gera apresentações no NotebookLM (Gemini Notebook) a partir de arquivos, links e textos.

Roda no computador da pessoa, com o login dela. Usa notebooklm-py, biblioteca NÃO oficial: o Google
pode mudar o serviço sem aviso. Nada é apagado no NotebookLM, e nenhum arquivo local é sobrescrito.
"""
from __future__ import annotations

import asyncio
import json
import re
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from notebooklm import NotebookLMClient
from notebooklm.exceptions import AuthError, HeadlessReauthError, NotebookLMError, RateLimitError
from notebooklm.types import SlideDeckFormat, SlideDeckLength
from pydantic import Field

LOGIN = 'uvx --from "notebooklm-py[browser]==0.8.7" notebooklm login --browser chrome'
# Só documentos: um texto malicioso não consegue mandar chave ou configuração para fora.
TIPOS = {".pdf", ".docx", ".pptx", ".txt", ".md", ".csv", ".epub"}
FORMATOS = {"detalhado": SlideDeckFormat.DETAILED_DECK, "apresentador": SlideDeckFormat.PRESENTER_SLIDES}
TAMANHOS = {"padrao": SlideDeckLength.DEFAULT, "curto": SlideDeckLength.SHORT}
VOLTAS = 60  # esperas seguidas no pedido do Apresentador: 45 minutos
ESPERA = 45  # segundos por chamada: abaixo do limite dos programas que usam MCP

mcp = FastMCP(
    "Apresentações no NotebookLM",
    instructions=(
        "Gera slides no NotebookLM. Chame gerar_apresentacao e depois acompanhar_apresentacao, repetindo até "
        "a situação ser 'pronta'. Os arquivos vão para a conta Google da pessoa: envie só os que ela indicou. "
        "Se gerar_apresentacao falhar depois de criar o caderno, tente de novo com o caderno informado no erro."
    ),
)


def abrir():
    """Ponto único de conexão; os testes trocam por um NotebookLM simulado."""
    return NotebookLMClient.from_storage()


def explicar(erro: Exception) -> str:
    if isinstance(erro, (AuthError, HeadlessReauthError, FileNotFoundError)) or "login" in str(erro).lower():
        return f"O login do Google falta ou venceu. Rode no terminal e entre na conta: {LOGIN}"
    if isinstance(erro, RateLimitError):
        return "O NotebookLM recusou por limite de uso da conta. Espere a renovação da cota e tente de novo."
    return f"O NotebookLM respondeu com erro: {erro}"


@asynccontextmanager
async def conexao(contexto: str = ""):
    try:
        async with abrir() as cliente:
            yield cliente
    except ToolError as erro:
        raise ToolError(f"{erro}{contexto}") from None
    except (NotebookLMError, FileNotFoundError, ValueError) as erro:
        raise ToolError(explicar(erro) + contexto) from erro


def conferir(arquivos: list[str]) -> list[Path]:
    prontos = []
    for nome in arquivos:
        caminho = Path(nome).expanduser().resolve()
        if not caminho.is_file():
            raise ToolError(f"Arquivo não encontrado: {nome}")
        if caminho.suffix.lower() not in TIPOS:
            raise ToolError(f"Tipo não aceito: {caminho.name}. Aceitos: {', '.join(sorted(TIPOS))}.")
        prontos.append(caminho)
    return prontos


def livre(pasta: Path, nome: str, final: str) -> Path:
    base = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", nome).strip(" .")[:80] or "apresentacao"
    destino, n = pasta / f"{base}{final}", 2
    while destino.exists():
        destino, n = pasta / f"{base} ({n}){final}", n + 1
    return destino


@mcp.tool(annotations={"readOnlyHint": True})
async def listar_cadernos() -> list[dict[str, str]]:
    """Lista os cadernos da conta. Serve também para conferir se o login funciona."""
    async with conexao() as c:
        return [{"caderno": n.id, "titulo": n.title} for n in await c.notebooks.list()]


@mcp.tool
async def gerar_apresentacao(
    titulo: Annotated[str, Field(min_length=1, description="Título do caderno e do arquivo")],
    arquivos: Annotated[list[str], Field(description="Caminhos completos no computador")] = [],
    links: Annotated[list[str], Field(description="Páginas ou vídeos do YouTube")] = [],
    texto: Annotated[str, Field(description="Texto usado como fonte")] = "",
    instrucoes: Annotated[str, Field(description="Público, objetivo, estilo, o que destacar")] = "",
    formato: Annotated[Literal["detalhado", "apresentador"], Field(description="detalhado: para ler; apresentador: para falar por cima")] = "detalhado",
    tamanho: Literal["padrao", "curto"] = "padrao",
    idioma: str = "pt_BR",
    caderno: Annotated[str, Field(description="Caderno existente; sem ele, cria um novo")] = "",
) -> dict[str, Any]:
    """Envia as fontes ao NotebookLM e começa a gerar os slides. Volta logo; use acompanhar_apresentacao em seguida."""
    caminhos = conferir(arquivos)
    if any(not re.match(r"https?://", link) for link in links):
        raise ToolError("Cada link precisa começar por http:// ou https://.")
    if not (caminhos or links or texto.strip() or caderno):
        raise ToolError("Informe ao menos um arquivo, link ou texto, ou um caderno que já tenha fontes.")
    async with conexao() as c:
        onde = caderno or (await c.notebooks.create(titulo)).id
    async with conexao(f" O caderno {onde} já existe: para tentar de novo, informe-o e mande só as fontes que faltam.") as c:
        fontes = [await c.sources.add_file(onde, p) for p in caminhos]
        fontes += [await c.sources.add_url(onde, link) for link in links]
        if texto.strip():
            fontes.append(await c.sources.add_text(onde, titulo, texto))
        falhas = []
        if fontes:
            nomes = [p.name for p in caminhos] + links + ["texto"] * bool(texto.strip())
            lidas = await c.sources.wait_all_until_ready(onde, [f.id for f in fontes], timeout=120)
            falhas = [nome for nome, r in zip(nomes, lidas) if isinstance(r, Exception)]
        if falhas:  # slides sem uma das fontes enganariam quem pediu
            raise ToolError(f"O NotebookLM não leu: {', '.join(falhas)}. Os slides não foram pedidos.")
        pedido = await c.artifacts.generate_slide_deck(
            onde, language=idioma, instructions=instrucoes or None,
            slide_format=FORMATOS[formato], slide_length=TAMANHOS[tamanho],
        )
        if pedido.is_failed:
            raise ToolError(f"O NotebookLM recusou o pedido: {pedido.error or 'sem motivo informado'}.")
    return {"situacao": "gerando", "caderno": onde, "apresentacao": pedido.task_id, "titulo": titulo}


@mcp.tool
async def acompanhar_apresentacao(
    caderno: str,
    apresentacao: str,
    titulo: str = "apresentacao",
    pasta: Annotated[str, Field(description="Onde gravar os arquivos")] = "~/Downloads",
) -> dict[str, Any]:
    """Espera até 45 segundos. Se ficou pronta, baixa o .pptx e o .pdf; se não, diga à pessoa e chame de novo."""
    async with conexao() as c:
        try:
            s = await c.artifacts.wait_for_completion(caderno, apresentacao, timeout=ESPERA)
        except TimeoutError:
            return {"situacao": "gerando", "caderno": caderno, "apresentacao": apresentacao}
        if not s.is_complete:
            raise ToolError(f"A geração falhou: {s.error or s.status}.")
        destino = Path(pasta).expanduser().resolve()
        destino.mkdir(parents=True, exist_ok=True)
        saida = {}
        for tipo in ("pptx", "pdf"):
            caminho = livre(destino, titulo, f".{tipo}")
            saida[tipo] = await c.artifacts.download_slide_deck(caderno, str(caminho), apresentacao, tipo)
        return {"situacao": "pronta", **saida}


@mcp.tool
async def refazer_slide(
    caderno: str,
    apresentacao: str,
    slide: Annotated[int, Field(ge=1, description="Número do slide, a partir de 1")],
    pedido: Annotated[str, Field(min_length=1, description="O que mudar")],
) -> dict[str, Any]:
    """Pede ao NotebookLM que refaça um slide. Acompanhe a apresentação devolvida, que pode ter outro código."""
    async with conexao() as c:
        s = await c.artifacts.revise_slide(caderno, apresentacao, slide - 1, pedido)
        if s.is_failed:
            raise ToolError(f"O NotebookLM recusou: {s.error or 'sem motivo informado'}.")
        return {"situacao": "gerando", "caderno": caderno, "apresentacao": s.task_id}


def avisar(**dados: Any) -> None:
    print(json.dumps(dados, ensure_ascii=False), flush=True)


async def atender(pedido: dict[str, Any]) -> int:
    """Pedido do botão do Apresentador: gera, espera e baixa. Cada linha da saída é um aviso em JSON para a tela."""
    try:
        avisar(etapa="Enviando o material ao NotebookLM")
        pasta = pedido.pop("pasta", "~/Downloads")
        feito = await gerar_apresentacao(**pedido)
        chaves = {k: feito[k] for k in ("caderno", "apresentacao", "titulo")}
        avisar(etapa="O NotebookLM está montando os slides", caderno=feito["caderno"])
        for _ in range(VOLTAS):
            r = await acompanhar_apresentacao(**chaves, pasta=pasta)
            if r["situacao"] == "pronta":
                avisar(pronta={"pptx": r["pptx"], "pdf": r["pdf"]}, caderno=feito["caderno"])
                return 0
        raise ToolError("O NotebookLM ainda não terminou. O caderno continua lá: abra o NotebookLM para ver os slides quando ficarem prontos.")
    except ToolError as erro:
        avisar(erro=str(erro), login=LOGIN in str(erro))
    except Exception as erro:  # a tela precisa de uma frase, não de uma pilha
        avisar(erro=explicar(erro), login=False)
    return 1


if __name__ == "__main__":
    if sys.argv[1:2] == ["--pedido"]:
        sys.exit(asyncio.run(atender(json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))))
    mcp.run(show_banner=False)
