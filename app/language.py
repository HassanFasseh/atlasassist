"""Lightweight language detection for French, English, Arabic, and Moroccan Darija."""

from __future__ import annotations

import re
from typing import Literal

Language = Literal["fr", "en", "ar", "darija"]
ReplyLanguage = Literal["fr", "en", "ar"]

_ARABIC = re.compile(r"[\u0600-\u06ff]")
_LETTER = re.compile(r"[^\W\d_]")
_WORD = re.compile(r"\w+")
# Latin Darija writes Arabic sounds with digits inside words, as in "n9dar" or "ch7al".
_DIGIT_WORD = re.compile(r"^(?=.*[a-z]{2})[a-z]*[379][a-z]+$|^[a-z]{2,}3$")
_DARIJA_LATIN = frozenset(
    "bach bghit bghina chno chnou daba dial dyal dyali dyalek dyalo hadi hadik hadchi kayn kayna "
    "khass khassni kifach kifash machi mabghach makhdamch makaynch nsit nafs wach wash 3la 3lach "
    "3andi ma3reftch mzyan".split()
)
_DARIJA_ARABIC = frozenset(
    "كيفاش واش ديال ديالي ديالك علاش شنو بغيت دابا خاصني ماشي كاين كاينة هادشي عندي نبدلو معرفتش".split()
)
_FRENCH = frozenset(
    "le la les l un une des du de d et est sont en dans pour par sur avec sans que qui quel quelle "
    "comment pourquoi je j mon ma mes vous votre il elle ce cette ne n pas faut peut au aux ou où à".split()
)
_ENGLISH = frozenset(
    "the a an of and is are in on to for by with without that which what how why i my you your it "
    "this do does not can should at or from when be have".split()
)


def detect_language(text: str) -> Language:
    """Return the most likely supported language, defaulting to French."""

    letters = len(_LETTER.findall(text))
    words = _WORD.findall(text.lower())
    if letters and len(_ARABIC.findall(text)) / letters > 0.3:
        return "darija" if _DARIJA_ARABIC.intersection(words) else "ar"

    digit_words = sum(bool(_DIGIT_WORD.match(word)) for word in words)
    if _DARIJA_LATIN.intersection(words) or digit_words >= 2:
        return "darija"

    french = sum(word in _FRENCH for word in words)
    english = sum(word in _ENGLISH for word in words)
    return "en" if english > french else "fr"


def reply_language(question: str) -> ReplyLanguage:
    """Choose the answer language; Darija is answered in the language of its script."""

    language = detect_language(question)
    if language == "darija":
        return "ar" if _ARABIC.search(question) else "fr"
    return language
