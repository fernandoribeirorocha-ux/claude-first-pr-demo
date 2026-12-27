"""Testa o MCP pelo protocolo, com um NotebookLM simulado. Rode: uv run --with notebooklm-py==0.8.7 --with fastmcp==4.1.2 teste_servidor.py"""
import asyncio
import os
import sys
import tempfile
import unittest
from contextlib import asynccontextmanager
from pathlib import Path
from types import SimpleNamespace as N

from fastmcp import Client
from fastmcp.client.transports import StdioTransport
from fastmcp.exceptions import ToolError
from notebooklm.exceptions import RateLimitError
from notebooklm.types import GenerationStatus

import servidor


class Falso:
    """Guarda as chamadas; os nomes dos parâmetros são conferidos contra a biblioteca real em test_assinaturas."""
    def __init__(self, espera=0, ilegivel=False, limite=False):
        self.feito, self.espera, self.ilegivel, self.limite = [], espera, ilegivel, limite
        self.notebooks = self.sources = self.artifacts = self

    async def list(self): return [N(id="c1", title="Freud")]
    async def create(self, title): self.feito.append(("criar", title)); return N(id="novo")
    async def add_file(self, notebook_id, file_path): self.feito.append(("arquivo", notebook_id, file_path.name)); return N(id="f")
    async def add_url(self, notebook_id, url): self.feito.append(("link", url)); return N(id="l")
    async def add_text(self, notebook_id, title, content): self.feito.append(("texto", content)); return N(id="t")
    async def wait_all_until_ready(self, notebook_id, source_ids, timeout): return [ValueError("x") if self.ilegivel else N() for _ in source_ids]

    async def generate_slide_deck(self, notebook_id, language, instructions, slide_format, slide_length):
        if self.limite: raise RateLimitError("cota")
        self.feito.append(("gerar", notebook_id, language, instructions, slide_format.name, slide_length.name))
        return GenerationStatus(task_id="s1", status="pending")

    async def wait_for_completion(self, notebook_id, task_id, timeout):
        if self.espera: self.espera -= 1; raise TimeoutError
        return GenerationStatus(task_id=task_id, status="completed")

    async def download_slide_deck(self, notebook_id, output_path, artifact_id, output_format):
        Path(output_path).write_text(output_format); return output_path

    async def revise_slide(self, notebook_id, artifact_id, slide_index, prompt):
        self.feito.append(("refazer", slide_index)); return GenerationStatus(task_id="s2", status="pending")


def ligar(falso):
    @asynccontextmanager
    async def abrir(): yield falso
    servidor.abrir = abrir


async def chamar(nome, **dados):
    async with Client(servidor.mcp) as c:
        return (await c.call_tool(nome, dados)).data


class Teste(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.original = servidor.abrir
        self.pasta = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.aula = self.pasta / "aula.docx"
        self.aula.write_text("x")

    def tearDown(self): servidor.abrir = self.original

    async def test_pedido_do_apresentador(self):
        avisos = []
        self.addCleanup(setattr, servidor, "avisar", servidor.avisar)
        servidor.avisar = lambda **d: avisos.append(d)
        ligar(Falso(espera=2))
        pedido = dict(titulo="Luto", arquivos=[str(self.aula)], instrucoes="Para alunos", formato="detalhado", pasta=str(self.pasta))
        self.assertEqual(await servidor.atender(dict(pedido)), 0)
        self.assertEqual(Path(avisos[-1]["pronta"]["pptx"]).read_text(), "pptx")
        self.assertEqual([a["etapa"] for a in avisos[:-1]], ["Enviando o material ao NotebookLM", "O NotebookLM está montando os slides"])
        @asynccontextmanager
        async def vencido():
            raise FileNotFoundError("storage_state.json")
            yield
        servidor.abrir = vencido
        self.assertEqual(await servidor.atender(dict(pedido)), 1)
        self.assertTrue(avisos[-1]["login"])
        ligar(Falso(limite=True))
        self.assertEqual(await servidor.atender(dict(pedido)), 1)
        self.assertIn("limite", avisos[-1]["erro"])
        self.assertFalse(avisos[-1]["login"])

    async def test_do_arquivo_ao_pptx(self):
        falso = Falso(espera=1)
        ligar(falso)
        r = await chamar("gerar_apresentacao", titulo="Luto: parte 1", arquivos=[str(self.aula)], instrucoes="Para alunos", formato="apresentador", tamanho="curto")
        self.assertEqual(falso.feito, [("criar", "Luto: parte 1"), ("arquivo", "novo", "aula.docx"), ("gerar", "novo", "pt_BR", "Para alunos", "PRESENTER_SLIDES", "SHORT")])
        pedido = dict(caderno=r["caderno"], apresentacao=r["apresentacao"], titulo="Luto: parte 1", pasta=str(self.pasta))
        self.assertEqual((await chamar("acompanhar_apresentacao", **pedido))["situacao"], "gerando")
        pronta = await chamar("acompanhar_apresentacao", **pedido)
        self.assertEqual(Path(pronta["pptx"]).read_text(), "pptx")
        self.assertEqual(Path(pronta["pdf"]).read_text(), "pdf")
        outra = await chamar("acompanhar_apresentacao", **pedido)
        self.assertNotEqual(outra["pptx"], pronta["pptx"])  # nunca sobrescreve

    async def test_recusas_antes_de_enviar(self):
        falso = Falso()
        ligar(falso)
        chave = self.pasta / "id_rsa"
        chave.write_text("segredo")
        for dados in (dict(arquivos=[str(chave)]), dict(arquivos=["/nao/existe.pdf"]), dict(links=["file:///etc/passwd"]), dict()):
            with self.assertRaises(ToolError): await chamar("gerar_apresentacao", titulo="x", **dados)
        self.assertEqual(falso.feito, [])

    async def test_fonte_ilegivel_nao_vira_slide(self):
        falso = Falso(ilegivel=True)
        ligar(falso)
        with self.assertRaisesRegex(ToolError, "não leu: aula.docx.*caderno novo já existe"): await chamar("gerar_apresentacao", titulo="x", arquivos=[str(self.aula)])
        self.assertNotIn("gerar", [f[0] for f in falso.feito])

    async def test_limite_de_uso(self):
        ligar(Falso(limite=True))
        with self.assertRaisesRegex(ToolError, "limite de uso.*caderno c1"): await chamar("gerar_apresentacao", titulo="x", caderno="c1")

    async def test_refazer_conta_a_partir_de_um(self):
        falso = Falso()
        ligar(falso)
        self.assertEqual((await chamar("refazer_slide", caderno="c1", apresentacao="s1", slide=3, pedido="Menos texto"))["apresentacao"], "s2")
        self.assertEqual(falso.feito, [("refazer", 2)])

    async def test_assinaturas(self):
        """O simulado só vale se a biblioteca real aceitar os mesmos parâmetros."""
        import inspect
        from notebooklm._artifacts import ArtifactsAPI
        from notebooklm._notebooks import NotebooksAPI
        from notebooklm._sources import SourcesAPI
        for api, nomes in ((NotebooksAPI, ["list", "create"]), (SourcesAPI, ["add_file", "add_url", "add_text", "wait_all_until_ready"]),
                           (ArtifactsAPI, ["generate_slide_deck", "wait_for_completion", "download_slide_deck", "revise_slide"])):
            for nome in nomes:
                real = list(inspect.signature(getattr(api, nome)).parameters)
                falso = list(inspect.signature(getattr(Falso, nome)).parameters)
                self.assertLessEqual(set(falso), set(real), nome)
                if nome != "generate_slide_deck": self.assertEqual(falso[:3], real[:3], nome)

    async def test_processo_real_sem_login(self):
        """Sobe o servidor como o Claude faz, com a biblioteca real e sem conta."""
        env = {**os.environ, "NOTEBOOKLM_HOME": str(self.pasta), "HOME": str(self.pasta)}
        async with Client(StdioTransport(sys.executable, [str(Path(servidor.__file__))], env=env)) as c:
            self.assertEqual({t.name for t in await c.list_tools()}, {"listar_cadernos", "gerar_apresentacao", "acompanhar_apresentacao", "refazer_slide"})
            with self.assertRaisesRegex(ToolError, "notebooklm login"): await c.call_tool("listar_cadernos")


class Instalador(unittest.TestCase):
    def test_configuracao(self):
        import json
        import instalar
        with tempfile.TemporaryDirectory() as d:
            arquivo = Path(d) / "claude_desktop_config.json"
            antes = {"preferences": {"tema": "é"}, "mcpServers": {"outro": {"command": "x"}}}
            arquivo.write_text(json.dumps(antes), encoding="utf-8")
            instalar.configurar(arquivo, "/bin/uv", Path("/a b/servidor.py"))
            depois = json.loads(arquivo.read_text(encoding="utf-8"))
            self.assertEqual(depois["mcpServers"].pop("notebooklm-slides"), {"command": "/bin/uv", "args": ["run", "--script", str(Path("/a b/servidor.py"))]})
            self.assertEqual(depois, antes)
            self.assertEqual(len(list(Path(d).glob("*.antes-*.json"))), 1)
            arquivo.write_text("{quebrado", encoding="utf-8")
            with self.assertRaises(SystemExit): instalar.configurar(arquivo, "/bin/uv", Path("/s.py"))
            self.assertEqual(arquivo.read_text(encoding="utf-8"), "{quebrado")


if __name__ == "__main__":
    unittest.main()
