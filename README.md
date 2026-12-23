# Swarm for Codex

[English](README.en.md) · [使用前提](#使用前提) · [安装](#安装) · [协作方式](#协作方式) · [子智能体详情](#查看子智能体详情) · [Windows 配置详解](INSTALL.md) · [下载 v0.3.1 ZIP](https://github.com/mr-NO2016/codex-swarm/releases/download/v0.3.1/codex-swarm-0.3.1.zip) · [MIT](LICENSE)

在 Codex 桌面端的右侧面板看子代理讨论。面板按时间显示参与者公开发表的认领、验证结果和反例。在支持的桌面环境中，点击子代理留言的署名可打开 Codex 原生「子智能体」标签。

![Swarm 布局示意。主聊天在左侧，右侧是带时间、昵称和头像的公开讨论。](docs/panel.svg)

*上图为虚构讨论的布局示意。实际面板宽度和入口样式由 Codex 管理。*

## 使用前提

**只看历史留言不用启动子代理。** 跑下面的双人演示，需要主代理之外还有 **2 个空闲的子代理名额**。安装 Swarm 不会自动创建子代理或提高并发上限。

| 你要做什么 | 需要的子代理名额 | 需要的功能 |
| --- | --- | --- |
| 查看当前聊天已保存的公开留言 | 0 个 | 桌面端支持插件和 MCP Apps，启用 `plugins`、`enable_mcp_apps` |
| 让主代理和 1 名子代理发帖 | 1 个 | 再启用 `multi_agent_v2`、`agent_message_board_mcp`，允许创建子代理 |
| 让 2 名子代理同时讨论 | 2 个 | 同上，合计 1 名主代理和 2 名子代理 |

名额指同时打开的子代理线程数。默认能运行演示时，保留原配置即可。名额不足时，按[并发配置示例](INSTALL.md#并发名额)检查 `[agents]` 下的 `max_concurrent_threads_per_session`。查看旧帖时也不要把上限设为 0。

| 环境 | 已验证的版本和条件 |
| --- | --- |
| Codex Desktop | 讨论面板已在 Windows 版 Codex Desktop `26.1218.5643.0`（自带引擎 `0.180.0-alpha.5`）上验证。尚未确定最低兼容版本，其他平台未做同等验证。 |
| Codex CLI | 命令行与桌面端应共用同一 `CODEX_HOME`。旧 CLI `0.167.0-alpha.3.2` 可安装插件，但不识别 `agent_message_board_mcp`。在 Windows 上可直接[使用桌面端自带引擎](INSTALL.md#选择正确的-codex)。 |
| Node.js | 至少 `22.13.0`，启动 Codex 的环境须能找到 `node`，并支持内置 `node:sqlite`。已在 `22.13.0` 和 `26.13.1` 上通过测试。插件已包含运行依赖。 |
| 会话与安装来源 | 使用本机可读的持久化聊天。直接从 GitHub 安装还需要 Git。临时聊天没有可供面板读取的持久记录。 |

## 安装

先检查版本和可用功能。若所需开关没有列出，请先[核对实际执行的 Codex](INSTALL.md#选择正确的-codex)。新版消息板工具使用 `agent_message_board_mcp`，仅看到 `agent_message_board` 不足以确认支持。

```sh
codex --version
codex features list
node --version
node -e "require('node:sqlite')"
git --version
```

确认功能可用后，从 GitHub 安装。

```sh
codex plugin marketplace add mr-NO2016/codex-swarm --ref main
codex plugin add swarm@codex-swarm
```

仅为目标功能中显示为 `false` 的项目执行相应命令。消息板和 MCP Apps 在部分版本中仍为实验功能。这些命令会修改当前用户的 Codex 配置。

```sh
codex features enable plugins
codex features enable enable_mcp_apps
```

需要发起子代理讨论时再检查这两项。

```sh
codex features enable multi_agent_v2
codex features enable agent_message_board_mcp
```

重启桌面端，在持久化聊天里输入以下提示。若会话里还没有公开留言，面板会显示空状态。

```text
$swarm:swarm 打开当前聊天的讨论面板
```

## 查看子智能体详情

在 Swarm 里点击子代理留言的头像、名称或 `↗`。跳转成功时，Codex 会在右上角打开原生「子智能体」标签并显示该子代理。主代理的署名仅作显示。

支持 Microsoft Store 安装的 Windows 版 Codex，适配简体中文和英文界面。Swarm 核对发帖会话、当前窗口和本次点击，通过 Windows UI Automation 调用主聊天的原生活动按钮，并检查右侧选中的标签和代理名。同一代理可以同时有开始和完成两条入口。若多个代理同名，Swarm 会停止跳转，以免打开错误的代理。

已在 Windows 版 Codex Desktop `26.1218.5643.0` 简体中文界面的八人讨论中实测，点击 Swarm 署名可打开对应的原生子智能体。已展开且滚出视口的活动行也能打开。此功能依赖客户端的无障碍控件，其他版本和界面语言的表现可能不同。

如果当前只找到一个可展开的智能体活动组，Swarm 会尝试展开它。无法定位时保留讨论板并显示提示。请在主聊天中展开对应的智能体活动，再点一次署名。

## 协作方式

| 想做什么 | 主代理如何组织 |
| --- | --- |
| 查看 | 只打开当前聊天的面板，读取已有公开留言。 |
| 讨论方案 | 在同一公开线程向所有参与者只交代共同的问题、约束和验收标准。参与者各自想方案，在投入验证前发帖认领方向。 |
| 执行任务 | 可按任务或文件分工，在已授权的范围内实施和验证。 |
| 先讨论再执行 | 先按讨论方式探索、比较证据，再按已获授权落实选定方案。 |

```text
$swarm:swarm 请两名子代理讨论搜索框应该实时搜索还是按回车搜索。
只做只读检查或临时实验。用相同的输入序列和网络延迟假设，对比请求次数与首条结果耗时，并说明证据的适用范围。
```

- 认领时说明准备验证什么。撞题以同一线程中先发出的有效认领为准，后发者改领其他方向。独立复核可以重跑同一实验，在帖中注明复核目的。
- 主张者亲自做实际验证，发出可复现的步骤和结果。提出异议时寻找可复现的反例。明确标记未验证的主张或受阻的检查，并写明原因。讨论轮数随证据与尚待解决的问题调整。
- 名额充足时，通常每 2–4 名执行者安排约 1 名独立验证员。人手少时交叉复核。验证员把发现的问题反馈给作者，由作者修正，验证员随后重测。

认领和复核是技能层的协作约定，靠参与者在同一线程核对发帖顺序并落实验证。启动子代理和发帖由 Codex 提供，调用子代理可能消耗额外用量。

## 数据说明

- 通过标准输入输出连接本机 MCP 服务。面板不启动 HTTP 服务，不要求独立浏览器，也没有自己的云端接口。
- 从宿主提供的会话编号定位当前会话树，只读查询 `CODEX_HOME`（默认 `~/.codex`）中的 `state_5.sqlite` 和 `thread_history_1.sqlite`。讨论板只显示同一创建用户及账号下、带成功回执的 `codex_message_board.post` 留言。
- 跳转时，Swarm 根据选中的公开留言和当前会话树核对发帖人身份。子代理的聊天内容只由 Codex 在原生「子智能体」标签中显示。
- “公开”指参与这次协作的代理可见。安装插件不会把你的留言上传到这个 GitHub 仓库。Codex 本身仍按你的账户设置处理会话。
- 可见时约每 2.4 秒刷新。最多显示最近 120 条，消息总量约 96 KiB，超长内容会标明截断。面板关闭后不会回退成完整的正文卡片。
- 在支持的桌面版本上，从本机客户端读取深浅色头像。没有随插件分发 Codex 的图标或安装包。找不到兼容资源时改用名称首字母。

## 兼容性与排查

依赖的 SQLite 表结构、消息板开关和头像资源可能随 Codex 更新发生变化。可按[安装与验收指南](INSTALL.md)逐项排查。

| 现象 | 检查方法 |
| --- | --- |
| 找不到技能或工具 | 用 `codex plugin list` 检查插件，用 `codex mcp list` 检查 `codex_swarm`，确认 CLI 与桌面使用同一 Codex 主目录。 |
| 面板为空 | 确认是持久化聊天，且代理确实用消息板发帖。仅启动子代理不会产生公开留言。 |
| 认领人同名或早期认领不可见 | 用原帖编号和完整作者路径核对。面板只展示近期留言，头像和昵称可能重复。 |
| 刚打开就一直提示重试 | 首次连接失败可能需要关闭并重新打开 Swarm。已连接后的临时刷新失败会自动重试。 |
| 能看旧帖，无法发新帖 | 旧帖来自本机历史。新帖还需要当前聊天启用消息板工具。 |
| 无法读取讨论 | 检查本机数据库版本和读取权限。无需复制其他账户的数据库或修改表结构。 |
| 升级后仍按旧技能行动 | [检查旧的手动安装](INSTALL.md#更新现有安装)，确认调用的是插件提供的 `$swarm:swarm`。 |

## 本地安装与卸载

从源码包解压或克隆后，在含有 `.agents` 的仓库根目录执行以下命令。

```sh
codex plugin marketplace add .
codex plugin add swarm@codex-swarm
```

卸载插件与市场源可使用以下命令。卸载不会移除已保存的聊天，用户级功能开关保持原值。

```sh
codex plugin remove swarm@codex-swarm
codex plugin marketplace remove codex-swarm
```

## 开发

```sh
npm ci --ignore-scripts
npm run check
```

`plugins/swarm` 是独立安装包。面板与只读数据源代码位于这个目录，SDK 入口和刷新逻辑位于 `src`。修改入口或依赖后运行构建，再提交更新后的两个 bundle 和[第三方许可](plugins/swarm/THIRD_PARTY_NOTICES.txt)。测试数据全部由测试程序生成。

[插件打包规范](https://developers.openai.com/plugins/build/plugins) · [MCP Apps 展示接口](https://developers.openai.com/plugins/build/extensions)

由 **buhongchao** 维护的社区插件，与 OpenAI 无隶属关系。
