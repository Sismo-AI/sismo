import json
import re
import unicodedata
from pathlib import Path

from sismo_agente.manual.repositorio_manual import sanitize_texto_dado, validate_confianca_minima
from sismo_agente.tipos import PaginaManual, ResultadoConsultaManual, TrechoManualRecuperado

CAMINHO_MANUAL_PADRAO = Path(__file__).resolve().parents[3] / "dados" / "manual-m204.json"
TAMANHO_MAXIMO_DOCUMENTO = 120
MINIMO_TOKENS_FALLBACK = 4

PALAVRAS_IGNORADAS = frozenset(
    {
        "a",
        "ao",
        "aos",
        "as",
        "com",
        "da",
        "das",
        "de",
        "do",
        "dos",
        "e",
        "em",
        "na",
        "nas",
        "no",
        "nos",
        "o",
        "os",
        "ou",
        "para",
        "pela",
        "pelas",
        "pelo",
        "pelos",
        "por",
        "que",
        "se",
        "um",
        "uma",
    }
)

TERMOS_GENERICOS = frozenset(
    {
        "alerta",
        "alta",
        "anormal",
        "baixa",
        "baixo",
        "erro",
        "falha",
        "maquina",
        "motor",
        "normal",
        "problema",
        "vibracao",
    }
)

PADRAO_TOKENS = re.compile(r"[a-z0-9]+")


def normalize_token(token: str) -> str:
    if len(token) >= 5 and token.endswith("s"):
        return token[:-1]
    return token


def tokenize_texto(texto: str) -> frozenset[str]:
    decomposicao = unicodedata.normalize("NFKD", texto.casefold())
    sem_acentos = "".join(caractere for caractere in decomposicao if not unicodedata.combining(caractere))
    tokens = {normalize_token(item) for item in PADRAO_TOKENS.findall(sem_acentos) if item not in PALAVRAS_IGNORADAS}
    return frozenset(tokens)


def load_manual_local(caminho: Path = CAMINHO_MANUAL_PADRAO) -> tuple[PaginaManual, ...]:
    if caminho.suffix.lower() != ".json":
        raise ValueError("Arquivo do manual local deve ter extensão .json.")
    bruto: object = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(bruto, dict):
        raise ValueError("Estrutura do manual local inválida.")
    documento_bruto = bruto.get("documento")
    maquina_id_bruto = bruto.get("maquinaId")
    paginas_brutas = bruto.get("paginas")
    if not isinstance(documento_bruto, str):
        raise ValueError("Campo documento ausente no manual local.")
    documento = sanitize_texto_dado(documento_bruto)
    if not documento or len(documento) > TAMANHO_MAXIMO_DOCUMENTO:
        raise ValueError("Campo documento inválido no manual local.")
    if not isinstance(maquina_id_bruto, str):
        raise ValueError("Campo maquinaId ausente no manual local.")
    maquina_id = sanitize_texto_dado(maquina_id_bruto)
    if not maquina_id:
        raise ValueError("Campo maquinaId vazio no manual local.")
    if not isinstance(paginas_brutas, list) or not paginas_brutas:
        raise ValueError("Lista de páginas vazia ou inválida no manual local.")

    paginas: list[PaginaManual] = []
    paginas_vistas: set[int] = set()
    for item in paginas_brutas:
        if not isinstance(item, dict):
            raise ValueError("Entrada de página inválida no manual local.")
        numero_pagina = item.get("pagina")
        titulo_secao_bruto = item.get("titulo_secao")
        texto_bruto = item.get("texto")
        palavras_chave = item.get("palavras_chave", [])
        codigos_peca = item.get("codigos_peca_citados", [])
        if not isinstance(numero_pagina, int) or isinstance(numero_pagina, bool) or numero_pagina < 1:
            raise ValueError("Número de página inválido no manual local.")
        if numero_pagina in paginas_vistas:
            raise ValueError("Número de página duplicado no manual local.")
        if not isinstance(titulo_secao_bruto, str) or not isinstance(texto_bruto, str):
            raise ValueError("Título ou texto inválido no manual local.")
        titulo_secao = sanitize_texto_dado(titulo_secao_bruto)
        texto = sanitize_texto_dado(texto_bruto)
        if not titulo_secao or not texto:
            raise ValueError("Título ou texto vazio no manual local.")
        if not isinstance(palavras_chave, list) or not all(isinstance(p, str) for p in palavras_chave):
            raise ValueError("Palavras-chave inválidas no manual local.")
        if not isinstance(codigos_peca, list) or not all(isinstance(c, str) for c in codigos_peca):
            raise ValueError("Códigos de peça inválidos no manual local.")
        palavras_limpas = tuple(limpa for p in palavras_chave if (limpa := sanitize_texto_dado(p)))
        codigos_limpos = tuple(limpo for c in codigos_peca if (limpo := sanitize_texto_dado(c)))
        paginas_vistas.add(numero_pagina)
        paginas.append(
            PaginaManual(
                documento=documento,
                maquina_id=maquina_id,
                pagina=numero_pagina,
                titulo_secao=titulo_secao,
                texto=texto,
                palavras_chave=palavras_limpas,
                codigos_peca_citados=codigos_limpos,
            )
        )
    return tuple(paginas)


class RagLocalPaginado:
    def __init__(self, caminho_manual: Path = CAMINHO_MANUAL_PADRAO) -> None:
        self._paginas = load_manual_local(caminho_manual)
        self._indices: list[tuple[PaginaManual, frozenset[str], frozenset[str]]] = []
        for pagina in self._paginas:
            fonte_forte = " ".join((pagina.titulo_secao, *pagina.palavras_chave, *pagina.codigos_peca_citados))
            termos_fortes = tokenize_texto(fonte_forte)
            termos_texto = tokenize_texto(pagina.texto)
            self._indices.append((pagina, termos_fortes, termos_fortes | termos_texto))

    def search_manual(
        self,
        maquina_id: str,
        consulta: str,
        confianca_minima: float = 0.65,
    ) -> ResultadoConsultaManual:
        if not validate_confianca_minima(confianca_minima):
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Limiar de confiança inválido.",
            )
        maquina_id_limpo = maquina_id.strip()
        paginas_maquina = [entrada for entrada in self._indices if entrada[0].maquina_id == maquina_id_limpo]
        if not paginas_maquina:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Manual da máquina não encontrado.",
            )

        tokens_consulta = tokenize_texto(consulta)
        if not tokens_consulta:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Consulta ao manual vazia.",
            )
        tokens_especificos = tokens_consulta - TERMOS_GENERICOS
        if not tokens_especificos:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Consulta ao manual muito genérica; informe mais detalhes técnicos.",
            )

        melhor_pagina: PaginaManual | None = None
        melhor_pontuacao = 0.0
        melhor_acertos_fortes = -1
        total_tokens = float(len(tokens_consulta))

        for pagina, termos_fortes, termos_completos in paginas_maquina:
            if not (tokens_especificos & termos_completos):
                continue
            soma_pesos = 0.0
            acertos_fortes = 0
            for token in tokens_consulta:
                if token in termos_fortes:
                    soma_pesos += 1.0
                    acertos_fortes += 1
                elif token in termos_completos:
                    soma_pesos += 0.85
            pontuacao = round(min(1.0, max(0.0, soma_pesos / total_tokens)), 4)
            eh_melhor = pontuacao > melhor_pontuacao or (
                pontuacao == melhor_pontuacao
                and pontuacao > 0.0
                and (
                    acertos_fortes > melhor_acertos_fortes
                    or (
                        acertos_fortes == melhor_acertos_fortes
                        and melhor_pagina is not None
                        and pagina.pagina < melhor_pagina.pagina
                    )
                )
            )
            if eh_melhor:
                melhor_pontuacao = pontuacao
                melhor_acertos_fortes = acertos_fortes
                melhor_pagina = pagina

        if melhor_pagina is None or melhor_pontuacao == 0.0:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Nenhum trecho do manual atingiu confiança suficiente.",
            )

        if melhor_pontuacao < confianca_minima:
            return ResultadoConsultaManual(
                encontrado=True,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Nenhum trecho do manual atingiu confiança suficiente.",
            )

        return ResultadoConsultaManual(
            encontrado=True,
            confiavel=True,
            trecho=TrechoManualRecuperado(
                documento=melhor_pagina.documento,
                pagina=melhor_pagina.pagina,
                titulo_secao=melhor_pagina.titulo_secao,
                texto=melhor_pagina.texto,
                confianca=melhor_pontuacao,
                codigos_peca_citados=melhor_pagina.codigos_peca_citados,
            ),
            motivo_incerteza=None,
        )

    def find_pagina_por_trecho(self, maquina_id: str, texto_trecho: str) -> PaginaManual | None:
        maquina_id_limpo = maquina_id.strip()
        paginas_maquina = [entrada for entrada in self._indices if entrada[0].maquina_id == maquina_id_limpo]
        if not paginas_maquina:
            return None
        tokens_trecho = tokenize_texto(texto_trecho)
        if len(tokens_trecho) < MINIMO_TOKENS_FALLBACK:
            return None

        melhor_pagina: PaginaManual | None = None
        melhor_sobreposicao = 0.0
        empatado = False
        for pagina, _, termos_completos in paginas_maquina:
            intersecao = len(tokens_trecho & termos_completos)
            sobreposicao = intersecao / float(len(tokens_trecho))
            if sobreposicao > melhor_sobreposicao:
                melhor_sobreposicao = sobreposicao
                melhor_pagina = pagina
                empatado = False
            elif sobreposicao == melhor_sobreposicao and sobreposicao > 0.0:
                empatado = True

        if melhor_pagina is None or empatado or melhor_sobreposicao < 0.35:
            return None
        return melhor_pagina

    def get_pagina(self, maquina_id: str, documento: str, pagina: int) -> PaginaManual | None:
        maquina_id_limpo = maquina_id.strip()
        for item in self._paginas:
            if item.maquina_id == maquina_id_limpo and item.documento == documento and item.pagina == pagina:
                return item
        return None
