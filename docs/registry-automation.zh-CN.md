# 插件注册表自动化

[English](./registry-automation.md) · **简体中文**

本页详细说明[兼容插件目录](../ecosystem/compatible-plugins.zh-CN.md)的生成与更新流程。
提交要求见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)（英文）；校验命令见[插件开发者教程](./plugin-guide.zh-CN.md)。

## 1. 运行时间与候选来源

`Registry Sync` 工作流每天 UTC `0 3 * * *` 运行，也支持手动 `workflow_dispatch`。
GitHub Actions cron 不随夏令时调整，因此冬令时为柏林时间 04:00，夏令时为 05:00。

候选插件来自三类来源：

1. **配置的种子条目**：[`registry/sources.json`](../registry/sources.json) 中配置的条目。
2. **GitHub Code Search**：同时存在于上游目录的命中（含通过 `fork:only` 搜到的 fork）。该来源在定时运行时启用，或在手动运行时设置 `discover_search=true` 启用；配置了可选的只读 `REGISTRY_SYNC_SEARCH_TOKEN` secret 时优先使用，否则回退到 `GITHUB_TOKEN`。
3. **限量目录扫描**：每天对上游目录条目做增量扫描，新的优先，默认每轮 5,000 条（可通过 `CATALOG_SCAN_LIMIT` 调整）。

只有 manifest 确实声明了 `dsh.dataDirs` 的仓库才会加入注册表；未声明的条目会被跳过且不列入名单。
工作流会重新生成 [`registry/plugins.json`](../registry/plugins.json) 与渲染后的兼容名单，并运行完整测试套件。

## 2. Pull Request 与合并规则

有数据变化时，工作流会推送固定分支 `automation/registry-sync`。
GitHub App `dsh-data-dirs-registry-sync` 创建或更新唯一的 Pull Request；它从不自动合并、不强推 `main`，也不直接写入 `main`。

必需的 `validate` CI 检查通过后，由维护者人工合并该 Pull Request。
不强制独立审批（required approvals = 0）；合并始终是人的决定。

## 3. 生成文件

请勿手改以下文件：

- [`registry/plugins.json`](../registry/plugins.json)
- [`ecosystem/compatible-plugins.md`](../ecosystem/compatible-plugins.md) 与 [`ecosystem/compatible-plugins.zh-CN.md`](../ecosystem/compatible-plugins.zh-CN.md)
- [`README.md`](../README.md) 与 [`README.zh-CN.md`](../README.zh-CN.md) 中的 `REGISTRY` 区块

它们由工作流生成；直接修改这些文件的 Pull Request 不会被接受。

---

[← 返回文档导航](../README.zh-CN.md)
