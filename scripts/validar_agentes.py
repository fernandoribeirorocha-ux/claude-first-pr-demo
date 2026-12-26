#!/usr/bin/env python3
"""Confere os agentes e a skill /equipe: frontmatter, nomes, permissões e referências."""
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
NATIVAS = {"Read", "Grep", "Glob", "Write", "Edit", "Bash", "WebSearch", "WebFetch", "Skill"}
# Conectores liberados: somente leitura. Nenhum agente envia, publica ou apaga.
CONECTORES = {"mcp__Consensus__search", "mcp__PubMed__search_articles",
              "mcp__PubMed__get_article_metadata"}


def frontmatter(caminho):
    partes = caminho.read_text(encoding="utf-8").split("---\n", 2)
    if len(partes) < 3 or partes[0]:
        return None, ""
    campos = dict(l.split(": ", 1) for l in partes[1].splitlines() if ": " in l)
    return campos, partes[2]


def validar(raiz=RAIZ):
    erros, nomes = [], set()
    for arq in sorted((raiz / ".claude/agents").glob("*.md")):
        campos, corpo = frontmatter(arq)
        if campos is None:
            erros.append(f"{arq.name}: frontmatter ausente ou malformado")
            continue
        nome = campos.get("name", "")
        nomes.add(nome)
        if nome != arq.stem or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", nome):
            erros.append(f"{arq.name}: name deve ser igual ao arquivo, em minúsculas e hífens")
        if "Use " not in campos.get("description", ""):
            erros.append(f"{arq.name}: description precisa dizer quando usar ('Use ...')")
        if ": " in campos.get("description", ""):
            erros.append(f"{arq.name}: ': ' na description quebra o YAML; use hífen")
        ferramentas = {t.strip() for t in campos.get("tools", "").split(",") if t.strip()}
        if not ferramentas:
            erros.append(f"{arq.name}: declare tools; sem isso o agente herda todos os conectores")
        for t in sorted(ferramentas - NATIVAS - CONECTORES):
            erros.append(f"{arq.name}: ferramenta não autorizada: {t}")
        if len(corpo.strip()) < 300:
            erros.append(f"{arq.name}: instruções curtas demais")
    _, equipe = frontmatter(raiz / ".claude/skills/equipe/SKILL.md")
    roteados = set(re.findall(r"^\|[^|]+\| `([a-z-]+)` \|$", equipe, re.M))
    for n in sorted(nomes - roteados):
        erros.append(f"equipe: agente sem rota: {n}")
    for n in sorted(roteados - nomes):
        erros.append(f"equipe: rota para agente inexistente: {n}")
    return erros, nomes


if __name__ == "__main__":
    problemas, encontrados = validar()
    print("\n".join(problemas) or f"OK: {len(encontrados)} agentes válidos e roteados")
    sys.exit(bool(problemas))
