"""QuestLog sensors: per-member progress and household task counts."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from homeassistant.components.sensor import SensorEntity, SensorEntityDescription, SensorStateClass
from homeassistant.const import UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .coordinator import QuestLogConfigEntry, QuestLogCoordinator, QuestLogSnapshot
from .entity import QuestLogEntity, QuestLogMemberEntity, add_entities_as_they_appear
from .logic import parse_iso

PARALLEL_UPDATES = 0


@dataclass(frozen=True, kw_only=True)
class MemberSensorDescription(SensorEntityDescription):
    value_fn: Callable[[dict[str, Any]], int | None]


@dataclass(frozen=True, kw_only=True)
class HouseholdSensorDescription(SensorEntityDescription):
    value_fn: Callable[[QuestLogSnapshot], int]


MEMBER_SENSORS: tuple[MemberSensorDescription, ...] = (
    MemberSensorDescription(key="level", translation_key="level", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["level"]),
    MemberSensorDescription(key="xp", translation_key="xp", native_unit_of_measurement="XP", state_class=SensorStateClass.TOTAL, value_fn=lambda m: m["xp"]),
    MemberSensorDescription(
        key="xp_to_next_level",
        translation_key="xp_to_next_level",
        native_unit_of_measurement="XP",
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda m: m["xpForNextLevel"] - m["xpIntoLevel"],
    ),
    MemberSensorDescription(key="coins", translation_key="coins", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["coins"]),
    MemberSensorDescription(
        key="streak", translation_key="streak", native_unit_of_measurement=UnitOfTime.DAYS, state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["streak"]
    ),
    MemberSensorDescription(
        key="week_xp", translation_key="week_xp", native_unit_of_measurement="XP", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["weekXp"]
    ),
    MemberSensorDescription(key="rank", translation_key="rank", value_fn=lambda m: m["rank"]),
    MemberSensorDescription(key="due_today", translation_key="due_today", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["dueToday"]),
    MemberSensorDescription(key="overdue", translation_key="overdue", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["overdue"]),
    MemberSensorDescription(
        key="completed_today", translation_key="completed_today", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda m: m["completedToday"]
    ),
)


def _open(data: QuestLogSnapshot) -> list[dict[str, Any]]:
    return [t for t in data.tasks if not t["completedAt"]]


def _due_today(data: QuestLogSnapshot) -> int:
    now = dt_util.now()
    today = now.date()
    return sum(1 for t in _open(data) if t["dueAt"] and (due := dt_util.as_local(parse_iso(t["dueAt"]))) >= now and due.date() == today)


def _overdue(data: QuestLogSnapshot) -> int:
    now = dt_util.utcnow()
    return sum(1 for t in _open(data) if t["dueAt"] and parse_iso(t["dueAt"]) < now)


HOUSEHOLD_SENSORS: tuple[HouseholdSensorDescription, ...] = (
    HouseholdSensorDescription(key="open_tasks", translation_key="open_tasks", state_class=SensorStateClass.MEASUREMENT, value_fn=lambda d: len(_open(d))),
    HouseholdSensorDescription(key="due_today", translation_key="household_due_today", state_class=SensorStateClass.MEASUREMENT, value_fn=_due_today),
    HouseholdSensorDescription(key="overdue", translation_key="household_overdue", state_class=SensorStateClass.MEASUREMENT, value_fn=_overdue),
)


async def async_setup_entry(hass: HomeAssistant, entry: QuestLogConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    coordinator = entry.runtime_data
    async_add_entities(HouseholdSensor(coordinator, d) for d in HOUSEHOLD_SENSORS)
    add_entities_as_they_appear(
        entry,
        async_add_entities,
        lambda: list(coordinator.data.members_by_id),
        lambda member_id: [MemberSensor(coordinator, member_id, d) for d in MEMBER_SENSORS],
    )


class MemberSensor(QuestLogMemberEntity, SensorEntity):
    entity_description: MemberSensorDescription

    def __init__(self, coordinator: QuestLogCoordinator, member_id: str, description: MemberSensorDescription) -> None:
        super().__init__(coordinator, member_id, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> int | None:
        member = self.member
        return self.entity_description.value_fn(member) if member else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        # The level sensor carries the full member profile; the QuestLog card reads it from here.
        member = self.member
        if self.entity_description.key != "level" or member is None:
            return None
        return {
            "questlog_member_id": member["userId"],
            "member_name": member["name"],
            "role": member["role"],
            "xp": member["xp"],
            "xp_into_level": member["xpIntoLevel"],
            "xp_for_next_level": member["xpForNextLevel"],
            "coins": member["coins"],
            "streak": member["streak"],
            "week_xp": member["weekXp"],
            "rank": member["rank"],
            "helped_others": member["helpedOthers"],
            "completed_today": member["completedToday"],
            "due_today": member["dueToday"],
            "overdue": member["overdue"],
            # Skills with XP, best first: [{name, level, title, xp}]
            "skills": sorted(
                ({"name": s["name"], "level": s["level"], "title": s["title"], "xp": s["xp"]} for s in member.get("skills", [])),
                key=lambda s: -s["xp"],
            ),
        }


class HouseholdSensor(QuestLogEntity, SensorEntity):
    entity_description: HouseholdSensorDescription

    def __init__(self, coordinator: QuestLogCoordinator, description: HouseholdSensorDescription) -> None:
        super().__init__(coordinator, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> int:
        return self.entity_description.value_fn(self.coordinator.data)
