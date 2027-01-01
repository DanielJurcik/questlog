"""QuestLog actions: add/complete tasks, award XP, redeem rewards."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv, entity_registry as er
from homeassistant.util import dt as dt_util

from .api import QuestLogApiError, QuestLogError
from .const import DOMAIN
from .coordinator import QuestLogCoordinator
from .logic import due_to_api, find_by_title, find_member

ATTR_CONFIG_ENTRY = "config_entry_id"
ATTR_LIST = "list"
ATTR_TITLE = "title"
ATTR_TASK_ID = "task_id"
ATTR_DUE = "due"
ATTR_PRIORITY = "priority"
ATTR_SIZE = "size"  # old name, still accepted
ATTR_DIFFICULTY = "difficulty"
ATTR_CATEGORY = "category"
ATTR_TAGS = "tags"
ATTR_NOTES = "notes"
ATTR_ASSIGNEE = "assignee"
ATTR_MEMBER = "member"
ATTR_XP = "xp"
ATTR_COINS = "coins"
ATTR_NOTE = "note"
ATTR_REWARD = "reward"

BASE = {vol.Optional(ATTR_CONFIG_ENTRY): cv.string}

# Tasks used to have a size (S/M/L/XL); it became difficulty.
SIZE_TO_DIFFICULTY = {"S": "easy", "M": "medium", "L": "hard", "XL": "epic"}

ADD_TASK_SCHEMA = vol.Schema(
    {
        **BASE,
        vol.Required(ATTR_TITLE): vol.All(cv.string, vol.Length(min=1, max=500)),
        vol.Optional(ATTR_LIST): cv.string,
        vol.Optional(ATTR_DUE): vol.Any(cv.datetime, cv.date),
        vol.Optional(ATTR_PRIORITY): vol.In(["low", "medium", "high"]),
        vol.Optional(ATTR_DIFFICULTY): vol.In(["easy", "medium", "hard", "epic"]),
        vol.Optional(ATTR_SIZE): vol.In(["S", "M", "L", "XL"]),
        vol.Optional(ATTR_CATEGORY): cv.string,
        vol.Optional(ATTR_TAGS): vol.All(cv.ensure_list, [cv.string]),
        vol.Optional(ATTR_NOTES): cv.string,
        vol.Optional(ATTR_ASSIGNEE): cv.string,
    }
)
COMPLETE_TASK_SCHEMA = vol.All(
    vol.Schema(
        {
            **BASE,
            vol.Exclusive(ATTR_TASK_ID, "task"): cv.string,
            vol.Exclusive(ATTR_TITLE, "task"): cv.string,
            vol.Optional(ATTR_LIST): cv.string,
            vol.Optional(ATTR_MEMBER): cv.string,
        }
    ),
    cv.has_at_least_one_key(ATTR_TASK_ID, ATTR_TITLE),
)
AWARD_SCHEMA = vol.Schema(
    {
        **BASE,
        vol.Required(ATTR_MEMBER): cv.string,
        vol.Required(ATTR_XP): vol.All(vol.Coerce(int), vol.Range(min=-10000, max=10000)),
        vol.Optional(ATTR_COINS, default=0): vol.All(vol.Coerce(int), vol.Range(min=-10000, max=10000)),
        vol.Optional(ATTR_NOTE): vol.All(cv.string, vol.Length(max=200)),
    }
)
REDEEM_SCHEMA = vol.Schema({**BASE, vol.Required(ATTR_REWARD): cv.string, vol.Optional(ATTR_MEMBER): cv.string})


def _error(key: str, **placeholders: str) -> ServiceValidationError:
    return ServiceValidationError(translation_domain=DOMAIN, translation_key=key, translation_placeholders=placeholders or None)


def _coordinator(hass: HomeAssistant, call: ServiceCall) -> QuestLogCoordinator:
    entries = [e for e in hass.config_entries.async_entries(DOMAIN) if e.state is ConfigEntryState.LOADED]
    if entry_id := call.data.get(ATTR_CONFIG_ENTRY):
        entries = [e for e in entries if e.entry_id == entry_id]
    if not entries:
        raise _error("no_entry")
    if len(entries) > 1:
        raise _error("multiple_entries")
    return entries[0].runtime_data


def _member(coordinator: QuestLogCoordinator, query: str) -> dict[str, Any]:
    member = find_member(coordinator.data.household["members"], query)
    if member is None:
        raise _error("member_not_found", member=query)
    return member


def _list_id(hass: HomeAssistant, coordinator: QuestLogCoordinator, query: str | None) -> str:
    lists = coordinator.data.lists
    if not lists:
        raise _error("list_not_found", list=query or "")
    if query is None:
        return lists[0]["id"]
    # Accept a to-do entity id (todo.chores) as well as a list name.
    if query.startswith("todo."):
        entry = er.async_get(hass).async_get(query)
        prefix = f"{coordinator.household_id}_list_"
        if entry and entry.unique_id.startswith(prefix):
            return entry.unique_id.removeprefix(prefix)
        raise _error("list_not_found", list=query)
    found = find_by_title(lists, query, key="name")
    if found is None:
        raise _error("list_not_found", list=query)
    return found["id"]


def _needs_admin(coordinator: QuestLogCoordinator) -> None:
    if not coordinator.is_admin:
        raise _error("not_admin")


def async_setup_services(hass: HomeAssistant) -> None:
    """Register QuestLog actions."""

    async def add_task(call: ServiceCall) -> ServiceResponse:
        coordinator = _coordinator(hass, call)
        body: dict[str, Any] = {"title": call.data[ATTR_TITLE], "listId": _list_id(hass, coordinator, call.data.get(ATTR_LIST))}
        if ATTR_DUE in call.data:
            body["dueAt"] = due_to_api(call.data[ATTR_DUE], dt_util.get_default_time_zone())
        if ATTR_PRIORITY in call.data:
            body["priority"] = call.data[ATTR_PRIORITY]
        if ATTR_DIFFICULTY in call.data:
            body["difficulty"] = call.data[ATTR_DIFFICULTY]
        elif ATTR_SIZE in call.data:
            body["difficulty"] = SIZE_TO_DIFFICULTY[call.data[ATTR_SIZE]]
        if ATTR_CATEGORY in call.data:
            category = find_by_title(coordinator.data.categories, call.data[ATTR_CATEGORY], key="name")
            if category is None:
                raise _error("category_not_found", category=call.data[ATTR_CATEGORY])
            body["categoryId"] = category["id"]
        if ATTR_TAGS in call.data:
            body["tags"] = [t.lstrip("#").lower() for t in call.data[ATTR_TAGS]]
        if ATTR_NOTES in call.data:
            body["notes"] = call.data[ATTR_NOTES]
        if ATTR_ASSIGNEE in call.data:
            body["assigneeId"] = _member(coordinator, call.data[ATTR_ASSIGNEE])["userId"]
        try:
            task = await coordinator.client.create_task(body)
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not add the task: {err}") from err
        await coordinator.async_request_refresh()
        return {"task_id": task["id"], "title": task["title"]}

    async def complete_task(call: ServiceCall) -> ServiceResponse:
        coordinator = _coordinator(hass, call)
        open_tasks = [t for t in coordinator.data.tasks if not t["completedAt"]]
        if ATTR_LIST in call.data:
            list_id = _list_id(hass, coordinator, call.data[ATTR_LIST])
            open_tasks = [t for t in open_tasks if t["listId"] == list_id]
        if ATTR_TASK_ID in call.data:
            task = next((t for t in coordinator.data.tasks if t["id"] == call.data[ATTR_TASK_ID]), None)
        else:
            task = find_by_title(open_tasks, call.data[ATTR_TITLE])
        if task is None:
            raise _error("task_not_found", uid=call.data.get(ATTR_TASK_ID) or call.data.get(ATTR_TITLE, ""))

        user_id = None
        if ATTR_MEMBER in call.data:
            _needs_admin(coordinator)
            user_id = _member(coordinator, call.data[ATTR_MEMBER])["userId"]
        try:
            result = await coordinator.client.complete_task(task["id"], user_id)
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not complete the task: {err}") from err
        await coordinator.async_request_refresh()
        xp = sum(int(e["payload"].get("xp", 0)) for e in result.get("events", []) if e["type"] == "xp_gained")
        return {"task_id": task["id"], "title": task["title"], "xp_gained": xp}

    async def award_xp(call: ServiceCall) -> None:
        coordinator = _coordinator(hass, call)
        _needs_admin(coordinator)
        member = _member(coordinator, call.data[ATTR_MEMBER])
        try:
            await coordinator.client.award(member["userId"], call.data[ATTR_XP], call.data[ATTR_COINS], call.data.get(ATTR_NOTE))
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not award XP: {err}") from err
        await coordinator.async_request_refresh()

    async def redeem_reward(call: ServiceCall) -> ServiceResponse:
        coordinator = _coordinator(hass, call)
        reward = find_by_title(coordinator.data.rewards, call.data[ATTR_REWARD])
        if reward is None:
            raise _error("reward_not_found", reward=call.data[ATTR_REWARD])
        user_id = None
        if ATTR_MEMBER in call.data:
            _needs_admin(coordinator)
            user_id = _member(coordinator, call.data[ATTR_MEMBER])["userId"]
        try:
            redemption = await coordinator.client.redeem(reward["id"], user_id)
        except QuestLogApiError as err:
            if err.status == 400:
                raise _error("not_enough_coins", reward=reward["title"]) from err
            raise HomeAssistantError(f"Could not redeem the reward: {err}") from err
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not redeem the reward: {err}") from err
        await coordinator.async_request_refresh()
        return {"redemption_id": redemption["id"], "status": redemption["status"]}

    hass.services.async_register(DOMAIN, "add_task", add_task, ADD_TASK_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, "complete_task", complete_task, COMPLETE_TASK_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
    hass.services.async_register(DOMAIN, "award_xp", award_xp, AWARD_SCHEMA)
    hass.services.async_register(DOMAIN, "redeem_reward", redeem_reward, REDEEM_SCHEMA, supports_response=SupportsResponse.OPTIONAL)
