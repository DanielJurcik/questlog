"""Constants for the QuestLog integration."""

from __future__ import annotations

from datetime import timedelta

from homeassistant.const import Platform

DOMAIN = "questlog"
VERSION = "0.3.0"

PLATFORMS: list[Platform] = [Platform.TODO, Platform.SENSOR, Platform.BINARY_SENSOR, Platform.EVENT]

# Polling is only a safety net while the live stream is connected.
SCAN_INTERVAL_STREAMING = timedelta(minutes=5)
SCAN_INTERVAL_POLLING = timedelta(seconds=30)

# Completed tasks younger than this still show (checked off) in the to-do lists.
COMPLETED_WINDOW = timedelta(days=7)

CARD_URL = "/questlog_static/questlog-card.js"

SIGNAL_GAME_EVENT = "questlog_game_event_{entry_id}"

# Live-stream messages that only mean "something changed, refetch".
CHANGE_HINTS = frozenset({"tasks_changed", "lists_changed", "rewards_changed", "members_changed", "categories_changed"})

# Gamification events, fired on the bus as `questlog_<type>` and on each member's activity event entity.
GAME_EVENT_TYPES = [
    "task_completed",
    "xp_gained",
    "level_up",
    "streak_updated",
    "streak_broken",
    "quest_completed",
    "achievement_unlocked",
    "skill_level_up",
    "reward_redeemed",
    "reward_approved",
    "reward_rejected",
]
