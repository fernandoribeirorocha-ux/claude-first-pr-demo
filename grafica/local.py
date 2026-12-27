"""Programa instalado no computador da gráfica: inicia o painel sem terminal.

Mantém um único servidor, abre o navegador e cuida da rotina diária e do backup.
"""
import json
import logging
import os
import secrets
import socket
import sqlite3
import sys
import threading
import time
import webbrowser
from datetime import datetime
from pathlib import Path

import httpx

from . import db, rotina
from .config import Config, carregar

log = logging.getLogger("grafica.local")
PORTAS = range(8765, 8775)
COPIAS = 14


def pasta() -> Path:
    if os.environ.get("GRAFICA_DADOS"):
        return Path(os.environ["GRAFICA_DADOS"])
    base = os.environ.get("LOCALAPPDATA")
    return (Path(base) if base else Path.home() / ".local" / "share") / "GraficaWhatsApp"


def _pedir(metodo: str, url: str, **kw) -> str:
    try:
        # trust_env=False: um proxy do Windows não pode desviar o endereço local.
        r = httpx.request(metodo, url, timeout=3, trust_env=False, **kw)
        return r.text if r.status_code == 200 else ""
    except (httpx.HTTPError, OSError):
        return ""


def _ativo(dados: Path) -> dict | None:
    try:
        info = json.loads((dados / "execucao.json").read_text())
    except (OSError, ValueError):
        return None
    ok = _pedir("GET", f"http://127.0.0.1:{info['porta']}/saude") == "grafica-ok"
    return info if ok else None


def endereco_rede() -> str:
    """IP deste computador na rede local. Não envia nenhum pacote."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return ""


def _soquete(rede: bool, anterior: int | None = None) -> socket.socket:
    """Reserva a porta. Ao reiniciar, insiste na anterior para o endereço não mudar."""
    if anterior:
        for _ in range(20):
            try:
                return _reservar(anterior, rede)
            except OSError:
                time.sleep(0.5)
    for porta in PORTAS:
        try:
            return _reservar(porta, rede)
        except OSError:
            continue
    raise RuntimeError("Nenhuma porta livre entre 8765 e 8774.")


def _reservar(porta: int, rede: bool) -> socket.socket:
    s = socket.socket()
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE if sys.platform == "win32"
                     else socket.SO_REUSEADDR, 1)
        s.bind(("0.0.0.0" if rede else "127.0.0.1", porta))
        return s
    except OSError:
        s.close()
        raise


def copiar(cfg: Config) -> Path:
    """Cópia diária do banco; guarda as mais recentes."""
    destino = cfg.dados / "copias"
    destino.mkdir(exist_ok=True)
    arq = destino / f"grafica-{db.hoje().isoformat()}.db"
    if not arq.exists():
        parcial = arq.with_suffix(".parcial")
        parcial.unlink(missing_ok=True)
        origem, copia = db.conectar(cfg.banco), sqlite3.connect(parcial)
        origem.backup(copia)
        copia.close()
        origem.close()
        parcial.replace(arq)
        for velha in sorted(destino.glob("grafica-*.db"))[:-COPIAS]:
            velha.unlink()
    return arq


def _diario(cfg: Config, fim: threading.Event) -> None:
    feito = None
    while not fim.is_set():
        try:
            copiar(cfg)
            agora = datetime.now(db.FUSO)
            con = db.conectar(cfg.banco)
            util = db.eh_util(agora.date(), db.folgas(con))
            con.close()
            # Mensagens a clientes só em dia útil e a partir das 9h.
            if feito != agora.date() and util and 9 <= agora.hour < 18:
                log.info("Rotina diária: %s", rotina.executar(cfg))
                feito = agora.date()
        except Exception:
            log.exception("Falha na rotina diária")
        fim.wait(1800)


def _avisar(texto: str) -> None:
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, texto, "Gráfica", 0x10)


def abrir(navegador: bool = True) -> None:
    dados = pasta()
    dados.mkdir(parents=True, exist_ok=True)
    os.environ["GRAFICA_DADOS"] = str(dados)
    ativo = _ativo(dados)
    if ativo:
        if navegador:
            webbrowser.open(f"http://127.0.0.1:{ativo['porta']}/")
        return
    registro = dados / "programa.log"
    if registro.exists() and registro.stat().st_size > 5_000_000:
        registro.replace(dados / "programa.anterior.log")
    # Sem terminal (pythonw), stdout e stderr não existem.
    saida = open(registro, "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr = saida
    logging.basicConfig(stream=saida, level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    try:
        porta = None
        while True:
            porta, reiniciar = _servir(dados, navegador and porta is None, porta)
            if not reiniciar:
                break
    except (Exception, SystemExit) as e:
        log.exception("O programa não iniciou")
        if navegador:
            _avisar(f"O programa não iniciou: {e}\n\nDetalhes em {registro}")
        sys.exit(1)


def _servir(dados: Path, navegador: bool, anterior: int | None) -> tuple[int, bool]:
    import uvicorn
    from fastapi import HTTPException, Request

    from .web import criar_app
    cfg = carregar(dados / "configuracao.env")
    cfg.local = True
    app = criar_app(cfg)
    chave = secrets.token_hex(16)
    soquete = _soquete(cfg.rede, anterior)
    porta = soquete.getsockname()[1]
    servidor = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False,
                                             timeout_graceful_shutdown=5))

    @app.post("/interno/parar")
    def encerrar(req: Request):
        if not secrets.compare_digest(req.headers.get("x-chave", "").encode(), chave.encode()):
            raise HTTPException(403)
        servidor.should_exit = True
        return "ok"

    pedido = threading.Event()

    def reiniciar():
        pedido.set()
        servidor.should_exit = True

    app.state.reiniciar = reiniciar
    app.state.endereco = f"http://{endereco_rede()}:{porta}" if cfg.rede else ""
    arq = dados / "execucao.json"
    arq.write_text(json.dumps({"porta": porta, "chave": chave}))
    fim = threading.Event()
    threading.Thread(target=_diario, args=(cfg, fim), daemon=True).start()
    if navegador:
        def quando_pronto():
            for _ in range(60):
                if servidor.started:
                    webbrowser.open(f"http://127.0.0.1:{porta}/")
                    return
                time.sleep(0.25)
        threading.Thread(target=quando_pronto, daemon=True).start()
    log.info("Painel em http://127.0.0.1:%s", porta)
    try:
        servidor.run(sockets=[soquete])
    finally:
        fim.set()
        soquete.close()
        arq.unlink(missing_ok=True)
    return porta, pedido.is_set()


def parar() -> None:
    dados = pasta()
    ativo = _ativo(dados)
    if not ativo:
        return
    _pedir("POST", f"http://127.0.0.1:{ativo['porta']}/interno/parar",
           headers={"x-chave": ativo["chave"]})
    for _ in range(40):
        if not (dados / "execucao.json").exists():
            time.sleep(0.5)  # tempo para o processo terminar e soltar os arquivos
            return
        time.sleep(0.25)
