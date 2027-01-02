import tomllib
from importlib.metadata import version
from pathlib import Path

PROJETO = tomllib.loads((Path(__file__).resolve().parents[1] / "pyproject.toml").read_text(encoding="utf-8"))


def test_versoes_trocadas_por_seguranca_sao_as_declaradas_e_as_instaladas() -> None:
    declaradas = {*PROJETO["project"]["dependencies"], *PROJETO["dependency-groups"]["dev"]}
    trocadas = PROJETO["tool"]["uv"]["override-dependencies"]
    assert set(trocadas) <= declaradas
    exatas = dict(item.split("==") for item in trocadas if "==" in item)
    assert set(exatas) == {"cryptography", "jwcrypto"}
    assert {nome: version(nome) for nome in exatas} == exatas
