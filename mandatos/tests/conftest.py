import pytest
from simulados import Ambiente


@pytest.fixture
def ambiente() -> Ambiente:
    return Ambiente()
