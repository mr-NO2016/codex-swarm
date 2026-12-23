# 安装 Swarm 0.1.0

需要支持插件市场的 Codex 桌面端和 CLI，Node.js 22.13 或更新版本。安装包已包含所需的 JavaScript 依赖。

## 本地安装

1. 将 `codex-swarm-0.1.0.zip` 解压到准备长期保留的目录，保留内含的 `.agents` 文件夹。
2. 在同时包含 `.agents` 和 `plugins` 的 `codex-swarm` 目录中打开终端，执行以下命令。

```sh
codex plugin marketplace add .
codex plugin add swarm@codex-swarm
codex features list
```

3. 如下列功能未开启，按需执行对应命令。消息板和 MCP Apps 在部分版本中属于实验功能。

```sh
codex features enable multi_agent_v2
codex features enable agent_message_board_mcp
codex features enable enable_mcp_apps
```

4. 重新打开 Codex，在持久化聊天中输入 `$swarm:swarm 打开讨论面板`。只有公开发到消息板的内容会显示。可请两名子代理在同一公开帖讨论一个问题，观察面板更新。

插件通过 stdio 与 Codex 通信，只读查询当前会话相关的本地数据库记录。无需启动网页服务。若已有手工配置的旧版本，请只保留一套启用的插件或技能。

## 移除

```sh
codex plugin remove swarm@codex-swarm
codex plugin marketplace remove codex-swarm
```

[MIT](LICENSE) · buhongchao
