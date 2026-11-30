"""Dictation compares only the teacher's spelling and explicitly saved readings."""
import re
import unicodedata
from difflib import SequenceMatcher
from functools import lru_cache

KANJI = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]")
ANNOTATION = re.compile(r"<ruby>(.*?)<rt>(.*?)</rt></ruby>|([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆]+)【([^【】]+)】")


def ignored(char: str) -> bool:
    return char.isspace() or unicodedata.category(char).startswith("P")


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKC", value)
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in value if not ignored(c))


def redact_scripts(value):
    if isinstance(value, list):
        return [redact_scripts(item) for item in value]
    if isinstance(value, dict):
        return {key: redact_scripts(item) for key, item in value.items()
                if not (value.get("name") == "dictation" and key == "meta_scripts")}
    return value


def chunks(script: str) -> list[list[str]]:
    result = []
    end = 0
    for match in ANNOTATION.finditer(script):
        result.extend([[c] for c in script[end:match.start()]])
        base, reading = (match.group(1), match.group(2)) if match.group(1) is not None else (match.group(3), match.group(4))
        result.append([base, reading] if normalize(reading) else [base])
        end = match.end()
    result.extend([[c] for c in script[end:]])
    return result


def base_text(script: str) -> str:
    return "".join(part[0] for part in chunks(script))


@lru_cache(maxsize=2048)
def feedback_readings(script: str) -> str:
    """Fill display readings without replacing the teacher's saved annotations."""
    from server.furigana import _kanji_ruby, add_readings
    parts = []
    end = 0
    for match in ANNOTATION.finditer(script):
        parts.append(add_readings(script[end:match.start()]))
        base, reading = (match.group(1), match.group(2)) if match.group(1) is not None else (match.group(3), match.group(4))
        parts.append(_kanji_ruby(base, reading) if reading else add_readings(base))
        end = match.end()
    parts.append(add_readings(script[end:]))
    return "".join(parts)


def feedback_with_readings(result: dict, script: str) -> dict:
    """Add readings to saved results without changing their scores or highlights."""
    target = "".join(symbol["text"] for symbol in result.get("target", []))
    annotated = result.get("target_script")
    if annotated is None and script and "answer" in result:
        annotated = compare(result["answer"], script)["target_script"]
    if annotated is None or unicodedata.normalize("NFKC", base_text(annotated)) != target:
        annotated = target
    updated = {**result, "target_script": feedback_readings(annotated)}
    if result.get("correction"):
        updated["correction"] = feedback_with_readings(result["correction"], script)
    return updated


def tasks_with_feedback_readings(tasks: list[dict]) -> list[dict]:
    return [
        {**task, "results": {
            segment_id: feedback_with_readings(result, task.get("meta_scripts", {}).get(segment_id, ""))
            for segment_id, result in task.get("results", {}).items()
        }} if task.get("name") == "dictation" else task
        for task in tasks
    ]


def compare(answer: str, script: str) -> dict:
    """Find the closest path through spelling/reading alternatives, without enumerating combinations."""
    entered = normalize(answer)
    row = [(j, "") for j in range(len(entered) + 1)]
    for alternatives in chunks(script):
        paths = []
        for alternative in alternatives:
            candidate = row
            for char in normalize(alternative):
                next_row = [(candidate[0][0] + 1, candidate[0][1])]
                for j, actual in enumerate(entered, 1):
                    best = min((candidate[j][0] + 1, candidate[j][1]),
                               (next_row[j - 1][0] + 1, next_row[j - 1][1]),
                               (candidate[j - 1][0] + (char != actual), candidate[j - 1][1]), key=lambda x: x[0])
                    next_row.append(best)
                candidate = next_row
            annotated = (f"<ruby>{alternative}<rt>{alternatives[1]}</rt></ruby>"
                         if len(alternatives) > 1 and alternative == alternatives[0] else alternative)
            paths.append([(cost, text + annotated) for cost, text in candidate])
        row = [min(values, key=lambda x: x[0]) for values in zip(*paths)]
    distance, target_script = row[-1]
    target = base_text(target_script)
    # Preserve the original punctuation and spacing in the feedback.
    a = unicodedata.normalize("NFKC", answer)
    b = unicodedata.normalize("NFKC", target)
    def key(c):
        return chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c
    entered_symbols, target_symbols = [], []
    for operation, i, ii, j, jj in SequenceMatcher(None, list(map(key, a)), list(map(key, b)), autojunk=False).get_opcodes():
        target_length = sum(not ignored(c) for c in b[j:jj])
        entered_index = 0
        for c in a[i:ii]:
            symbol = {"text": c, "status": "correct" if operation == "equal" else "warning" if ignored(c) else "error"}
            if operation == "delete" or (operation == "replace" and not ignored(c) and entered_index >= target_length):
                symbol["extra"] = True
            entered_symbols.append(symbol)
            entered_index += not ignored(c)
        target_symbols.extend({"text": c, "status": "correct" if operation == "equal" else "warning" if ignored(c) else "error"} for c in b[j:jj])
        missing_count = max(0, sum(not ignored(c) for c in b[j:jj]) - sum(not ignored(c) for c in a[i:ii]))
        entered_symbols.extend({"text": "", "status": "error", "missing": True} for _ in range(missing_count))
    return {"correct": bool(entered) and distance == 0, "mistakes_count": distance if entered else max(1, distance), "entered": entered_symbols,
            "target": target_symbols, "target_script": feedback_readings(target_script), "expected": base_text(script)}
