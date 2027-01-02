"""Pix copia e cola (BR Code estático, padrão EMV do Banco Central)."""
import re
import unicodedata


def _cpf(d: str) -> bool:
    if len(set(d)) == 1:
        return False
    for n in (9, 10):
        if sum(int(d[i]) * (n + 1 - i) for i in range(n)) * 10 % 11 % 10 != int(d[n]):
            return False
    return True


def _cnpj(d: str) -> bool:
    """Vale para o numérico e o alfanumérico: cada caractere pesa o código ASCII menos 48."""
    if len(set(d)) == 1:
        return False
    for n in (12, 13):
        soma = sum((ord(d[i]) - 48) * (2 + (n - 1 - i) % 8) for i in range(n))
        if (0 if soma % 11 < 2 else 11 - soma % 11) != int(d[n]):
            return False
    return True


def chave(texto: str) -> str:
    """Normaliza a chave ou recusa: chave errada manda o dinheiro para outra pessoa."""
    t = texto.strip()
    if "@" in t:
        if re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", t) and len(t) <= 77:
            return t.lower()
    elif t.startswith("+"):
        d = re.sub(r"\D", "", t)
        if d.startswith("55") and len(d) in (12, 13):
            return "+" + d
    elif re.fullmatch(r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}", t):
        return t.lower()
    else:
        d = re.sub(r"[.\-/\s]", "", t).upper()
        # O CNPJ pode ser alfanumérico; os dois dígitos finais são sempre numéricos.
        if re.fullmatch(r"\d{11}", d) and _cpf(d) or (
                re.fullmatch(r"[0-9A-Z]{12}\d{2}", d) and _cnpj(d)):
            return d
    raise ValueError("Chave Pix não reconhecida. Use e-mail, CPF, CNPJ, chave aleatória ou "
                     "telefone com +55 e DDD.")


def _campo(ident: str, valor: str) -> str:
    return f"{ident}{len(valor):02}{valor}"


def _ascii(texto: str, limite: int) -> str:
    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^A-Za-z0-9 ]", " ", t)).strip()[:limite].strip()


def crc16(dados: str) -> str:
    crc = 0xFFFF
    for b in dados.encode():
        crc ^= b << 8
        for _ in range(8):
            crc = (crc << 1 ^ 0x1021 if crc & 0x8000 else crc << 1) & 0xFFFF
    return f"{crc:04X}"


def codigo(chave_pix: str, nome: str, cidade: str, centavos: int = 0, txid: str = "") -> str:
    conta = _campo("00", "br.gov.bcb.pix") + _campo("01", chave(chave_pix))
    corpo = (_campo("00", "01") + _campo("26", conta) + _campo("52", "0000")
             + _campo("53", "986")
             + (_campo("54", f"{centavos / 100:.2f}") if centavos else "") + _campo("58", "BR")
             + _campo("59", _ascii(nome, 25) or "GRAFICA")
             + _campo("60", _ascii(cidade, 15) or "BRASIL")
             + _campo("62", _campo("05", re.sub(r"[^A-Za-z0-9]", "", txid)[:25] or "***"))
             + "6304")
    return corpo + crc16(corpo)
