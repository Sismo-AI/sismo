from typing import Any

from ap2.sdk import checkout_mandate_chain, mandate, payment_mandate_chain
from ap2.sdk.sdjwt import common

MODULOS_COM_LOG = (mandate, payment_mandate_chain, checkout_mandate_chain)


def _ignore_evento(*_args: Any, **_kwargs: Any) -> None:
    return None


def _convert_para_json(modelo: Any) -> Any:
    return modelo.model_dump(mode="json", by_alias=True, exclude_none=True)


def configure_sdk() -> None:
    for modulo in MODULOS_COM_LOG:
        modulo._log_event = _ignore_evento
    common.delegate_claims_from_model = _convert_para_json
