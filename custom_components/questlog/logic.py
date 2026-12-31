"""Pure helpers with no Home Assistant imports, so they can be unit tested on their own."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, date, datetime, time, tzinfo
import json
from typing import Any

# The backend stores "due on a day, no particular time" as 23:59 local time.
END_OF_DAY = time(23, 59)


def parse_iso(value: str) -> datetime:
    """Parse an ISO-8601 timestamp from the API (which uses a trailing Z)."""
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def to_api_timestamp(value: datetime) -> str:
    """Format an aware datetime the way the API does: UTC with a trailing Z."""
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def due_from_api(due_at: str | None, tz: tzinfo) -> date | datetime | None:
    """API due timestamp -> to-do item due: a date when it means 'end of that day', else a datetime."""
    if not due_at:
        return None
    local = parse_iso(due_at).astimezone(tz)
    if local.time().replace(second=0, microsecond=0) == END_OF_DAY:
        return local.date()
    return local


def due_to_api(due: date | datetime | None, tz: tzinfo) -> str | None:
    """To-do item due -> API timestamp. A bare date becomes 23:59 local time that day."""
    if due is None:
        return None
    if isinstance(due, datetime):
        return to_api_timestamp(due if due.tzinfo else due.replace(tzinfo=tz))
    return to_api_timestamp(datetime.combine(due, END_OF_DAY, tzinfo=tz))


def same_due(a: str | None, b: str | None) -> bool:
    """Compare two API timestamps to the minute, ignoring formatting differences."""
    if a is None or b is None:
        return a is b
    return parse_iso(a).replace(second=0, microsecond=0) == parse_iso(b).replace(second=0, microsecond=0)


def find_member(members: Iterable[dict[str, Any]], query: str) -> dict[str, Any] | None:
    """Find a member by user id, exact name, or unique name prefix (case-insensitive)."""
    members = list(members)
    for m in members:
        if m["userId"] == query:
            return m
    q = query.strip().casefold()
    exact = [m for m in members if m["name"].casefold() == q]
    if len(exact) == 1:
        return exact[0]
    prefix = [m for m in members if m["name"].casefold().startswith(q)]
    return prefix[0] if len(prefix) == 1 else None


def find_by_title(items: Iterable[dict[str, Any]], title: str, key: str = "title") -> dict[str, Any] | None:
    """Find an item by exact title, else a unique partial match (case-insensitive)."""
    items = list(items)
    q = title.strip().casefold()
    exact = [i for i in items if i[key].casefold() == q]
    if exact:
        return exact[0]
    partial = [i for i in items if q in i[key].casefold()]
    return partial[0] if len(partial) == 1 else None


def sort_tasks(tasks: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Open tasks first (soonest due, then manual order), then completed (most recent first)."""

    def key(t: dict[str, Any]) -> tuple:
        if t.get("completedAt"):
            return (1, -parse_iso(t["completedAt"]).timestamp(), 0, "")
        due = parse_iso(t["dueAt"]).timestamp() if t.get("dueAt") else float("inf")
        return (0, due, t.get("position", 0), t.get("createdAt", ""))

    return sorted(tasks, key=key)


def event_data(event: dict[str, Any], members_by_id: dict[str, dict[str, Any]], household_id: str) -> dict[str, Any]:
    """Flatten a gamification event into bus-event data that is easy to use in automations."""
    user_id = event.get("userId")
    member = members_by_id.get(user_id) if user_id else None
    data: dict[str, Any] = {
        "household_id": household_id,
        "user_id": user_id,
        "member": member["name"] if member else None,
    }
    for k, v in (event.get("payload") or {}).items():
        data[_snake(k)] = v
    if event.get("seq") is not None:
        data["seq"] = event["seq"]
    return data


def _snake(name: str) -> str:
    return "".join(f"_{c.lower()}" if c.isupper() else c for c in name).lstrip("_")


class SseParser:
    """Incremental Server-Sent Events parser: feed it lines, get decoded JSON events back."""

    def __init__(self) -> None:
        self._data: list[str] = []

    def feed(self, line: str) -> dict[str, Any] | None:
        line = line.rstrip("\r\n")
        if line == "":
            if not self._data:
                return None
            payload, self._data = "".join(self._data), []
            return json.loads(payload)
        if line.startswith("data:"):
            self._data.append(line[5:].lstrip(" "))
        # Comment lines (": ping") and other fields are ignored.
        return None
