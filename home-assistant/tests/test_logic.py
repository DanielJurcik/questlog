"""Tests for the Home Assistant-independent helpers. Run: python3 -m unittest discover home-assistant/tests"""

from datetime import UTC, date, datetime
import importlib.util
from pathlib import Path
import unittest
from zoneinfo import ZoneInfo

# Load logic.py directly: importing the package would pull in Home Assistant.
_spec = importlib.util.spec_from_file_location(
    "questlog_logic", Path(__file__).parents[2] / "custom_components" / "questlog" / "logic.py"
)
logic = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(logic)

TZ = ZoneInfo("Europe/Bratislava")


class DueConversion(unittest.TestCase):
    def test_end_of_day_becomes_a_date(self):
        # 23:59 in Bratislava (UTC+1 in winter) = 22:59Z
        self.assertEqual(logic.due_from_api("2026-12-30T22:59:00.000Z", TZ), date(2026, 12, 30))

    def test_specific_time_stays_a_datetime(self):
        due = logic.due_from_api("2026-12-30T17:00:00.000Z", TZ)
        self.assertIsInstance(due, datetime)
        self.assertEqual((due.hour, due.minute), (18, 0))

    def test_none(self):
        self.assertIsNone(logic.due_from_api(None, TZ))
        self.assertIsNone(logic.due_to_api(None, TZ))

    def test_date_to_api_is_local_end_of_day_in_utc(self):
        self.assertEqual(logic.due_to_api(date(2026, 12, 30), TZ), "2026-12-30T22:59:00.000Z")
        self.assertEqual(logic.due_to_api(date(2026, 7, 1), TZ), "2026-07-01T21:59:00.000Z", "summer time")

    def test_datetime_round_trip(self):
        local = datetime(2026, 12, 30, 18, 30, tzinfo=TZ)
        api = logic.due_to_api(local, TZ)
        self.assertEqual(api, "2026-12-30T17:30:00.000Z")
        self.assertEqual(logic.due_from_api(api, TZ), local)

    def test_naive_datetime_uses_home_timezone(self):
        self.assertEqual(logic.due_to_api(datetime(2026, 12, 30, 9, 0), TZ), "2026-12-30T08:00:00.000Z")

    def test_same_due(self):
        self.assertTrue(logic.same_due("2026-12-30T17:30:00.000Z", "2026-12-30T18:30:00+01:00"))
        self.assertTrue(logic.same_due(None, None))
        self.assertFalse(logic.same_due(None, "2026-12-30T17:30:00.000Z"))
        self.assertFalse(logic.same_due("2026-12-30T17:30:00.000Z", "2026-12-30T17:31:00.000Z"))


MEMBERS = [
    {"userId": "u1", "name": "Dana"},
    {"userId": "u2", "name": "Milo"},
    {"userId": "u3", "name": "Mila"},
]


class Lookup(unittest.TestCase):
    def test_member_by_id_name_and_prefix(self):
        self.assertEqual(logic.find_member(MEMBERS, "u2")["name"], "Milo")
        self.assertEqual(logic.find_member(MEMBERS, "dana")["userId"], "u1")
        self.assertEqual(logic.find_member(MEMBERS, "Da")["userId"], "u1")

    def test_ambiguous_prefix_is_not_guessed(self):
        self.assertIsNone(logic.find_member(MEMBERS, "Mil"))
        self.assertIsNone(logic.find_member(MEMBERS, "nobody"))

    def test_task_by_title(self):
        tasks = [{"title": "Take out the trash"}, {"title": "Take out recycling"}, {"title": "Vacuum"}]
        self.assertEqual(logic.find_by_title(tasks, "vacuum")["title"], "Vacuum")
        self.assertEqual(logic.find_by_title(tasks, "trash")["title"], "Take out the trash")
        self.assertIsNone(logic.find_by_title(tasks, "take out"), "ambiguous partial")

    def test_list_by_name_key(self):
        self.assertEqual(logic.find_by_title([{"name": "Chores"}], "chores", key="name"), {"name": "Chores"})


class Sorting(unittest.TestCase):
    def test_open_by_due_then_completed_newest_first(self):
        tasks = [
            {"id": "done-old", "completedAt": "2026-12-28T10:00:00Z", "dueAt": None},
            {"id": "no-due", "completedAt": None, "dueAt": None, "position": 0, "createdAt": "a"},
            {"id": "due-later", "completedAt": None, "dueAt": "2026-12-31T10:00:00Z"},
            {"id": "done-new", "completedAt": "2026-12-29T10:00:00Z", "dueAt": None},
            {"id": "due-soon", "completedAt": None, "dueAt": "2026-12-30T10:00:00Z"},
        ]
        self.assertEqual([t["id"] for t in logic.sort_tasks(tasks)], ["due-soon", "due-later", "no-due", "done-new", "done-old"])


class Events(unittest.TestCase):
    def test_event_data_is_flat_and_snake_case(self):
        event = {"type": "achievement_unlocked", "seq": 7, "userId": "u2", "payload": {"achievementId": "early_bird", "name": "Early Bird", "xp": 50}}
        data = logic.event_data(event, {m["userId"]: m for m in MEMBERS}, "h1")
        self.assertEqual(
            data,
            {"household_id": "h1", "user_id": "u2", "member": "Milo", "achievement_id": "early_bird", "name": "Early Bird", "xp": 50, "seq": 7},
        )

    def test_unknown_member(self):
        data = logic.event_data({"type": "level_up", "userId": "zz", "payload": {"from": 1, "to": 2}}, {}, "h1")
        self.assertIsNone(data["member"])
        self.assertEqual(data["to"], 2)


class Sse(unittest.TestCase):
    def test_parses_frames_and_ignores_comments(self):
        p = logic.SseParser()
        out = [p.feed(line) for line in [": connected\n", "\n", 'data: {"type":"tasks_changed"}\n', "\n", ": ping\n", "\n", 'data: {"a":\n', "data: 1}\n", "\n"]]
        self.assertEqual([e for e in out if e], [{"type": "tasks_changed"}, {"a": 1}])

    def test_crlf(self):
        p = logic.SseParser()
        self.assertIsNone(p.feed('data: {"x": 2}\r\n'))
        self.assertEqual(p.feed("\r\n"), {"x": 2})


class Timestamps(unittest.TestCase):
    def test_to_api_timestamp(self):
        self.assertEqual(logic.to_api_timestamp(datetime(2026, 12, 30, 12, 0, tzinfo=UTC)), "2026-12-30T12:00:00.000Z")


if __name__ == "__main__":
    unittest.main()
