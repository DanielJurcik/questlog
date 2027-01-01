# QuestLog

QuestLog is a to-do app for your household with a game layer: finishing tasks earns XP and coins, daily
streaks and quests keep things moving, and coins buy rewards your family agrees on.

## First start

1. Start the app, then open **QuestLog** in the sidebar.
2. Choose **Create account**. The first account gets its own household and is its admin.
3. Family members create their own accounts, then an admin adds them under **Family**.

## On phones

The app also listens on port **8080**, so phones can use it without going through Home Assistant:

- Open `http://<home-assistant-address>:8080` in Safari, then **Share → Add to Home Screen**.
- Away from home, use your Tailscale address instead, if you run the Tailscale app.

## Connect the QuestLog integration

1. In QuestLog: **Settings → Home Assistant → Create token**.
2. In Home Assistant: **Settings → Devices & services → Add integration → QuestLog**.
3. Server address: `http://local-questlog:8080` (how Home Assistant reaches this app internally).
   Paste the token.

## Options

| Option | |
|---|---|
| Log level | `warning` by default. `info` and `debug` also log every request. |
| API documentation | Serves `/api/openapi.json`. Off by default to save memory. |

## Data and backups

Everything (database and login secret) lives in this app's data folder and is included in Home Assistant
backups. The app pauses for a moment while a backup runs, so the database is saved consistently.

## Resources

Around 80 MB of memory and almost no CPU when idle.
