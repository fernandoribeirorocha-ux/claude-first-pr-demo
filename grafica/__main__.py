"""Uso: python -m grafica abrir | parar | servir | usuario LOGIN PAPEL | rotina"""
import argparse
import getpass
import sys

from . import db
from .config import carregar


def main() -> None:
    ap = argparse.ArgumentParser(prog="grafica")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("servir", help="inicia o painel")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--porta", type=int, default=8000)
    us = sub.add_parser("usuario", help="cria usuário ou troca a senha")
    us.add_argument("login")
    us.add_argument("papel")
    sub.add_parser("rotina", help="lembretes, cobrança e reposição; agende uma vez ao dia")
    ab = sub.add_parser("abrir", help="programa instalado: inicia e abre o navegador")
    ab.add_argument("--silencioso", action="store_true", help="não abre o navegador")
    sub.add_parser("parar", help="encerra o programa instalado")
    a = ap.parse_args()
    if a.cmd in ("abrir", "parar"):
        from . import local
        local.parar() if a.cmd == "parar" else local.abrir(not a.silencioso)
        return
    cfg = carregar()
    cfg.validar()
    if a.cmd == "servir":
        import uvicorn

        from .web import criar_app
        uvicorn.run(criar_app(cfg), host=a.host, port=a.porta)
        return
    db.iniciar(cfg.banco)
    if a.cmd == "rotina":
        from .rotina import executar
        print(executar(cfg))
        return
    from .web import PAPEIS, cifrar
    if a.papel not in PAPEIS:
        sys.exit("Papéis aceitos: " + ", ".join(PAPEIS))
    senha = getpass.getpass("Senha (mínimo de 10 caracteres): ") if sys.stdin.isatty() \
        else sys.stdin.readline().strip()
    if len(senha) < 10:
        sys.exit("Senha curta demais.")
    with db.transacao(cfg.banco) as con:
        con.execute("INSERT INTO usuarios(login,papel,senha) VALUES(?,?,?) ON CONFLICT(login) "
                    "DO UPDATE SET papel=excluded.papel, senha=excluded.senha",
                    (a.login.lower(), a.papel, cifrar(senha)))
    print(f"Usuário {a.login.lower()} gravado como {a.papel}.")


if __name__ == "__main__":
    main()
