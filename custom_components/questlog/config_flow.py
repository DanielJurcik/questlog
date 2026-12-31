"""Config flow for QuestLog."""

from __future__ import annotations

from collections.abc import Mapping
import logging
from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_API_TOKEN, CONF_URL
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import TextSelector, TextSelectorConfig, TextSelectorType

from .api import QuestLogAuthError, QuestLogClient, QuestLogConnectionError
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

USER_SCHEMA = vol.Schema(
    {
        vol.Required(CONF_URL): TextSelector(TextSelectorConfig(type=TextSelectorType.URL)),
        vol.Required(CONF_API_TOKEN): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD)),
    }
)
REAUTH_SCHEMA = vol.Schema(
    {vol.Required(CONF_API_TOKEN): TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))}
)


class QuestLogConfigFlow(ConfigFlow, domain=DOMAIN):
    """Connect Home Assistant to a QuestLog server with an API token."""

    VERSION = 1

    async def _async_validate(self, url: str, token: str) -> tuple[dict[str, Any] | None, dict[str, str]]:
        client = QuestLogClient(async_get_clientsession(self.hass), url, token)
        try:
            return await client.get_me(), {}
        except QuestLogAuthError:
            return None, {"base": "invalid_auth"}
        except QuestLogConnectionError:
            return None, {"base": "cannot_connect"}
        except Exception:
            _LOGGER.exception("Unexpected error validating QuestLog connection")
            return None, {"base": "unknown"}

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = user_input[CONF_URL].strip().rstrip("/")
            token = user_input[CONF_API_TOKEN].strip()
            me, errors = await self._async_validate(url, token)
            if me is not None:
                household_id = me["activeHouseholdId"]
                await self.async_set_unique_id(household_id)
                self._abort_if_unique_id_configured(updates={CONF_URL: url, CONF_API_TOKEN: token})
                name = next((h["name"] for h in me["households"] if h["id"] == household_id), "QuestLog")
                return self.async_create_entry(title=name, data={CONF_URL: url, CONF_API_TOKEN: token})

        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(USER_SCHEMA, user_input),
            errors=errors,
        )

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        entry = self._get_reauth_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            token = user_input[CONF_API_TOKEN].strip()
            me, errors = await self._async_validate(entry.data[CONF_URL], token)
            if me is not None:
                if me["activeHouseholdId"] != entry.unique_id:
                    return self.async_abort(reason="wrong_household")
                return self.async_update_reload_and_abort(entry, data_updates={CONF_API_TOKEN: token})

        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=REAUTH_SCHEMA,
            errors=errors,
            description_placeholders={"url": entry.data[CONF_URL]},
        )
