# 📦 dsh-data-dirs

[![npm version](https://img.shields.io/npm/v/dsh-data-dirs?label=npm)](https://www.npmjs.com/package/dsh-data-dirs)
[![npm downloads](https://img.shields.io/npm/dm/dsh-data-dirs?label=downloads%2Fmonth)](https://www.npmjs.com/package/dsh-data-dirs)
[![CI](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml/badge.svg)](https://github.com/xiajiajun516/dsh-data-dirs/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/xiajiajun516/dsh-data-dirs?label=release)](https://github.com/xiajiajun516/dsh-data-dirs/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![JSON Schema](https://img.shields.io/badge/JSON%20Schema-Draft%202020--12-blueviolet)](./schema/dsh-object.schema.json)

**DeepSeek Harness（DSH）生态插件数据目录声明协议。**

**`dsh.dataDirs`** 协议的独立权威规范、Draft 2020-12 JSON Schema、语言无关一致性测试套件与零运行时依赖离线校验 CLI——让备份、迁移和同步工具无需运行时耦合即可安全发现插件持久化数据。

- 📜 **权威规范**：英文规范正文（[`SPECIFICATION.md`](./SPECIFICATION.md)）+ 官方同步中文译本（[`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md)）
- 📐 **双 JSON Schema**：覆盖完整 `dsh` 对象（含 `dataDirsVersion` ↔ `root` 联动约束）与独立 `dataDirs` 数组
- ⚡ **零依赖离线 CLI**：`npx dsh-data-dirs validate` 一条命令完成结构 + 静态语义校验，开箱用于本地与 CI
- 🧪 **三层一致性测试套件**（`65` 条测试向量）：Rust、Go、Python、TypeScript 等任何语言实现均可独立验证
- 🔒 **安全优先设计**：严格相对路径、`$DSH_HOME` 控制面禁区保护与明确的用户授权边界

[English](README.md) · [简体中文](README.zh-CN.md)

---

## 这是什么？🤔

DSH 插件通常把配置、媒体库与缓存分散存放在 `~/.<plugin>/`、`~/.dsh/<plugin>/` 或 `$DSH_HOME/<plugin>/`。如果没有统一声明，备份与迁移工具只能靠硬编码路径猜测。**`dsh.dataDirs` 让插件直接在 `package.json` 中用静态元数据声明自己的数据布局**：

```mermaid
flowchart LR
  P["插件 package.json<br/>dsh.dataDirs (v1 / v2)"] --> CLI["npx dsh-data-dirs validate<br/>Schema + 静态语义校验"]
  S["dsh-data-dirs<br/>规范 · Schema · 一致性套件"] -.-> CLI
  P --> C1["dsh-config-manager<br/>参考实现 #1"]
  P --> C2["其它 DSH 备份 / 同步工具"]
  S -.-> C1
  S -.-> C2
```

> ⚠️ **安全第一**：声明目录**绝不**授予文件写入权限、**绝不**触发静默自动备份，也**绝不**授予网络上传权限。详见 [四条安全不变量](#-四条安全不变量)。

---

## ✨ 核心亮点

| 图标 | 特性 | 一句话说明 |
|:---:|---|---|
| 📜 | **工具无关规范** | 规范正文独立于任何具体备份工具（[`SPECIFICATION.md`](./SPECIFICATION.md)） |
| 🔀 | **双轨版本解耦** | 线上传输协议版本（`1`、`2`、`3`）与仓库 SemVer（`v1.2.0`）完全独立 |
| 📐 | **双 Draft 2020-12 Schema** | 同时支持校验完整 `dsh` 对象（`dataDirsVersion` ↔ `root`/`fromSetting`/`consistency`）与独立 `dataDirs` 数组 |
| ⚡ | **零依赖离线 CLI** | `npx dsh-data-dirs validate` 零运行时依赖，支持 `--strict` 与 `--json` 接入 CI |
| 🌳 | **嵌套区域与自动扣除** | 支持最多 5 层 `children[]`，父区域自动扣除子区域以防重复打包 |
| 🌍 | **动态路径（`env` / `resolve`）** | 支持环境变量与插件配置文件查找，配合 `allowOutsideHome` + 稳定 `id` |
| 🛡️ | **`$DSH_HOME` 控制面防护** | 协议 `v2` 新增 `root: "dshHome"`，并大小写不敏感拦截 22 项宿主保留路径 |
| 🧪 | **语言无关测试套件** | `65` 条向量覆盖 Schema、静态语义与解析安全，任意语言实现均可直接复用 |

---

## 🔀 双轨版本说明（严格解耦）

| 版本轨道 | 当前值 | 含义 |
|---|---|---|
| **规范与 npm 包版本（Repo SemVer）** | `v1.2.0` | 本仓库规范、Schema、CLI 与一致性测试套件的 Git Tag / npm 版本 |
| **协议版本（`dsh.dataDirsVersion`）** | `1`、`2`、`3` | 写在插件 `package.json` 的 `dsh` 对象下的整数 |

> ⚠️ 请**不要**将本仓库的 SemVer 标签（如 `1.2.0`）写入 `dsh.dataDirsVersion`。当前有效的协议版本值为 **`1`**（省略时默认）、**`2`**（新增 `root: "osHome" | "dshHome"`）与 **`3`**（新增 `resolve.fromSetting` 与 `consistency: "default" | "sqlite-wal"`）。详见 [兼容性政策](./docs/compatibility.md)。

---

## 🚀 三分钟上手

### 1. 在 `package.json` 中声明

在插件 `package.json` 中加入 `dsh.dataDirs`（无需增加任何运行时依赖）：

```json
{
  "name": "my-dsh-plugin",
  "dsh": {
    "dataDirsVersion": 1,
    "dataDirs": [
      {
        "path": ".my-dsh-plugin",
        "id": "main",
        "role": "config",
        "label": { "zh": "插件配置", "en": "Plugin Config" },
        "exclude": ["*.log", "cache"]
      }
    ]
  }
}
```

若数据位于 `$DSH_HOME/<plugin>`，请使用协议 **`v2`** 并指定 `"root": "dshHome"`（详见 [`examples/v2/dsh-home-root.json`](./examples/v2/dsh-home-root.json)）：

```json
{
  "dsh": {
    "dataDirsVersion": 2,
    "dataDirs": [
      {
        "path": "my-dsh-plugin",
        "root": "dshHome",
        "id": "main",
        "role": "config"
      }
    ]
  }
}
```

### 2. 使用离线 CLI 一键校验

直接使用 `npx` 运行（需 Node.js `>= 20`，**零运行时依赖**）：

```bash
# 校验当前目录 ./package.json
npx dsh-data-dirs validate

# 严格模式校验指定插件 manifest，并输出机器可读 JSON
npx dsh-data-dirs validate path/to/package.json --strict --json

# 直接校验独立 "dsh" 对象 JSON 文件
npx dsh-data-dirs validate examples/v2/full-coverage.json --dsh-only
```

| 退出码 | 含义 |
|:---:|---|
| `0` | 校验通过 |
| `1` | 声明不合法（或开启 `--strict` 时存在 warning） |
| `2` | CLI 参数、文件读取或 JSON 解析错误 |

### 3. 编程 API 与 Schema 导入（ESM + TypeScript）

```bash
npm install -D dsh-data-dirs
```

```js
import { validateManifest, validateDshObject } from 'dsh-data-dirs';
import dshObjectSchema from 'dsh-data-dirs/schema/dsh-object.schema.json' with { type: 'json' };
```

---

## 🔒 四条安全不变量

| # | 不变量 | 执行约束 |
|:---:|---|---|
| **1** | **声明目录 ≠ 获得文件访问授权** | 消费者必须在恢复时执行本机已安装插件白名单与用户确认 |
| **2** | **发现目录 ≠ 自动收集数据** | 未经用户明确勾选，不得静默纳入自动/定时备份 |
| **3** | **收集数据 ≠ 上传数据** | 本协议不授予任何同步、遥测或网络外发权限 |
| **4** | **通过 JSON Schema ≠ 安全** | 消费者必须独立执行禁区拦截、敏感文件过滤、符号链接/junction 拒绝与目标围栏 |

完整威胁模型与跨平台路径规则见 [安全模型](./docs/security.md)。

---

## 🧪 一致性验证与本地开发

```bash
npm ci
npm test
```

`npm test` 执行完整的仓库验证流水线：

| 层级 / 检查项 | 覆盖范围 | 执行方式 |
|---|---|---|
| [`conformance/01-schema/`](./conformance/01-schema/) | 完整 `dsh` 对象与 `dataDirs` 数组结构（`31` 条） | Ajv（Draft 2020-12）+ 零依赖交叉核验 |
| [`conformance/02-static-semantics/`](./conformance/02-static-semantics/) | `id` 唯一性、深度 ≤ 5、父 `exclude` 冲突、`$DSH_HOME` 防护、100 区域上限（`22` 条） | 零依赖校验器直接执行 |
| [`conformance/03-resolution-and-safety/`](./conformance/03-resolution-and-safety/) | `env` / `resolve` 优先级、模式匹配、重叠检测、符号链接/junction 拒绝（`12` 条） | 消费者测试套件接入验证 |
| CLI 与链接检查 | `test/cli.test.mjs`（`9` 条）、`examples/`（`5` 个示例）与全仓相对 Markdown 链接 | `node --test` + `run-schema-suite.mjs` |

---

## 🗺️ 仓库导览

| 路径 | 说明 |
|---|---|
| [`SPECIFICATION.md`](./SPECIFICATION.md) | **规范性权威**协议正文（英文） |
| [`SPECIFICATION.zh-CN.md`](./SPECIFICATION.zh-CN.md) | 官方同步中文翻译 |
| [`schema/dsh-object.schema.json`](./schema/dsh-object.schema.json) | `dsh` 对象 Draft 2020-12 Schema（含版本与 `root` 条件约束） |
| [`schema/data-dirs.schema.json`](./schema/data-dirs.schema.json) | `dataDirs` 数组 Draft 2020-12 Schema |
| [`bin/dsh-data-dirs.mjs`](./bin/dsh-data-dirs.mjs) | 零依赖离线校验 CLI（`npx dsh-data-dirs validate`） |
| [`src/`](./src/index.mjs) | 零依赖校验器内核（`validateManifest`、`validateDshObject`） |
| [`types/index.d.ts`](./types/index.d.ts) | 编程 API 的 TypeScript 类型声明 |
| [`examples/`](./examples/README.md) | 经过校验的 v1 与 v2 示例声明 |
| [`conformance/`](./conformance/README.md) | 语言无关三层一致性测试套件（`65` 条向量） |
| [`docs/security.md`](./docs/security.md) | 威胁模型、禁区表、跨平台边界与 TOCTOU 披露 |
| [`docs/compatibility.md`](./docs/compatibility.md) | 双轨版本、兼容性政策、未知字段规则与弃用 `$id` 别名 |
| [`docs/implementing.md`](./docs/implementing.md) | 备份/迁移/同步工具实现指南 |
| [`docs/history.md`](./docs/history.md) | 协议演进历史与 `dsh-config-manager` 源提交溯源 |
| [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md) | 仅收录公开可验证证据的兼容插件登记表 |
| [`GOVERNANCE.md`](./GOVERNANCE.md) | RFC 流程、生命周期、发版、漏洞披露与争议裁决 |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | 编辑性修复、向量补充、插件登记与 RFC 参与方式 |
| [`SECURITY.md`](./SECURITY.md) | 安全漏洞报告渠道 |
| [`CHANGELOG.md`](./CHANGELOG.md) | 仓库发布变更记录 |

---

## 🌐 生态与参与贡献

- **参考实现 #1**：[`dsh-config-manager`](https://github.com/xiajiajun516/dsh-config-manager) —— 任何消费者实现与本仓库发生分歧时，均以 [`SPECIFICATION.md`](./SPECIFICATION.md) 与 [`conformance/`](./conformance/README.md) 为准（见 [`GOVERNANCE.md`](./GOVERNANCE.md)）。
- **兼容插件列表**：见 [`ecosystem/compatible-plugins.md`](./ecosystem/compatible-plugins.md)（已收录 `dsh-wallpaper-engine`、`dsh-mnemon`、`dsh-warp-prism`），欢迎在发布支持版本后提 PR 登记。
- **参与贡献**：见 [`CONTRIBUTING.md`](./CONTRIBUTING.md) 提交测试向量、规范勘误或 RFC 提案。

## 📄 许可证

[MIT](./LICENSE) © 2026 xiajiajun516
