# /// script
# requires-python = ">=3.10"
# dependencies = ["notebooklm-py[browser]==0.8.7", "fastmcp==4.1.2"]
# ///
"""Instala o MCP do NotebookLM no Claude Desktop: baixa o servidor, confere o login e acrescenta a configuração.

Guarda uma cópia da configuração anterior e mantém os outros MCPs.
"""
import asyncio
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ORIGEM = "https://raw.githubusercontent.com/fernandoribeirorocha-ux/claude-first-pr-demo/claude/fervent-archimedes-8apfi9/mcp-notebooklm/servidor.py"
SERVIDOR = Path.home() / ".notebooklm-slides" / "servidor.py"


def pasta_do_claude() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Claude"
    if sys.platform == "win32":
        return Path(os.environ["APPDATA"]) / "Claude"
    return Path.home() / ".config/Claude"


def configurar(arquivo: Path, uv: str, servidor: Path) -> None:
    texto = arquivo.read_text(encoding="utf-8") if arquivo.exists() else ""
    try:
        dados = json.loads(texto) if texto.strip() else {}
        if not isinstance(dados, dict) or not isinstance(dados.setdefault("mcpServers", {}), dict):
            raise ValueError("formato inesperado")
    except ValueError as erro:
        sys.exit(f"A configuração do Claude tem um erro, e não mexi nela: {arquivo}\n{erro}")
    # Caminho completo do uv: programa aberto pelo ícone não enxerga o PATH do Terminal.
    dados["mcpServers"]["notebooklm-slides"] = {"command": uv, "args": ["run", "--script", str(servidor)]}
    if texto:
        copia = arquivo.with_name(f"{arquivo.stem}.antes-{time.strftime('%Y%m%d-%H%M%S')}.json")
        shutil.copy2(arquivo, copia)
        print(f"Cópia da configuração anterior: {copia}")
    novo = arquivo.with_suffix(".novo")
    novo.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    novo.replace(arquivo)


async def cadernos(servidor: Path) -> int:
    from fastmcp import Client
    espec = importlib.util.spec_from_file_location("servidor", servidor)
    modulo = importlib.util.module_from_spec(espec)
    espec.loader.exec_module(modulo)
    async with Client(modulo.mcp) as c:
        return len((await c.call_tool("listar_cadernos")).data)


def main() -> None:
    uv = os.environ.get("UV") or shutil.which("uv")
    if not uv:
        sys.exit("Não encontrei o uv. Instale em https://docs.astral.sh/uv/ e rode de novo.")
    claude = pasta_do_claude()
    if not claude.is_dir():
        sys.exit(f"Não encontrei o Claude Desktop ({claude}). Instale em https://claude.com/download, abra uma vez e rode de novo.")
    SERVIDOR.parent.mkdir(exist_ok=True)
    subprocess.run(["curl", "-fsSL", "-o", str(SERVIDOR), ORIGEM], check=True)
    print("1. Servidor baixado.")
    try:
        print(f"2. Login conferido: {asyncio.run(cadernos(SERVIDOR))} caderno(s) na sua conta.")
    except Exception as erro:
        sys.exit(f"2. O NotebookLM não respondeu, e não mexi no Claude.\n{erro}")
    subprocess.run([uv, "sync", "--script", str(SERVIDOR), "--quiet"], check=True)  # para o Claude não esperar o download
    configurar(claude / "claude_desktop_config.json", uv, SERVIDOR)
    print("3. Claude Desktop configurado.\n\nPronto. Feche o Claude com Cmd+Q (no Windows, Sair) e abra de novo.")


if __name__ == "__main__":
    main()
