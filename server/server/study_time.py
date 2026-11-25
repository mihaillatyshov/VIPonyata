"""Time spent studying, excluding gaps beyond the inactivity threshold.

Only student interactions extend the active window. Reading and autosaving do not.
All timestamps use the same local, naive datetime convention as the existing DB.
"""
from datetime import datetime

TEST_IDLE_SECONDS = 15 * 60
QUIZLET_IDLE_SECONDS = 2 * 60


def record_activity(attempt, started_at: datetime, event_at: datetime, idle_seconds: int) -> None:
    last = attempt.last_activity_at or started_at
    if event_at <= last:
        return  # Retries and overlapping tabs must not count time twice.
    attempt.paused_seconds = (attempt.paused_seconds or 0) + max(
        0, (event_at - last).total_seconds() - idle_seconds)
    attempt.last_activity_at = event_at


def elapsed_seconds(attempt, started_at: datetime, ended_at: datetime, idle_seconds: int) -> int:
    last = attempt.last_activity_at or started_at
    tail_pause = max(0, (ended_at - last).total_seconds() - idle_seconds)
    total = (ended_at - started_at).total_seconds() - (attempt.paused_seconds or 0) - tail_pause
    # Datetimes have microsecond precision; avoid floating-point cancellation losing a whole second.
    return max(0, int(round(total, 6)))
