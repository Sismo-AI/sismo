import math
from dataclasses import dataclass


def _is_inteiro_estrito(valor: object) -> bool:
    return isinstance(valor, int) and not isinstance(valor, bool)


@dataclass(frozen=True)
class ConfigOperacionalMaquina:
    maquina_id: str
    custo_hora_parada_centavos: int
    horas_parada_sem_antecipacao: int = 8
    horas_parada_reparo_planejado: int = 1
    dia_parada_programada_semana: int = 6
    horas_ate_proxima_parada_domingo: int = 72
    confianca_minima_manual: float = 0.65
    confianca_minima_diagnostico: float = 0.70

    def __post_init__(self) -> None:
        if not _is_inteiro_estrito(self.custo_hora_parada_centavos) or self.custo_hora_parada_centavos < 0:
            raise ValueError("custo_hora_parada_centavos deve ser inteiro não negativo.")
        if (
            not _is_inteiro_estrito(self.horas_parada_sem_antecipacao)
            or not _is_inteiro_estrito(self.horas_parada_reparo_planejado)
            or self.horas_parada_sem_antecipacao < 0
            or self.horas_parada_reparo_planejado < 0
        ):
            raise ValueError("Horas de parada devem ser inteiros não negativos.")
        if (
            not _is_inteiro_estrito(self.dia_parada_programada_semana)
            or not 0 <= self.dia_parada_programada_semana <= 6
        ):
            raise ValueError("dia_parada_programada_semana deve estar entre 0 e 6.")
        if not _is_inteiro_estrito(self.horas_ate_proxima_parada_domingo) or self.horas_ate_proxima_parada_domingo < 0:
            raise ValueError("horas_ate_proxima_parada_domingo deve ser inteiro não negativo.")
        if not (math.isfinite(self.confianca_minima_manual) and 0.0 < self.confianca_minima_manual <= 1.0):
            raise ValueError("confianca_minima_manual deve ser finita no intervalo (0, 1].")
        if not (math.isfinite(self.confianca_minima_diagnostico) and 0.0 < self.confianca_minima_diagnostico <= 1.0):
            raise ValueError("confianca_minima_diagnostico deve ser finita no intervalo (0, 1].")


CONFIGS_MAQUINAS: dict[str, ConfigOperacionalMaquina] = {
    "maq-m204": ConfigOperacionalMaquina(
        maquina_id="maq-m204",
        custo_hora_parada_centavos=800_000,
        horas_parada_sem_antecipacao=8,
        horas_parada_reparo_planejado=1,
        dia_parada_programada_semana=6,
        horas_ate_proxima_parada_domingo=72,
        confianca_minima_manual=0.65,
        confianca_minima_diagnostico=0.70,
    )
}


def get_config_maquina(maquina_id: str) -> ConfigOperacionalMaquina | None:
    return CONFIGS_MAQUINAS.get(maquina_id)
