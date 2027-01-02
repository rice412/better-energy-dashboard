"""Zustände aller Entitäten, nach Art (light, sensor, …) sortiert abrufbar.

Der Stand fürs Display entsteht rund einmal pro Sekunde und braucht nur wenige Arten. Die Liste dafür jedes Mal aus
3 000 Entitäten zu suchen und zu sortieren kostete den größten Teil der Rechenzeit. Sie ändert sich aber nur, wenn eine Entität
dazukommt oder verschwindet.
"""
from __future__ import annotations

from typing import Iterator


class States(dict):
    _index: dict[str, list[str]] | None = None

    def __setitem__(self, eid: str, state: dict) -> None:
        if eid not in self:
            self._index = None
        super().__setitem__(eid, state)

    def pop(self, eid: str, *default):  # noqa: ANN002, ANN201
        self._index = None
        return super().pop(eid, *default)

    def ids(self, domain: str) -> list[str]:
        if self._index is None:
            index: dict[str, list[str]] = {}
            for eid in sorted(self):
                index.setdefault(eid.split(".", 1)[0], []).append(eid)
            self._index = index
        return self._index.get(domain, [])


def ids_of(states: dict, *domains: str) -> Iterator[str]:
    """Entitäten der genannten Arten, sortiert wie sorted(states). Nimmt auch ein gewöhnliches dict."""
    if isinstance(states, States):
        for d in sorted(domains):
            yield from states.ids(d)
    else:
        yield from sorted(e for e in states if e.split(".", 1)[0] in domains)
