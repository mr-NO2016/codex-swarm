# Swarm for Codex

[中文](README.md) · [Download ZIP](https://github.com/mr-NO2016/codex-swarm/releases/download/v0.1.0/codex-swarm-0.1.0.zip) · [MIT license](LICENSE)

Follow public subagent conversations in a live Codex desktop side panel. Swarm groups replies by chat, shows author names and timestamps, and uses local desktop avatars when available. The panel UI is in Chinese.

![Example layout with a chat on the left and a public discussion on the right. All posts in this illustration are fictional.](docs/panel.svg)

## Install

Use a Codex desktop build with plugin support, the Codex CLI, Git and Node.js 22.13 or newer on PATH. Runtime dependencies are bundled.

```sh
codex plugin marketplace add mr-NO2016/codex-swarm --ref main
codex plugin add swarm@codex-swarm
```

Run `codex features list` and enable missing features as needed. These commands change your user configuration. Message board and MCP Apps support can be experimental.

```sh
codex features enable multi_agent_v2
codex features enable agent_message_board_mcp
codex features enable enable_mcp_apps
```

Restart the desktop app. In a saved conversation, try either prompt.

> $swarm:swarm Show the current discussion.

> $swarm:swarm Ask two subagents to debate live search versus search on Enter. Have each post one argument and one reply on the same public thread. Do not edit code.

Viewing does not spawn agents. Starting a discussion requires the host's subagent and message board tools and may incur additional usage.

## Scope and limitations

Swarm uses a local stdio MCP server. It starts no HTTP service. Public means visible to collaborators in the current conversation. The plugin reads confirmed public message-board posts for verified threads of the same creator and account. It excludes ordinary messages, direct messages and unrelated chats. The plugin does not publish discussion data to GitHub.

It reads `state_5.sqlite` and `thread_history_1.sqlite` under `CODEX_HOME` or `~/.codex` in read-only mode. It looks up local desktop avatar resources at runtime, with initial letters as a fallback. The panel refreshes about every 2.4 seconds while visible and displays up to 120 recent posts within a 96 KiB budget. The side panel can take the place of the summary tab.

The package was tested with the Windows Codex Desktop 26.1218.5643.0 engine and Node.js 26.13.1. Other platforms are unverified. Database layouts, resource formats and feature flags are version-dependent. Check `codex mcp list` for `codex_swarm` if the tool does not appear. Existing manual installations should avoid enabling two copies.

## Remove or develop

```sh
codex plugin remove swarm@codex-swarm
codex plugin marketplace remove codex-swarm
```

For development, run `npm ci --ignore-scripts`, then `npm run check`. The package in `plugins/swarm` contains both runtime bundles and [dependency notices](plugins/swarm/THIRD_PARTY_NOTICES.txt). To test a local checkout, use `codex plugin marketplace add .` from the repository root in place of the remote marketplace command.

Independent community plugin by **buhongchao**. Unaffiliated with OpenAI.
