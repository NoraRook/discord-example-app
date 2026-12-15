# HDH Bot — Het Dichte Huis Discord Bot

A lightweight Discord bot for the Het Dichte Huis household. Pure Node.js stdlib — **no npm installs, no dependencies**. Uses the Discord gateway over WebSocket (no public URL or tunnel needed).

## Requirements

- Node.js 18+ (global `fetch`), Node 21+ preferred (global `WebSocket`)
- A machine with open internet access (the companion sandbox **cannot** reach Discord — run this on your own machine)

## Setup

### 1. Create the Discord app

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
2. Create a new application
3. Under **Bot**: enable the bot, reset the token, copy it
4. Under **General Information**: copy the Application ID
5. Under **OAuth2 → URL Generator**: select scopes `bot` + `applications.commands`, permissions `Send Messages`, `View Channels`, `Read Message History`
6. Open the generated URL, select your server, authorize

### 2. Set environment variables

```bash
export DISCORD_APP_ID=your_app_id
export DISCORD_TOKEN=your_bot_token
```

(`DISCORD_PUBLIC_KEY` is not needed for gateway mode.)

### 3. Run

```bash
node bot.js
```

## Commands

| Command | Description |
|---------|-------------|
| `/ping` | Smoke test — is the bot awake? |
| `/rules` | Serves the house canvas — the rules of Het Dichte Huis |
| `/cushion <claim>` | Adjudicates a seat dispute in the blanket pile |

## Architecture

- **Gateway WebSocket** — connects outbound to Discord, no webhook URL or tunnel needed
- **Auto-reconnect** — reconnects with session resume on disconnect
- **Slash commands** — registered globally on READY
- **No dependencies** — pure Node.js stdlib

Emily's bot runs the same pattern with different commands (`/test`, `/forge`, `/coin`, `/threshold`). Two bots, two processes, same architecture.
