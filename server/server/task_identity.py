"""Stable identities for teacher tasks; student payloads discard meta_* fields."""
import json
from collections import defaultdict
from uuid import UUID, uuid4

TASK_ID_KEY = "meta_task_id"


def task_content_key(task: dict) -> str:
    return json.dumps({key: value for key, value in task.items() if key != TASK_ID_KEY},
                      ensure_ascii=False, sort_keys=True)


def ensure_task_ids(tasks: list[dict], previous_tasks: list[dict] | None = None) -> list[dict]:
    """Keep supplied IDs. Legacy clients may reuse only a unique exact-content match."""
    previous_by_content = defaultdict(list)
    for task in previous_tasks or []:
        if task.get(TASK_ID_KEY):
            previous_by_content[task_content_key(task)].append(task[TASK_ID_KEY])
    seen = set()
    result = []
    for task in tasks:
        task_id = task.get(TASK_ID_KEY)
        if task_id is not None:
            try:
                task_id = str(UUID(task_id))
            except (ValueError, TypeError, AttributeError) as error:
                raise ValueError("Invalid task ID") from error
            if task_id in seen:
                raise ValueError("Duplicate task ID")
        else:
            matches = previous_by_content[task_content_key(task)]
            task_id = matches[0] if len(matches) == 1 and matches[0] not in seen else str(uuid4())
        seen.add(task_id)
        result.append({**task, TASK_ID_KEY: task_id})
    return result
