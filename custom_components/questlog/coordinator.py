"""Data coordinator: polls as a safety net and listens to the live stream."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
import logging
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.debounce import Debouncer
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .api import QuestLogAuthError, QuestLogClient, QuestLogConnectionError, QuestLogError
from .const import (
    CHANGE_HINTS,
    COMPLETED_WINDOW,
    DOMAIN,
    GAME_EVENT_TYPES,
    SCAN_INTERVAL_POLLING,
    SCAN_INTERVAL_STREAMING,
    SIGNAL_GAME_EVENT,
)
from .logic import event_data

_LOGGER = logging.getLogger(__name__)

type QuestLogConfigEntry = ConfigEntry[QuestLogCoordinator]


@dataclass
class QuestLogSnapshot:
    """Everything the entities need, fetched together."""

    me: dict[str, Any]
    lists: list[dict[str, Any]]
    tasks: list[dict[str, Any]]
    household: dict[str, Any]
    rewards: list[dict[str, Any]]
    categories: list[dict[str, Any]] = field(default_factory=list)
    members_by_id: dict[str, dict[str, Any]] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.members_by_id = {m["userId"]: m for m in self.household["members"]}


class QuestLogCoordinator(DataUpdateCoordinator[QuestLogSnapshot]):
    """Keeps one QuestLog household in sync."""

    config_entry: QuestLogConfigEntry

    def __init__(self, hass: HomeAssistant, entry: QuestLogConfigEntry, client: QuestLogClient) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=SCAN_INTERVAL_POLLING,
            request_refresh_debouncer=Debouncer(hass, _LOGGER, cooldown=1.0, immediate=True),
        )
        self.client = client
        self._last_seq: int | None = None
        self.household_device_id: str | None = None

    @property
    def household_id(self) -> str:
        return self.data.me["activeHouseholdId"]

    @property
    def household_name(self) -> str:
        me = self.data.me
        return next((h["name"] for h in me["households"] if h["id"] == me["activeHouseholdId"]), "QuestLog")

    @property
    def is_admin(self) -> bool:
        me = self.data.me
        return any(h["id"] == me["activeHouseholdId"] and h["role"] == "admin" for h in me["households"])

    async def _async_update_data(self) -> QuestLogSnapshot:
        try:
            me, lists, tasks, household, rewards, categories = await asyncio.gather(
                self.client.get_me(),
                self.client.get_lists(),
                self.client.get_tasks(dt_util.utcnow() - COMPLETED_WINDOW),
                self.client.get_household(),
                self.client.get_rewards(),
                self.client.get_categories(),
            )
        except QuestLogAuthError as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except QuestLogError as err:
            raise UpdateFailed(str(err)) from err
        return QuestLogSnapshot(me=me, lists=lists, tasks=tasks, household=household, rewards=rewards, categories=categories)

    # --- Live stream ---

    async def async_run_stream(self) -> None:
        """Runs for the lifetime of the config entry (as a background task)."""
        backoff = 5
        while True:
            try:
                async for event in self.client.stream():
                    if event.get("type") == "connected":
                        _LOGGER.debug("Live stream connected")
                        self.update_interval = SCAN_INTERVAL_STREAMING
                        backoff = 5
                        await self._async_backfill()
                        continue
                    await self._async_handle(event)
            except QuestLogAuthError:
                _LOGGER.warning("QuestLog rejected the API token; reauthentication needed")
                self.config_entry.async_start_reauth(self.hass)
                return
            except QuestLogConnectionError as err:
                _LOGGER.debug("Live stream disconnected: %s", err)
            except Exception:  # noqa: BLE001 - never let the stream task die silently
                _LOGGER.exception("Unexpected error in QuestLog live stream")
            # Fall back to fast polling until the stream is back.
            self.update_interval = SCAN_INTERVAL_POLLING
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 300)

    async def _async_handle(self, event: dict[str, Any]) -> None:
        event_type = event.get("type")
        if event_type in CHANGE_HINTS:
            await self.async_request_refresh()
            return
        if self._dispatch(event):
            await self.async_request_refresh()

    async def _async_backfill(self) -> None:
        """After a reconnect, replay events missed while disconnected."""
        if self._last_seq is None:
            await self.async_request_refresh()
            return
        try:
            missed = await self.client.get_events(after=self._last_seq)
        except QuestLogError as err:
            _LOGGER.debug("Could not backfill events: %s", err)
            missed = []
        for event in missed:
            self._dispatch(event)
        await self.async_request_refresh()

    def _dispatch(self, event: dict[str, Any]) -> bool:
        """Fire a gamification event on the bus and to the activity entities. Returns False for duplicates."""
        event_type = event.get("type")
        if event_type not in GAME_EVENT_TYPES:
            return False
        seq = event.get("seq")
        if isinstance(seq, int):
            if self._last_seq is not None and seq <= self._last_seq:
                return False
            self._last_seq = seq
        members = self.data.members_by_id if self.data else {}
        household_id = self.data.me["activeHouseholdId"] if self.data else ""
        self.hass.bus.async_fire(f"{DOMAIN}_{event_type}", event_data(event, members, household_id))
        async_dispatcher_send(self.hass, SIGNAL_GAME_EVENT.format(entry_id=self.config_entry.entry_id), event)
        return True
