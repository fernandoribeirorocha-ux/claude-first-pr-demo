#!/usr/bin/env python3
"""Impede que dado pessoal entre neste repositório público.

Modos:
  (sem argumento)  hook PreToolUse: lê o JSON da ferramenta em stdin.
  --arquivos A B   verifica arquivos (usado no CI).
O valor encontrado nunca é impresso; só o tipo e a linha.
"""
import json
import os
import re
import subprocess
import sys

EMAIL = re.compile(r"[\w.+-]+@([\w-]+(?:\.[\w-]+)+)")
DOMINIOS_LIVRES = {"example.com", "example.org", "exemplo.com", "exemplo.com.br",
                   "anthropic.com", "users.noreply.github.com", "github.com"}
NUM = r"(?<![\w.-]){}(?![\w-])"
CPF = re.compile(NUM.format(r"\d{3}\.?\d{3}\.?\d{3}-?\d{2}"))
CNPJ = re.compile(NUM.format(r"\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}"))
NIT = re.compile(NUM.format(r"\d{3}\.?\d{5}\.?\d{2}-?\d"))


def _digitos(texto):
    return [int(c) for c in texto if c.isdigit()]


def _dv(nums, pesos):
    resto = sum(n * p for n, p in zip(nums, pesos)) % 11
    return 0 if resto < 2 else 11 - resto


def cpf_valido(texto):
    d = _digitos(texto)
    return (len(set(d)) > 1 and d[9] == _dv(d, range(10, 1, -1))
            and d[10] == _dv(d, range(11, 1, -1)))


def cnpj_valido(texto):
    d = _digitos(texto)
    p = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    return len(set(d)) > 1 and d[12] == _dv(d, p) and d[13] == _dv(d, [6] + p)


def nit_valido(texto):
    d = _digitos(texto)
    return len(set(d)) > 1 and d[10] == _dv(d, [3, 2, 9, 8, 7, 6, 5, 4, 3, 2])


def achados(texto):
    saida = []
    for n, linha in enumerate(texto.splitlines(), 1):
        if any(m.group(1).lower() not in DOMINIOS_LIVRES for m in EMAIL.finditer(linha)):
            saida.append((n, "e-mail"))
        for nome, padrao, valida in (("CPF", CPF, cpf_valido), ("CNPJ", CNPJ, cnpj_valido),
                                     ("NIT/PIS", NIT, nit_valido)):
            if any(valida(m.group()) for m in padrao.finditer(linha)):
                saida.append((n, nome))
    return saida


def negar(motivo):
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny",
        "permissionDecisionReason": motivo}}, ensure_ascii=False))


def hook():
    try:
        dados = json.load(sys.stdin)
        entrada = dados.get("tool_input", {})
        raiz = os.path.realpath(os.environ.get("CLAUDE_PROJECT_DIR") or dados.get("cwd") or ".")
        if dados.get("tool_name") == "Bash":
            if not re.search(r"\bgit\b.*\b(commit|push)\b", entrada.get("command", ""), re.S):
                return
            # Inclui o que ainda não foi preparado: "git add && git commit" vem num só comando.
            def git(*args):
                return subprocess.run(["git", "-C", raiz, *args], capture_output=True,
                                      text=True, errors="replace", check=True).stdout
            diff = git("diff", "HEAD", "--unified=0")
            texto = "\n".join(l[1:] for l in diff.splitlines()
                              if l.startswith("+") and not l.startswith("+++"))
            for nome in git("ls-files", "--others", "--exclude-standard", "-z").split("\0"):
                if nome:
                    with open(os.path.join(raiz, nome), errors="replace") as f:
                        texto += "\n" + f.read()
            onde = "alterações do repositório"
        else:
            caminho = os.path.realpath(os.path.join(raiz, entrada.get("file_path", "")))
            if os.path.commonpath([raiz, caminho]) != raiz:
                return  # fora do repositório público
            texto = entrada.get("content") or entrada.get("new_string") or ""
            onde = os.path.relpath(caminho, raiz)
    except Exception as erro:
        negar(f"guarda_dados não conseguiu verificar a operação ({type(erro).__name__}).")
        return
    tipos = sorted({t for _, t in achados(texto)})
    if tipos:
        negar(f"Repositório público: {', '.join(tipos)} em {onde}. "
              "Troque por dado fictício (domínio example.com) ou grave fora do repositório.")


def arquivos(nomes):
    falhou = False
    for nome in nomes:
        with open(nome, errors="replace") as f:
            for linha, tipo in achados(f.read()):
                print(f"{nome}:{linha}: {tipo}")
                falhou = True
    return int(falhou)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--arquivos"]:
        sys.exit(arquivos(sys.argv[2:]))
    hook()
