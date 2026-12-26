import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

RAIZ = pathlib.Path(__file__).resolve().parent.parent
HOOK = RAIZ / ".claude/hooks/guarda_dados.py"
sys.path[:0] = [str(HOOK.parent), str(RAIZ / "scripts")]
import guarda_dados as g  # noqa: E402
import validar_agentes as v  # noqa: E402

# Montados em partes para que este próprio arquivo passe na verificação.
CPF = "529.982." + "247-25"
CNPJ = "11.222.333/" + "0001-81"
NIT = "120.12345.67-" + str(g._dv([1, 2, 0, 1, 2, 3, 4, 5, 6, 7], [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
EMAIL = "pessoa@" + "empresa.com.br"


class Guarda(unittest.TestCase):
    def rodar(self, ferramenta, entrada, raiz, bruto=None):
        r = subprocess.run([sys.executable, HOOK], text=True, capture_output=True,
                           input=bruto or json.dumps({"tool_name": ferramenta, "tool_input": entrada}),
                           env={**os.environ, "CLAUDE_PROJECT_DIR": str(raiz)}, check=True)
        return json.loads(r.stdout)["hookSpecificOutput"] if r.stdout else None

    def test_detecta(self):
        for valor, tipo in ((CPF, "CPF"), (CNPJ, "CNPJ"), (NIT, "NIT/PIS"), (EMAIL, "e-mail")):
            self.assertIn((1, tipo), g.achados(f"dado {valor}."), tipo)

    def test_nao_confunde(self):
        for texto in ("CFOP 6.102 e NCM 8471.30.12", "123.456.789-00", "000.000.000-00",
                      "contato@example.com", "sessão tdpur4100m000", "EC 103/2019, 13/11/2019"):
            self.assertEqual(g.achados(texto), [], texto)

    def test_write(self):
        with tempfile.TemporaryDirectory() as d:
            r = self.rodar("Write", {"file_path": d + "/a.md", "content": CPF}, d)
            self.assertEqual(r["permissionDecision"], "deny")
            self.assertNotIn(CPF, r["permissionDecisionReason"])
            self.assertIsNone(self.rodar("Write", {"file_path": d + "/a.md", "content": "ok"}, d))
            self.assertIsNone(self.rodar("Write", {"file_path": "/fora/a.md", "content": CPF}, d))
            self.assertIsNotNone(self.rodar("Edit", {"file_path": d + "/a", "new_string": EMAIL}, d))

    def test_entrada_invalida_bloqueia(self):
        self.assertEqual(self.rodar("", {}, ".", bruto="{")["permissionDecision"], "deny")

    def test_commit(self):
        with tempfile.TemporaryDirectory() as d:
            def git(*a):
                subprocess.run(["git", "-C", d, "-c", "user.name=t", "-c", "user.email=t@example.com",
                                "-c", "commit.gpgsign=false", *a], check=True, capture_output=True)
            git("init")
            git("commit", "--allow-empty", "-m", "x")
            cmd = {"command": "git add -A && git commit -m y"}
            self.assertIsNone(self.rodar("Bash", cmd, d))
            pathlib.Path(d, "novo.txt").write_text(CPF)
            self.assertIsNotNone(self.rodar("Bash", cmd, d))
            self.assertIsNone(self.rodar("Bash", {"command": "ls"}, d))


class Agentes(unittest.TestCase):
    def test_validos(self):
        self.assertEqual(v.validar()[0], [])

    def test_validador_reprova(self):
        with tempfile.TemporaryDirectory() as d:
            raiz = pathlib.Path(d)
            (raiz / ".claude/agents").mkdir(parents=True)
            (raiz / ".claude/skills/equipe").mkdir(parents=True)
            (raiz / ".claude/skills/equipe/SKILL.md").write_text("---\nname: equipe\n---\n")
            (raiz / ".claude/agents/ruim.md").write_text(
                "---\nname: outro\ndescription: x\ntools: Read, mcp__Gmail__send_message\n---\ncurto")
            erros = "\n".join(v.validar(raiz)[0])
            for trecho in ("name deve", "quando usar", "não autorizada", "curtas", "sem rota"):
                self.assertIn(trecho, erros)


if __name__ == "__main__":
    unittest.main()
