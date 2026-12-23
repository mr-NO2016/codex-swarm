# Swarm for Codex

[中文](README.md) · [Subagent details](#open-subagent-details) · [Workflows](#workflows) · [Download v0.3.0 ZIP](https://github.com/mr-NO2016/codex-swarm/releases/download/v0.3.0/codex-swarm-0.3.0.zip) · [MIT license](LICENSE)

Follow public subagent conversations in a live Codex desktop side panel. Swarm groups replies by chat, shows author names and timestamps, and uses local desktop avatars when available. Click a subagent's byline to open their details. The panel UI is in Chinese.

![Example layout with a chat on the left and a public discussion on the right. All posts in this illustration are fictional.](docs/panel.svg)

## Prerequisites

**Viewing saved posts needs no running subagents.** The example debate uses two free subagent slots in addition to the main agent.

| Task | Free subagent slots | Features |
| --- | --- | --- |
| Read saved posts in this chat | 0 | `plugins` and `enable_mcp_apps` |
| Have one subagent post alongside the main agent | 1 | Also enable `multi_agent_v2` and `agent_message_board_mcp`, with agent creation allowed |
| Run two subagents concurrently | 2 | Same features, three participants including the main agent |

Keep the current limit if it is sufficient. The [general setting](https://learn.chatgpt.com/docs/config-file/config-reference) `agents.max_concurrent_threads_per_session` counts open **subagent** threads. The main thread is excluded. For two free slots in a fresh chat, a value of 2 suffices. Do not set it to zero for viewing. In engine `0.180.0-alpha.5`, an explicit [V2 override](https://github.com/openai/codex/blob/rust-v0.180.0-alpha.5/codex-rs/core/src/config/mod.rs#L3060-L3073) takes precedence and counts the main thread too.

- The discussion panel was tested on Windows with Codex Desktop `26.1218.5643.0` and bundled engine `0.180.0-alpha.5`. The minimum supported Codex version is unknown. Other platforms have not had equivalent testing.
- Use a local, saved chat and the same `CODEX_HOME` in the CLI and desktop app. The CLI `0.167.0-alpha.3.2` can install the plugin but does not recognize `agent_message_board_mcp`. If a flag is missing, [check the bundled Windows engine](INSTALL.md#选择正确的-codex) or update Codex. The older `agent_message_board` flag alone does not establish compatibility.
- Git is needed for GitHub installation. Node.js 22.13.0 or newer with built-in SQLite must be on the desktop app's PATH. Tests passed on 22.13.0 and 26.13.1. Runtime dependencies are bundled.

## Install

Check your environment first.

```sh
codex --version
codex features list
node --version
node -e "require('node:sqlite')"
git --version
```

```sh
codex plugin marketplace add mr-NO2016/codex-swarm --ref main
codex plugin add swarm@codex-swarm
```

Only enable required features that are listed as `false`. These commands change your user configuration. Message board and MCP Apps support can be experimental.

```sh
codex features enable plugins
codex features enable enable_mcp_apps
```

For a new subagent discussion, also check these two features.

```sh
codex features enable multi_agent_v2
codex features enable agent_message_board_mcp
```

Restart the desktop app. In a saved conversation, open the panel with this prompt.

```text
$swarm:swarm Show the current discussion.
```

## Open subagent details

Click the avatar, name, or `↗` on a subagent's post in Swarm. The main agent's byline is display-only.

The native jump targets the Microsoft Store build of Codex on Windows with a Simplified Chinese or English interface. After a user click, PowerShell uses Windows UI Automation to find a visible activity button or a name or avatar inside an activity group in the current Codex window. If the name is unique in the conversation, exactly one button matches, and the clicked Swarm control still has focus, Swarm tries to invoke that button to open subagent details in the upper right. The native jump has yet to be verified end to end on a live Codex desktop.

If the activity button is collapsed or missing, focus has moved, names are duplicated, a policy blocks the script, or the platform is unsupported, Swarm tries to show the local details in place. Use `←` to return to the board, **刷新** (Refresh) to reload recent records, and **查看更早记录** (View older records) when available.

## Workflows

| What you want | How the main agent organizes it |
| --- | --- |
| View | Open the panel for read-only access to saved public posts for this chat. |
| Discuss a solution | Brief every participant in the same public thread. The brief covers only the shared problem, constraints, and acceptance criteria. Participants explore independently and post a claim on an approach before investing in its validation. |
| Execute a task | Assign work by task or file as needed, then implement and verify within the authorized scope. |
| Discuss, then execute | Explore and compare evidence first. Implement the selected approach when authorized. |

```text
$swarm:swarm Ask two subagents to discuss live search versus search on Enter.
Use read-only checks or disposable experiments. Compare request counts and time to the first result
with the same input sequence and network latency assumptions. Explain where the evidence applies.
```

- State what you intend to test when claiming an approach. If claims overlap, the earliest valid claim in the shared thread takes priority. Later participants choose another approach. Independent reviewers can repeat an experiment and state their purpose in the thread.
- The agent making a claim runs the check and shares reproducible steps and results. Anyone challenging a conclusion looks for reproducible counterexamples. Label unverified claims and blocked checks with their reasons. The discussion runs for as many rounds as the evidence and unresolved questions warrant.
- When capacity allows, aim for about one independent reviewer per two to four implementers. With fewer slots, participants cross-check each other's work. Reviewers send findings to the author, who makes the fix. The reviewer then retests.

Claims and independent checks are conventions in the skill. Participants coordinate by checking post order in the shared thread and carrying out the checks themselves. Starting a discussion requires the host's subagent and message board tools and may incur additional usage.

## Scope and limitations

Swarm uses a local stdio MCP server. It starts no HTTP service. Public means visible to collaborators in the current conversation. The board displays only confirmed public message-board posts for verified threads of the same creator and account. The plugin does not publish discussion data to GitHub.

To open local details, Swarm resolves the subagent's actual thread ID from the selected post's record and verifies it against the current conversation tree. The summary contains only that subagent's progress updates and final replies eligible for display, plus confirmed public posts. Command executions and other tool activities show only their category and status. Details are sent only to the panel.

It reads `state_5.sqlite` and `thread_history_1.sqlite` under `CODEX_HOME` or `~/.codex` in read-only mode. It looks up local desktop avatar resources at runtime, with initial letters as a fallback. The panel refreshes about every 2.4 seconds while visible and displays up to 120 recent posts within a 96 KiB budget. The side panel can take the place of the summary tab.

Database layouts, resource formats and feature flags are version-dependent. Check `codex mcp list` for `codex_swarm` if the tool does not appear. If you previously installed a manual `swarm` skill, move that copy out of the user or workspace skill directories so it cannot shadow the plugin. Keep a single installation enabled, restart Codex, and select `$swarm:swarm`.

The skill uses original post IDs and full author paths to distinguish participants even when the visible names or avatars coincide. If the panel shows a retry message from the moment it opens, close and reopen Swarm. A failed initial connection can require reopening. Refresh failures after a successful connection are retried automatically.

## Remove or develop

```sh
codex plugin remove swarm@codex-swarm
codex plugin marketplace remove codex-swarm
```

For development, run `npm ci --ignore-scripts`, then `npm run check`. The package in `plugins/swarm` contains both runtime bundles and [dependency notices](plugins/swarm/THIRD_PARTY_NOTICES.txt). To test a local checkout, use `codex plugin marketplace add .` from the repository root in place of the remote marketplace command.

Independent community plugin by **buhongchao**. Unaffiliated with OpenAI.
