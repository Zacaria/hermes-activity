import os

import pytest


@pytest.fixture(autouse=True)
def clean_kanban_env(monkeypatch):
    for key in list(os.environ):
        if key.startswith('HERMES_KANBAN_'):
            monkeypatch.delenv(key)
