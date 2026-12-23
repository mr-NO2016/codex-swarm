# 安装 Swarm 0.3.0

**看历史留言需要 0 个运行中的子代理。两名子代理同时讨论，需要 2 个空闲名额。** 使用本机持久化聊天，确认 Codex 桌面端和命令行使用同一个 `CODEX_HOME`。已有手动安装时，先检查[旧技能是否仍在生效](#更新现有安装)。

## 选择正确的 Codex

讨论面板已验证的 Windows 组合为 **Codex Desktop 26.1218.5643.0** 和 **自带引擎 0.180.0-alpha.5**。这两个编号分别代表应用和引擎。尚未确定最低兼容的 Codex 版本，macOS 等其他环境未做同等验证。

先在终端检查当前命令。直接从 GitHub 安装还需要 `git --version` 能输出版本号。

```sh
codex --version
codex features list
node --version
node -e "require('node:sqlite')"
```

- 需要 **Node.js 22.13.0 或以上**，并且桌面进程能在 PATH 中找到 `node`。最后一条命令可能显示实验性警告，报错或找不到模块时先检查 Node.js。插件已包含运行依赖，无需运行 npm。
- 如果出现 `Unknown feature flag: agent_message_board_mcp`，请核对 CLI 的来源。实测 CLI `0.167.0-alpha.3.2` 可以安装插件，但没有此开关。`agent_message_board` 和 `agent_message_board_mcp` 是两个不同的功能名。
- Windows 的独立 CLI 可能早于桌面端。对于 Microsoft Store 安装的 Codex，在 **PowerShell** 运行下列命令，直接检查桌面端自带的引擎。应用安装位置可能随版本变化。

```powershell
Get-Command codex -All
$pkg = Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
if (-not $pkg) { throw '未找到 Windows 应用包 OpenAI.Codex' }
$engine = Join-Path $pkg.InstallLocation 'app\resources\codex.exe'
if (-not (Test-Path -LiteralPath $engine)) { throw '未找到桌面端自带的 Codex 引擎' }
$pkg.Version
& $engine --version
& $engine features list | Select-String '^(plugins|enable_mcp_apps|multi_agent_v2|agent_message_board_mcp)\s'
```

后续 Windows 命令都在同一个 PowerShell 窗口执行，使用上面找到的 `$engine`。如果你已确认终端里的 `codex` 支持所需功能，可以直接用 `codex` 替换命令开头的 `& $engine`。缺少所需功能时先更新或切换到支持它的版本，增加代理数量无法补齐功能。

## 按用途启用功能

| 使用场景 | 已验证的功能配置 | 可用子代理名额 |
| --- | --- | --- |
| 打开右侧面板查看现有公开留言 | `plugins` 和 `enable_mcp_apps` | 0 |
| 主代理与一名子代理在消息板交流 | 上述两项，加 `multi_agent_v2` 和 `agent_message_board_mcp`，允许创建子代理 | 1 |
| 两名子代理并行交流 | 同上 | 2 |
| N 名子代理同时参与 | 同上 | N |

只运行所需且当前显示为 `false` 的命令。这些操作会修改当前用户的 Codex 配置。部分版本的 MCP Apps 和消息板仍为实验功能。

```powershell
# 查看面板
& $engine features enable plugins
& $engine features enable enable_mcp_apps

# 需要发起讨论时再启用
& $engine features enable multi_agent_v2
& $engine features enable agent_message_board_mcp
```

## 并发名额

先用默认配置试运行。普通双人讨论通常无需修改并发设置。在已验证的引擎中，V2 无额外覆盖时默认为 4 个总线程，包含主代理和 3 个子代理。上限只控制并发容量，启动几名子代理仍由任务指令决定。

如果确实需要调整，编辑 `~/.codex/config.toml`（Windows 默认在 `%USERPROFILE%\.codex\config.toml`）。自定义了 `CODEX_HOME` 时，编辑该目录里的 `config.toml`。以下示例适用于全新聊天里同时运行两名直属子代理。

```toml
[agents]
enabled = true
max_concurrent_threads_per_session = 2
```

- [通用并发设置](https://learn.chatgpt.com/docs/config-file/config-reference)只统计子代理。若已有 `[agents]`，合并到现有段落。现有数值更高时保持原值即可。`max_threads` 是旧别名，选用一个键。只查看历史记录时不要把上限改成 0。
- 其他已打开的子代理会占用名额。两名子代理由主代理直接创建，无需增加嵌套深度。V2 忽略 `max_depth`。
- 高级配置仅供排查。在 `0.180.0-alpha.5` 中，若已设置 `features.multi_agent_v2.max_concurrent_threads_per_session`，它会覆盖通用上限，且**包含主代理**，双人讨论总容量要达到 3。保留普通的 `multi_agent_v2 = true` 即可，无须另加同名表。参见该版本的[缺省值](https://github.com/openai/codex/blob/rust-v0.180.0-alpha.5/codex-rs/core/src/config/mod.rs#L292-L294)和[配置优先级](https://github.com/openai/codex/blob/rust-v0.180.0-alpha.5/codex-rs/core/src/config/mod.rs#L3060-L3073)。

## 安装插件

从以下两种方式中选一种。

**从 GitHub 安装**

```powershell
& $engine plugin marketplace add mr-NO2016/codex-swarm --ref main
& $engine plugin add swarm@codex-swarm
```

**从 ZIP 安装**

下载并解压 `codex-swarm-0.3.0.zip` 到准备长期保留的目录，保留 `.agents` 文件夹。切换到同时包含 `.agents` 和 `plugins` 的目录后执行以下命令。[下载 v0.3.0 ZIP](https://github.com/mr-NO2016/codex-swarm/releases/download/v0.3.0/codex-swarm-0.3.0.zip)

```powershell
& $engine plugin marketplace add .
& $engine plugin add swarm@codex-swarm
```

## 更新现有安装

从 GitHub 的 `main` 分支安装时，在使用同一 Codex 主目录的 PowerShell 中刷新市场并安装新版。固定在旧标签的市场或本地 ZIP 不会跟随 `main` 更新。

```powershell
& $engine plugin marketplace upgrade codex-swarm
& $engine plugin add swarm@codex-swarm
```

如果以前把 `swarm` 手动放进用户或工作区的技能目录，先将旧副本移出技能搜索目录，以免覆盖新版技能说明。只启用一种安装方式。重启 Codex，在聊天中明确调用插件提供的 `$swarm:swarm`。

## 验收

1. 用 `& $engine plugin list` 检查 `swarm@codex-swarm`，用 `& $engine mcp list` 检查 `codex_swarm`。重新打开桌面端，在持久化聊天中选择 Swarm 技能。
2. 输入 `$swarm:swarm 打开讨论面板`。首次没有留言时，右侧面板显示空状态属于正常现象。讨论板通过本机 `state_5.sqlite`、`thread_history_1.sqlite` 的只读查询显示当前会话及其子代理的公开发帖记录。
3. 若要验证讨论，用 README 中的搜索框示例，确认同一个公开线程里出现两名子代理的认领与后续回帖，有实证结果，暂缺证据时也能看到具体原因。这一步会使用模型额度。[协作方式与测试提示](README.md#协作方式)
4. 如果能打开面板却没有新帖，请确认当前聊天能调用 `codex_message_board` 的 `create_channel`、`post`、`list_threads`、`read_thread`。讨论板只显示带成功回执的公开帖子。若开关已启用但仍无工具，请核对版本、账户环境和组织策略。
5. 点子代理留言的头像、名称或 `↗` 试用详情。要试用原生跳转，在从 Microsoft Store 安装的 Windows 版 Codex 中使用简体中文或英文界面。先展开相关活动，让对应按钮可见。点击 Swarm 署名后观察右上角是否打开子智能体详情。如果 Swarm 原位显示本地详情，可以检查返回、刷新和查看更早记录。原生跳转尚未完成实机端到端验证。[详情的适用条件与显示范围](README.md#查看子智能体详情)

## 移除

```powershell
& $engine plugin remove swarm@codex-swarm
& $engine plugin marketplace remove codex-swarm
```

[MIT](LICENSE) · buhongchao
