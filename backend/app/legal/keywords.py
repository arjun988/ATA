"""Deterministic lexical matching, including combining marks in Indian scripts."""
import unicodedata

STOP_WORDS = frozenset("a an the is are was were be to of for in on and or with my me what which how can do does please about this that".split())


def terms(value: str) -> set[str]:
    value = unicodedata.normalize("NFKC", value).casefold()
    separated = "".join(ch if unicodedata.category(ch)[0] in "LNM" else " " for ch in value)
    return {term for term in separated.split() if len(term) > 1 and term not in STOP_WORDS}


def keyword_score(query: str, content: str) -> float:
    query_terms = terms(query)
    return len(query_terms & terms(content)) / max(len(query_terms), 1)
