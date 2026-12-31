"""Base entities for QuestLog."""

from __future__ import annotations

from collections.abc import Callable, Iterable
import dataclasses
from typing import Any

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, VERSION
from .coordinator import QuestLogConfigEntry, QuestLogCoordinator


class QuestLogEntity(CoordinatorEntity[QuestLogCoordinator]):
    """An entity on the household device."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: QuestLogCoordinator, key: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.household_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, coordinator.household_id)},
            name=coordinator.household_name,
            manufacturer="QuestLog",
            model="Household",
            sw_version=VERSION,
            entry_type=DeviceEntryType.SERVICE,
            configuration_url=coordinator.client.url,
        )


class QuestLogMemberEntity(CoordinatorEntity[QuestLogCoordinator]):
    """An entity on a household member's device."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: QuestLogCoordinator, member_id: str, key: str) -> None:
        super().__init__(coordinator)
        self.member_id = member_id
        household_id = coordinator.household_id
        member = coordinator.data.members_by_id[member_id]
        self._attr_unique_id = f"{household_id}_{member_id}_{key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, f"{household_id}_{member_id}")},
            name=member["name"],
            manufacturer="QuestLog",
            model="Household member",
            **_via_household(coordinator),
        )

    @property
    def member(self) -> dict[str, Any] | None:
        return self.coordinator.data.members_by_id.get(self.member_id)

    @property
    def available(self) -> bool:
        return super().available and self.member is not None


def _via_household(coordinator: QuestLogCoordinator) -> dict[str, Any]:
    """Link a member device to the household device.

    Home Assistant 2026.12 deprecates `via_device` (an identifier) in favour of `via_device_id`
    (the registry id); older versions only know `via_device`.
    """
    if (
        coordinator.household_device_id
        and dataclasses.is_dataclass(DeviceInfo)
        and any(f.name == "via_device_id" for f in dataclasses.fields(DeviceInfo))
    ):
        return {"via_device_id": coordinator.household_device_id}
    return {"via_device": (DOMAIN, coordinator.household_id)}


def add_entities_as_they_appear(
    entry: QuestLogConfigEntry,
    async_add_entities: Callable[[Iterable[Entity]], None],
    ids: Callable[[], Iterable[str]],
    build: Callable[[str], Iterable[Entity]],
) -> None:
    """Create entities for every id now, and for new ids (new members, new lists) after each refresh."""
    known: set[str] = set()

    @callback
    def _add_new() -> None:
        new_ids = [i for i in ids() if i not in known]
        if not new_ids:
            return
        known.update(new_ids)
        async_add_entities([entity for i in new_ids for entity in build(i)])

    _add_new()
    entry.async_on_unload(entry.runtime_data.async_add_listener(_add_new))
