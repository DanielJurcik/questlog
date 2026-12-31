"""Per-member activity event entities (level-ups, badges, quests, ...)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.event import EventEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import GAME_EVENT_TYPES, SIGNAL_GAME_EVENT
from .coordinator import QuestLogConfigEntry, QuestLogCoordinator
from .entity import QuestLogMemberEntity, add_entities_as_they_appear
from .logic import event_data

PARALLEL_UPDATES = 0


async def async_setup_entry(hass: HomeAssistant, entry: QuestLogConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    coordinator = entry.runtime_data
    add_entities_as_they_appear(
        entry,
        async_add_entities,
        lambda: list(coordinator.data.members_by_id),
        lambda member_id: [MemberActivity(coordinator, member_id)],
    )


class MemberActivity(QuestLogMemberEntity, EventEntity):
    """Fires when this member completes a task, levels up, earns a badge, and so on."""

    _attr_translation_key = "activity"
    _attr_event_types = GAME_EVENT_TYPES

    def __init__(self, coordinator: QuestLogCoordinator, member_id: str) -> None:
        super().__init__(coordinator, member_id, "activity")

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass,
                SIGNAL_GAME_EVENT.format(entry_id=self.coordinator.config_entry.entry_id),
                self._handle_game_event,
            )
        )

    @callback
    def _handle_game_event(self, event: dict[str, Any]) -> None:
        if event.get("userId") != self.member_id or event.get("type") not in GAME_EVENT_TYPES:
            return
        data = event_data(event, self.coordinator.data.members_by_id, self.coordinator.household_id)
        data.pop("household_id", None)
        data.pop("user_id", None)
        self._trigger_event(event["type"], data)
        self.async_write_ha_state()
