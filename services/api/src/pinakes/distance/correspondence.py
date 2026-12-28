"""Why two languages are near: the words of one origin, found by regular sound change.

Looking alike is weak evidence of kinship: *deus* and *theos* look alike and are
unrelated, *hundred* and *centum* do not and are. What counts is that a sound of one
language keeps answering to the same sound of the other. This finds those answers
for one pair of languages, after the LexStat method (List 2012, "LexStat: Automatic
detection of cognates in multilingual wordlists"):

1. align the two words of every meaning, sound by sound, by how alike sounds are;
2. count which sound meets which, and how often that happens when the meanings are
   shuffled, so that a pair of sounds scores by how much oftener than chance it meets;
3. align again by those scores, and take the meanings whose words then fit better than
   nearly all shuffled ones to be of one origin.

**Chance is measured, not assumed.** The whole procedure is run again on
:data:`SHUFFLES` shufflings, each learning its own sound pairs, so the count for
chance includes what the method would find in noise. Words are shuffled among those of
the same part of speech. An ending that most words of one kind share, such as that of
the infinitive, is set aside: else languages whose verbs end alike would be kin.

**One origin is not descent.** A borrowed word answers as regularly as an inherited
one. What tells them apart, as far as it can be told, is the ranking of meanings from
the most basic and lasting that comes with the word lists (`words-base.tsv`): kin
share most in the basic meanings, and neighbors in the others.
"""

from __future__ import annotations

import csv
import unicodedata
from collections import Counter
from pathlib import Path
from typing import Any, NamedTuple

import numpy as np

from pinakes.distance import calculator, phonetic
from pinakes.distance.calculator import WordForm

#: How often the meanings are shuffled to see what chance does.
SHUFFLES = 100
#: The share of shuffled words that would pass for one origin.
FALSE_SHARE = 0.01
#: Sounds of a word that are looked at. Longer ones are compounds and phrases.
MOST_SOUNDS = 14
#: Fewer shared meanings than this say nothing.
LEAST_WORDS = 50
#: Fewer words of one kind than this do not show an ending.
LEAST_ENDING = 30
GAP = -0.5
#: How much what this pair of languages does counts for, beside likeness.
LEARNED = 2 / 3
#: An alignment this far apart, or farther, teaches nothing about the sounds.
LEARN_BELOW = 0.7


class Match(NamedTuple):
    concept: str
    fit: float
    aligned: list[tuple[str | None, str | None]]
    #: How many of the last places hold endings, which were not compared.
    ending: int


class Comparison(NamedTuple):
    compared: int
    related: list[Match]
    by_chance: float
    most_by_chance: int
    correspondences: list[dict[str, Any]]


def sounds_of(ipa: str) -> list[str]:
    """The sounds of a word, a long one once: length and tone are not compared."""
    sounds: list[str] = []
    for written in ipa.split():
        plain = unicodedata.normalize("NFD", written)
        kept = "".join(
            c
            for c in plain
            if unicodedata.category(c) not in ("Mn", "Sk", "Lm", "Pc", "Sm")
        )
        if kept and (not sounds or sounds[-1] != kept):
            sounds.append(kept)
    return sounds[:MOST_SOUNDS]


_JOINED = {"ts": "ʦ", "dz": "ʣ", "tʃ": "ʧ", "dʒ": "ʤ", "tɕ": "ʨ", "dʑ": "ʥ"}


def _symbol(sound: str) -> str:
    """The sound as the table of features writes it."""
    joined = _JOINED.get(sound, sound)
    return joined if joined in phonetic.PHONETIC_FEATURES else sound[:1]


def alike(first: str, second: str) -> float:
    """From 1, one sound, to -1, a vowel and a consonant. Vowels weigh less."""
    one, other = (phonetic.PHONETIC_FEATURES.get(_symbol(s)) for s in (first, second))
    vowels = [f is not None and f.kind == "vowel" for f in (one, other)]
    if first == second:
        return 0.5 if vowels[0] else 1.0
    if one is None or other is None:
        return -0.5
    if vowels[0] != vowels[1]:
        return -1.0
    cost = phonetic.phonetic_distance(_symbol(first), _symbol(second))
    return 0.4 - 0.4 * cost if vowels[0] else 0.8 - 1.4 * cost


def _endings(words: dict[str, list[str]]) -> dict[str, int]:
    """How many sounds at the end of each word are its kind's, and not its own."""
    cut = dict.fromkeys(words, 0)
    kinds: dict[str, list[str]] = {}
    for concept in words:
        kinds.setdefault(concept.rsplit("::", 1)[-1], []).append(concept)
    for concepts in kinds.values():
        while len(concepts) >= LEAST_ENDING:
            last = Counter(
                words[c][-1 - cut[c]] for c in concepts if len(words[c]) > cut[c] + 1
            ).most_common(1)
            if not last or last[0][1] <= len(concepts) / 2:
                break
            concepts = [
                c
                for c in concepts
                if len(words[c]) > cut[c] + 1 and words[c][-1 - cut[c]] == last[0][0]
            ]
            for c in concepts:
                cut[c] += 1
    return cut


class _Batch(NamedTuple):
    """Many alignments at once: the sounds, and the way back through each table."""

    score: np.ndarray
    way: np.ndarray


def _align(
    a: np.ndarray,
    b: np.ndarray,
    la: np.ndarray,
    lb: np.ndarray,
    table: np.ndarray,
    which: np.ndarray,
) -> _Batch:
    """Needleman and Wunsch, for every pair of words side by side."""
    n, wa, wb = len(a), a.shape[1], b.shape[1]
    way = np.zeros((n, wa + 1, wb + 1), dtype=np.int8)
    way[:, 1:, 0], way[:, 0, 1:] = 1, 2
    above = np.broadcast_to(
        np.arange(wb + 1, dtype=np.float32) * GAP, (n, wb + 1)
    ).copy()
    score = np.where(la == 0, above[np.arange(n), lb], 0).astype(np.float32)
    for i in range(1, wa + 1):
        row = np.empty_like(above)
        row[:, 0] = i * GAP
        gains = table[which[:, None], a[:, i - 1][:, None], b]
        for j in range(1, wb + 1):
            meet, down, across = (
                above[:, j - 1] + gains[:, j - 1],
                above[:, j] + GAP,
                row[:, j - 1] + GAP,
            )
            best = np.maximum(np.maximum(meet, down), across)
            way[:, i, j] = np.where(best == meet, 0, np.where(best == down, 1, 2))
            row[:, j] = best
        ends = la == i
        score[ends] = row[ends, lb[ends]]
        above = row
    return _Batch(score, way)


def _walk(batch: _Batch, la: np.ndarray, lb: np.ndarray) -> Any:
    """The steps back through every table: which words, and which sounds met."""
    i, j = la.copy(), lb.copy()
    rows = np.arange(len(la))
    while True:
        on = (i > 0) | (j > 0)
        if not on.any():
            return
        rows, i, j = rows[on], i[on], j[on]
        step = batch.way[rows, i, j]
        yield rows, i, j, step
        i, j = i - (step != 2), j - (step != 1)


def _apart(score: np.ndarray, whole: np.ndarray) -> np.ndarray:
    apart: np.ndarray = 1 - 2 * score / np.maximum(whole, 1e-6)
    return apart


def compare(
    first: dict[str, WordForm], second: dict[str, WordForm]
) -> Comparison | None:
    """What two word lists have in common. Nothing where they share few meanings."""
    whole_words = {
        concept: (
            sounds_of(first[concept].ipa or ""),
            sounds_of(second[concept].ipa or ""),
        )
        for concept in sorted(first)
        if concept in second
    }
    # Two words that serve for several meanings alike are one pair, and count once
    once: dict[tuple[tuple[str, ...], tuple[str, ...]], str] = {}
    for concept, (x, y) in whole_words.items():
        if x and y:
            once.setdefault((tuple(x), tuple(y)), concept)
    concepts = sorted(once.values())
    cuts = [_endings({c: whole_words[c][side] for c in concepts}) for side in (0, 1)]
    words = {
        c: [
            whole_words[c][side][: len(whole_words[c][side]) - cuts[side][c]]
            for side in (0, 1)
        ]
        for c in concepts
    }
    n = len(concepts)
    if n < LEAST_WORDS:
        return None
    names_a = sorted({s for c in concepts for s in words[c][0]})
    names_b = sorted({s for c in concepts for s in words[c][1]})
    at_a, at_b = (
        {s: i for i, s in enumerate(names_a)},
        {s: i for i, s in enumerate(names_b)},
    )

    def table(side: int, at: dict[str, int]) -> tuple[np.ndarray, np.ndarray]:
        lengths = np.array([len(words[c][side]) for c in concepts])
        sounds = np.zeros((n, lengths.max()), dtype=np.int64)
        for row, concept in enumerate(concepts):
            sounds[row, : lengths[row]] = [at[s] for s in words[concept][side]]
        return sounds, lengths

    a, la = table(0, at_a)
    b, lb = table(1, at_b)
    plain = np.array(
        [[alike(x, y) for y in names_b] for x in names_a], dtype=np.float32
    )
    self_a = np.array([sum(alike(s, s) for s in words[c][0]) for c in concepts])
    self_b = np.array([sum(alike(s, s) for s in words[c][1]) for c in concepts])

    # Round 0 is the real pairing, and the others are chance's
    speech = np.array([c.rsplit("::", 1)[-1] for c in concepts])
    chance = np.random.default_rng(1016)
    partner = np.tile(np.arange(n), (SHUFFLES + 1, 1))
    for kind in np.unique(speech):
        rows = np.flatnonzero(speech == kind)
        for r in range(1, SHUFFLES + 1):
            partner[r, rows] = chance.permutation(rows)
    left, right = np.tile(np.arange(n), SHUFFLES + 1), partner.ravel()
    pairing = np.repeat(np.arange(SHUFFLES + 1), n)
    A, B, LA, LB = a[left], b[right], la[left], lb[right]
    whole = self_a[left] + self_b[right]

    shape = (SHUFFLES + 1, len(names_a), len(names_b))
    batch = _align(A, B, LA, LB, plain[None], np.zeros(len(left), dtype=np.int64))
    teaches = _apart(batch.score, whole) < LEARN_BELOW
    met = np.zeros(shape, dtype=np.float32)
    for rows, i, j, step in _walk(batch, LA, LB):
        kept = (step == 0) & teaches[rows]
        rows, i, j = rows[kept], i[kept], j[kept]
        np.add.at(met, (pairing[rows], A[rows, i - 1], B[rows, j - 1]), 1)
    expected = met[1:].mean(axis=0)
    lift = np.log2((met + 0.5) / (expected + 0.5))
    learned = LEARNED * np.clip(lift / 2, -1, 1.5) + (1 - LEARNED) * plain

    batch = _align(A, B, LA, LB, learned.astype(np.float32), pairing)
    apart = _apart(batch.score, whole).reshape(SHUFFLES + 1, n)
    limit = float(np.quantile(apart[1:], FALSE_SHARE))
    found = (apart[1:] < limit).sum(axis=1)
    related = np.flatnonzero(apart[0] < limit)

    aligned: dict[int, list[tuple[str | None, str | None]]] = {
        int(row): [] for row in related
    }
    for rows, i, j, step in _walk(_Batch(batch.score[:n], batch.way[:n]), la, lb):
        for row, x, y, s in zip(rows, i, j, step, strict=True):
            if int(row) in aligned:
                aligned[int(row)].append(
                    (
                        None if s == 2 else names_a[a[row, x - 1]],
                        None if s == 1 else names_b[b[row, y - 1]],
                    )
                )
    matches = sorted(
        (
            Match(concepts[row], round(1 - float(apart[0, row]), 3), pairs[::-1], 0)
            for row, pairs in aligned.items()
        ),
        key=lambda m: (-m.fit, m.concept),
    )

    meets: dict[tuple[str, str], list[str]] = {}
    for match in matches:
        for pair in match.aligned:
            if (
                pair[0]
                and pair[1]
                and match.concept not in meets.setdefault((pair[0], pair[1]), [])
            ):
                meets[pair[0], pair[1]].append(match.concept)
    correspondences: list[dict[str, Any]] = [
        {
            "first": x,
            "second": y,
            "count": len(where),
            "byChance": round(float(expected[at_a[x], at_b[y]]), 1),
            "concepts": where,
        }
        for (x, y), where in meets.items()
        if len(where) >= 3 and lift[0, at_a[x], at_b[y]] > 1
    ]
    correspondences.sort(key=lambda c: (-int(c["count"]), c["first"], c["second"]))

    def ended(match: Match) -> Match:
        tails = [
            whole_words[match.concept][side][len(words[match.concept][side]) :]
            for side in (0, 1)
        ]
        most = max(map(len, tails))
        padded = [[None] * (most - len(tail)) + tail for tail in tails]
        rest = list(zip(padded[0], padded[1], strict=True))
        return match._replace(aligned=match.aligned + rest, ending=most)

    matches = [ended(match) for match in matches]
    return Comparison(
        n, matches, round(float(found.mean()), 1), int(found.max()), correspondences
    )


#: More words than this many times chance, and two languages are said to share them. Of
#: 100 pairs with no known contact, 3 pass it, one of which has loans from a third
#: language; the most of :data:`SHUFFLES` shufflings let 13 pass.
CLEARLY = 4

#: How many of the meanings at either end of the ranking are counted apart.
BASIC = 100


def meanings(lexicons: Path) -> dict[str, tuple[str, int]]:
    """Each meaning's English name, and its place from the most basic, at 1."""
    path = lexicons / "words-base.tsv"
    if not path.exists():
        return {}
    found: dict[str, tuple[str, int]] = {}
    with open(path, encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t", quoting=csv.QUOTE_NONE):
            place = row.get("position_in_ranking") or ""
            if row.get("id_nelex") and place.isdigit():
                found[row["id_nelex"]] = (
                    row.get("gloss_en") or row["id_nelex"],
                    int(place),
                )
    return found


def _by_id(path: Path) -> dict[str, dict[str, str]]:
    if not path.exists():
        return {}
    with open(path, encoding="utf-8", newline="") as handle:
        rows = csv.DictReader(handle, delimiter="\t", quoting=csv.QUOTE_NONE)
        return {row["id"]: row for row in rows}


def kinship(lexicons: Path, first: str, second: str) -> dict[str, Any]:
    """The family of each language, and whether it is one, as far as is on record.

    A language without a classification is looked up by its branch. That can show it to
    be kin, but not that it is not: a few of those branches are wrong.
    """
    families = _by_id(lexicons / "families.tsv")
    languages = _by_id(lexicons / "languages.tsv")
    names = {
        f.get("glottocode") or f["id"]: f["name"]
        for f in families.values()
        if not f.get("parent_id")
    }

    def root(language: dict[str, str]) -> str | None:
        family = families.get(language.get("family_id") or "")
        passed: set[str] = set()
        while family and family.get("parent_id") and family["id"] not in passed:
            passed.add(family["id"])
            family = families.get(family["parent_id"])
        return (family.get("glottocode") or family["id"]) if family else None

    pair = [languages.get(i, {}) for i in (first, second)]
    sure = [language.get("classification") or None for language in pair]
    tops = [known or root(x) for known, x in zip(sure, pair, strict=True)]
    if tops[0] and tops[0] == tops[1] and tops[0] in names:
        return {"related": True, "families": [names[tops[0]]] * 2}
    # An isolate is its own family, and has no name as one
    if sure[0] and sure[1] and sure[0] != sure[1]:
        return {"related": False, "families": [names.get(top or "") for top in sure]}
    return {"related": None, "families": [None, None]}


def explain(lexicons: Path, first: str, second: str) -> dict[str, Any] | None:
    """What two languages share, and what speaks for it. Nothing for short lists."""
    # Compared in one fixed order, so that a pair has one answer either way round
    one, other = sorted((first, second))
    turned = one != first
    lexicon = calculator.Lexicon(lexicons)
    forms = (lexicon.forms(one), lexicon.forms(other))
    result = compare(*forms)
    if result is None:
        return None
    named = meanings(lexicons)
    seldom = {c for c, (_, place) in named.items() if place <= BASIC}
    often = {c for c, (_, place) in named.items() if place > len(named) - BASIC}

    def pair(x: Any, y: Any) -> list[Any]:
        return [y, x] if turned else [x, y]

    def share(among: set[str]) -> dict[str, int]:
        asked = {
            c for c in among if all(c in f and sounds_of(f[c].ipa or "") for f in forms)
        }
        return {
            "related": sum(m.concept in asked for m in result.related),
            "of": len(asked),
        }

    words = [
        {
            "conceptId": m.concept,
            "meaning": named.get(m.concept, (m.concept.split("::")[0], 0))[0],
            "words": pair(*(f[m.concept].word_form for f in forms)),
            "sounds": [pair(*met) for met in m.aligned],
            "fit": m.fit,
            "ending": m.ending,
        }
        for m in result.related
    ]
    return {
        "languages": [first, second],
        "kinship": kinship(lexicons, first, second),
        "compared": result.compared,
        "beyondChance": len(words) > CLEARLY * result.by_chance,
        "related": words,
        "byChance": result.by_chance,
        "mostByChance": result.most_by_chance,
        "shuffles": SHUFFLES,
        "correspondences": [
            {
                "sounds": pair(c["first"], c["second"]),
                "count": c["count"],
                "byChance": c["byChance"],
                "conceptIds": c["concepts"],
            }
            for c in result.correspondences
        ],
        "basic": share(seldom),
        "leastBasic": share(often),
    }
