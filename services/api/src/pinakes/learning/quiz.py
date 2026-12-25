"""The quiz generator, for `GET /api/quiz` and `POST /api/quiz/score-map`.

Seven question generators over the corpus, a sampler that draws from them at
random, and the haversine that scores a place picked on the map. It draws from
`random.random` unless :func:`configure` gives it another source.

Rules to keep:

* **It asks about languages people may have heard of.** :func:`_well_known` keeps
  to those with many speakers, fewer the harder the quiz; only a corpus without
  enough of them falls back on the rest.
* **One option is right.** Regions come from Glottolog's six macro-areas, since
  "Africa" beside "West Africa" would make two; families are the topmost ones.

* **`generators` has no `mixed` key**, so `mixed` flattens all seven lists in
  declaration order (`geography` contributes two) and every *other* category
  draws from one. `cuisine` and `civilizations` are reachable **only** through
  `mixed` — the route's `validCategories` does not admit them, so asking for
  either by name is a 400.
* **A generator returns `None` when the corpus cannot supply its question**, and
  the sampler simply tries again: the loop is bounded by `count * 3` attempts,
  so a thin corpus yields a *short* quiz rather than an error or a hang.
* **The answer's shape depends on the question type**: an index for
  `multiple_choice`, the ordered list for `drag_sort`, a `{lat, lng}` for
  `map_click`. `JSON.stringify` drops an absent `hint`, so a language with no
  region has no `hint` key at all rather than a null one.
* **`options.indexOf(correct)` is read after the shuffle**, so a duplicated
  option — two families of the same name, say — makes the *first* one correct.
  Reproduced.
"""

from __future__ import annotations

import math
import random as _stdlib_random
from collections.abc import Callable, Sequence
from typing import Any, Final

from pinakes.analytics.jsmath import locale_int

Record = dict[str, Any]

#: `Math.random`, injectable. See :func:`configure`.
_random: Callable[[], float] = _stdlib_random.random


def configure(random_source: Callable[[], float] | None = None) -> None:
    """Point the sampler at a generator, or back at `random.random`."""
    global _random
    _random = _stdlib_random.random if random_source is None else random_source


#: `difficulty === "easy" ? 1500 : difficulty === "medium" ? 800 : 400` — note
#: that an unknown difficulty scores as *hard*, the tightest threshold.
_MAP_CLICK_THRESHOLD_KM: Final[dict[str, int]] = {"easy": 1500, "medium": 800}


# ── The three random primitives ──────────────────────────────────────────────


def shuffle(items: Sequence[Any]) -> list[Any]:
    """Fisher-Yates, walked from the end, exactly as the TypeScript walks it."""
    shuffled = list(items)
    for index in range(len(shuffled) - 1, 0, -1):
        swap = math.floor(_random() * (index + 1))
        shuffled[index], shuffled[swap] = shuffled[swap], shuffled[index]
    return shuffled


def pick_random(items: Sequence[Any], count: int) -> list[Any]:
    """``shuffleArray(arr).slice(0, count)`` — fewer than `count` is allowed."""
    return shuffle(items)[:count]


def make_id() -> str:
    """``Math.random().toString(36).slice(2, 10)`` — eight base-36 fraction digits.

    The digits are the exact base-36 expansion of the drawn double, which is
    what `Number.prototype.toString(36)` writes; V8 stops at the shortest
    round-trippable form, so a draw whose expansion terminates early yields a
    shorter id there. Both are opaque per-call identifiers — the *format* is the
    contract, not the digit-generation.
    """
    fraction = _random()
    digits: list[str] = []
    for _ in range(8):
        fraction *= 36
        digit = int(fraction)
        fraction -= digit
        digits.append("0123456789abcdefghijklmnopqrstuvwxyz"[digit])
        if fraction == 0:
            break
    return "".join(digits)


# ── Helpers the generators share ─────────────────────────────────────────────


def _truthy(value: Any) -> bool:
    if value is None or value is False or value == "":
        return False
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value != 0 and value == value
    return True


def _speakable(language: Record) -> bool:
    """``!l.isDialect && !l.isHistoricalVariant`` — five of the seven share it."""
    return not _truthy(language.get("isDialect")) and not _truthy(
        language.get("isHistoricalVariant")
    )


#: Total speakers, or countries for the few large languages without a count.
_KNOWN_FROM: Final[dict[str, tuple[int, int]]] = {
    "easy": (10_000_000, 15),
    "medium": (3_000_000, 10),
    "hard": (100_000, 5),
}


def _well_known(languages: Sequence[Record], difficulty: str) -> list[Record]:
    """The languages with enough speakers, or all of them if under four have."""
    speakers, countries = _KNOWN_FROM.get(difficulty, _KNOWN_FROM["hard"])
    known = [
        row
        for row in languages
        if float(row.get("totalSpeakers") or 0) >= speakers
        or len(row.get("countries") or []) >= countries
    ]
    return known if len({row.get("name") for row in known}) >= 4 else list(languages)


def _has_valid_coords(coords: Any) -> bool:
    """`hasValidCoords` — and `{0, 0}` is the missing-data sentinel, not a place."""
    if not isinstance(coords, dict):
        return False
    lat = coords.get("lat")
    lng = coords.get("lng")
    if isinstance(lat, bool) or isinstance(lng, bool):
        return False
    if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
        return False
    if lat != lat or lng != lng:
        return False
    if lat < -90 or lat > 90 or lng < -180 or lng > 180:
        return False
    return not (lat == 0 and lng == 0)


def _question(**fields: Any) -> Record:
    """A question with its `undefined` keys dropped, as `JSON.stringify` writes it."""
    return {key: value for key, value in fields.items() if value is not None}


# ── The seven generators ─────────────────────────────────────────────────────


#: What Glottolog files languages under for some other reason than descent.
_NOT_FAMILIES: Final[frozenset[str]] = frozenset(
    {
        "Artificial Language",
        "Bookkeeping",
        "Mixed Language",
        "Pidgin",
        "Sign Language",
        "Speech Register",
        "Unattested",
        "Unclassifiable",
    }
)


def _topmost(family_id: Any, family_by_id: dict[Any, Record]) -> Record | None:
    family = family_by_id.get(family_id)
    passed = set()
    while family is not None and family.get("id") not in passed:
        passed.add(family.get("id"))
        above = family_by_id.get(family.get("parentId"))
        if above is None:
            return family
        family = above
    return family


def _in_one_place(language: Record) -> bool:
    """Not Spanish, on record in thirty countries and yet in one macro-area:
    whoever answers South America is right and would be told otherwise."""
    return len(language.get("countries") or []) <= 6


def language_family_question(corpus: Corpus, difficulty: str) -> Record | None:
    """Which family does <language> belong to? The wrong answers are families of
    other languages that could have been asked about."""
    family_by_id = {row.get("id"): row for row in corpus.families}
    placed = [
        (row, family)
        for row in _well_known(
            [row for row in corpus.languages if _speakable(row)], difficulty
        )
        if (family := _topmost(row.get("familyId"), family_by_id)) is not None
        and family.get("name") not in _NOT_FAMILIES
    ]
    if len(placed) < 4:
        return None

    target, correct = pick_random(placed, 1)[0]
    others = list(
        dict.fromkeys(
            family.get("name")
            for family in [*(family for _, family in placed), *corpus.families]
            if family.get("name") not in {correct.get("name"), *_NOT_FAMILIES}
            and not family.get("parentId")
        )
    )
    likely = {family.get("name") for _, family in placed} - {correct.get("name")}
    pool = [name for name in others if name in likely] if len(likely) >= 3 else others
    options = shuffle([correct.get("name"), *pick_random(pool, 3)])
    return _question(
        id=make_id(),
        type="multiple_choice",
        category="families",
        difficulty=difficulty,
        question=f"Which language family does {target.get('name')} belong to?",
        options=options,
        answer=options.index(correct.get("name")),
        hint=(
            f"It is spoken in {_places(target.get('region'))}."
            if _truthy(target.get("region"))
            else None
        ),
        explanation=(
            f"{target.get('name')} belongs to the {correct.get('name')} family."
        ),
    )


def speaker_count_question(corpus: Corpus, difficulty: str) -> Record | None:
    """Sort four languages by speaker count — the only `languages` question."""
    with_speakers = [
        row
        for row in corpus.languages
        if float(row.get("totalSpeakers") or 0) > 0 and _speakable(row)
    ]
    # One language to a name and to a count, so that there is one right order
    by_count = {
        row.get("totalSpeakers"): row
        for row in {
            row.get("name"): row for row in _well_known(with_speakers, difficulty)
        }.values()
    }
    if len(by_count) < 4:
        return None

    selected = pick_random(list(by_count.values()), 4)
    selected.sort(key=lambda row: -(row.get("totalSpeakers") or 0))
    correct_order = [row.get("name") for row in selected]
    return _question(
        id=make_id(),
        type="drag_sort",
        category="languages",
        difficulty=difficulty,
        question="Which has the most speakers? Put the largest first.",
        options=shuffle(correct_order),
        answer=correct_order,
        explanation=", ".join(
            f"{row.get('name')}: "
            f"{locale_int(int(row.get('totalSpeakers') or 0))} speakers"
            for row in selected
        ),
    )


def map_click_question(corpus: Corpus, difficulty: str) -> Record | None:
    """Where is <language> spoken? Asked of those one point can stand for."""
    placed = [
        row
        for row in corpus.languages
        if _has_valid_coords(row.get("coordinates"))
        and _speakable(row)
        and _in_one_place(row)
        and ";" not in str(row.get("region") or "")
    ]
    if not placed:
        return None

    target = pick_random(_well_known(placed, difficulty), 1)[0]
    coords = target["coordinates"]
    region = _places(target.get("region"))
    return _question(
        id=make_id(),
        type="map_click",
        category="geography",
        difficulty=difficulty,
        question=f"Where is {target.get('name')} spoken?",
        answer={"lat": coords["lat"], "lng": coords["lng"]},
        hint=f"Look in {region}." if region else None,
        explanation=(
            f"The atlas places {target.get('name')} here. "
            "A single point stands for the whole area where it is spoken."
        ),
    )


def dish_origin_question(corpus: Corpus, difficulty: str) -> Record | None:
    """Where is a dish from? The answer is its cuisine's place on the map."""
    cuisine_by_id = {
        row.get("id"): row
        for row in corpus.cuisines
        if _has_valid_coords(row.get("coordinates"))
    }
    candidates = [
        row
        for row in corpus.cuisine_items
        if _truthy(row.get("name")) and row.get("cuisineId") in cuisine_by_id
    ]
    if not candidates:
        return None

    dish = pick_random(candidates, 1)[0]
    cuisine = cuisine_by_id[dish.get("cuisineId")]
    coords = cuisine["coordinates"]
    region = cuisine.get("region")
    name = cuisine.get("name")
    where = f" ({region})" if _truthy(region) else ""
    return _question(
        id=make_id(),
        type="map_click",
        category="cuisine",
        difficulty=difficulty,
        question=f"Where does the dish {dish.get('name')} come from?",
        answer={"lat": coords["lat"], "lng": coords["lng"]},
        hint=f"The region is {region}." if _truthy(region) else None,
        explanation=(
            f"{dish.get('name')} is a dish of {name} cooking{where}. "
            "The mark is the middle of that cuisine's area."
        ),
    )


#: How each order would put "the cat eats fish".
_WORD_ORDERS: Final[dict[str, tuple[str, str]]] = {
    "SVO": ("The cat eats fish", "subject, verb, object"),
    "SOV": ("The cat fish eats", "subject, object, verb"),
    "VSO": ("Eats the cat fish", "verb, subject, object"),
    "VOS": ("Eats fish the cat", "verb, object, subject"),
    "OVS": ("Fish eats the cat", "object, verb, subject"),
    "OSV": ("Fish the cat eats", "object, subject, verb"),
}


def word_order_question(corpus: Corpus, difficulty: str) -> Record | None:
    """In what order does <language> put a sentence? Not asked of a language with
    a free or a mixed order, for which more than one answer is right."""
    order_of = {
        row.get("languageId"): row.get("wordOrder")
        for row in corpus.grammar_features
        if row.get("wordOrder") in _WORD_ORDERS
    }
    described = [row for row in corpus.languages if row.get("id") in order_of]
    if len(described) < 4:
        return None

    language = pick_random(_well_known(described, difficulty), 1)[0]
    example, order = _WORD_ORDERS[str(order_of[language.get("id")])]
    wrong = [each for each, _ in _WORD_ORDERS.values() if each != example]
    # The two commonest orders are always there: without them it gives itself away
    usual = (_WORD_ORDERS["SVO"][0], _WORD_ORDERS["SOV"][0])
    common = [each for each in wrong if each in usual]
    rest = [each for each in wrong if each not in common]
    options = shuffle([example, *common, *pick_random(rest, 3 - len(common))])
    return _question(
        id=make_id(),
        type="multiple_choice",
        category="grammar",
        difficulty=difficulty,
        question=(
            f"If English words went in the order of {language.get('name')}, "
            "what would “The cat eats fish” become?"
        ),
        options=options,
        answer=options.index(example),
        explanation=f"{language.get('name')} usually goes {order}.",
    )


#: What each kind of script writes down.
_SCRIPT_KINDS: Final[dict[str, str]] = {
    "alphabet": "An alphabet: a letter for each consonant and vowel",
    "abjad": "An abjad: letters for consonants, and vowels mostly left out",
    "abugida": "An abugida: consonants, each marked with its vowel",
    "syllabary": "A syllabary: a sign for each syllable",
    "logographic": "A logographic script: a sign for each word or part of one",
    "featural": "A featural script: letters drawn after how sounds are made",
}


def writing_system_question(corpus: Corpus, difficulty: str) -> Record | None:
    """What kind of script is <name>? Over those in use whose kind is on record."""
    active = [
        row
        for row in corpus.writing_systems
        if _truthy(row.get("isActive")) and row.get("type") in _SCRIPT_KINDS
    ]
    if len(active) < 4:
        return None

    target = pick_random(active, 1)[0]
    kind = str(target["type"])
    wrong = pick_random([each for each in _SCRIPT_KINDS if each != kind], 3)
    options = shuffle([_SCRIPT_KINDS[each] for each in [kind, *wrong]])
    return _question(
        id=make_id(),
        type="multiple_choice",
        category="writing_systems",
        difficulty=difficulty,
        question=f"What kind of script is {target.get('name')}?",
        options=options,
        answer=options.index(_SCRIPT_KINDS[kind]),
        hint=(
            f"It looks like this: {target.get('sampleCharacters')}"
            if _truthy(target.get("sampleCharacters"))
            else None
        ),
        explanation=(
            f"{target.get('name')} is {_article(kind)}"
            + (
                f", first used in {target.get('originRegion')}"
                if _truthy(target.get("originRegion"))
                else ""
            )
            + "."
        ),
    )


def _article(kind: str) -> str:
    noun = f"{kind} script" if kind in ("logographic", "featural") else kind
    return f"{'an' if noun[0] == 'a' else 'a'} {noun}"


#: Glottolog's macro-areas, and what a reader would call them.
_MACRO_AREAS: Final[dict[str, str]] = {
    "Africa": "Africa",
    "Eurasia": "Europe or mainland Asia",
    "Papunesia": "Southeast Asia's islands, New Guinea or the Pacific",
    "Australia": "Australia",
    "North America": "North or Central America",
    "South America": "South America",
}


def _places(region: Any) -> str:
    """A region as it is recorded, with the macro-areas in plain words."""
    each = [part.strip() for part in str(region or "").split(";")]
    return " and ".join(_MACRO_AREAS.get(part, part) for part in each if part)


def region_question(corpus: Corpus, difficulty: str) -> Record | None:
    """In which part of the world is <language> spoken?"""
    placed = [
        row
        for row in corpus.languages
        if row.get("region") in _MACRO_AREAS
        and _speakable(row)
        and _in_one_place(row)
    ]
    if len(placed) < 4:
        return None

    target = pick_random(_well_known(placed, difficulty), 1)[0]
    right = _MACRO_AREAS[target["region"]]
    wrong = pick_random([each for each in _MACRO_AREAS.values() if each != right], 3)
    options = shuffle([right, *wrong])
    return _question(
        id=make_id(),
        type="multiple_choice",
        category="geography",
        difficulty=difficulty,
        question=f"In which part of the world is {target.get('name')} spoken?",
        options=options,
        answer=options.index(right),
        explanation=f"{target.get('name')} is spoken in {right}.",
    )


def chronology_item_count(difficulty: str) -> int:
    """3 / 4 / 5 items to order — and an unknown difficulty is `hard`."""
    return 3 if difficulty == "easy" else 4 if difficulty == "medium" else 5


def order_civilizations_chronologically(items: list[Record]) -> list[str]:
    """Earliest founding first. Pure and deterministic — the drag-sort answer."""
    return [
        str(item["name"]) for item in sorted(items, key=lambda item: item["year"])
    ]


def select_chronology_items(
    ordered: list[Record], count: int, difficulty: str
) -> list[Record] | None:
    """Draw `count` civilizations from a difficulty-scaled window.

    `ordered` must already be ascending by year. `hard` takes a **contiguous**
    run — the closest foundings the corpus has, and therefore the hardest to
    tell apart; `medium` draws from a window of `count * 3`; `easy` draws from
    the whole span.
    """
    total = len(ordered)
    if total < count:
        return None
    window_size = (
        count
        if difficulty == "hard"
        else min(total, count * 3)
        if difficulty == "medium"
        else total
    )
    start = math.floor(_random() * (total - window_size + 1))
    window = ordered[start : start + window_size]
    chosen = window if window_size == count else pick_random(window, count)
    return sorted(chosen, key=lambda item: item["year"])


def _format_founding_year(year: int) -> str:
    return f"{abs(year)} BCE" if year < 0 else f"{year} CE"


def civilization_chronology_question(
    corpus: Corpus, difficulty: str
) -> Record | None:
    """Order civilizations by founding date.

    A civilization with no recorded founding year is left out, and the first
    row wins for a repeated name — so a civilization recorded twice is asked about
    once, with its earliest-listed date.
    """
    by_name: dict[str, Record] = {}
    for feature in corpus.civilizations:
        properties = feature.get("properties") or {}
        name = properties.get("name")
        period = properties.get("timePeriod") or {}
        year = period.get("start")
        if not name or isinstance(year, bool) or not isinstance(year, (int, float)):
            continue
        if year != year or year == 0:
            continue
        by_name.setdefault(str(name), {"name": name, "year": year})

    items = sorted(by_name.values(), key=lambda item: item["year"])
    count = chronology_item_count(difficulty)
    selected = select_chronology_items(items, count, difficulty)
    if selected is None:
        return None

    correct_order = order_civilizations_chronologically(selected)
    return _question(
        id=make_id(),
        type="drag_sort",
        category="civilizations",
        difficulty=difficulty,
        question="Which came first? Put the earliest at the top.",
        options=shuffle(correct_order),
        answer=correct_order,
        explanation=", ".join(
            f"{item['name']}: {_format_founding_year(int(item['year']))}"
            for item in selected
        ),
    )


class Corpus:
    """The five tables the generators read, loaded once per request.

    Over there each generator called `storage.get*()` for itself and the storage
    singleton memoised the tables, so a ten-question quiz read each file once.
    Nothing is cached in this service (`lexicons/` says why), so the read is
    hoisted to the request instead — same rule, and the same reason, as
    `distance.calculator.Lexicon`.
    """

    __slots__ = (
        "languages",
        "families",
        "cuisines",
        "cuisine_items",
        "grammar_features",
        "writing_systems",
        "civilizations",
    )

    def __init__(
        self,
        *,
        languages: list[Record],
        families: list[Record],
        cuisines: list[Record],
        cuisine_items: list[Record],
        grammar_features: list[Record],
        writing_systems: list[Record],
        civilizations: list[Record],
    ) -> None:
        self.languages = languages
        self.families = families
        self.cuisines = cuisines
        self.cuisine_items = cuisine_items
        self.grammar_features = grammar_features
        self.writing_systems = writing_systems
        self.civilizations = civilizations


Generator = Callable[[Corpus, str], "Record | None"]

#: `generators`, in declaration order — which is the order `mixed` flattens.
GENERATORS: Final[dict[str, tuple[Generator, ...]]] = {
    "languages": (speaker_count_question,),
    "families": (language_family_question,),
    "grammar": (word_order_question,),
    "writing_systems": (writing_system_question,),
    "geography": (map_click_question, region_question),
    "cuisine": (dish_origin_question,),
    "civilizations": (civilization_chronology_question,),
}


def generate_quiz(
    corpus: Corpus, count: int, category: str, difficulty: str
) -> Record:
    """Draw up to `count` questions, giving up after `count * 3` attempts.

    A question already asked comes back only when there are too few others."""
    active: list[Generator] = (
        [generator for group in GENERATORS.values() for generator in group]
        if category == "mixed"
        else list(GENERATORS.get(category, ()))
    )
    if not active:
        return {"questions": [], "category": category, "difficulty": difficulty}

    questions: list[Record] = []
    repeats: list[Record] = []
    asked = set()
    attempts = 0
    max_attempts = count * 3
    while len(questions) < count and attempts < max_attempts:
        attempts += 1
        generator = active[math.floor(_random() * len(active))]
        question = generator(corpus, difficulty)
        if question is None:
            continue
        once = f"{question['question']} {sorted(map(str, question.get('options', [])))}"
        (repeats if once in asked else questions).append(question)
        asked.add(once)

    questions += repeats[: count - len(questions)]
    return {"questions": questions, "category": category, "difficulty": difficulty}


def score_map_click(answer: Record, guess: Record, difficulty: str) -> Record:
    """Great-circle distance, and whether it is inside the difficulty's radius.

    Spelled operation for operation as the TypeScript spells it — `(x * pi) / 180`
    rather than `math.radians`, `sin(x) ** 2` where it writes `** 2` and
    `sin(x) * sin(x)` nowhere — so the only divergence available is the last-ULP
    one in `atan2` that :mod:`pinakes.distance.calculator` documents.
    """
    radius_km = 6371
    d_lat = (float(guess["lat"]) - float(answer["lat"])) * math.pi / 180
    d_lng = (float(guess["lng"]) - float(answer["lng"])) * math.pi / 180
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(float(answer["lat"]) * math.pi / 180)
        * math.cos(float(guess["lat"]) * math.pi / 180)
        * math.sin(d_lng / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    distance_km = radius_km * c
    threshold = _MAP_CLICK_THRESHOLD_KM.get(difficulty, 400)
    return {"correct": distance_km <= threshold, "distanceKm": distance_km}
