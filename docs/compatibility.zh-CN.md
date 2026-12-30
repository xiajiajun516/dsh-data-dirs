# 兼容性政策与版本管理

[English](./compatibility.md) · **简体中文**

## 1. 三轨解耦版本机制

| 版本轨道 | 载体 | 当前值 | 升级规则 |
|---|---|---|---|
| **线上协议版本（Wire Protocol Version）** | 插件 `package.json` 中的 `dsh.dataDirsVersion` | **`1`**、**`2`**、**`3`** | 每当字段、枚举、安全边界或字段语义变化时递增整数 |
| **规范仓库版本（Repo SemVer）** | `dsh-data-dirs` Git 标签（SemVer） | **`v1.2.0`** | `MAJOR`：破坏仓库 Schema/测试套件格式或移除有效协议版本；`MINOR`：新增协议版本（保留旧有效版本）、Schema、示例或测试向量；`PATCH`：编辑性修正与非行为澄清 |
| **消费者支持版本** | 由各消费者工具声明 | 例如 `dsh-config-manager`：`[1, 2, 3]` | 消费者仅应在通过对应协议版本的全部规范性一致性用例后声明支持 |

> 请勿将本仓库的 SemVer 标签（如 `v1.0.0`）写入 `dsh.dataDirsVersion`。

协议演进里程碑与来自 `dsh-config-manager` 的溯源记录，详见 [协议演进历史（英文）](./history.md)。

## 2. 正式兼容性政策

1. **新消费者必须同时支持 v1、v2 与 v3 吗？** 并非对所有历史版本强制要求，但当前**强烈建议**支持 `1`、`2` 和 `3`，因为已发布的外部插件多声明 `v1`，而新插件会采用 `v2`/`v3`。每个消费者**必须**明确声明其支持的 `dataDirsVersion` 整数，并以 `unsupported-protocol-version`（fail-closed）拒绝不支持的版本。
2. **v3 消费者如何处理 v1 和 v2 声明？** 严格遵循每份声明自身的版本语义：
   - **v1**（或省略 `dataDirsVersion`）：离线拒绝 `root`、`resolve.fromSetting` 与 `consistency`（`root-requires-v2`、`from-setting-requires-v3`、`consistency-requires-v3`）；动态 `env`/`resolve` 结果**不**应用 v2+ 的 `dshHome` 物理包含重归类。
   - **v2**：启用 `root` 与 v2+ `dshHome` 物理包含重归类；离线拒绝 `resolve.fromSetting` 与 `consistency`（`from-setting-requires-v3`、`consistency-requires-v3`）。
3. **单个插件能否同时声明多个协议版本？** **不能。** 一个 `package.json` 的 `dsh` 对象最多携带一个整数 `dataDirsVersion`。
4. **可选字段如何保持向前兼容？** 任何影响安全边界、路径根或收集/排除范围的新字段都**必须**递增 `dsh.dataDirsVersion`，使旧消费者 fail-closed 而不是误收集数据。非安全建议性元数据应置于未来 RFC 定义的扩展命名空间（如 `x-*` 或 `extensions`），而非随意添加顶层区域键。
5. **字段如何废弃？** 分三阶段：标记 `Deprecated`（保留解析与测试向量）→ 至少跨越一个后续 `dataDirsVersion` 过渡窗口 → 仅在新的 `dataDirsVersion` 中移除。已冻结的协议版本绝不追溯移除字段。
6. **旧协议版本何时进入生命周期结束（EOL）？** 仅当活跃已发布插件不再依赖它并经过公开 RFC 评审期后，在仓库 `MAJOR` 版本中标记 EOL。当前 **`v1`**、**`v2`** 和 **`v3`** 均为 **Active** 状态。
7. **是否有最低消费者版本要求？** 协议不绑定任何单一工具版本；插件应注明最低所需协议版本（针对 `dsh-config-manager` 用户：协议 `v1` 需 `>= 0.15.0`，`v2` 需 `>= 0.17.0`，`v3` 需 `>= 0.18.1`）。

## 3. 未知版本与未知字段政策

| 场景 | 离线 Schema / 校验器 | 运行时消费者 |
|---|---|---|
| 未知 `dsh.dataDirsVersion`（如 `4`、`"1"`、`0`） | **必须拒绝整份声明**（`unsupported-protocol-version`） | **必须拒绝整份声明**（fail-closed；绝不猜测） |
| 非法结构或安全边界字段（`path`、`root`、`id`、`children`、`allowOutsideHome` 缺 `id`、不安全 `resolve.from`、非法/未授权 `env`） | **必须报 `error`** | **必须跳过受影响区域**（fail-closed） |
| 未知区域键（如拼错 `exculde`）或非法范围收窄字段（`backup`、`exclude`、`include`） | **必须报 `error`**（`additionalProperties: false`） | **不得静默忽略**：必须产出结构化诊断并独立应用内置敏感文件过滤器。新/严格消费者**推荐**跳过受影响区域（fail-closed）。*（遗留兼容注记：`dsh-config-manager` 当前保留既有 v1/v2 告警并保留运行时行为，其拼写错误 fail-open 风险单独跟踪。）* |
| 非法仅展示字段（`label`） | **必须报 `error`** | 可告警并回退至目录基名 |

## 4. 已废弃的旧 JSON Schema `$id` 别名

独立拆仓前，`dsh-config-manager` 中的单数组 Schema 曾使用：

- **已废弃旧 `$id`**：`https://dsh.deepseek.com/schemas/plugin-data-declaration.schema.json`

因 `dsh.deepseek.com` 不由本仓库控制，该 URI 已停用，并替换为由仓库拥有的版本稳定 HTTPS 标识 URI（它们是逻辑标识符，**不**要求直接托管原始文件，请从 Git 标签/Release 获取 Schema）：

- `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/data-dirs.schema.json`
- `https://github.com/xiajiajun516/dsh-data-dirs/schemas/v1/dsh-object.schema.json`

## 5. 校验器 API 与 CLI 严格模式契约

自 `v1.2.0` 之后（`Protocol impact: none`），编程 API（`validateDshObject` 与 `validateManifest`）和 CLI（`dsh-data-dirs validate --strict`）共享统一的严格模式契约：

- **默认模式（省略 `strict` 或 `false`）**：`ok` 为 `errors.length === 0`。警告写入 `warnings` 和 `diagnostics`，不会导致校验失败（100% 向后兼容）。
- **严格模式（`strict: true` / `--strict`）**：`ok` 为 `errors.length === 0 && warnings.length === 0`。任何警告都会导致 `ok: false`（以及 CLI 退出码 `1`）。

*（在 `v1.2.0` 中，向编程 API 传入 `{ strict: true }` 会启用如 `declaration.missing-sensitive-exclude` 等严格告警检查，但在 `errors` 为空时仍保留 `ok: true`；此前手动判断 `warnings.length === 0` 的调用方保持兼容。）
*

---

[← 返回文档导航](../README.zh-CN.md)
