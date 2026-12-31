"""QuestLog lists as Home Assistant to-do lists (work with the To-do dashboard and Assist)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.todo import TodoItem, TodoItemStatus, TodoListEntity, TodoListEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from .api import QuestLogError
from .const import DOMAIN
from .coordinator import QuestLogConfigEntry, QuestLogCoordinator
from .entity import QuestLogEntity, add_entities_as_they_appear
from .logic import due_from_api, due_to_api, same_due, sort_tasks

PARALLEL_UPDATES = 0


async def async_setup_entry(hass: HomeAssistant, entry: QuestLogConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    coordinator = entry.runtime_data
    add_entities_as_they_appear(
        entry,
        async_add_entities,
        lambda: [lst["id"] for lst in coordinator.data.lists],
        lambda list_id: [QuestLogTodoList(coordinator, list_id)],
    )


class QuestLogTodoList(QuestLogEntity, TodoListEntity):
    """One QuestLog list."""

    _attr_supported_features = (
        TodoListEntityFeature.CREATE_TODO_ITEM
        | TodoListEntityFeature.UPDATE_TODO_ITEM
        | TodoListEntityFeature.DELETE_TODO_ITEM
        | TodoListEntityFeature.SET_DUE_DATE_ON_ITEM
        | TodoListEntityFeature.SET_DUE_DATETIME_ON_ITEM
        | TodoListEntityFeature.SET_DESCRIPTION_ON_ITEM
    )

    def __init__(self, coordinator: QuestLogCoordinator, list_id: str) -> None:
        super().__init__(coordinator, f"list_{list_id}")
        self.list_id = list_id
        # Not on the household device: Home Assistant would prefix the device name
        # ("Dana's household Chores"). A plain "Chores" list reads better in the To-do panel and Assist.
        self._attr_device_info = None

    @property
    def _list(self) -> dict[str, Any] | None:
        return next((lst for lst in self.coordinator.data.lists if lst["id"] == self.list_id), None)

    @property
    def name(self) -> str | None:
        return self._list["name"] if self._list else None

    @property
    def available(self) -> bool:
        return super().available and self._list is not None

    @property
    def _tasks(self) -> list[dict[str, Any]]:
        return [t for t in self.coordinator.data.tasks if t["listId"] == self.list_id]

    @property
    def todo_items(self) -> list[TodoItem]:
        tz = dt_util.get_default_time_zone()
        return [
            TodoItem(
                uid=t["id"],
                summary=t["title"],
                status=TodoItemStatus.COMPLETED if t["completedAt"] else TodoItemStatus.NEEDS_ACTION,
                due=due_from_api(t["dueAt"], tz),
                description=t["notes"] or None,
            )
            for t in sort_tasks(self._tasks)
        ]

    def _find(self, uid: str | None) -> dict[str, Any]:
        task = next((t for t in self._tasks if t["id"] == uid), None)
        if task is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN, translation_key="task_not_found", translation_placeholders={"uid": str(uid)}
            )
        return task

    async def async_create_todo_item(self, item: TodoItem) -> None:
        body: dict[str, Any] = {"listId": self.list_id, "title": item.summary or "Untitled"}
        if item.description:
            body["notes"] = item.description
        if item.due is not None:
            body["dueAt"] = due_to_api(item.due, dt_util.get_default_time_zone())
        try:
            task = await self.coordinator.client.create_task(body)
            if item.status == TodoItemStatus.COMPLETED:
                await self.coordinator.client.complete_task(task["id"])
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not create the task: {err}") from err
        await self.coordinator.async_request_refresh()

    async def async_update_todo_item(self, item: TodoItem) -> None:
        task = self._find(item.uid)
        tz = dt_util.get_default_time_zone()
        changes: dict[str, Any] = {}
        if item.summary is not None and item.summary != task["title"]:
            changes["title"] = item.summary
        if (item.description or "") != (task["notes"] or ""):
            changes["notes"] = item.description or ""
        new_due = due_to_api(item.due, tz)
        if not same_due(new_due, task["dueAt"]):
            changes["dueAt"] = new_due

        client = self.coordinator.client
        try:
            if changes:
                await client.update_task(task["id"], changes)
            if item.status == TodoItemStatus.COMPLETED and not task["completedAt"]:
                await client.complete_task(task["id"])
            elif item.status == TodoItemStatus.NEEDS_ACTION and task["completedAt"]:
                await client.uncomplete_task(task["id"])
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not update the task: {err}") from err
        await self.coordinator.async_request_refresh()

    async def async_delete_todo_items(self, uids: list[str]) -> None:
        try:
            for uid in uids:
                await self.coordinator.client.delete_task(self._find(uid)["id"])
        except QuestLogError as err:
            raise HomeAssistantError(f"Could not delete the task: {err}") from err
        await self.coordinator.async_request_refresh()
