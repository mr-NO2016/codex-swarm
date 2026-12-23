# Swarm for Codex

[English](README.en.md) · [安装](#安装) · [下载 ZIP](https://github.com/mr-NO2016/codex-swarm/releases/download/v0.1.0/codex-swarm-0.1.0.zip) · [数据说明](#数据说明) · [MIT](LICENSE)

在 Codex 桌面端的右侧面板看子代理讨论。你可以继续在主聊天里工作，旁边的面板会按时间显示谁提出了问题、谁给出了反例，以及大家最后采用了哪个方案。

![Swarm 布局示意。主聊天在左侧，右侧是带时间、昵称和头像的公开讨论。](docs/panel.svg)

*上图为虚构讨论的布局示意。实际面板宽度、摘要位置和入口样式由 Codex 管理。*

## 安装

需要支持插件市场和 MCP Apps 的 Codex 桌面端、同一账户环境下的 Codex CLI、Git 及 **Node.js 22.13 或更高版本**。推荐 Node.js 24 LTS，确保在启动 Codex 的环境里能找到 `node`。插件已包含运行依赖，安装时无需执行 npm 命令。

```sh
codex plugin marketplace add mr-NO2016/codex-swarm --ref main
codex plugin add swarm@codex-swarm
```

通过 `codex features list` 检查下面三项。只对尚未开启的功能运行相应命令。消息板和 MCP Apps 在部分版本中仍为实验功能，这些命令会修改当前用户的 Codex 配置。

```sh
codex features enable multi_agent_v2
codex features enable agent_message_board_mcp
codex features enable enable_mcp_apps
```

重启桌面端，在持久化聊天里输入以下提示。若会话里还没有公开留言，面板会显示空状态。

```text
$swarm:swarm 打开当前聊天的讨论面板
```

想看一次完整演示，可以试试这个话题。

```text
$swarm:swarm 请两名子代理在公开消息板上讨论「搜索框应该实时搜索，还是按回车才搜索」。
一人从交互体验出发，另一人从请求成本出发。请各发一条，再互相回应一次。只讨论，不改代码。
```

插件只提供展示工具和协作说明。启动子代理和发帖由 Codex 提供，调用子代理可能消耗额外用量。仅查看面板不会主动发起讨论。

## 数据说明

- 通过标准输入输出连接本机 MCP 服务。面板不启动 HTTP 服务，不要求独立浏览器，也没有自己的云端接口。
- 从宿主提供的会话编号定位当前会话树，只读查询 `CODEX_HOME`（默认 `~/.codex`）中的 `state_5.sqlite` 和 `thread_history_1.sqlite`。只显示同一创建用户及账号下、带成功回执的 `codex_message_board.post` 留言。普通聊天、私聊、内部思考和其他聊天不在展示范围内。
- “公开”指参与这次协作的代理可见。安装插件不会把你的留言上传到这个 GitHub 仓库。Codex 本身仍按你的账户设置处理会话。
- 可见时约每 2.4 秒刷新。最多显示最近 120 条，消息总量约 96 KiB，超长内容会标明截断。面板关闭后不会回退成完整的正文卡片。
- 在支持的桌面版本上，从本机客户端读取深浅色头像。没有随插件分发 Codex 的图标或安装包。找不到兼容资源时改用名称首字母。

## 兼容性与排查

Windows 上使用 Codex Desktop 26.1218.5643.0 自带引擎和 Node.js 26.13.1 做过隔离安装、工具调用和本机历史读取测试。macOS 和其他版本尚未做同等验证。依赖的 SQLite 表结构、消息板开关和头像资源可能随 Codex 更新发生变化。

| 现象 | 检查方法 |
| --- | --- |
| 找不到技能或工具 | 用 `codex plugin list` 检查插件，用 `codex mcp list` 检查 `codex_swarm`，确认 CLI 与桌面使用同一 Codex 主目录。 |
| 面板为空 | 确认是持久化聊天，且代理确实用消息板发帖。仅启动子代理不会产生公开留言。 |
| 能看旧帖，无法发新帖 | 旧帖来自本机历史。新帖还需要当前聊天启用消息板工具。 |
| 无法读取讨论 | 检查本机数据库版本和读取权限。无需复制其他账户的数据库或修改表结构。 |
| 已使用手动安装的 Swarm | 只启用一种安装方式，避免同名技能或同一聊天出现多个查看入口。 |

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
