"""Compare typed answers with the base text, never with a reading annotation."""
import re
from html.parser import HTMLParser

_RUBY = re.compile(r"<ruby\b[^>]*>[\s\S]*?</ruby\s*>", re.IGNORECASE)


class _RubyBaseParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.hidden_depth = 0

    def handle_starttag(self, tag, attrs):
        if self.hidden_depth or tag in ("rt", "rp"):
            self.hidden_depth += 1

    def handle_endtag(self, tag):
        if self.hidden_depth:
            self.hidden_depth -= 1

    def handle_data(self, data):
        if not self.hidden_depth:
            self.parts.append(data)


def ruby_base_text(value: str) -> str:
    def base(match: re.Match) -> str:
        parser = _RubyBaseParser()
        parser.feed(match.group())
        parser.close()
        return "".join(parser.parts)

    return _RUBY.sub(base, value)


def formatted_answer_text(value: str) -> str:
    """Ctrl+B formatting must not become part of a typed expected answer."""
    return re.sub(r"</?(?:strong|b)\b[^>]*>", "", ruby_base_text(value), flags=re.IGNORECASE)
