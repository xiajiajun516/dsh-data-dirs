# 常见问题（FAQ）

[English](./faq.md) · **简体中文**

## 1. 面向插件开发者

### 1.1 为什么 `package.json` 的 `path` 不允许写绝对路径？如何支持外置磁盘？
在协议版本 `1`、`2` 和 `3` 中，`package.json` 的 `path` 均严格只接受相对路径，以防止任意宿主路径认领。若需支持用户自定义外置目录，请配合安全的相对兜底 `path`、稳定 `id`、`env` 或 `resolve`（`resolve.from` 或 v3 `resolve.fromSetting`）以及 `"allowOutsideHome": true`。详见 [`SPECIFICATION.zh-CN.md`](../SPECIFICATION.zh-CN.md) §2.12 与 [`docs/security.zh-CN.md`](./security.zh-CN.md)。

### 1.2 通过 `npx dsh-data-dirs validate` 是否代表插件已通过真实备份和恢复测试？
不是。通过 CLI 校验仅证明你的静态声明满足 JSON Schema 与第二层静态规则；它不会运行你的插件、检查真实用户文件，也不背书端到端备份/恢复行为。

### 1.3 我的插件已经在使用 `dataDirsVersion: 1`，需要升级到 `2` 或 `3` 吗？
不需要。协议版本 `1`、`2`、`3` 当前均为 **Active** 状态。仅在需要 `root: "dshHome"` 时升级到 `2`，仅在需要 `resolve.fromSetting` 或 `consistency: "sqlite-wal"` 时升级到 `3`。

### 1.4 `dsh.dataDirsVersion` 和仓库 npm 包版本 `v1.2.0` 有什么区别？
`dsh.dataDirsVersion` 是写在插件 manifest 中的整数协议版本（`1`、`2` 或 `3`）。`v1.2.0` 是本仓库与 npm 包的 SemVer 发行标签（涵盖规范、Schema、CLI 与一致性测试套件）。两条版本轨严格解耦，详见 [`docs/compatibility.zh-CN.md`](./compatibility.zh-CN.md)。

### 1.5 为什么不要在父目录的 `exclude` 中重复列出 `children` 子目录？
父子所有权扣除是协议固定语义（不可关闭）：`children` 下的所有子区域都会自动从父区域中划走并在扫描期剪枝。在父区域的字面 `exclude` 中写入子区域路径会触发 `child-excluded-by-parent` 冲突错误。

### 1.6 为什么 `--strict` 会提示 `declaration.missing-sensitive-exclude`？单配置文件会触发吗？
在 `--strict` 模式下，有效 `backup: "take"` 且未配置 `include` 白名单的目录级 `role: "config"` 区域，若 `exclude` 缺少常见凭据模式（如 `*credential*`、`*secret*`、`*token*`、`*.key`、`*.pem`），会发出该提示。常见扩展名的单配置文件（如 `.json`、`.yaml`、`.toml`）**不会**触发此告警。

## 2. 面向工具开发者

### 2.1 实现 `dsh.dataDirs` 需要依赖 `dsh-config-manager` 或 Node.js 吗？
不需要。`dsh-data-dirs` 是独立的开放协议。任何使用 Rust、Go、Python、TypeScript 或其他语言编写的工具均可直接消费 `schema/*.json` 并对照 [`conformance/`](../conformance/README.md) 中的 JSON 测试向量验证，无需依赖 `dsh-config-manager` 或 Node.js。

### 2.2 只做 JSON Schema 校验足够保证安全吗？
绝对不够。标准 Draft 2020-12 JSON Schema 仅负责静态结构检查。消费者还必须独立实现第二层静态语义（如全树 `id` 唯一性与 `$DSH_HOME` 禁区）和第三层运行时安全（符号链接/junction 拒绝、主目录外禁区拦截、敏感文件过滤与恢复目标围栏）。详见 [`docs/security.zh-CN.md`](./security.zh-CN.md)。

### 2.3 遇到未知的 `dataDirsVersion` 或拼错的区域键应如何处理？
未知 `dsh.dataDirsVersion`（如 `4` 或 `"1"`）必须 fail-closed 整份拒绝并报 `unsupported-protocol-version`。未知键（如 `exculde`）在离线校验时直接报错，且在运行时不得静默忽略，详见 [`docs/compatibility.zh-CN.md`](./compatibility.zh-CN.md) §3。

### 2.4 非 JavaScript 语言（Rust、Go、Python）如何验证一致性？
参考 [`docs/implementing.zh-CN.md`](./implementing.zh-CN.md) §2：使用任意 Draft 2020-12 校验器运行 `conformance/01-schema/`，将 `02-static-semantics/` 喂给静态校验器，并将 `03-resolution-and-safety/` 的 `context` 映射至轻量虚拟文件系统/环境变量适配器（标有 `requiresFs: true` 的用例在真实文件系统上运行）。

### 2.5 备份工具必须使用 `dsh-config-manager` 的归档格式（`@$/`、`pluginData`）吗？
不需要。归档编码、分区命名以及快照/回滚设计均属消费者自身实现选择；只要保留根语义（`osHome`、`dshHome`、`absolute`）、稳定身份规则、跨机校验与规范性安全不变量，任何格式均符合协议。
