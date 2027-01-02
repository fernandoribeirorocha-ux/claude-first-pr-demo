"""Configuração por variáveis de ambiente, com leitura opcional de um .env."""
import os
import secrets
from dataclasses import dataclass
from pathlib import Path

from . import pix


def _ler_env(caminho: Path) -> None:
    if not caminho.exists():
        return
    for linha in caminho.read_text(encoding="utf-8-sig").splitlines():
        linha = linha.strip()
        if linha and not linha.startswith("#") and "=" in linha:
            chave, valor = linha.split("=", 1)
            os.environ.setdefault(chave.strip(), valor.strip().strip("\"'"))


@dataclass
class Config:
    nome: str
    pix: str
    horario: str
    dados: Path
    https: bool
    modo: str
    token: str
    phone_id: str
    app_secret: str
    verify_token: str
    versao: str
    cidade: str = ""
    rede: bool = False  # aceita outros computadores da rede local
    local: bool = False  # aberto pelo programa instalado neste computador

    @property
    def banco(self) -> Path:
        return self.dados / "grafica.db"

    @property
    def arquivos(self) -> Path:
        return self.dados / "arquivos"

    def aplicar_empresa(self, valores: dict[str, str]) -> None:
        """O que foi salvo na tela de configurações prevalece sobre o ambiente."""
        self.rede = valores.get("rede") == "1"
        for campo in ("nome", "pix", "horario", "cidade"):
            if campo in valores:
                setattr(self, campo, valores[campo])

    def codigo_pix(self, centavos: int, txid: str) -> str:
        """Vazio quando não há chave válida: a mensagem segue só com a chave informada."""
        try:
            return pix.codigo(self.pix, self.nome, self.cidade, centavos, txid)
        except ValueError:
            return ""

    def validar(self) -> None:
        if self.modo not in ("simulado", "cloud"):
            raise SystemExit("WHATSAPP_MODO deve ser 'simulado' ou 'cloud'.")
        if self.modo == "cloud":
            faltam = [n for n, v in (
                ("WHATSAPP_TOKEN", self.token), ("WHATSAPP_PHONE_ID", self.phone_id),
                ("WHATSAPP_APP_SECRET", self.app_secret),
                ("WHATSAPP_VERIFY_TOKEN", self.verify_token)) if not v]
            if faltam:
                raise SystemExit("Modo cloud exige: " + ", ".join(faltam))

    def chave_sessao(self) -> str:
        """Gera a chave na primeira execução e a reaproveita nas seguintes."""
        self.dados.mkdir(parents=True, exist_ok=True)
        arq = self.dados / "sessao.key"
        # Vazia, se a máquina desligou durante a criação, permitiria forjar sessões.
        if not arq.exists() or len(arq.read_text().strip()) < 32:
            arq.touch(mode=0o600)
            arq.write_text(secrets.token_hex(32))
        return arq.read_text()


def carregar(env: Path = Path(".env")) -> Config:
    _ler_env(env)
    e = os.environ.get
    return Config(
        nome=e("GRAFICA_NOME", "Minha Gráfica"), pix=e("GRAFICA_PIX", ""),
        cidade=e("GRAFICA_CIDADE", ""), horario=e("GRAFICA_HORARIO", "segunda a sexta, das 8h às 18h"),
        dados=Path(e("GRAFICA_DADOS", "dados")), https=e("GRAFICA_HTTPS", "0") == "1",
        modo=e("WHATSAPP_MODO", "simulado"), token=e("WHATSAPP_TOKEN", ""),
        phone_id=e("WHATSAPP_PHONE_ID", ""), app_secret=e("WHATSAPP_APP_SECRET", ""),
        verify_token=e("WHATSAPP_VERIFY_TOKEN", ""), versao=e("WHATSAPP_API_VERSAO", "v25.0"))
