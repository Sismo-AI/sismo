from sismo_agente.tipos import ReferenciaTrechoManual

LIMITE_CARACTERES_TEXTO = 500


def format_centavos_brl(valor_centavos: int) -> str:
    sinal = "-" if valor_centavos < 0 else ""
    absoluto = abs(valor_centavos)
    reais = absoluto // 100
    centavos = absoluto % 100
    reais_formatado = f"{reais:,}".replace(",", ".")
    return f"{sinal}R$ {reais_formatado},{centavos:02d}"


def truncate_texto_auditoria(texto: str, limite: int = LIMITE_CARACTERES_TEXTO) -> str:
    if limite <= 0:
        raise ValueError("limite deve ser positivo.")
    limpo = " ".join(texto.split())
    if not limpo:
        return "Decisão registrada sem detalhes adicionais."
    if len(limpo) <= limite:
        return limpo
    if limite <= 3:
        return limpo[:limite]
    cortado = limpo[: limite - 3].rstrip()
    return f"{cortado}..."


def _format_referencia_manual(referencia: ReferenciaTrechoManual | None) -> str:
    if referencia is None:
        return "manual sem referência conclusiva"
    return f"{referencia.documento}, pág. {referencia.pagina}"


def build_explicacao_decisao(
    *,
    situacao: str,
    causa_provavel: str,
    dias_ate_falha: int,
    referencia_manual: ReferenciaTrechoManual | None,
    custo_peca_centavos: int = 0,
    custo_tecnico_centavos: int = 0,
    custo_quebra_centavos: int = 0,
    economia_centavos: int = 0,
    oferta_peca_id: str | None = None,
    oferta_tecnico_id: str | None = None,
    detalhe_extra: str | None = None,
) -> str:
    ref = _format_referencia_manual(referencia_manual)
    custo_reparo = custo_peca_centavos + custo_tecnico_centavos

    if situacao == "manual_inconclusivo":
        extra = f" Motivo: {detalhe_extra}." if detalhe_extra else ""
        texto = (
            f"Escalonado para equipe humana: o manual não retornou trecho confiável "
            f"para orientar o reparo de '{causa_provavel}'.{extra}"
        )
    elif situacao == "diagnostico_incerto":
        motivo = detalhe_extra or "apresentou confiança abaixo do mínimo exigido"
        texto = (
            f"Escalonado para equipe humana: diagnóstico '{causa_provavel}' ({ref}) {motivo}. Nenhuma compra proposta."
        )
    elif situacao == "ajuste_interno_sem_peca":
        texto = (
            f"Compra dispensada: '{causa_provavel}' ({ref}) não exige substituição "
            f"de peça nem contratação externa. Avisar equipe interna para inspeção."
        )
    elif situacao == "sem_oferta_compativel":
        extra = f" Detalhe: {detalhe_extra}." if detalhe_extra else ""
        texto = (
            f"Escalonado para equipe humana: não há combinação compatível de peça e "
            f"técnico para '{causa_provavel}' ({ref}).{extra}"
        )
    elif situacao == "falha_com_janela_domingo":
        texto = (
            f"Falha prevista em {dias_ate_falha} dia(s) por '{causa_provavel}' ({ref}). "
            f"Selecionado {oferta_peca_id} ({format_centavos_brl(custo_peca_centavos)}) e "
            f"{oferta_tecnico_id} ({format_centavos_brl(custo_tecnico_centavos)}) na parada "
            f"de domingo: total {format_centavos_brl(custo_reparo)} contra "
            f"{format_centavos_brl(custo_quebra_centavos)} de quebra, economia de "
            f"{format_centavos_brl(economia_centavos)}."
        )
    elif situacao == "falha_urgente_expresso":
        texto = (
            f"Falha prevista em {dias_ate_falha} dia(s) por '{causa_provavel}' ({ref}). "
            f"Reparo antes da falha com {oferta_peca_id} "
            f"({format_centavos_brl(custo_peca_centavos)}) e {oferta_tecnico_id} "
            f"({format_centavos_brl(custo_tecnico_centavos)}) evita parada longa "
            f"({format_centavos_brl(custo_quebra_centavos)}), economia líquida de "
            f"{format_centavos_brl(economia_centavos)}."
        )
    elif situacao == "falha_urgente_comum":
        motivo = detalhe_extra or ("o adicional expresso supera o custo estimado da parada neste cenário")
        texto = (
            f"Falha em {dias_ate_falha} dia(s) por '{causa_provavel}' ({ref}). "
            f"Selecionada opção econômica {oferta_peca_id} "
            f"({format_centavos_brl(custo_peca_centavos)}) e {oferta_tecnico_id} "
            f"({format_centavos_brl(custo_tecnico_centavos)}), pois {motivo}."
        )
    else:
        texto = (
            f"Proposta específica para '{causa_provavel}' ({ref}), sujeita à verificação "
            f"de mandato: {oferta_peca_id} ({format_centavos_brl(custo_peca_centavos)}) e "
            f"{oferta_tecnico_id} ({format_centavos_brl(custo_tecnico_centavos)}), total "
            f"{format_centavos_brl(custo_reparo)}."
        )

    return truncate_texto_auditoria(texto)


def build_justificativa_pedido(
    *,
    tipo_item: str,
    oferta_id: str,
    causa_provavel: str,
    dias_ate_falha: int,
    referencia_manual: ReferenciaTrechoManual,
    custo_item_centavos: int,
) -> str:
    texto = (
        f"Compra de {tipo_item} ({oferta_id}, {format_centavos_brl(custo_item_centavos)}) "
        f"para '{causa_provavel}' com falha prevista em {dias_ate_falha} dia(s), "
        f"conforme {referencia_manual.documento}, pág. {referencia_manual.pagina}."
    )
    return truncate_texto_auditoria(texto)
