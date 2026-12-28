"""How a record's years are written."""

from __future__ import annotations


def format_year(year: int | None) -> str | None:
    """``-3000`` → ``"3000 BCE"``; ``500`` → ``"500 CE"``; ``None`` → ``None``.

    There was no year 0: a record that ends in it ends as the first one begins.
    """
    if year is None:
        return None
    return f"{-year} BCE" if year < 0 else f"{max(year, 1)} CE"


def span(start: int | None, end: int | None) -> str | None:
    """The years as far as they are recorded. One with no end is not called living."""
    if start is not None and end is not None:
        first, last = format_year(start), format_year(end)
        return first if start == end else f"{first} to {last}"
    if start is not None:
        return f"From {format_year(start)}"
    return None if end is None else f"Until {format_year(end)}"
