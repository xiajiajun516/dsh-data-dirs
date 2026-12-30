# 在你的工具中实现 `dsh.dataDirs`

[English](./implementing.md) · **简体中文**

本指南面向希望独立于 `dsh-config-manager` 支持 `dsh.dataDirs` 的备份、迁移、同步或审计工具维护者。

## 1. 三层实现架构

1. **静态 Schema 层**：使用 [`schema/dsh-object.schema.json`](../schema/dsh-object.schema.json) 校验每个插件 `package.json` 的 `dsh` 对象（或在仅持有 `dataDirs` 数组片段时使用 [`schema/data-dirs.schema.json`](../schema/data-dirs.schema.json)）。
2. **离线语义层**：执行 JSON Schema 无法表达的规则——全树 `id` 唯一性（含显式与派生）、最大嵌套深度（`5`）、`child-excluded-by-parent`、大小写不敏感 `$DSH_HOME` 禁区认领、单包上限与 `DataDirDiagnostic` 机器码（详见 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md) §5.11）。
3. **运行时安全层**：实现 `env` → `resolve` → `path` 位置解析（含 v3 宿主代理 `resolve.fromSetting` 命名空间隔离与 `consistency: "sqlite-wal"` 在线快照/残留伴生文件清理）、禁区路径拒绝、符号链接/junction 防护、父子扣除与扫描剪枝、非父子重叠检测、恢复侧本机白名单校验与跨机不匹配拒绝（详见 [安全模型](./security.zh-CN.md)）。

## 2. 在任意语言中验证一致性

使用 [`conformance/`](../conformance/README.md)（英文）——由 `conformance/suite.schema.json` 校验的纯 JSON 测试套件：

- **`01-schema/`**：可直接使用任意 Draft 2020-12 JSON Schema 库运行。
- **`02-static-semantics/`**：将 `case.input` 输入静态校验器，断言 `offlineValid`、`validAreaCount` 与 `diagnostics.requiredCodes`。
- **`03-resolution-and-safety/`**：将 `case.context`（`platform`、`osHome`、`dshHome`、`env`、`resolveFiles`、`virtualFs`）映射为轻量测试适配器。标有 `requiresFs: true` 的用例在集成测试中对照真实操作系统文件系统执行。

## 3. 消费者 Vendoring 建议

需要离线、确定性构建的消费者建议：

1. **仅 Vendor 机器产物**（`schema/*.json` 与 `conformance/`），并锁定至特定的不可变 Git 标签（**不要** Vendor Markdown 规范正文，改为链接至带标签的 Release）。
2. 在锁文件（如 `dsh-data-dirs.upstream.json`）中记录 `repo`、`tag`、`commit`、`supportedProtocolVersions` 与逐文件 `sha256` 校验和。
3. 每次升级上游标签时通过显式、人工评审的同步 PR 更新，并在 CI 中运行一致性套件与 SHA256 校验。

## 4. 参考消费者实现 #1

[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) 是 `dsh.dataDirs` 的**参考消费者实现 #1**（截至 `v0.18.1` 支持协议版本 `1`、`2` 与 `3`）。
其实现仅作消费者参考，**并非**协议仲裁者：任何分歧均按 [`GOVERNANCE.md`](../GOVERNANCE.md)（英文）以 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md) 与 [`conformance/`](../conformance/README.md)（英文）为准。

### 参考消费者私有扩展说明

- `dsh-config-manager` 的本地 `customData` 功能允许在用户自建的 `custom-data.json` 规则中使用直接绝对路径。该扩展为 `dsh-config-manager` **私有**，**不属于**公共 `dsh.dataDirs` 协议。
- 归档布局（`pluginData` / `pluginAssets` 分区、`@$/` 与 `//` 包内前缀、`manifest.areas[]`）、漂移台账以及快照/回滚机制同样是消费者实现选择；其他工具在保留根语义、身份规则与安全不变量的前提下可自由设计自有归档格式。

---

[← 返回文档导航](../README.zh-CN.md)
