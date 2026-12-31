"""Diagnostics for QuestLog (downloadable from the integration page)."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.const import CONF_API_TOKEN
from homeassistant.core import HomeAssistant

from .coordinator import QuestLogConfigEntry

TO_REDACT = {CONF_API_TOKEN, "email", "notes"}


async def async_get_config_entry_diagnostics(hass: HomeAssistant, entry: QuestLogConfigEntry) -> dict[str, Any]:
    coordinator = entry.runtime_data
    data = asdict(coordinator.data) if coordinator.data else None
    if data:
        data.pop("members_by_id", None)
    return {
        "entry": async_redact_data(dict(entry.data), TO_REDACT),
        "update_interval": str(coordinator.update_interval),
        "last_update_success": coordinator.last_update_success,
        "data": async_redact_data(data, TO_REDACT) if data else None,
    }
