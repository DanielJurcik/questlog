"""The QuestLog integration: gamified household to-dos in Home Assistant."""

from __future__ import annotations

import logging
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.const import CONF_API_TOKEN, CONF_URL
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv, device_registry as dr
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType

from .api import QuestLogClient
from .const import CARD_URL, DOMAIN, PLATFORMS, VERSION
from .coordinator import QuestLogConfigEntry, QuestLogCoordinator
from .services import async_setup_services

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up actions and the bundled dashboard card (once, for all entries)."""
    async_setup_services(hass)
    await _async_register_card(hass)
    return True


async def _async_register_card(hass: HomeAssistant) -> None:
    """Serve the QuestLog Lovelace card and load it in the frontend, so no manual resource setup is needed."""
    card = Path(__file__).parent / "frontend" / "questlog-card.js"
    if hass.http is None or not card.is_file():
        return
    await hass.http.async_register_static_paths([StaticPathConfig(CARD_URL, str(card), True)])
    add_extra_js_url(hass, f"{CARD_URL}?v={VERSION}")


async def async_setup_entry(hass: HomeAssistant, entry: QuestLogConfigEntry) -> bool:
    """Set up one QuestLog household."""
    client = QuestLogClient(async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_API_TOKEN])
    coordinator = QuestLogCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator

    # Create the household device first so member devices can point at it.
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, coordinator.household_id)},
        name=coordinator.household_name,
        manufacturer="QuestLog",
        model="Household",
        sw_version=VERSION,
        entry_type=dr.DeviceEntryType.SERVICE,
        configuration_url=client.url,
    )
    coordinator.household_device_id = device.id

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    # Cancelled automatically when the entry unloads.
    entry.async_create_background_task(hass, coordinator.async_run_stream(), f"{DOMAIN} live stream")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: QuestLogConfigEntry) -> bool:
    """Unload a config entry."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
