"""QuestLog binary sensors."""

from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .coordinator import QuestLogConfigEntry, QuestLogCoordinator
from .entity import QuestLogEntity, QuestLogMemberEntity, add_entities_as_they_appear
from .logic import parse_iso

PARALLEL_UPDATES = 0


async def async_setup_entry(hass: HomeAssistant, entry: QuestLogConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    coordinator = entry.runtime_data
    async_add_entities([HouseholdOverdue(coordinator)])
    add_entities_as_they_appear(
        entry,
        async_add_entities,
        lambda: list(coordinator.data.members_by_id),
        lambda member_id: [DailyGoal(coordinator, member_id)],
    )


class HouseholdOverdue(QuestLogEntity, BinarySensorEntity):
    """On when any open task in the household is past its due time."""

    _attr_translation_key = "overdue_tasks"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(self, coordinator: QuestLogCoordinator) -> None:
        super().__init__(coordinator, "overdue_tasks")

    @property
    def is_on(self) -> bool:
        now = dt_util.utcnow()
        return any(not t["completedAt"] and t["dueAt"] and parse_iso(t["dueAt"]) < now for t in self.coordinator.data.tasks)


class DailyGoal(QuestLogMemberEntity, BinarySensorEntity):
    """On once the member has completed at least one task today (which keeps their streak alive)."""

    _attr_translation_key = "daily_goal"

    def __init__(self, coordinator: QuestLogCoordinator, member_id: str) -> None:
        super().__init__(coordinator, member_id, "daily_goal")

    @property
    def is_on(self) -> bool | None:
        member = self.member
        return member["completedToday"] >= 1 if member else None
