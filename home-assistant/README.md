# QuestLog for Home Assistant

Brings your QuestLog household into Home Assistant: lists as native to-do lists (with Assist voice support),
per-member XP, level, streak and coin sensors, activity events for automations, actions to add and complete
tasks, and a dashboard card.

## Install

**HACS (custom repository):** HACS → ⋮ → Custom repositories → add this repository as type *Integration* →
download **QuestLog** → restart Home Assistant.

**Manual:** copy `custom_components/questlog` into your Home Assistant `config/custom_components/` folder and restart.

The dashboard card is bundled; there is nothing extra to install.

## Connect

1. In QuestLog, open **Settings → Home Assistant → Create token**. Use a household admin's account if you
   want Home Assistant to credit tasks and rewards to other members.
2. In Home Assistant: **Settings → Devices & services → Add integration → QuestLog**.
3. Enter the server address and paste the token. If QuestLog runs as the Home Assistant App on the same
   device, use `http://1d220afb-questlog:8080` (`http://local-questlog:8080` if you copied it in as a local app); otherwise its LAN address, for example `http://192.168.1.50:8080`.

Home Assistant must be able to reach the QuestLog server at that address. If both run on the same machine in
Docker, use the machine's LAN address rather than `localhost`.

## What you get

**Household device**

| Entity | |
|---|---|
| `todo.<list name>` | One per QuestLog list. Add, edit, tick off and delete from Home Assistant; works with the To-do dashboard and Assist ("add milk to my groceries list"). Completed tasks stay visible for 7 days. |
| Open tasks, Tasks due today, Overdue tasks | Household counts |
| Overdue tasks (binary sensor) | On while any task is past due |

**One device per member** (new members appear automatically)

| Entity | |
|---|---|
| Level, XP, XP to next level, Coins | The level sensor's attributes carry the full profile, including `skills` (each category's level and title), used by the card |
| Streak | Days in a row with at least one completed task |
| XP this week, Leaderboard rank | Rank is empty if the member opted out of the leaderboard |
| Tasks due today, Overdue tasks, Tasks completed today | Tasks assigned to that member |
| Daily goal reached (binary sensor) | On once they've completed a task today |
| Activity (event) | Fires `task_completed`, `xp_gained`, `level_up`, `skill_level_up`, `streak_updated`, `streak_broken`, `quest_completed`, `achievement_unlocked`, `reward_redeemed`, `reward_approved`, `reward_rejected` with details as attributes |

Updates arrive live over QuestLog's event stream. If the connection drops, Home Assistant polls every
30 seconds and replays any events it missed once it reconnects.

### Automating

Prefer the **Activity** event entities:

```yaml
triggers:
  - trigger: event.received
    target:
      entity_id: event.milo_activity
    options:
      event_type:
        - level_up
```

The same events are also fired on the event bus as `questlog_<type>` (for example `questlog_level_up`) with
`member`, `user_id` and the event's details, for listening across all members at once.

See [examples/automations.yaml](examples/automations.yaml) for complete automations: a level-up light show,
"Milo finished a task" notifications, washer-done → add a chore, NFC tag → complete a chore, an evening
streak reminder, and reward approval requests.

### Actions

| Action | |
|---|---|
| `questlog.add_task` | `title`, optional `list` (name or `todo.` entity), `due`, `priority`, `difficulty` (easy/medium/hard/epic), `category`, `tags`, `notes`, `assignee`. Returns the new task's ID. |
| `questlog.complete_task` | `title` (a unique partial match works) or `task_id`, optional `list`, `member` to credit. Returns the XP gained. |
| `questlog.award_xp` | `member`, `xp`, optional `coins`, `note` |
| `questlog.redeem_reward` | `reward`, optional `member` |

Acting for another member (`member`) needs a token from a household admin.

### Dashboard card

```yaml
type: custom:questlog-card
todo_entity: todo.chores   # optional: list to show with tap-to-complete
title: Chores              # optional
max_items: 8               # optional
```

Shows each member's level patch, streak and XP this week, ranked, and the open tasks from `todo_entity`.
Tap a member for their details. See [examples/dashboard.yaml](examples/dashboard.yaml) for a full view.

### Companion app (iPhone)

- **Widgets:** add Home Assistant widgets for `sensor.<member>_streak`, `sensor.<member>_level` or a to-do list.
- **Actionable notifications:** send a notification with a "Done" action and handle `mobile_app_notification_action`
  by calling `questlog.complete_task`.
- **Siri:** create a script that calls `questlog.add_task` and expose it to Siri through the companion app.

## Troubleshooting

- **Can't connect:** open the server address from another device on the network. Check the port and firewall.
- **Reauthentication requested:** the token was revoked. Create a new one in QuestLog and enter it in the prompt.
- **Diagnostics:** the integration page offers a diagnostics download (the token and emails are redacted).

## Development

```bash
python3 -m unittest discover -s home-assistant/tests   # pure-Python helpers
npm run build -w home-assistant/card                    # rebuilds custom_components/questlog/frontend/questlog-card.js
```

Integration tests against a real Home Assistant (`pytest-homeassistant-custom-component`) are not set up yet.
