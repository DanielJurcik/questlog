"""Async client for the QuestLog server API."""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import datetime
from typing import Any

import aiohttp

from .logic import SseParser, to_api_timestamp


class QuestLogError(Exception):
    """Base error."""


class QuestLogConnectionError(QuestLogError):
    """Server unreachable or timed out."""


class QuestLogAuthError(QuestLogError):
    """Token rejected."""


class QuestLogApiError(QuestLogError):
    """The server refused the request."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class QuestLogClient:
    """Talks to one QuestLog server with a long-lived API token."""

    def __init__(self, session: aiohttp.ClientSession, url: str, token: str) -> None:
        self._session = session
        self.url = url.rstrip("/")
        self._headers = {"Authorization": f"Bearer {token}"}

    async def _request(self, method: str, path: str, *, json: Any = None, params: dict[str, str] | None = None) -> Any:
        try:
            async with self._session.request(
                method,
                f"{self.url}/api{path}",
                headers=self._headers,
                json=json,
                params=params,
                timeout=aiohttp.ClientTimeout(total=20),
            ) as resp:
                if resp.status == 401:
                    raise QuestLogAuthError("API token was rejected")
                if resp.status >= 400:
                    try:
                        data = await resp.json(content_type=None)
                    except (aiohttp.ContentTypeError, ValueError):
                        data = {}
                    raise QuestLogApiError(resp.status, data.get("error") or data.get("message") or resp.reason or "error")
                if resp.status == 204:
                    return None
                return await resp.json()
        except (aiohttp.ClientError, TimeoutError) as err:
            raise QuestLogConnectionError(f"Cannot reach QuestLog at {self.url}: {err}") from err

    # --- Reads ---

    async def get_me(self) -> dict[str, Any]:
        return await self._request("GET", "/auth/me")

    async def get_lists(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/lists")

    async def get_tasks(self, completed_after: datetime) -> list[dict[str, Any]]:
        """Open tasks plus tasks completed after the given time."""
        return await self._request("GET", "/tasks", params={"status": "all", "completedAfter": to_api_timestamp(completed_after)})

    async def get_household(self) -> dict[str, Any]:
        return await self._request("GET", "/gamification/household")

    async def get_categories(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/categories")

    async def get_rewards(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/rewards")

    async def get_events(self, after: int) -> list[dict[str, Any]]:
        return await self._request("GET", "/gamification/events", params={"after": str(after), "limit": "500"})

    # --- Writes ---

    async def create_task(self, body: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/tasks", json=body)

    async def update_task(self, task_id: str, body: dict[str, Any]) -> dict[str, Any]:
        return await self._request("PATCH", f"/tasks/{task_id}", json=body)

    async def delete_task(self, task_id: str) -> None:
        await self._request("DELETE", f"/tasks/{task_id}")

    async def complete_task(self, task_id: str, user_id: str | None = None) -> dict[str, Any]:
        return await self._request("POST", f"/tasks/{task_id}/complete", json={"userId": user_id} if user_id else {})

    async def uncomplete_task(self, task_id: str) -> dict[str, Any]:
        return await self._request("POST", f"/tasks/{task_id}/uncomplete", json={})

    async def award(self, user_id: str, xp: int, coins: int, note: str | None) -> dict[str, Any]:
        body: dict[str, Any] = {"userId": user_id, "xp": xp, "coins": coins}
        if note:
            body["note"] = note
        return await self._request("POST", "/gamification/award", json=body)

    async def redeem(self, reward_id: str, user_id: str | None = None) -> dict[str, Any]:
        return await self._request("POST", f"/rewards/{reward_id}/redeem", json={"userId": user_id} if user_id else {})

    # --- Live stream ---

    async def stream(self) -> AsyncIterator[dict[str, Any]]:
        """Yield live events. Yields {"type": "connected"} first, then server events until the connection drops."""
        try:
            async with self._session.get(
                f"{self.url}/api/stream",
                headers=self._headers,
                # The server pings every 25 s; treat 90 s of silence as a dead connection.
                timeout=aiohttp.ClientTimeout(total=None, sock_connect=15, sock_read=90),
            ) as resp:
                if resp.status == 401:
                    raise QuestLogAuthError("API token was rejected")
                if resp.status != 200:
                    raise QuestLogConnectionError(f"Live stream returned HTTP {resp.status}")
                yield {"type": "connected"}
                parser = SseParser()
                async for raw in resp.content:
                    event = parser.feed(raw.decode("utf-8", errors="replace"))
                    if event is not None:
                        yield event
        except (aiohttp.ClientError, TimeoutError) as err:
            raise QuestLogConnectionError(f"Live stream lost: {err}") from err
